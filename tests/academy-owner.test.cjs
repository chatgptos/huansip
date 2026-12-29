const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID, createHash, randomBytes } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { official } = require('../scripts/academy-agent.cjs');
const { connect, verify, matchOwner } = require('../scripts/lib/academy-owner.cjs');
const sha=b=>createHash('sha256').update(b).digest('hex');

function local(t){
 const bundle=fs.mkdtempSync(path.join(os.tmpdir(),'hsxy-owner-'));
 t.after(()=>fs.rmSync(bundle,{recursive:true,force:true}));
 const slots=['egg','baby','juvenile','adult','ultimate','feeding','petting','bathing','evolution'];
 const assets=slots.map(slot=>{
  fs.writeFileSync(path.join(bundle,slot),slot);
  return {slot,file:slot,bytes:slot.length,sha256:sha(slot),review:{state:'approved'}};
 });
 const m={kind:'hsxy-pet-publication',protocol:1,pet:{name:'Test',series:'mythology'},identity:'Offline fixture',assets};
 fs.writeFileSync(path.join(bundle,'publication.json'),JSON.stringify(m));
 const agreement={id:'pet-production-submission',version:'v1',paragraphs:['check rights']};
 const caps={scopedAgentGrant:true,uploadQueue:'mysql',maxFileBytes:4096};
 const registrationLegal={termsVersion:'t1',privacyVersion:'p1',termsPath:'/terms.html',privacyPath:'/privacy.html'};
 const pass=randomBytes(10).toString('hex'), token='hsxy_pa_'+randomBytes(32).toString('base64url');
 const bearer=randomBytes(32).toString('hex');
 const authorGrant={id:sha(token),expiresAt:Date.now()+20000,scopes:['draft','status','submit','upload']};
 const p={id:randomUUID(),name:m.pet.name,identity:m.identity,series:m.pet.series,grantId:authorGrant.id,revision:1,state:'draft',assets:{}};
 const calls=[];
 let pause=true;
 t.mock.method(globalThis,'fetch',async (url,opts={})=>{
  const u=new URL(url), key=u.pathname.replace(/^\/api\/(?:pet-production\/)?/,'');
  calls.push(key);
  assert.equal(u.origin,official);
  assert.ok(['manual','error'].includes(opts.redirect));
  const send=data=>Response.json({code:0,data});
  if(key==='health')return send({registrationLegal});
  if(key==='capabilities')return send(caps);
  if(key==='agreement')return send({...agreement,sha256:sha(JSON.stringify(agreement))});
  if(key==='auth/login'){
   const body=JSON.parse(opts.body);
   assert.equal(body.password,pass);
   assert.deepEqual(body.legalConsent,{accepted:true,termsVersion:'t1',privacyVersion:'p1'});
   return send({token:bearer});
  }
  if(key.startsWith('owner/')||key==='asset'||key==='auth/logout'){
   assert.equal(opts.headers.Authorization,'Bearer '+bearer);
   if(key==='owner/list')return send({projects:calls.includes('agent/create')?[p]:[],grants:[authorGrant]});
   if(key==='owner/grant')return send({...authorGrant,token});
   if(key==='owner/detail')return send(p);
   if(key==='asset'){
    assert.equal(u.searchParams.get('projectId'),p.id);
    const s=u.searchParams.get('slot');
    return new Response(s,{headers:{'content-length':String(s.length)}});
   }
   return send({});
  }
  assert.equal(opts.headers.Authorization,'PetAgent '+token);
  if(key==='upload'){
   const slot=u.searchParams.get('ticketId');
   assert.equal(opts.method,'PUT');
   for await (const _ of opts.body) { /* drain the stream */ }
   assert.equal(p.assets[slot],undefined);
   p.assets[slot]={sha256:sha(slot)};
   if(pause){pause=false;throw Error('lost ACK');}
   return send({});
  }
  const body=JSON.parse(opts.body);
  if(key==='agent/create'||key==='agent/status')return send(p);
  if(key==='agent/progress')return send({});
  if(key==='agent/reserve')return send({ticketId:body.slot,state:'ready'});
  if(key==='agent/ticket')return send({ticketId:body.ticketId,state:'ready'});
  if(key==='agent/submit'){
   assert.equal(body.agreementSha256,sha(JSON.stringify(agreement)));
   p.state='pending';
   return send(p);
  }
  assert.fail('unhandled '+key);
 });
 const receipt=path.join(bundle,'local.json');
 const options={bundle,receipt,source:'local test',confirm:async()=>true,
  credentials:async()=>({username:'test',password:pass}),log:()=>{},seal:b=>Buffer.from(b).reverse()};
 return {calls,p,options,pass,token,bearer};
}
test('No consent means no login, grant, upload or receipt',async t=>{
 const {calls,options}=local(t);
 await assert.rejects(()=>connect({...options,confirm:async()=>false}),/已取消/);
 assert.deepEqual(calls,['capabilities','health','agreement']);
 assert.equal(fs.existsSync(options.receipt),false);
});
test('One grant and project, lost acknowledgement resumes and nine protected originals verify',async t=>{
 const {calls,options,p,pass,token,bearer}=local(t);
 await assert.rejects(()=>connect(options),/lost ACK/);
 const proof=await connect(options);
 assert.equal(proof.id,p.id);assert.equal(proof.state,'draft');
 assert.equal(proof.assets.length,9);
 const record=JSON.parse(fs.readFileSync(options.receipt));
 assert.equal(proof.manifestSha256,record.manifestSha256);
 assert.equal(proof.manifestSha256,sha(fs.readFileSync(path.join(options.bundle,"publication.json"))));
 assert.equal(record.transfer.platform,'academy');
 assert.equal(record.transfer.taskId,record.requestId);
 assert.equal(record.transfer.digest,record.manifestSha256);
 assert.equal(record.transfer.phase,'saved');
 assert.equal(record.transfer.remoteState,'draft');
 assert.equal(record.transfer.projectId,proof.id);
 assert.deepEqual(record.transfer.confirmed,Object.fromEntries(proof.assets.map(a=>[a.slot,a.sha256])));
 const check=await connect(options);
 assert.equal(check.id,p.id);
 for(const [action,count] of Object.entries({'owner/grant':1,'agent/create':1,upload:9,'agent/submit':0,'auth/logout':3,asset:18}))
  assert.equal(calls.filter(k=>k===action).length,count,action);
 for(const str of [pass,bearer,token]){
  assert.ok(!JSON.stringify(proof).includes(str));
  for(const f of fs.readdirSync(options.bundle).filter(n=>n.startsWith('local.json')))
   assert.ok(!fs.readFileSync(path.join(options.bundle,f)).includes(str));
 }
});
test('Review never creates a draft and needs a second author confirmation after nine checks',async t=>{
 const {calls,options,p}=local(t);
 const review={...options,review:true,confirmReview:async()=>false};
 await assert.rejects(()=>connect(review),/原私人草稿/);
 await assert.rejects(()=>connect(options),/lost ACK/);
 await connect(options);
 await assert.rejects(()=>connect(review),/没有送审/);
 assert.equal(p.state,'draft');
 const outcome=await connect({...review,confirmReview:async x=>x.id===p.id&&x.revision===1});
 assert.equal(outcome.state,'pending');
 const {transfer}=JSON.parse(fs.readFileSync(options.receipt));
 assert.equal(transfer.phase,'read-only');assert.equal(transfer.remoteState,'pending');
 await connect({...review,confirmReview:async()=>assert.fail('already pending')});
 assert.equal(calls.filter(k=>k==='agent/submit').length,1);
 assert.equal(calls.filter(k=>k==='agent/create').length,1);
 assert.equal(calls.filter(k=>k==='upload').length,9);
});
test('Lost local receipt recovers by bound grant and owner ID without duplicate creation',async t=>{
 const {calls,options,p}=local(t);
 await assert.rejects(()=>connect(options),/lost ACK/);
 fs.renameSync(options.receipt,options.receipt+'.offline');
 assert.equal((await connect(options)).id,p.id);
 assert.equal(calls.filter(k=>k==='agent/create').length,1);
 assert.equal(calls.filter(k=>k==='upload').length,9);
 assert.equal(calls.includes('agent/submit'),false);
});
test('A changed revision or foreign asset stops review before consent',async t=>{
 const {calls,options,p}=local(t);
 await assert.rejects(()=>connect(options),/lost ACK/);
 await connect(options);
 const review={...options,review:true,confirmReview:async()=>assert.fail('cannot review')};
 p.revision++;
 await assert.rejects(()=>connect(review),/修订已变化/);
 p.assets.egg.sha256=sha('other');
 await assert.rejects(()=>connect(review),/素材摘要/);
 assert.equal(calls.includes('agent/submit'),false);
});
test('Foreign receipts, same-name uploads and bad asset evidence fail closed',async()=>{
 const old={id:randomUUID(),name:'old',state:'pending'};
 const list={projects:[old],grants:[]};
 assert.throws(()=>matchOwner(list,null,'old','x'),/同名/);
 assert.throws(()=>matchOwner(list,{origin:official,manifestSha256:'y'},'new','x'),/其他版本/);
 assert.throws(()=>matchOwner(list,{origin:official,manifestSha256:'x',projectId:randomUUID()},'new','x'),/未匹配/);
 await assert.rejects(()=>verify({id:old.id,manifest:{m:{pet:{name:old.name}},assets:[{slot:'egg',sha256:'x'}]},
  call:async r=>r==='owner/list'?list:old}),/摘要不符/);
});

