"use strict";
// Only aggregates, local mappings and opaque IDs go into the sidecar.
// No writes to production, to project.json or to any draft/worker receipt.
const fs=require("node:fs");
const path=require("node:path");
const {randomUUID}=require("node:crypto");
const {idOK,editionPetId}=require("./store.cjs");
const {saveJSON}=require("./publish-task.cjs");
const {sha}=require("./class-source.cjs");
const {publicCatalog:catalog,metricLabels,ClassInsights,ClassPublicInsights,AcademyInsights,reject}=require("./insight-sources.cjs");
const maxBytes=24*1024*1024;
const lifetime=15*60*1000;
function fileFor(store, key, create=true) {
  const dir=path.join(store.home,"pet-insights-v1");
  if(!fs.existsSync(dir)) {
    if(!create) return null;
    fs.mkdirSync(dir,{mode:0o700});
  }
  if(!fs.lstatSync(dir).isDirectory() || path.dirname(fs.realpathSync(dir))!==fs.realpathSync(store.home))
    reject("数据目录不可用，未改动原作品",409);
  return path.join(dir,key+".json");
}
function readIndex(file,key) {
  if(!fs.existsSync(file)) return {version:1,key,history:{},links:{}};
  const info=fs.lstatSync(file);
  if(!info.isFile() || info.size>maxBytes) reject("本机快照文件不可用",409);
  let index;
  try {index=JSON.parse(fs.readFileSync(file,"utf8"));}
  catch {reject("快照无法读取，已保留原文件",409);}
  if(index?.version!==1 || index.key!==key || !index.history || !index.links ||
    [index.history,index.links].some(v=>typeof v!=="object" || Array.isArray(v)))
    reject("快照版本与账号不匹配",409);
  return index;
}
function writeIndex(file,index) {
  if(Buffer.byteLength(JSON.stringify(index))>maxBytes) reject("历史快照过大，请保留原文件",409);
  saveJSON(file,index);
}
function localProfiles(store) {
  return store.list().map(p=>{
    const versions=(p.publications?.length ? p.publications : p.published ? [p.published] : [])
      .map(v=>({number:v.version,at:v.at,id:v.id,petId:editionPetId(p.id,v.version)}));
    return {id:p.id,versions};
  });
}
function autoLink(profiles, row, platform) {
  if(platform!=="academy") return null;
  const candidates=profiles.filter(p=>(!row.family || row.family===p.id) &&
    p.versions.some(v=>v.petId===row.id));
  return candidates.length===1 ? candidates[0].id : null;
}
function daily(history, row, time) {
  const day=time.slice(0,10);
  const prior=history.filter(x=>x.at.slice(0,10)<day);
  const point={at:time,values:row.values};
  if(row.version) point.version=row.version;
  if(row.revision!=null) point.revision=row.revision;
  return [...prior.slice(-89),point];
}
// Compare two complete reads from one scope. A missing counter is not zero.
// A missing work is never assigned a previous value from another timestamp.
function compare(rows, fields, time, from, previous) {
  const counters=Object.fromEntries(fields.map(k=>[k,{matched:0,net:null,increased:0,decreased:0}]));
  const sample={at:time,count:rows.length,from};
  const byId=new Map();
  let matched=0;
  for(const row of rows) {
    const last=previous.get("work:"+row.id);
    if(last) matched++;
    const delta={};
    for(const field of fields) {
      const current=row.values[field], prior=last?.[field];
      if(!Number.isSafeInteger(prior) || prior<0 || !Number.isSafeInteger(current) || current<0) {
        delta[field]=null;
        continue;
      }
      const diff=current-prior, stat=counters[field];
      delta[field]=diff;
      stat.matched++;
      stat.net=(stat.net??0)+diff;
      if(!Number.isSafeInteger(stat.net)) reject("平台计数超出有效范围",422);
      if(diff>0) stat.increased++;
      if(diff<0) stat.decreased++;
    }
    byId.set(row.id,{entered:!last,delta});
  }
  Object.assign(sample,{matched,entered:rows.length-matched,missing:previous.size-matched,counters});
  return {sample,byId};
}
const validTime=at=>typeof at==="string" && at.length===24 && Number.isFinite(Date.parse(at)) &&
  new Date(at).toISOString()===at;
