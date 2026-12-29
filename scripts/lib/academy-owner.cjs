// The author signs locally. Only the existing PetAgent client uploads bytes.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { Writable } = require('node:stream');
const readline = require('node:readline/promises');
const { probe, terms, official, submit, reviewedBundle, client } = require('../academy-agent.cjs');
const { saveJSON } = require('./publish-task.cjs');
const hash = b => crypto.createHash('sha256').update(b).digest('hex');
const check = (ok, msg) => { if (!ok) throw Error(msg); };
const prefix = '/api/pet-production/';
const clean = s => typeof s === 'string' && s.length > 0 && !/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/.test(s);
const read = f => JSON.parse(fs.readFileSync(f, 'utf8'));

// No account password or Bearer session is persisted. The 24h grant is bound to
// this Windows profile. Never send it over argv or log the response body.
function protect(data, decode = false) {
 const exe = path.join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe');
 const cmd = "$ErrorActionPreference='Stop';Add-Type -AssemblyName System.Security;" +
  "$a=[Convert]::FromBase64String([Console]::In.ReadToEnd());" +
  "$b=[Security.Cryptography.ProtectedData]::"+(decode?'Unprotect':'Protect')+
  "($a,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser);[Console]::Write([Convert]::ToBase64String($b))";
 const proc = spawnSync(exe, ['-NoProfile','-NonInteractive','-Command',cmd],
  {input:data.toString('base64'),windowsHide:true,timeout:15000,maxBuffer:16384});
 check(proc.status === 0 && proc.stdout.length, '无法使用当前 Windows 用户的凭据保护，请保留原回执。');
 return Buffer.from(proc.stdout.toString('ascii'),'base64');
}
async function request(route, session, data, asset) {
 const res = await fetch(official+route,{
  method:data===undefined?'GET':'POST',redirect:'error',signal:AbortSignal.timeout(asset?90000:20000),
  headers:{...(session?{Authorization:'Bearer '+session}:{}),...(data!==undefined?{'Content-Type':'application/json'}:{})},
  body:data===undefined?undefined:JSON.stringify(data)
 });
 const reason = route.split('?')[0]+' HTTP '+res.status;
 check(res.ok,reason+'，请核对本人主账号及授权。');
 if (asset) {
  check(Number(res.headers.get('content-length'))===asset.bytes,'素材长度不符');
  const bytes=Buffer.from(await res.arrayBuffer());
  check(bytes.length===asset.bytes && hash(bytes)===asset.sha256,'素材回读不符');
  return;
 }
 const reply=await res.json();
 check(reply?.code===0,reason+'，未取得有效回执');
 return reply.data;
}
function matchOwner(list, previous, name, digest) {
 check(Array.isArray(list?.projects) && Array.isArray(list.grants),'无法核实作者工作区');
 if(previous) check(previous.origin===official && previous.manifestSha256===digest,'原回执对应其他版本，请保留原稿');
 const p=previous?.projectId && list.projects.find(row=>row.id===previous.projectId);
 if(previous?.projectId) check(p && p.name===name,'本人作品号未匹配，停止操作');
 if(!p) check(!list.projects.some(row=>row.name===name),'本人已有同名稿，请使用原作品回执，不重复创建。');
 return p;
}
async function verify({id,manifest,call}) {
 check(/^[0-9a-f-]{36}$/i.test(id||''),'未取得服务器作品号');
 const p=await call('owner/detail',{id});
 const list=await call('owner/list',{});
 check(p?.id===id && p.name===manifest.m.pet.name && list.projects.some(x=>x.id===id && x.state===p.state),'作者后台状态不一致');
 const assets=[];
 for(const a of manifest.assets) {
  check(p.assets?.[a.slot]?.sha256===a.sha256,'服务端素材摘要不符');
  const route='asset?'+new URLSearchParams({projectId:id,slot:a.slot});
  await call(route,undefined,a);
  assets.push({slot:a.slot,sha256:a.sha256,bytes:a.bytes,path:prefix+route});
 }
 return {origin:official,id,manifestSha256:hash(manifest.manifestBytes),state:p.state,revision:p.revision,submittedAt:p.submittedAt||null,
  checkedAt:new Date().toISOString(),ownerList:true,ownerDetail:true,assets};
}
async function submissionPolicy(api=request) {
 check(process.env.NODE_TLS_REJECT_UNAUTHORIZED!=='0','请启用 HTTPS 证书校验');
 const caps=await probe(official);
 const legal=(await api('/api/health')).registrationLegal;
 check(clean(legal?.privacyVersion) && clean(legal.termsVersion) && legal.termsPath==='/terms.html' && legal.privacyPath==='/privacy.html','无法核验当期协议');
 const agreement=await terms(official);
 check(agreement.paragraphs.every(clean) && clean(agreement.version),'投稿条款无效');
 return {caps,legal,agreement};
}
async function connect({bundle,receipt,source,confirm,credentials,log,api=request,seal=protect,
 review=false,confirmReview,configFile,beforeCreate}) {
 check(bundle && receipt && clean(source) && source.length>=3 && source.length<=540,'请指定原工坊导出目录、私有回执路径和真实来源说明');
 const manifest=reviewedBundle(bundle), name=manifest.m.pet.name, digest=hash(manifest.manifestBytes);
 check(clean(name) && name.length<=40,'作品名称无效');
 const grantPath=receipt+'.dpapi';
 for(const file of [receipt,grantPath]) if(fs.existsSync(file)) check(fs.lstatSync(file).isFile(),'回执或凭据路径无效');
 let previous=fs.existsSync(receipt)?read(receipt):null;
 if (review) check(previous?.projectId && previous.origin===official && previous.manifestSha256===digest,
  '送审只能使用原私人草稿回执，不能新建作品');
 const {caps,legal,agreement}=await submissionPolicy(api);
 check(manifest.assets.every(a=>fs.statSync(a.file).size===a.bytes && a.bytes>0 && a.bytes<=Math.min(33554432,caps.maxFileBytes)),'请检查九项素材大小');
 check(await confirm({name,source,legal,agreement,digest}),'已取消，没有登录或提交。');
 const cred=await credentials();
 check(cred.username && cred.password,'未输入主账号或密码');
 const auth=await api('/api/auth/login',null,{...cred,consentProtocol:1,legalConsent:{
  accepted:true,termsVersion:legal.termsVersion,privacyVersion:legal.privacyVersion}});
 check(/^[a-f0-9]{64}$/.test(auth?.token),'登录未返回学院会话');
 const call=(route,body,asset)=>api(prefix+route,auth.token,body,asset);
 try {
  const list=await call('owner/list',{});
  let grant;
  if(fs.existsSync(grantPath)){
   grant=JSON.parse(seal(fs.readFileSync(grantPath),true).toString('utf8'));
   check(grant.digest===digest && grant.source===source && grant.id===hash(grant.token),'作品或授权不匹配');
  } else if(configFile && previous?.projectId){
   const cfg=read(configFile);
   check(cfg.origin===official && typeof cfg.token==='string','请提供该作品原有学院授权');
   grant={id:hash(cfg.token),token:cfg.token,digest,source};
  }
  // A lost create acknowledgement can be recovered only under this same
  // dedicated grant, never by the public catalogue ID or by name alone.
  if(!review && !previous?.projectId && grant && Array.isArray(list.projects)){
   const related=list.projects.filter(p=>p.grantId===grant.id);
   if(related.length){
    const p=related[0];
    check(related.length===1 && p.name===name && p.identity===manifest.m.identity && p.series===manifest.m.pet.series &&
     (previous?.requestId || grant.requestId) && (!previous?.requestId || !grant.requestId || previous.requestId===grant.requestId),
     '原号不唯一或身份不匹配，请核实原稿');
    const own=await client({origin:official,token:grant.token}).call('agent/status',{id:p.id});
    check(own.id===p.id && own.grantId===grant.id && own.name===name &&
     Object.entries(own.assets||{}).every(([s,a])=>manifest.assets.some(v=>v.slot===s && v.sha256===a.sha256)),
     '原作品号或素材冲突，停止恢复');
    previous={origin:official,requestId:previous?.requestId||grant.requestId,manifestSha256:digest,projectId:p.id};
    saveJSON(receipt,previous);
   } else if(!previous && !grant.requestId) throw Error('原回执缺失，不能确认原号，停止建稿');
  }
  const existing=matchOwner(list,previous,name,digest);
  if(!existing && !review && beforeCreate)await beforeCreate({list,catalog:()=>api('/api/pet-library/catalog',auth.token,{catalogProtocol:3})});
  let id=existing?.id;
  if(!['pending','approved'].includes(existing?.state)){
   if(grant){
    check((!existing || existing.grantId===grant.id) &&
     list.grants.some(g=>g.id===grant.id&&!g.revokedAt&&g.expiresAt>Date.now()),
     '请核实本机原作者、授权有效期和作品来源，禁止另建重复稿。');
   } else {
    check(!previous && !review,'请使用保存原授权的电脑续传');
    check(seal(seal(Buffer.from('local')),true).toString()==='local','凭据保护自检失败');
    const g=await call('owner/grant',{password:cred.password,label:'CREATURE WORKSHOP · S1',accepted:true});
    check(g?.scopes?.slice().sort().join(',')==='draft,status,submit,upload' && g.id===hash(g.token),'授权范围或回执异常');
    grant={digest,source,token:g.token,id:g.id,requestId:crypto.randomUUID()};
    fs.writeFileSync(grantPath,seal(Buffer.from(JSON.stringify(grant))),{flag:'wx',mode:0o600});
   }
   cred.password='';
   if(!review){
    log('本人授权已核实。仅保存私人草稿，逐项上传及回读。');
    const result=await submit({bundle,receipt,log,config:{origin:official,token:grant.token,
     requestId:grant.requestId,reviewedHash:digest,source}});
    id=result.id;
   }
  }
  check(id===read(receipt).projectId,'远端作品号与回执不一致');
  log('正在逐项核对作者后台、五张原图和四段视频。');
  const proof=await verify({id,manifest,call});
  if(review && proof.state==='draft'){
   check(Number.isSafeInteger(proof.revision) && proof.revision===previous.revision,'草稿修订已变化，请先核对原稿');
   check(typeof confirmReview==='function' && await confirmReview({name,id,revision:proof.revision,source,agreement})===true,
    '已保留私人草稿，没有送审');
   const latest=await terms(official);
   check(agreement.sha256===latest.sha256,'协议已变化，请重新阅读，未送审');
   const agent=client({origin:official,token:grant.token});
   await agent.call('agent/submit',{id,expectedRevision:proof.revision,accepted:true,agreementSha256:latest.sha256});
   const p=await call('owner/detail',{id});
   const updated=await call('owner/list',{});
   check(p.id===id && p.revision===proof.revision && ['pending','approved'].includes(p.state) &&
    updated.projects.some(x=>x.id===id&&x.state===p.state) &&
    proof.assets.every(a=>p.assets?.[a.slot]?.sha256===a.sha256),'送审回执待核实，只查原作品');
   proof.state=p.state;proof.submittedAt=p.submittedAt||null;
  }
  const current=read(receipt);
  check(current.projectId===id && current.manifestSha256===digest,'任务已更改，请核对原回执');
  current.lastState=proof.state;
  current.revision=proof.revision;
  current.confirmed=proof.assets.map(a=>a.slot);
  current.ownerVerified={id,revision:proof.revision,state:proof.state,checkedAt:proof.checkedAt};
  if(current.transfer){
   current.transfer.remoteState=proof.state;
   current.transfer.phase=proof.state==='draft'?'saved':'read-only';
   current.transfer.updatedAt=proof.checkedAt;
  }
  saveJSON(receipt,current);
  fs.writeFileSync(receipt+'.verified-'+Date.now()+'.json',JSON.stringify(proof,null,2)+'\n',{flag:'wx',mode:0o600});
  return proof;
 } finally {
  cred.password='';
  try {await api('/api/auth/logout',auth.token,{});} catch {log('本次登录未确认退出，请在学院账号中检查会话。');}
 }
}
async function ask(label, secret=false){
 process.stdout.write(label);
 const mute=new Writable({write(_chunk,_enc,cb){cb();}});
 const r=readline.createInterface({input:process.stdin,output:secret?mute:process.stdout,terminal:true,historySize:0});
 try {return await r.question('');} finally {r.close();if(secret)process.stdout.write('\n');}
}
async function promptOwner(options){
 check(process.platform==='win32' && process.stdin.isTTY && process.stdout.isTTY,'请在本人 Windows 终端中执行');
 check(process.env.NODE_TLS_REJECT_UNAUTHORIZED!=='0','请启用 HTTPS 证书校验');
 const proof=await connect({...options,log:console.log,confirm:async({name,source,legal,agreement,digest})=>{
  console.log('\n幻兽生产台  /  学院本人投稿  /  '+official);
  console.log(name+' · 五张图片、四段视频 · '+digest.slice(0,12)+'\n来源：'+source);
  console.log('用户协议 '+official+legal.termsPath+'\n隐私政策 '+official+legal.privacyPath);
  console.log('投稿协议 '+agreement.version+'\n'+agreement.paragraphs.join('\n'));
  console.log('登录只用于本人学院验密。受限授权最长 24 小时，当前 Windows 用户加密保存。');
  console.log(options.review?'只核对原草稿，校验后将另行询问是否送审。不会上传、建稿或发布。':
   '只上传私人草稿。新稿会占用平台名额，不改原公开作品，不送审、不发布。');
  return (await ask('同意显示的协议与本次操作，请输入 YES，其他输入取消  ')).trim()==='YES';
 },credentials:async()=>({username:(await ask('本人学院主账号  ')).trim(),password:await ask('学院密码（输入不显示）  ',true)}),
 confirmReview:async({name,id,revision,source,agreement})=>{
  console.log(name+' · '+id+' · 修订 '+revision+' · 已回读原件 9/9');
  console.log('来源：'+source+'\n投稿协议 '+agreement.version+'\n'+agreement.paragraphs.join('\n'));
  return (await ask('确认权属并送交管理员审核，请输入 REVIEW '+id+' 。直接回车保留私人草稿  ')).trim()==='REVIEW '+id;
 }});
 console.log('学院作品号 '+proof.id+'  状态 '+proof.state+'  后台校验 '+proof.assets.length+'/9。公开上架须另行核验。');
}
async function withReceiptLock(options,run){
 check(options.receipt,'请指定私有回执文件');
 // Use an OS-local pipe as a process lock. Closing the console releases it.
 const lock=require('node:net').createServer(s=>s.destroy());
 const key=hash(path.resolve(options.receipt).toLowerCase()).slice(0,24);
 await new Promise((resolve,reject)=>{
  lock.once('error',()=>reject(Error('本机已有该投稿任务或无法加锁，请返回原窗口。')));
  lock.listen('\\\\.\\pipe\\huansip-owner-'+key,resolve);
 });
 try { return await run(options); } finally { lock.close(); }
}
const interactive=options=>withReceiptLock(options,promptOwner);
module.exports={interactive,connect,verify,matchOwner,protect,request,withReceiptLock,submissionPolicy};