test('author progress needs an active Academy capability and cannot become a publishing session',async t=>{
 const {AcademyOutfits}=require('../scripts/lib/academy-outfit.cjs');
 const service=new AcademyOutfits(null);
 const key=randomBytes(32).toString('hex'),project=randomUUID();
 let open=false;
 const requests=[];
 t.mock.method(global,'fetch',async (url,options)=>{
  const path=new URL(url).pathname;
  requests.push(path);
  assert.equal(new URL(url).origin,official);
  const ok=data=>Response.json({code:0,data});
  if(path.endsWith('/capabilities'))return ok({maxFileBytes:1024,uploadQueue:'mysql',scopedAgentGrant:true,academyOutfits:1,academyCreators:open?1:0});
  if(path==='/api/health')return ok({registrationLegal:{termsPath:'/terms.html',privacyPath:'/privacy.html',privacyVersion:1,termsVersion:1}});
  if(path==='/api/auth/login')return ok({token:key});
  assert.equal(options.headers.Authorization,'Bearer '+key);
  if(path==='/api/auth/logout')return ok({});
  assert.equal(path,'/api/pet-production/creator/projects');
  assert.equal(options.method,'POST');
  return ok({items:[{id:project,revision:3,name:'test',owner:key,assets:{private:key},images:5,videos:0,state:'rejected',reason:'补充说明',outfits:[]}]});
 });
 await assert.rejects(service.dispatch('hsreadpolicy',{}),/尚未|暂未/);
 assert.deepEqual(requests,['/api/pet-production/capabilities']);
 open=true;
 const policy=await service.dispatch('hsreadpolicy',{});
 const result=await service.dispatch('hsreadlogin',{username:'creator',password:randomUUID(),policy:policy.seal,accepted:true});
 assert.equal(result.items[0].id,project);assert.equal(result.items[0].reason,'补充说明');
 assert(!JSON.stringify(result).includes(key));
 const {session}=result;
 const count=requests.length;
 for(const action of ['hsdraft','hssubmit','hslist','hsprogress'])
  await assert.rejects(service.dispatch(action,{session}),/仅可查看/);
 assert.equal(requests.length,count);
 await service.dispatch('hsclose',{session});
 await assert.rejects(service.dispatch('hsprojects',{session}),/查询已断开/);
 assert.equal(service.sessions.size,0);
});