function readingsFor(index) {
  if((index.at!==undefined && !validTime(index.at)) || (!index.at && index.readings?.length) ||
    Object.entries(index.history).some(([id,points])=>!id.startsWith("work:") || !Array.isArray(points) ||
      points.some(p=>!validTime(p?.at)))) reject("采集时间不完整，保留原文件",409);
  const recent=index.readings??[];
  if(!Array.isArray(recent) || recent.length>20 || !Array.isArray(index.intraday??[]) ||
     (index.intraday?.length||0)>19 || recent.some((s,i)=>!Number.isSafeInteger(s?.count) || s.count<0 ||
       !validTime(s.at) || s.at>index.at || (i>0 && recent[i-1].at>=s.at)))
    reject("上次统计不完整，保留原文件",409);
  // rc.2 has a complete last read but no summary. Older summaries alone do
  // not contain per-work values, so can never act as comparison anchors.
  if(index.at && recent.at(-1)?.at!==index.at) {
    const count=Object.values(index.history).filter(points=>points.at(-1)?.at===index.at).length;
    return [...recent,{at:index.at,count,from:null}].slice(-20);
  }
  return recent;
}
function framesFor(index,fields,prior) {
  const frames=new Map(prior.map(s=>[s.at,new Map()]));
  const project=values=>Object.fromEntries(fields.map(k=>
    [k,Number.isSafeInteger(values?.[k]) && values[k]>=0?values[k]:null]));
  for(const point of index.intraday||[]) {
    if(!point?.counts || typeof point.counts!=="object" || Array.isArray(point.counts))
      reject("采样无法核对，保留原文件",409);
    const frame=frames.get(point.at);
    if(!frame || point.at===index.at) continue;
    for(const [id,values] of Object.entries(point.counts))
      if(id.startsWith("work:")) frame.set(id,project(values));
  }
  for(const [id,history] of Object.entries(index.history)) {
    for(const p of history) if(frames.has(p.at)) frames.get(p.at).set(id,project(p.values));
  }
  return frames;
}

