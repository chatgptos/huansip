"use strict";
// Workbench UI adapter for the same Windows owner/owner-review implementation.
// The browser cannot supply an origin, an export path, a credential file or an upload token.
const fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto");
const {official}=require("../academy-agent.cjs");
const {fail,idOK}=require("./store.cjs");
const {checkEdition}=require("./academy-check.cjs");
const owner=require("./academy-owner.cjs");
const hash=bytes=>crypto.createHash("sha256").update(bytes).digest("hex");
const verify=(condition,message,status=409)=>{if(!condition)fail(message,status);};
const idValid=v=>typeof v==="string"&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(v);
const policyId=({legal,agreement})=>hash(JSON.stringify([official,legal.termsVersion,legal.privacyVersion,agreement.sha256]));
const canonical=v=>String(v||"").normalize("NFKC").replace(/\s+/gu,"").toLowerCase();
function validSource(value){
  return typeof value==="string" && value.trim().length>=3 && value.length<=540 &&
    !/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]|hsxy_pa_|Bearer |password=|api[_-]?key=/i.test(value);
}
function checkpoint(file,digest){
  for(const f of [file,file+".dpapi"])if(fs.existsSync(f))
    verify(fs.lstatSync(f).isFile(),"原回执或授权文件异常，请保留原件核查");
  if(!fs.existsSync(file))return {state:"new",count:0,reviewable:false};
  const r=JSON.parse(fs.readFileSync(file,"utf8"));
  verify(r.origin===official&&r.manifestSha256===digest&&(!r.projectId||idValid(r.projectId)),
    "原断点与本机版本不一致，请保留原回执。");
  const checked=r.ownerVerified;
  const complete=!!r.projectId&&checked?.id===r.projectId&&checked.revision===r.revision&&
    Number.isSafeInteger(r.revision)&&r.confirmed?.length===9&&checked.state===r.lastState;
  const state=complete&&["draft","pending","approved","rejected"].includes(checked.state)?checked.state:"interrupted";
  const count=Math.min(9,Object.keys(r.transfer?.confirmed||{}).length);
  return {state,workId:r.projectId||null,count:complete?9:count,
    reviewable:complete&&state==="draft",revision:r.revision,checkedAt:complete?checked.checkedAt:null};
}
class AcademySubmission{
  constructor(store){
    this.store=store; this.previews=new Map(); this.active=null;
    this.dir=path.join(store.home,"academy-submissions");
  }
  current(b){
    verify(idOK(b.projectId)&&typeof b.projectId==="string"&&idValid(b.publication)&&
      Number.isSafeInteger(b.revision)&&typeof b.digest==="string"&&/^[a-f0-9]{64}$/.test(b.digest),"请重新核对入库版本",400);
    const p=this.store.read(b.projectId);
    verify(p.id===b.projectId&&p.status==="published"&&(!p.target||p.target==="academy")&&
      p.revision===b.revision&&p.published?.id===b.publication&&p.published.assetIds.length===9,
      "作品已变化，请先在本机重新核对五形态和四动作");
    const key=hash(JSON.stringify([p.id,p.published.id]));
    if(fs.existsSync(this.dir))verify(fs.lstatSync(this.dir).isDirectory()&&
      fs.realpathSync(this.dir)===path.join(fs.realpathSync(this.store.home),"academy-submissions"),"请使用本机原工作区");
    return {p,key,receipt:path.join(this.dir,key+".json")};
  }
  async dispatch(action,b){
    if(action==="progress"){
      const {key,receipt}=this.current(b);
      return {...checkpoint(receipt,b.digest),busy:this.active===key};
    }
    verify(!this.active,"正在处理另一项学院投稿，请等当前操作结束。",423);
    if(action==="prepare")return this.prepare(b);
    verify(["save","review"].includes(action),"无效投稿操作",400);
    const {key,receipt}=this.current(b), plan=this.previews.get(key);
    const review=action==="review";
    verify(plan&&b.ticket===plan.ticket&&plan.until>Date.now()&&plan.action===action&&
      plan.digest===b.digest&&plan.revision===b.revision,"本次确认已失效，请核对原稿再操作。");
    verify(b.accepted===true&&b.confirmed===true&&typeof b.username==="string"&&b.username.trim()&&
      typeof b.password==="string"&&b.password&&b.password.length<=1024,"请填写本人账号并确认本次操作",400);
    verify(!review||b.workId===plan.status.workId,"送审必须核对原草稿号");
    const source=plan.source||(typeof b.source==="string"?b.source.trim():"");
    verify(validSource(source),"请输入真实素材来源和权属说明，勿填写密钥、密码或换行。",400);
    this.active=key;
    this.previews.delete(key);
    try{
      fs.mkdirSync(this.dir,{recursive:true,mode:0o700});
      return await owner.withReceiptLock({receipt},async()=>{
        const {p}=this.current(b);
        const snapshot=checkpoint(receipt,b.digest);
        verify(JSON.stringify(snapshot)===JSON.stringify(plan.status),"断点已更新，请重新核对原号。");
        const manifestBytes=this.store.publicationRecord(p,this.store.publishedAssets(p)).bytes;
        verify(hash(manifestBytes)===b.digest,"版本摘要已变化，已停止");
        const bundle={root:path.dirname(this.store.file(p.id)),manifestBytes};
        let logoutUnknown=false;
        const proof=await owner.connect({bundle,receipt,source,review,
          log:line=>{if(line.includes("退出"))logoutUnknown=true;},
          confirm:async request=>{
            this.current(b);
            verify(policyId(request)===plan.policy&&request.digest===b.digest,"条款或作品已更新，请重新阅读。");
            return true;
          },
          credentials:async()=>({username:b.username.trim(),password:b.password}),
          beforeCreate:async({list,catalog})=>{
            verify(list.projects.length<20,"本人作品名额已满，请先核对原作品。");
            const same=row=>canonical(row.name)===canonical(p.name);
            verify(!list.projects.some(same),"本人已有同名原稿，请核对原号，不重复创建。");
            const visible=await catalog();
            verify(Array.isArray(visible?.pets),"学院目录暂时无法核实，尚未创建草稿。");
            verify(!visible.pets.some(row=>same(row)||row.id===p.id||row.familyId===p.id),
              "学院目录已有同名或同系列原作。已停止新建，请核对原有发布记录。");
            this.current(b);
          },
          confirmReview:async result=>{
            this.current(b);
            return review&&result.id===plan.status.workId&&result.revision===plan.status.revision&&
              result.agreement.sha256===plan.agreement;
          }
        });
        verify(proof.id===checkpoint(receipt,b.digest).workId,"请到本人后台核对作品号。");
        return {...checkpoint(receipt,b.digest),logoutUnknown};
      });
    }finally{
      b.password="";
      this.active=null;
    }
  }
  async prepare(b){
    const {p,key,receipt}=this.current(b);
    this.previews.delete(key);
    verify(p.identity?.length<=2000,"学院角色说明请限制在 2000 字以内。");
    const local=await checkEdition(this.store,p.id,p.revision);
    verify(local.ready&&local.manifestSha256===b.digest,"本机九项素材或清单已变化，未登录。");
    const status=checkpoint(receipt,b.digest);
    if(["pending","approved","rejected"].includes(status.state))return {status,action:"view"};
    let source="";
    if(fs.existsSync(receipt+".dpapi")){
      const grant=JSON.parse(owner.protect(fs.readFileSync(receipt+".dpapi"),true).toString("utf8"));
      verify(grant.digest===b.digest&&validSource(grant.source),"请使用保存原授权的本机账号。");
      source=grant.source;
    }else verify(status.state==="new","请使用保存原授权的电脑，不可重复新建。");
    const policy=await owner.submissionPolicy();
    verify(local.rows.every(r=>r.bytes<=policy.caps.maxFileBytes),"素材超过学院单文件限制。");
    this.current(b);
    const ticket=crypto.randomUUID(),action=status.reviewable?"review":"save";
    if(this.previews.size>=24)this.previews.delete(this.previews.keys().next().value);
    this.previews.set(key,{status,ticket,digest:b.digest,revision:b.revision,action,
      policy:policyId(policy),agreement:policy.agreement.sha256,source,until:Date.now()+600000});
    return {origin:official,status,ticket,action,source,termsVersion:policy.legal.termsVersion,
      privacyVersion:policy.legal.privacyVersion,agreement:{version:policy.agreement.version,paragraphs:policy.agreement.paragraphs}};
  }
}
module.exports={AcademySubmission};
