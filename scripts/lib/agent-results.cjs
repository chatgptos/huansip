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
class AgentResults{
  constructor(agents,drafts,academy){
    this.agents=agents;this.store=agents.store;this.drafts=drafts;this.academy=academy;
    this.previews=new Map();this.busy=false;
  }
  async dispatch(action,b){
    if(action==="unshare"||action==="share")return this.share(action,b);
    check(action==="prepare"||action==="result","未知操作",400);
    check(typeof b.projectId==="string","请选择本机作品",400);
    const p=this.store.read(b.projectId);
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
      this.previews.set(p.id,{ticket,checkedAt,state:proof.state,expires:Date.now()+300000,
        revision:p.revision,publication:p.published.id,epoch:roster.epoch,paused:roster.paused});
      return {platform,version:p.published.version,checkedAt,ticket,contributors,
        state:proof.state,workId:proof.workId,revision:proof.revision,total:classroom?20:9};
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