// Reopen only the public aggregate. Never accept a file path, identity or
// authenticated run, and never return a list of withdrawn works.
function publicHistory(store,until) {
  const platform="classroom", metrics=metricLabels(platform), fields=Object.keys(metrics);
  const key=sha(JSON.stringify(["pet-insights-v1",platform,catalog.scope]));
  const file=fileFor(store,key,false);
  const index=file && fs.existsSync(file)?readIndex(file,key):null;
  const result={version:1,platform,audience:catalog.audience,source:catalog.source,metrics,
    readings:[],at:null,comparisons:[]};
  if(!index) {
    if(until!==undefined) reject("本机采集记录已改变，请重新打开",409);
    return result;
  }
  if(index.platform!==platform || index.source!==catalog.source || !validTime(index.at))
    reject("公开榜来源无法核对，保留原文件",409);
  const recent=readingsFor(index), frames=framesFor(index,fields,recent);
  const end=until===undefined?index.at:until;
  for(const {at,count} of recent) {
    const frame=frames.get(at);
    if(frame.size!==count) {
      if(at===index.at) reject("最近一次统计不完整，保留原文件",409);
      result.readings.push({at,count,totals:null});
      continue;
    }
    const totals={};
    for(const field of fields) {
      let total=0;
      for(const values of frame.values()) {
        if(values[field]==null) { total=null; break; }
        total+=values[field];
        if(!Number.isSafeInteger(total)) reject("统计数值超出有效范围",422);
      }
      totals[field]=total;
    }
    result.readings.push({at,count,totals});
  }
  if(!result.readings.some(p=>p.at===end && p.totals))
    reject("请选择有完整读数的采集时间",409);
  result.at=end;
  const rows=Array.from(frames.get(end),([id,values])=>({id:id.slice(5),values}));
  for(const p of [...result.readings].reverse()) {
    if(p.at<end && p.totals)
      result.comparisons.push(compare(rows,fields,end,p.at,frames.get(p.at)).sample);
  }
  return result;
}
function observation(index,platform,rows,time) {
  const labels=metricLabels(platform), fields=Object.keys(labels);
  const recent=readingsFor(index);
  const prior=recent.filter(s=>s.at<time && Date.parse(s.at)>=Date.parse(time)-90*86400000).slice(-19);
  const frames=framesFor(index,fields,prior);
  const comparisons=[], traces=rows.map(()=>[]);
  const intraday=[];
  let byId, next=time;
  // Only persist counts that daily() would otherwise replace. Keep at most
  // 19 previous reads. Never return IDs of works no longer in the catalog.
  for(const point of [...prior].reverse()) {
    const frame=frames.get(point.at);
    if(frame.size!==point.count) {
      if(point.at===index.at) reject("上次统计不完整，保留原文件",409);
      continue;
    }
    if(point.at.slice(0,10)===next.slice(0,10))
      intraday.push({at:point.at,counts:Object.fromEntries(frame)});
    next=point.at;
    const result=compare(rows,fields,time,point.at,frame);
    comparisons.push(result.sample);
    byId??=result.byId;
    rows.forEach((row,i)=>traces[i].push({...result.byId.get(row.id),values:frame.get("work:"+row.id)??null}));
  }
  const sample=byId?comparisons[0]:{at:time,count:rows.length,from:null};
  index.readings=[...prior,sample];
  index.intraday=intraday;
  return {labels,sample,byId,comparisons,traces};
}
function materialize(store,platform,data,now) {
  const {scope,rows,...info}=data;
  if(!scope) reject("平台身份不完整，未更新档案",401);
  const key=sha(JSON.stringify(["pet-insights-v1",platform,scope]));
  const profiles=localProfiles(store);
  const time=new Date(now).toISOString();
  const run=randomUUID();
  const result=store.lock(()=>{
    const file=fileFor(store,key), index=readIndex(file,key);
    if(index.at && time<index.at) reject("请核对本机时间，已保留较新的数据",409);
    const {labels,sample,byId,comparisons,traces}=observation(index,platform,rows,time);
    const entries=rows.map((row,i)=>{
      const k="work:"+row.id;
      const points=daily(index.history[k]||[],row,time);
      index.history[k]=points;
      const match=autoLink(profiles,row,platform);
      const manual=Object.hasOwn(index.links,k);
      const localId=manual ? index.links[k] : match;
      return {...row,history:points,trace:traces[i],change:byId?.get(row.id)??null,localId:profiles.some(p=>p.id===localId)?localId:null,
        link:manual ? (localId?"manual":"separate") : (match?"edition":null)};
    });
    // Keep historical observations for withdrawn works for the same 90-day window.
    for(const [k,pts] of Object.entries(index.history)){
      if(Date.parse(pts.at(-1)?.at)<now-90*86400000) delete index.history[k];
    }
    index.platform=platform;
    index.source=data.source;
    index.run=run;
    index.at=time;
    if(data.contributor) index.contribution=daily(index.contribution||[],data.contributor,time);
    writeIndex(file,index);
    return {version:1,platform,run,at:time,rows:entries,metrics:labels,sample,comparisons,
      readings:index.readings,...info};
  });
  return {result,key};
}

