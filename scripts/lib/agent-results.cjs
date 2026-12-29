"use strict";
const {randomUUID}=require("node:crypto");
const {fail}=require("./store.cjs");
const {sha}=require("./class-source.cjs");
const {checkEdition}=require("./academy-check.cjs");
const labels=new Set(["draft","ready","uploading","pending","rejected","approved","preview","published","withdrawn","unconfirmed"]);
const check=(ok,msg,status=409)=>{if(!ok)fail(msg,status);};
function current(p,j){
  const a=j?.agent;
  return p.status==="published" && p.published && a?.state==="delivered" &&
    a.assetId===j.assetId && p.published.assetIds.includes(a.assetId) &&
    p.assets.some(v=>v.id===a.assetId && v.agent?.grant===a.id && v.agent.workerId===a.workerId &&
      v.kind===j.kind && v.slot===j.slot && v.review?.state==="approved");
}
function sharedResult(p,j,paused,epoch){
  const r=j.agent?.receipt;
  if(!r||paused||epoch!==r.epoch||r.publication!==p.published?.id||!current(p,j)||
    !(Date.parse(r.until)>Date.now())||!labels.has(r.state))return;
  // Only this projection is delivered to paired clients, never work IDs or grant data.
  return {platform:p.target||"academy",localVersion:p.published.version,state:r.state,checkedAt:r.checkedAt,until:r.until};
}
function edition(p,b) {
  check(Number.isSafeInteger(b.revision)&&b.revision===p.revision&&p.id===b.projectId&&
    p.status==="published"&&p.published?.id===b.publication&&p.published.id,
    "请先核对本机入库版本，作品有变化时请刷新。");
  check(p.jobs.some(j=>current(p,j)),"本机当前版没有已审核的协作交付");
}
function classDigest(store,p){
  const approved=store.publishedAssets(p);
  const slots=["base","academy"].flatMap(k=>Array.from({length:10},(_,i)=>k+"-"+(i+1)));
  const rows=slots.map(slot=>{
    const a=approved.find(v=>v.slot===slot&&v.kind==="image"&&v.review?.state==="approved");
    check(a&&/^[0-9a-f]{64}$/.test(a.sha256),"请先核对本机 20 张已审图片");
    return [slot,a.sha256];
  });
  check(approved.length===20,"本机入库版本缺少 Class 素材");
  return {slots,digest:sha(JSON.stringify(rows))};
}
// Project-scoped, owner-only view. Derive history from existing records so a
// retry, a review reversal or another local release never awards extra credit.
function contributions(p){
  const assets=new Map(p.assets.map(a=>[a.id,a])), history=new Map(), rows=[];
  const used=new Set(), receipts=new Set(), authors=new Map(), occupied=new Set();
  for(const edition of [...(p.publications||[]),p.published]){
    if(!Number.isSafeInteger(edition?.version)||!Array.isArray(edition.assetIds))continue;
    for(const id of edition.assetIds){
      const versions=history.get(id)||new Set();
      versions.add(edition.version);history.set(id,versions);
    }
  }
  const version=p.status==="published"&&Number.isSafeInteger(p.published?.version)?p.published.version:null;
  let unmatched=0;
  for(const j of p.jobs){
    const a=j.agent;
    if(a?.state!=="delivered")continue;
    const f=assets.get(a.assetId);
    if(!a.workerId||!a.id||!f||f.agent?.grant!==a.id||f.agent.workerId!==a.workerId||
       f.slot!==j.slot||f.kind!==j.kind||used.has(f.id)||receipts.has(a.id)){
      unmatched++;continue;
    }
    used.add(f.id);receipts.add(a.id);
    const adopted=!!version&&current(p,j)&&!occupied.has(j.slot);
    if(adopted)occupied.add(j.slot);
    const review=f.review?.state;
    const latest=p.assets.findLast(v=>v.kind===j.kind&&v.slot===j.slot);
    const job=j.supersededBy?p.jobs.find(v=>v.id===j.supersededBy):null;
    const skill=f.kind==="video"?(j.slot==="evolution"?"进化":"互动"):
      p.target==="classroom"?(j.slot.startsWith("base-")?"基础成长":"主题套装"):"成长形态";
    const row={workerId:a.workerId,jobId:j.id,assetId:f.id,kind:j.kind,slot:j.slot,label:j.label,
      skill,review,adopted,versions:[...(history.get(f.id)||[])],attempt:j.iteration||1,
      deliveredAt:a.deliveredAt,reviewedAt:f.review?.at||null,
      canRetry:review==="rejected"&&latest?.id===f.id&&j.assetId===f.id&&j.status==="completed"&&!j.supersededBy,
      rework:job?.id||null};
    const author=authors.get(a.workerId)||{id:a.workerId,name:a.name,skills:[],delivered:0,approved:0,adopted:0};
    if(!author.skills.includes(skill))author.skills.push(skill);
    author.delivered++;
    if(review==="approved")author.approved++;
    if(adopted)author.adopted++;
    authors.set(a.workerId,author);
    rows.push(row);
  }
  const selected=rows.filter(r=>r.adopted);
  const images=selected.filter(r=>r.kind==="image").length,videos=selected.length-images;
  const parts=[images&&images+" 张图片",videos&&videos+" 段视频"].filter(Boolean);
  const draft=selected.length&&!unmatched?
    "《"+p.name+"》制作动态 · AI 协作\n第 "+version+" 版已在本机入库。"+
    "本版采用了 "+parts.join("和 ")+"，均已由作者在本机审核。":null;
  return {rule:"local-delivery-v1",revision:p.revision,version,unmatched,draft,authors:[...authors.values()],
    rows:rows.sort((a,b)=>String(b.deliveredAt).localeCompare(String(a.deliveredAt)))};
}
class AgentResults{
  constructor(agents,drafts,academy){
    this.agents=agents;this.store=agents.store;this.drafts=drafts;this.academy=academy;
    this.previews=new Map();this.busy=false;
  }
  async dispatch(action,b){
    if(action==="activity")return this.activity(b);
    if(action==="unshare"||action==="share")return this.share(action,b);
    check(["prepare","result","contributions"].includes(action),"未知操作",400);
    check(typeof b.projectId==="string","请选择本机作品",400);
    const p=this.store.read(b.projectId);
    if(action==="contributions"){
      check(Number.isSafeInteger(b.revision)&&p.revision===b.revision,"协作记录已更新，请刷新后查看");
      return contributions(p);
    }
    edition(p,b);
    const platform=p.target||"academy",classroom=platform==="classroom";
    if(action==="prepare"){
      // Actual decoding is performed by the existing 20-image preview.
      if(classroom)return {platform,source:this.drafts.source.nativeProject(p),digest:classDigest(this.store,p).digest};
      return {platform};
    }
    check(!this.busy,"正在核对另一份回执，请稍后再试",423);
    this.busy=true;
    try{
      const roster=this.agents.roster();
      for(const [id,v] of this.previews)if(v.expires<=Date.now())this.previews.delete(id);
      this.previews.delete(p.id);
      let proof;
      if(classroom){
        const source=this.drafts.source.nativeProject(p),{slots,digest}=classDigest(this.store,p);
        const pack=await this.drafts.source.validate(source);
        check(pack.digest===digest,"已审图片与当前版本不匹配");
        proof=await this.drafts.editionProgress(digest,slots);
      }else{
        check(platform==="academy","未知平台",400);
        const report=await checkEdition(this.store,p.id,p.revision);
        check(report.ready,"学院完整投稿需五张形态图与四段视频。请补齐后再核对。");
        proof=await this.academy.editionProgress(b.session,b.workId,report.rows);
      }
      edition(this.store.read(p.id),b);
      check(proof&&labels.has(proof.state)&&Number.isSafeInteger(proof.revision)&&proof.revision>=0,
        "平台状态待核实，请稍后重试。");
      const checkedAt=new Date().toISOString(),ticket=randomUUID();
      const contributors=p.jobs.filter(j=>current(p,j)).map(j=>j.agent.id);
      if(this.previews.size>=32)this.previews.delete(this.previews.keys().next().value);
      const credit=!classroom&&proof.state==="published"&&proof.activity?.available?contributions(p):null;
      const adopted=credit?.draft?credit.rows.filter(r=>r.adopted).map(r=>r.slot):[];
      const activity=adopted.length?{...proof.activity,adopted}:null;
      this.previews.set(p.id,{ticket,checkedAt,state:proof.state,expires:Date.now()+300000,
        ...(activity?{proof,session:b.session,adopted}:{}),
        revision:p.revision,publication:p.published.id,epoch:roster.epoch,paused:roster.paused});
      return {platform,version:p.published.version,checkedAt,ticket,contributors,
        state:proof.state,workId:proof.workId,revision:proof.revision,total:classroom?20:9,
        ...(activity?{activity}:{})};
    }finally{this.busy=false;}
  }
  async activity(b){
    check(typeof b.projectId==="string","请选择本机作品",400);
    check(!this.busy,"正在处理回执，请稍后再试",423);
    const p=this.store.read(b.projectId),v=this.previews.get(p.id),roster=this.agents.roster();
    edition(p,b);
    check(b.confirm===true && ["submit","withdraw"].includes(b.intent) && v?.proof &&
      v.ticket===b.ticket && v.revision===p.revision && v.publication===b.publication && v.expires>Date.now(),
      "请在核对本人上架原作后单独确认这条动态。",403);
    if(b.intent==="submit")check(!v.paused&&!roster.paused&&v.epoch===roster.epoch,
      "协作已暂停或授权已变化，请重新核对。",403);
    // A confirmation can only be used once, including after an uncertain response.
    this.previews.delete(p.id);
    this.busy=true;
    try{
      return await this.academy.activity(v.session,v.proof,b.intent,v.adopted);
    }catch(e){
      const code=/HTTP (401|403|404|409|429)\b/.exec(e.message)?.[1];
      fail(({401:"连接已过期，请重新核对本人投稿。",403:"当前账号或该版动态不可操作。",404:"当前作品或动态暂不可用。",
        409:"原作或动态状态已变化，请重新核对。",429:"送审较频繁或队列已满，请稍后核对已有动态。"})[code]||
        "动态结果待确认，请重新核对本人投稿，不要重复送审。",Number(code)||502);
    }finally{this.busy=false;}
  }
  share(action,b){
    const issuing=action==="share", grants=b.grants;
    check(Array.isArray(grants)&&grants.length>0&&grants.length<=20&&grants.every(v=>typeof v==="string")&&
      new Set(grants).size===grants.length&&Number.isSafeInteger(b.revision),"请选择交回本版素材的助手",400);
    const p=this.store.change(b.projectId,b.revision,p=>{
      const jobs=grants.map(id=>p.jobs.find(j=>j.agent?.id===id));
      check(jobs.every(j=>j?.agent?.state==="delivered"),"找不到原协作交付");
      if(issuing){
        edition(p,b);
        const preview=this.previews.get(p.id), roster=this.agents.roster();
        check(preview&&preview.ticket===b.ticket&&preview.publication===b.publication&&
          preview.revision===p.revision&&preview.expires>Date.now(),"回执预览已失效，请重新核对。");
        check(!roster.paused&&!preview.paused&&roster.epoch===preview.epoch&&b.confirm===true&&
          jobs.every(j=>current(p,j)&&roster.profiles.some(w=>w.id===j.agent.workerId&&w.kind===j.kind)),
          "请核对原交付者与协作开关",403);
        const until=new Date(Date.now()+3600000).toISOString();
        for(const {agent} of jobs)agent.receipt={epoch:roster.epoch,publication:p.published.id,
          checkedAt:preview.checkedAt,state:preview.state,until};
      }else{
        if(!jobs.some(j=>j.agent.receipt))return null;
        for(const {agent} of jobs)delete agent.receipt;
      }
      return {type:issuing?"agent-result-shared":"agent-result-revoked",grants};
    });
    this.previews.delete(p.id);
    return {revision:p.revision,shared:issuing};
  }
}
module.exports={AgentResults,sharedResult};