test('owner contribution needs fresh consent per work, a matching ticket and a verifiable receipt',async t=>{
 const {AcademyOutfits}=require('../scripts/lib/academy-outfit.cjs');
 const service=new AcademyOutfits(null),key=randomBytes(32).toString('hex'),work=randomUUID();
 const id=randomUUID(),seal=randomBytes(32).toString('hex'),rule='academy-delivery-v1';
 const eligible={protocol:1,status:'eligible',rule,revision:0,version:3,seal,balance:0,events:[]};
 let record=eligible,writes=0;
 t.mock.method(global,'fetch',async (url,opts)=>{
  assert.equal(new URL(url).origin,official);
  const path=new URL(url).pathname,ok=data=>Response.json({code:0,data});
  if(path.endsWith('/capabilities'))return ok({maxFileBytes:1024,uploadQueue:'mysql',scopedAgentGrant:true,academyCreators:1,
    academyMerit:{id:rule,protocol:1,images:5,videos:4,points:1}});
  if(path==='/api/health')return ok({registrationLegal:{termsPath:'/terms.html',privacyPath:'/privacy.html',privacyVersion:1,termsVersion:1}});
  if(path==='/api/auth/login')return ok({token:key});
  assert.equal(opts.headers.Authorization,'Bearer '+key);
  if(path==='/api/auth/logout')return ok({});
  if(path.endsWith('/creator/projects'))return ok({items:[{id:work,revision:3,name:'test',images:5,videos:4,state:'published',petId:'jade',outfits:[],merit:record}]});
  assert.equal(path,'/api/pet-production/creator/merit-register');
  assert.deepEqual(JSON.parse(opts.body),{rule,work,revision:0,seal,confirmed:true});
  writes++;
  record={protocol:1,rule,id,status:'credited',balance:1,version:3,proof:seal.slice(0,12),revision:1,
   events:[{at:Date.now(),actor:key,delta:1,reason:'delivery'}]};
  return ok(record);
 });
 const policy=await service.dispatch('hsreadpolicy',{});
 const login=manageMerit=>service.dispatch('hsreadlogin',{username:'creator',password:randomUUID(),policy:policy.seal,accepted:true,manageMerit});
 const readonly=await login(false);
 assert.equal(readonly.items[0].merit,undefined);
 const session=(await login(true)).session;
 const refresh=async()=> (await service.dispatch('hsprojects',{session})).items[0].merit;
 const params=async()=>({work,ticket:(await refresh()).ticket,action:'register',confirmed:true,session});
 const sign=b=>service.dispatch('hsmerit',b);
 const old=await params(),request=await params();
 for(const arg of [old,{...request,session:readonly.session},{...request,work:randomUUID()},{...request,confirmed:false}])
  await assert.rejects(sign(arg),/本人投稿/);
 assert.equal(writes,0);
 const result=await sign({...request,points:999});
 assert.equal(result.balance,1);assert.equal(result.id,id);
 assert(!JSON.stringify(result).includes(key));assert(!JSON.stringify(result).includes(seal));
 await assert.rejects(sign(request),/本人投稿/);
 record.balance=8;
 assert.equal((await refresh()).status,'unknown');
 record=eligible;
 const expired=await params();
 service.sessions.get(session).meritTickets.get(expired.ticket).expires=0;
 await assert.rejects(sign(expired),/本人投稿/);
 assert.equal(writes,1);
 for(const s of [session,readonly.session])await service.dispatch('hsclose',{session:s});
});
