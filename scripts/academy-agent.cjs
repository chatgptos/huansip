#!/usr/bin/env node
// No npm, passwords, SSH or deployment credentials. Resume from own receipt.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const official='https://ai.guogunag.com';
const prefix='/api/pet-production/';
function originOf(value){
 const u=new URL(value);
 if(u.href!==u.origin+'/'||u.username||u.password||
    (u.protocol!=='https:'&&!(u.protocol==='http:'&&['127.0.0.1','localhost','[::1]'].includes(u.hostname))))
  throw Error('请使用学院 HTTPS 根地址，不含路径、账号或查询参数');
 return u.origin;
}
async function publicRead(origin,action){
 const r=await fetch(origin+prefix+action,{method:'GET',redirect:'manual',headers:{Accept:'application/json'},signal:AbortSignal.timeout(10000)});
 if(r.status>=300&&r.status<400){
  const to=r.headers.get('location');
  await r.body?.cancel();
  const known=origin==='https://hsschool.bjcwyuan.com'&&to===official+prefix+action;
  throw Error('学院入口 HTTP '+r.status+'，停止转发。'+(known?'请在 '+official+' 核对身份并重新授权。':'请核对学院正式地址。'));
 }
 if(!r.ok||!/^application\/json(?:;|$)/i.test(r.headers.get('content-type')||'')){
  await r.body?.cancel();
  throw Error('学院 '+action+' GET HTTP '+r.status+'。'+([404,405].includes(r.status)?'入口未提供投稿接口，请核对部署版本。':'能力未确认。'));
 }
 const data=await r.json();
 if(data?.code!==0||!data.data)throw Error('学院 '+action+' 响应不匹配');
 return data.data;
}
async function probe(value=official){
 const origin=originOf(value),c=await publicRead(origin,'capabilities');
 if(c.scopedAgentGrant!==true||!Number.isSafeInteger(c.maxFileBytes)||c.maxFileBytes<=0||!c.uploadQueue)
  throw Error('当前学院尚不支持独立授权和素材排队');
 return {origin,version:c.version,scopedAgentGrant:true,maxFileBytes:c.maxFileBytes,uploadQueue:c.uploadQueue,...(c.academyOutfits===1?{academyOutfits:1}:{}),...(c.academyCreators===1?{academyCreators:1}:{}),...(c.academyMerit?.protocol===1&&c.academyMerit.points===1&&c.academyMerit.images===5&&c.academyMerit.videos===4&&c.academyMerit.id==='academy-delivery-v1'?{academyMerit:c.academyMerit.id}:{})};
}
async function terms(value){
 const agreement=await publicRead(originOf(value),'agreement');
 const {sha256,...policy}=agreement;
 if(policy.id!=='pet-production-submission'||!Array.isArray(policy.paragraphs)||sha(Buffer.from(JSON.stringify(policy)))!==sha256)
  throw Error('投稿协议摘要不一致，请勿提交');
 return agreement;
}
function client(config){
 const u=new URL(originOf(config.origin));
 if(!/^hsxy_pa_[A-Za-z0-9_-]{43}$/.test(config.token||''))throw Error('Missing this user’s production grant');
 let checked;
 const ready=()=>checked??=probe(u.origin).catch(e=>{checked=null;throw e});
 async function call(action,body){await ready();const r=await fetch(u.origin+'/api/pet-production/'+action,{method:body===undefined?'GET':'POST',redirect:'error',headers:{Authorization:'PetAgent '+config.token,...(body===undefined?{}:{'Content-Type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(20000)}),j=await r.json();if(!r.ok||j.code!==0)throw Object.assign(Error(j.message||'Production request failed'),{status:r.status,academyRemote:true});return j.data;}
 return {origin:u.origin,call,ready,async upload(ticketId,file,source){const limits=await ready();const stat=fs.statSync(file);if(!stat.isFile()||stat.size>Math.min(32*1024*1024,limits.maxFileBytes)||fs.lstatSync(file).isSymbolicLink())throw Error('Upload a real file, <=32MB, without symlinks');const r=await fetch(u.origin+'/api/pet-production/upload?'+new URLSearchParams({ticketId}),{method:'PUT',redirect:'error',headers:{Authorization:'PetAgent '+config.token,'Content-Type':'application/octet-stream','Content-Length':String(stat.size),'X-Pet-Source':encodeURIComponent(source||'Reviewed local export')},body:fs.createReadStream(file),duplex:'half',signal:AbortSignal.timeout(125000)}),j=await r.json();if(!r.ok||j.code!==0)throw Object.assign(Error(j.message||'Upload not confirmed; query the original project'),{status:r.status,academyRemote:true});return j.data;}};
}
async function uploadSlot(api,id,a,source,log=()=>{}){
   let ticket=await api.call('agent/reserve',{id:id,slot:a.slot}),previous;
   for(let n=0;n<200;n++){
    ticket=await api.call('agent/ticket',{ticketId:ticket.ticketId});
    if(ticket.state==='ready')break;
    if(ticket.state!=='waiting')throw Error('Original upload in progress; query status before retrying');
    if(ticket.position!==previous){log('Waiting for upload slot: '+ticket.position);previous=ticket.position;}
    await new Promise(r=>setTimeout(r,Math.max(3000,ticket.pollAfterMs||0)));
   }
   if(ticket.state!=='ready')throw Error('Upload queue wait ended; resume with the same receipt');
   await api.upload(ticket.ticketId,a.file,source);
}
function reviewedBundle(bundle){
 // The local project adapter supplies the same export bytes in memory. The CLI keeps using a directory.
 const fromStudio=Buffer.isBuffer(bundle?.manifestBytes);
 const root=fs.realpathSync(fromStudio?bundle.root:bundle);
 const manifestBytes=fromStudio?bundle.manifestBytes:fs.readFileSync(path.join(root,'publication.json'));
 const m=JSON.parse(manifestBytes);
 if(m.kind!=='hsxy-pet-publication'||m.protocol!==1||m.assets?.length!==9)throw Error('Use the complete nine-slot local studio export');
 const slots=['egg','baby','juvenile','adult','ultimate','feeding','petting','bathing','evolution'];const assets=slots.map(slot=>{const a=m.assets.find(a=>a.slot===slot);if(!a||a.review?.state!=='approved')throw Error('Missing locally reviewed slot '+slot);const file=path.resolve(root,a.file);if(!file.startsWith(root+path.sep)||fs.lstatSync(file).isSymbolicLink()||!fs.realpathSync(file).startsWith(root+path.sep)||sha(fs.readFileSync(file))!==a.sha256)throw Error('Invalid artifact '+slot);return {...a,file};});
 return {m,slots,assets,manifestBytes};
}
// This compatibility entry point only writes a private draft. The owner command
// requests review separately after an authenticated read-back of the same ID.
async function submit({config,draftOnly=true,bundle,receipt,log=()=>{}}){
 if(draftOnly!==true)throw Error('请先保存私人草稿，送审须本人另行确认');
 const {runDraft,saveJSON}=require('./lib/publish-task.cjs');
 const api=client(config),{m,slots,assets,manifestBytes}=reviewedBundle(bundle);
 const digest=sha(manifestBytes);
 if(config.reviewedHash && digest!==config.reviewedHash)throw Error('作品已改变，请重新核对');
 const caps=await api.ready();
 if(assets.some(a=>fs.statSync(a.file).size>Math.min(caps.maxFileBytes,32*1024*1024)))throw Error('作品超过学院单文件上限');
 let state;
 if(fs.existsSync(receipt)){
  if(!fs.lstatSync(receipt).isFile())throw Error('Receipt cannot be a symlink');
  state=JSON.parse(fs.readFileSync(receipt));
  if(state.origin!==api.origin||state.manifestSha256!==digest||!state.requestId)
   throw Error('Receipt belongs to another origin or export');
 }else{
  state={origin:api.origin,manifestSha256:digest,requestId:config.requestId||crypto.randomUUID(),projectId:null};
  fs.writeFileSync(receipt,JSON.stringify(state),{flag:'wx',mode:0o600,flush:true});
 }
 let project;
 async function readBack(){
  const value=await api.call('agent/status',{id:state.projectId});
  if(!value?.id||value.id!==state.projectId||value.name!==m.pet.name)
   throw Error('学院返回的作品与当前回执不一致');
  if(!['draft','pending','approved'].includes(value.state))
   throw Error('作品不在可写草稿状态，请核实原作及审核记录');
  state.lastState=value.state;
  state.revision=value.revision;
  state.confirmed=assets.filter(a=>value.assets?.[a.slot]?.sha256===a.sha256).map(a=>a.slot);
  project=value;
 }
 const adapter={
  async open(){
   if(!state.projectId){
    const p=await api.call('agent/create',{requestId:state.requestId,name:m.pet.name,identity:m.identity,series:m.pet.series});
    if(!p?.id)throw Error('未确认学院作品号，保留原请求');
    state.projectId=p.id;
    saveJSON(receipt,state);
   }
   await readBack();
   return {readOnly:project.state!=='draft'};
  },
  confirmedHash(a){
   const stored=project.assets?.[a.slot];
   if(stored && stored.sha256!==a.sha256)throw Error('Remote slot has different bytes; do not overwrite');
   return stored?.sha256;
  },
  async put(a){
   if(project.state!=='draft')throw Error('作品已送审，停止上传');
   await api.call('agent/progress',{id:state.projectId,message:'准备上传已生成素材：'+a.slot});
   await uploadSlot(api,state.projectId,a,config.source||a.source||'Reviewed local export '+m.publication?.id,log);
   await readBack();
   log('Uploaded: '+a.slot);
  },
  async verify(){
   if(state.confirmed.length!==slots.length)throw Error('九项素材尚未全部回读确认，请续传同一回执');
   return {id:project.id,state:project.state,confirmed:state.confirmed.length,adoptable:false};
  }
 };
 return runDraft({record:state,platform:'academy',taskId:state.requestId,digest,rows:assets,adapter,
  persist:()=>saveJSON(receipt,state)});
}
module.exports={client,submit,probe,terms,reviewedBundle,official,uploadSlot};
if(require.main===module){
 const args=process.argv.slice(2),cmd=args.shift(),value=k=>args.includes(k)?args[args.indexOf(k)+1]:null;
 (async()=>{
  if(cmd==='owner'||cmd==='owner-review'){
   await require('./lib/academy-owner.cjs').interactive({bundle:value('--bundle'),receipt:value('--receipt'),source:value('--source'),review:cmd==='owner-review',configFile:value('--config')});
   return;
  }
  if(cmd==='probe'){
   const info=await probe(value('--origin')||official);
   console.log(JSON.stringify({...info,agreement:await terms(info.origin)},null,2));return;
  }
  if(cmd==='submit')throw Error('已停止自动送审。请用 draft 保存私人草稿，送审仅限本人使用 owner-review');
  if(!['draft','status'].includes(cmd)||!value('--config')||!value('--receipt')||(cmd!=='status'&&!value('--bundle')))
   throw Error('Use probe, owner, owner-review, draft --config PRIVATE_JSON --bundle EXPORT_DIR --receipt PRIVATE_RECEIPT, or status --config PRIVATE_JSON --receipt PRIVATE_RECEIPT');
  const cfg=JSON.parse(fs.readFileSync(value('--config'))),receipt=path.resolve(value('--receipt'));
  let result;
  if(cmd==='status'){
   const api=client(cfg),state=JSON.parse(fs.readFileSync(receipt));
   if(state.origin!==api.origin||!state.projectId)throw Error('请核对原站点和作品回执');
   result=await api.call('agent/status',{id:state.projectId});
  }else result=await submit({config:cfg,draftOnly:cmd==='draft',bundle:path.resolve(value('--bundle')),receipt,log:s=>process.stderr.write(s+'\n')});
  console.log(JSON.stringify(result));
 })().catch(e=>{console.error(e.message);process.exitCode=1});
}
