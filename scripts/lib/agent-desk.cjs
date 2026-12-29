"use strict";
// A grant is a reservation on an existing Studio job. The project file owns
// the job, revision, receipts and review. Workers holds pairing and the stop switch.
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const {fail} = require("./store.cjs");
const {sha} = require("./media.cjs");
const authorized = Symbol("scoped-agent");
const now = () => new Date().toISOString();
const validBatch = value=>typeof value==="string"&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(value);
const pendingFor=(p,a)=>p.jobs.filter(j=>held(j)&&j.agent.workerId===a.workerId&&j.agent.batch===a.batch);
const front=jobs=>jobs.find(j=>j.agent.state==="active")||jobs[0];
const assert = (ok,msg,status=409) => { if (!ok) fail(msg,status); };
const digest = value => crypto.createHash("sha256").update(value).digest("hex");
const held = (j) => ["offered","active"].includes(j?.agent?.state);
const expired = a => !(Date.parse(a.expiresAt)>Date.now());
const fingerprint = (p,j) => digest(JSON.stringify([
  p.target, p.id, j.id, j.kind, j.slot, j.prompt, p.quality,
  j.dependsOn.map(dep=>{
    const [kind,slot]=dep.split(".");
    const asset=p.assets.findLast(a=>a.kind===kind && a.slot===slot);
    return [asset?.id,asset?.sha256,asset?.review?.state];
  })
]));
function profileFile(file,home) {
  assert(typeof file==="string" && path.isAbsolute(file) && file.endsWith(".agent.json"),
    "请指定本机私有配置文件的绝对路径，文件名以 .agent.json 结尾",400);
  const target=path.join(fs.realpathSync(path.dirname(file)),path.basename(file));
  for(const root of [home,path.resolve(__dirname,"../..")]){
    const rel=path.relative(fs.realpathSync(root),target);
    assert(path.isAbsolute(rel)||rel.startsWith(".."+path.sep),"请把 Agent 私有配置放在软件和作品库以外",403);
  }
  return target;
}
function profileId(file,home,create) {
  const target=profileFile(file,home);
  if(create&&!fs.existsSync(target))
    fs.writeFileSync(target,JSON.stringify({schema:1,key:crypto.randomBytes(32).toString("hex")}),{flag:"wx",mode:0o600});
  assert(fs.existsSync(target),"请先配对本机 Agent",403);
  const stat=fs.lstatSync(target);
  assert(stat.isFile()&&stat.size<512,"配置文件不可用",403);
  const cfg=JSON.parse(fs.readFileSync(target,"utf8"));
  assert(cfg.schema===1 && /^[0-9a-f]{64}$/.test(cfg.key),"配置文件不可用",403);
  return digest(cfg.key);
}
const describe = w => ({id:w.id,name:w.name,kind:w.kind,pairedAt:w.pairedAt});
function summary(p,j) {
  const a=j.agent, asset=p.assets.find(x=>x.id===a.assetId);
  return {projectId:p.id,target:p.target||"academy",name:p.name,jobId:j.id,kind:j.kind,slot:j.slot,label:j.label,
    grant:a.id,expiresAt:a.expiresAt,state:held(j)&&expired(a)?"expired":a.state,
    ...(a.batch?{batch:a.batch,batchSize:a.batchSize}:{}),
    ...(asset?{assetId:asset.id,sha256:asset.sha256,review:asset.review?.state || "pending"}:{})};
}
class AgentDesk {
  constructor(workers){this.workers=workers;this.store=workers.store;}
  roster(){
    const d=this.workers.read();
    return {version:1,batches:true,contributions:true,paused:!!d.agentsPaused,epoch:d.agentEpoch||0,profiles:(d.agents||[]).map(describe)};
  }
  pair(file,name,kind){
    assert(typeof name==="string" && /^[\p{L}\p{N} _.-]{1,32}$/u.test(name)&&name.trim()===name&&name,
      "请填写 1 至 32 字的 Agent 显示名",400);
    assert(["image","video"].includes(kind),"请选择图片或视频能力",400);
    return this.store.lock(()=>{
      const d=this.workers.read();
      d.agents ||= [];
      assert(!d.agentsPaused,"作者已暂停 Agent 协作",403);
      const id=profileId(file,this.store.home,true);
      const existing=d.agents.find(w=>w.fingerprint===id);
      if(existing){
        assert(existing.name===name && existing.kind===kind,"此配置已绑定其他名称或能力，请用原配置");
        return describe(existing);
      }
      assert(d.agents.length<32,"本机协作位已满");
      const w={id:crypto.randomUUID(),fingerprint:id,name,kind,pairedAt:now()};
      d.agents.push(w);
      this.workers.save(d);
      return describe(w);
    });
  }
  agent(file){
    const fingerprint=profileId(file,this.store.home,false);
    const d=this.workers.read();
    const w=d.agents?.find(x=>x.fingerprint===fingerprint);
    assert(w,"此 Agent 未在当前工作区配对",403);
    return {w,paused:!!d.agentsPaused,epoch:d.agentEpoch||0};
  }
  inbox(file){
    const {w,paused,epoch}=this.agent(file);
    const items=[];
    for(const p of this.store.list())for(const j of p.jobs){
      if(j.agent?.workerId!==w.id)continue;
      const row=summary(p,j);
      const shared=require("./agent-results.cjs").sharedResult(p,j,paused,epoch);
      if(shared)row.platformResult=shared;
      if(held(j)&&j.agent.epoch!==epoch)row.state="stopped";
      items.push(row);
    }
    return {agent:describe(w),paused,items,local:{delivered:items.filter(x=>x.assetId).length,
      approved:items.filter(x=>x.review==="approved").length}};
  }
  // Only called by the same-origin owner controls. No worker endpoint issues grants.
  owner(action,b,insights){
    if(action==="pause"||action==="resume"){
      return this.store.lock(()=>{
        const d=this.workers.read();
        if(action==="pause"&&!d.agentsPaused)d.agentEpoch=(d.agentEpoch||0)+1;
        d.agentsPaused=action==="pause";
        this.workers.save(d);
        return this.roster();
      });
    }
    const multiple=action==="assign-batch";
    const assigning=action==="assign"||multiple;
    const dropping=action==="revoke-batch";
    assert(assigning||dropping||action==="revoke","未知协作操作",404);
    if(assigning)assert(Number.isSafeInteger(b.revision)&&b.confirm===true&&[15,60,240].includes(b.minutes),
      "请核对任务与授权时限",400);
    if(dropping)assert(b.confirm===true&&validBatch(b.batch),"请选择原批次并确认收回",400);
    const rows=multiple?b.tasks:[b];
    if(multiple)assert(Array.isArray(rows)&&rows.length>=2&&rows.length<=20&&
      rows.every(x=>x&&typeof x.workerId==="string"&&typeof x.jobId==="string"&&Object.keys(x).length===2)&&
      new Set(rows.map(x=>x.jobId)).size===rows.length&&b.reference===undefined,"请选择本作的 2 至 20 个不同任务",400);
    const batch=multiple?crypto.randomUUID():null;
    // The existing Studio change lock saves the whole selection once, or nothing.
    const p=this.store.change(b.projectId,assigning?b.revision:undefined,p=>{
      if(!assigning){
        const jobs=p.jobs.filter(j=>held(j)&&(dropping?j.agent.batch===b.batch:j.id===b.jobId&&j.agent.id===b.grant));
        assert(jobs.length,"该授权已结束或已变更，请刷新");
        const tasks=jobs.map(j=>{
          const {id,workerId,name}=j.agent;
          delete j.agent;
          j.status="queued";j.worker=null;
          return {jobId:j.id,grant:id,workerId,worker:name};
        });
        return dropping?{type:"agent-batch-revoked",batch:b.batch,tasks}:{type:"agent-revoked",...tasks[0]};
      }
      const d=this.workers.read(),assignedAt=now(),expiresAt=new Date(Date.now()+b.minutes*60000).toISOString();
      assert(!d.agentsPaused,"请先恢复协作",403);
      let feedback;
      if(b.reference!==undefined){
        assert(typeof b.reference==="string"&&b.reference.length===64,"请核对参考读数",400);
        feedback=insights?.agentChoices(p).find(row=>row.seal===b.reference)?.snapshot;
        assert(feedback,"该参考已失效。请回数据中心更新或取消附带。");
      }
      const slots=new Set();
      const tasks=rows.map(row=>{
        const j=p.jobs.find(j=>j.id===row.jobId), w=d.agents?.find(x=>x.id===row.workerId);
        assert(j,"请重新选择原任务",404);
        assert(w && w.kind===j.kind,"请选择具有对应能力的本机 Agent",403);
        assert(!slots.has(j.slot)&&!j.supersededBy && !j.agent && !j.generation?.id && !j.lease && j.status==="queued" &&
          this.store.ready(p,j),"该任务尚未就绪或已被领取");
        slots.add(j.slot);
        const existing=this.store.current(p,j.kind,j.slot);
        assert(!existing||existing.review?.state==="rejected","已有产物，请通过审核和返工流程处理");
        j.status="assigned";j.worker=w.name;
        j.agent={id:crypto.randomUUID(),workerId:w.id,name:w.name,kind:w.kind,
          ...(batch?{batch,batchSize:rows.filter(x=>x.workerId===w.id).length}:{}),
          ...(feedback?{feedback}:{}),state:"offered",scope:fingerprint(p,j),epoch:d.agentEpoch||0,assignedAt,expiresAt};
        return {jobId:j.id,grant:j.agent.id,workerId:w.id,worker:w.name,expiresAt};
      });
      return multiple?{type:"agent-batch-assigned",batch,tasks}:{type:"agent-assigned",...tasks[0]};
    });
    if(multiple||dropping)return {revision:p.revision,batch:batch||b.batch};
    return {revision:p.revision,agent:p.jobs.find(j=>j.id===b.jobId).agent||null};
  }
  bound(p,file,grant,replay=false){
    const {w,paused,epoch}=this.agent(file);
    const j=p.jobs.find(j=>j.agent && j.agent.id===grant);
    assert(j&&j.agent.workerId===w.id&&j.kind===w.kind,"本任务未授权给这个 Agent 或已撤销",403);
    if(replay && j.agent.state==="delivered")return j;
    assert(!paused&&held(j)&&j.agent.epoch===epoch&&!expired(j.agent),"授权已结束，请由作者重新分配",403);
    assert(this.store.ready(p,j)&&fingerprint(p,j)===j.agent.scope,"参考素材或规范已变更，请重新授权");
    return j;
  }
  next(file,id,batch){
    assert(validBatch(batch),"请核对批次号",400);
    return this.store.lock(()=>{
      const {w,paused,epoch}=this.agent(file), p=this.store.read(id);
      const assigned=p.jobs.filter(j=>j.agent?.workerId===w.id&&j.agent.batch===batch);
      assert(assigned.length,"此批次未分配给本工作位或已收回",403);
      const a=assigned[0].agent;
      assert(!paused&&a.epoch===epoch&&!expired(a),"授权已终止，请查看本机任务记录",403);
      const job=front(pendingFor(p,a));
      if(!job)return {projectId:id,batch,state:assigned.length===a.batchSize?"done":"stopped",
        delivered:assigned.filter(j=>j.agent.state==="delivered").length};
      return this.take(p,file,job.agent.id);
    });
  }
  work(file,id,grant){
    return this.store.lock(()=>this.take(this.store.read(id),file,grant));
  }
  take(p,file,grant){
      const j=this.bound(p,file,grant);
      if(j.agent.batch)assert(j===front(pendingFor(p,j.agent)),"请先交回批次中的当前任务，或使用按批领取");
      const references=j.dependsOn.map(dep=>{
        const [kind,slot]=dep.split(".");
        const asset=this.store.current(p,kind,slot), localFile=this.store.assetFile(p,asset);
        assert(sha(fs.readFileSync(localFile))===asset.sha256,"参考素材校验未通过");
        return {kind,slot,localFile,sha256:asset.sha256};
      });
      const resume=j.agent.state==="active";
      if(!resume){
        j.agent.state="active";j.agent.claimedAt=now();
        this.store.save(p,{type:"agent-claimed",grant,jobId:j.id,worker:j.worker,workerId:j.agent.workerId});
      }
      return {...summary(p,j),resume,prompt:j.prompt,references,...(j.agent.feedback?{feedback:j.agent.feedback}:{}),
        limits:{files:1,paidCredits:0,review:false,remoteSubmission:false}};
  }
  deliver(file,id,grant,artifact){
    const j=this.bound(this.store.read(id),file,grant,true);
    assert(["active","delivered"].includes(j.agent.state),"请先领取这项制作任务");
    assert(artifact&&fs.lstatSync(artifact).isFile(),"请选择真实的本机产物",400);
    const max=j.kind==="video"?32*1024*1024:8*1024*1024;
    assert(fs.statSync(artifact).size<=max,"本机产物超出大小限制",413);
    const p=this.store.attach(id,{jobId:j.id,kind:j.kind,slot:j.slot,source:"agent-local",
      [authorized]:(p,job)=>assert(this.bound(p,file,grant,true)===job,"授权对象不一致",403)},artifact);
    return summary(p,p.jobs.find(x=>x.id===j.id));
  }
}
module.exports={AgentDesk,authorized,held};
