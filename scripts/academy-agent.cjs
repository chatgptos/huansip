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
 return {origin,version:c.version,scopedAgentGrant:true,maxFileBytes:c.maxFileBytes,uploadQueue:c.uploadQueue};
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
 async function call(action,body){await ready();const r=await fetch(u.origin+'/api/pet-production/'+action,{method:body===undefined?'GET':'POST',redirect:'error',headers:{Authorization:'PetAgent '+config.token,...(body===undefined?{}:{'Content-Type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(20000)}),j=await r.json();if(!r.ok||j.code!==0)throw Object.assign(Error(j.message||'Production request failed'),{status:r.status});return j.data;}
 return {origin:u.origin,call,ready,async upload(ticketId,file,source){const limits=await ready();const stat=fs.statSync(file);if(!stat.isFile()||stat.size>Math.min(32*1024*1024,limits.maxFileBytes)||fs.lstatSync(file).isSymbolicLink())throw Error('Upload a real file, <=32MB, without symlinks');const r=await fetch(u.origin+'/api/pet-production/upload?'+new URLSearchParams({ticketId}),{method:'PUT',redirect:'error',headers:{Authorization:'PetAgent '+config.token,'Content-Type':'application/octet-stream','Content-Length':String(stat.size),'X-Pet-Source':encodeURIComponent(source||'Reviewed local export')},body:fs.createReadStream(file),duplex:'half',signal:AbortSignal.timeout(125000)}),j=await r.json();if(!r.ok||j.code!==0)throw Object.assign(Error(j.message||'Upload not confirmed; query the original project'),{status:r.status});return j.data;}};
}
function reviewedBundle(bundle){
 const root=fs.realpathSync(bundle),manifestBytes=fs.readFileSync(path.join(root,'publication.json')),m=JSON.parse(manifestBytes);if(m.kind!=='hsxy-pet-publication'||m.protocol!==1||m.assets?.length!==9)throw Error('Use the complete nine-slot local studio export');
 const slots=['egg','baby','juvenile','adult','ultimate','feeding','petting','bathing','evolution'];const assets=slots.map(slot=>{const a=m.assets.find(a=>a.slot===slot);if(!a||a.review?.state!=='approved')throw Error('Missing locally reviewed slot '+slot);const file=path.resolve(root,a.file);if(!file.startsWith(root+path.sep)||fs.lstatSync(file).isSymbolicLink()||!fs.realpathSync(file).startsWith(root+path.sep)||sha(fs.readFileSync(file))!==a.sha256)throw Error('Invalid artifact '+slot);return {...a,file};});
 return {m,slots,assets,manifestBytes};
}
async function submit({config,draftOnly=false,bundle,receipt,log=()=>{}}){
 const api=client(config),{m,slots,assets,manifestBytes}=reviewedBundle(bundle);
 if(config.reviewedHash && sha(manifestBytes)!==config.reviewedHash)throw Error('作品已改变，请重新核对');
 const caps=await api.ready();
 if(assets.some(a=>fs.statSync(a.file).size>Math.min(caps.maxFileBytes,32*1024*1024)))throw Error('作品超过学院单文件上限');

 let state;if(fs.existsSync(receipt)){if(fs.lstatSync(receipt).isSymbolicLink())throw Error('Receipt cannot be a symlink');state=JSON.parse(fs.readFileSync(receipt));if(state.origin!==api.origin||state.manifestSha256!==sha(manifestBytes))throw Error('Receipt belongs to another origin or export');}else{state={origin:api.origin,manifestSha256:sha(manifestBytes),requestId:crypto.randomUUID(),projectId:null};fs.writeFileSync(receipt,JSON.stringify(state,null,2)+'\n',{flag:'wx',mode:0o600});}
 const save=()=>{const temp=receipt+'.'+crypto.randomUUID()+'.tmp';fs.writeFileSync(temp,JSON.stringify(state,null,2)+'\n',{flag:'wx',mode:0o600});fs.renameSync(temp,receipt);};
 if(!state.projectId){const p=await api.call('agent/create',{requestId:state.requestId,name:m.pet.name,identity:m.identity,series:m.pet.series});state.projectId=p.id;save();}
 let project=await api.call('agent/status',{id:state.projectId});
 function record(value){
  if(value?.id!==state.projectId)throw Error('学院返回的作品号与当前回执不一致');
  state.lastState=value.state;
  state.revision=value.revision;
  state.confirmed=assets.filter(a=>value.assets?.[a.slot]?.sha256===a.sha256).map(a=>a.slot);
  save();
 }
 record(project);
 if(['pending','approved'].includes(project.state))return {id:project.id,state:project.state,adoptable:project.adoptable===true,resumed:true};
 for(const a of assets){if(project.assets[a.slot]?.sha256===a.sha256){log('Already uploaded: '+a.slot);continue;}if(project.assets[a.slot])throw Error('Remote slot has different bytes; request review/rework, do not overwrite');
  await api.call('agent/progress',{id:state.projectId,message:'准备上传已生成素材：'+a.slot});let ticket=await api.call('agent/reserve',{id:state.projectId,slot:a.slot}),previous;
  for(let n=0;n<200;n++){ticket=await api.call('agent/ticket',{ticketId:ticket.ticketId});if(ticket.state==='ready')break;if(ticket.state!=='waiting')throw Error('Original upload in progress; query status before retrying');if(ticket.position!==previous){log('Waiting for upload slot: '+ticket.position);previous=ticket.position;}await new Promise(r=>setTimeout(r,Math.max(3000,ticket.pollAfterMs||0)));}
  if(ticket.state!=='ready')throw Error('Upload queue wait ended; resume with the same receipt');await api.upload(ticket.ticketId,a.file,config.source||a.source||'Reviewed local export '+m.publication?.id);log('Uploaded: '+a.slot);project=await api.call('agent/status',{id:state.projectId});record(project);
 }
 if(state.confirmed.length!==slots.length)throw Error('九项素材尚未全部回读确认，请续传同一回执');
 if(draftOnly)return {id:project.id,state:project.state,confirmed:state.confirmed.length,adoptable:false};
 const agreement=await terms(api.origin);
 if(config.agreementSha256!==agreement.sha256)throw Error('已保存草稿，须由作者阅读并确认当前投稿协议后再使用同一回执送审');
 await api.call('agent/submit',{id:state.projectId,expectedRevision:project.revision,accepted:true,agreementSha256:agreement.sha256});
 const result=await api.call('agent/status',{id:state.projectId});
 record(result);
 if(!['pending','approved'].includes(result.state))throw Error('尚未回读到待审状态，请查询原作品，勿另建');
 return result;
}
module.exports={client,submit,probe,terms,reviewedBundle,official};
if(require.main===module){
 const args=process.argv.slice(2),cmd=args.shift(),value=k=>args.includes(k)?args[args.indexOf(k)+1]:null;
 (async()=>{
  if(cmd==='owner'){
   await require('./lib/academy-owner.cjs').interactive({bundle:value('--bundle'),receipt:value('--receipt'),source:value('--source')});
   return;
  }
  if(cmd==='probe'){
   const info=await probe(value('--origin')||official);
   console.log(JSON.stringify({...info,agreement:await terms(info.origin)},null,2));return;
  }
  if(!['draft','submit','status'].includes(cmd)||!value('--config')||!value('--receipt')||(cmd!=='status'&&!value('--bundle')))
   throw Error('Use probe [--origin URL], draft|submit --config PRIVATE_JSON --bundle EXPORT_DIR --receipt PRIVATE_RECEIPT, or status --config PRIVATE_JSON --receipt PRIVATE_RECEIPT');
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