class PetInsights {
  constructor(store,drafts,sources,clock=Date.now) {
    this.store=store;
    this.sources=sources || {classroom:new ClassInsights(drafts),
      classPublic:new ClassPublicInsights(drafts), academy:new AcademyInsights()};
    this.clock=clock;
    this.runs=new Map();
    this.tasks=new Map();
  }
  async dispatch(action, body) {
    const platform=body?.platform;
    if(!["academy","classroom"].includes(platform)) reject("请选择数据来源",400);
    const publicCatalog=platform==="classroom" && body.audience==="public";
    if(body.audience!==undefined && !publicCatalog) reject("不支持此数据范围",400);
    if(action==="history") {
      if(!publicCatalog || Object.keys(body).some(k=>!["platform","audience","until"].includes(k)) ||
        (body.until!==undefined && !validTime(body.until))) reject("只能回看本机的 Class 公开榜汇总",400);
      return publicHistory(this.store,body.until);
    }
    if(publicCatalog && !["collect","progress","clear"].includes(action))
      reject("公开榜只提供浏览，不支持账号或归属操作",400);
    const channel=publicCatalog?"classPublic":platform;
    const source=this.sources[channel];
    const task=this.tasks.get(channel);
    const connection=source.connection?.();
    if(action==="progress") {
      const ready=!!source.ready();
      const ticket=this.runs.get(channel);
      const valid=ready && ticket && ticket.connection===connection && ticket.until>this.clock();
      return {version:1,platform,state:task?.state||"idle",
        done:task?.done??0,total:task?.total??null,ready,
        ...(!publicCatalog && {
          connection:!ready?"closed":valid?"verified":connection?.phase||"waiting",
          current:!!valid && ticket.id===body.run
        })};
    }
    if(task?.state==="reading") reject("该平台正在读取，请勿重复操作",409);
    if(action==="link") return this.link(platform,body);
    if(action==="clear") {
      this.runs.delete(channel);
      // The Class window belongs to the original publishing queue.
      if(platform==="academy") await source.disconnect();
      return {cleared:true};
    }
    if(!["open","collect","feedback"].includes(action)) reject("未知数据操作",404);
    // Feedback belongs to the current verified view. Reading it must not
    // re-collect the catalog, rotate the run or extend the account lifetime.
    const ticket=this.runs.get(channel);
    if(action==="feedback") {
      if(platform!=="academy") reject("此来源不提供学院反馈",400);
      if(!ticket || ticket.id!==body.run || ticket.connection!==connection ||
          ticket.until<=this.clock() || !source.ready()) reject("请先重新读取学院目录",409);
      if(!ticket.feedbackScope) reject("仅学院管理员可读取反馈摘要",403);
      if(ticket.feedbackTime!=null && this.clock()-ticket.feedbackTime<5000)
        reject("刚刚读取过反馈，请稍后再试",429);
      ticket.feedbackTime=this.clock();
    }
    const withFeedback=platform==="academy" && body.withFeedback===true;
    // Reuse only the sanitized public view. Never cache a signed-in session here.
    if(publicCatalog && task?.snapshot && this.clock()-task.started<60000)
      return task.snapshot;
    if(action==="collect" && task?.started!=null && this.clock()-task.started<5000 &&
       !(withFeedback && task.canReadFeedback))
      reject("刚刚读取过该平台，请稍后再试",429);
    const current={state:"reading",started:action==="collect"?this.clock():task?.started};
    this.tasks.set(channel,current);
    try {
      if(action==="feedback") {
        const feedback=await source.feedback(ticket.feedbackScope);
        if(!source.ready() || source.connection?.()!==connection || ticket.until<=this.clock() ||
          this.runs.get(channel)!==ticket) reject("学院登录已失效，请重新读取",401);
        return {version:1,platform,run:ticket.id,at:new Date(this.clock()).toISOString(),feedback};
      }
      if(action==="open") {
        const result=await source.open();
        current.state="opened";
        return result;
      }
      this.runs.delete(channel);
      if(!source.ready()) {
        current.started=null; // Nothing left the machine. Login should allow an immediate first read.
        reject("请先打开对应平台的登录窗口",401);
      }
      const data=await source.collect((done,total)=>Object.assign(current,{done,total}),
        withFeedback);
      if(!source.ready() || source.connection?.()!==connection)
        reject("登录窗口或账号已变更，请重新读取",401);
      const now=this.clock();
      const {result,key}=materialize(this.store,platform,data,now);
      if(publicCatalog) {
        current.snapshot=result;
        return result;
      }
      if(connection) connection.phase="detected";
      this.runs.set(channel,{id:result.run,key,connection,until:now+lifetime,
        auto:new Map(result.rows.filter(r=>r.link==="edition").map(r=>[r.id,r.localId])),
        visible:new Set(result.rows.filter(r=>platform==="classroom"?
          r.visibility==="published"&&r.live===true:r.visibility==="catalog").map(r=>r.id)),
        feedbackScope:platform==="academy" && data.admin===true ? data.scope : null,
        works:new Set(result.rows.map(row=>row.id))});
      current.canReadFeedback=data.admin===true && !withFeedback;
      return result;
    } catch(err) {
      current.state="failed";
      if(err.loginPage) reject(err.message,err.status);
      if(action==="feedback" && [401,403].includes(err.status)) this.runs.delete(channel);
      if(err.status===401 && !publicCatalog) {
        if(connection && connection===source.connection?.() && connection.phase==="detected")
          connection.phase="expired";
        current.started=null;
      }
      if(err.insight) throw err;
      const status=[401,403,409,423,429].includes(err.status)?err.status:502;
      const reason=({401:"请在官方窗口登录或重新登录，再读取数据",
        403:publicCatalog?"公开目录访问受限，请稍后再试":platform==="classroom"?
          "Class 拒绝读取，请核实账号的创作权限和平台访问限制":"学院拒绝读取，请核实账号权限和平台访问限制",
        409:"数据已变化，请重新核对",423:"工作区正在保存，请稍后再试",429:"平台限流，请稍后再试"})[status];
      reject(reason || (action==="open"?"登录窗口未打开，请检查 Edge 和网络":"读取未完成，未覆盖上次快照，请检查平台连接"),status);
    } finally {
      if(current.state==="reading") current.state="complete";
    }
  }
  // No fresh collection, account totals, raw feedback or client-supplied metric values.
  agentChoices(p) {
    const platform=p.target||"academy", ticket=this.runs.get(platform),source=this.sources[platform];
    if(!ticket||ticket.until<=this.clock()||!source?.ready()||ticket.connection!==source.connection?.()||
        this.tasks.get(platform)?.state!=="complete")return [];
    const file=fileFor(this.store,ticket.key,false);
    if(!file)return [];
    const index=readIndex(file,ticket.key);
    if(index.run!==ticket.id||index.platform!==platform)return [];
    const labels=metricLabels(platform), result=[];
    for(const workId of ticket.visible) {
      const k="work:"+workId;
      const localId=Object.hasOwn(index.links,k)?index.links[k]:ticket.auto.get(workId);
      if(localId!==p.id)continue;
      const point=index.history[k]?.at(-1);
      if(!point||point.at!==index.at)continue;
      const counts={};
      for(const field of Object.keys(labels)){
        const value=point.values?.[field];
        if(Number.isSafeInteger(value)&&value>=0)counts[field]=value;
      }
      if(!Object.keys(counts).length)continue;
      const snapshot={platform,workId,at:point.at,counts};
      result.push({snapshot,labels,seal:sha(JSON.stringify([p.id,ticket.id,snapshot]))});
    }
    return result;
  }
  link(platform,{run,workId,projectId}) {
    const ticket=this.runs.get(platform);
    if(!ticket || ticket.id!==run || !ticket.works.has(workId) ||
       ticket.until<=this.clock() || !this.sources[platform].ready() ||
       ticket.connection!==this.sources[platform].connection?.())
      reject("本次读取已失效，请先更新该平台",409);
    return this.store.lock(()=>{
      if(projectId!==null && (!idOK(projectId) || !localProfiles(this.store).some(p=>p.id===projectId)))
        reject("未找到对应本机作品",404);
      const file=fileFor(this.store,ticket.key), index=readIndex(file,ticket.key);
      if(index.run!==run) reject("另一窗口已更新数据，请重新读取",409);
      index.links["work:"+workId]=projectId;
      writeIndex(file,index);
      return {version:1,platform,workId,localId:projectId,link:projectId?"manual":"separate"};
    });
  }
}
module.exports={PetInsights,localProfiles};
