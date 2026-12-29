const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const {Studio}=require("../scripts/lib/store.cjs");
const {Workers}=require("../scripts/lib/workers.cjs");
const {AgentDesk}=require("../scripts/lib/agent-desk.cjs");
const {createBridge}=require("../integrations/deepseek-harness/bridge.cjs");
const media=require("../scripts/lib/media.cjs");
function setup(t,target="academy"){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"hs-s5-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const s=new Studio(path.join(dir,"studio")),w=new Workers(s),d=new AgentDesk(w);
  const p=s.create({id:"s5-work",name:"样例",identity:"原创星星耳朵淡蓝色绒毛绿色大眼睛圆形白色爪子",target});
  const job=p.jobs.find(j=>!j.dependsOn.length), id=p.id;
  const key=path.join(dir,"image.agent.json"),key2=path.join(dir,"video.agent.json");
  const image=d.pair(key,"画师甲","image"),video=d.pair(key2,"动画乙","video");
  const issue=(workerId=image.id,j=job)=>d.owner("assign",{confirm:true,minutes:15,workerId,
    revision:s.read(id).revision,projectId:id,jobId:j.id}).agent.id;
  const revoke=grant=>d.owner("revoke",{projectId:id,jobId:job.id,grant});
  const file=path.join(dir,"asset.png");
  fs.writeFileSync(file,"temporary proof only");
  return {s,w,d,p,id,dir,issue,revoke,image,video,key,key2,file,job};
}
function mockProbe(t,callback=()=>{}){
  t.mock.method(media,"probe",file=>{
    callback();
    return {sha256:media.sha(fs.readFileSync(file)),extension:".png",width:1024,height:1024,bytes:fs.statSync(file).size};
  });
}
test("scoped work reserves the real job, keeps the previous queue and hides credentials",t=>{
  const {s,w,d,job,key,key2,issue,video,id,image}=setup(t,"classroom");
  assert.equal(job.slot,"base-10");
  assert.equal(d.pair(key,"画师甲","image").id,image.id);
  assert.throws(()=>d.pair(key,"动画乙","video"));
  assert.throws(()=>d.pair(path.join(s.home,"private.agent.json"),"A","image"));
  assert.throws(()=>issue(video.id));
  const grant=issue();
  assert.throws(()=>issue());
  assert.equal(d.inbox(key2).items.length,0);
  assert.throws(()=>d.work(key2,id,grant),{status:403});
  assert.equal(w.claimNext({projectId:id}).state,"idle");
  assert.throws(()=>s.claim(id,{jobId:job.id}));
  assert.throws(()=>s.record(id,{jobId:job.id,state:"running",generationId:"x"}));
  assert.equal(d.work(key,id,grant).resume,false);
  const revision=s.read(id).revision;
  assert.equal(new AgentDesk(new Workers(s)).work(key,id,grant).resume,true);
  assert.equal(s.read(id).revision,revision);
  const raw=JSON.stringify([d.roster(),w.activity(),s.status(s.read(id)),d.inbox(key)]);
  assert(!raw.includes(JSON.parse(fs.readFileSync(key)).key));assert(!raw.includes("fingerprint"));
});
test("revoking while media is inspected blocks the pending write and the old grant",t=>{
  const {s,d,key,job,issue,revoke,id,file}=setup(t);
  const a=issue();
  d.work(key,id,a);
  mockProbe(t,()=>revoke(a));
  assert.throws(()=>d.deliver(key,id,a,file),{status:403});
  assert.equal(s.read(id).assets.length,0);
  assert.equal(s.read(id).jobs.find(j=>j.id===job.id).status,"queued");
  const b=issue();
  assert.notEqual(a,b);assert.throws(()=>revoke(a));
  assert.throws(()=>d.work(key,id,a));
  assert.equal(d.work(key,id,b).resume,false);
});
test("stop fences existing assignments across resume, and expiry is enforced without a timer",t=>{
  const {s,d,key,id,issue,revoke,file,job}=setup(t);
  const a=issue();
  d.work(key,id,a);
  d.owner("pause",{});d.owner("pause",{});
  assert.throws(()=>d.deliver(key,id,a,file));
  d.owner("resume",{});
  assert.equal(d.inbox(key).items[0].state,"stopped");
  assert.throws(()=>d.work(key,id,a));
  revoke(a);
  const b=issue();
  s.change(id,undefined,p=>{p.jobs.find(j=>j.id===job.id).agent.expiresAt="2020-01-01T00:00:00Z";return {type:"expire-test"};});
  assert.equal(d.inbox(key).items[0].state,"expired");
  assert.throws(()=>d.work(key,id,b));
  revoke(b);
  assert.equal(s.claim(id,{jobId:job.id}).jobs.find(j=>j.id===job.id).status,"claimed");
});
test("delivery is idempotent, depends on current reviewed references and gives only local credit",t=>{
  const {s,d,key,key2,id,file,job,issue,video}=setup(t);
  mockProbe(t);
  const a=issue();
  assert.throws(()=>d.deliver(key,id,a,file));
  d.work(key,id,a);
  assert.throws(()=>s.attach(id,{kind:job.kind,slot:job.slot},file));
  const result=d.deliver(key,id,a,file);
  assert.equal(result.review,"pending");
  const revision=s.read(id).revision;
  assert.deepEqual(result,d.deliver(key,id,a,file));
  assert.equal(s.read(id).revision,revision);
  assert.deepEqual(d.inbox(key).local,{approved:0,delivered:1});
  fs.writeFileSync(file,"other file");
  assert.throws(()=>d.deliver(key,id,a,file));
  const motion=s.read(id).jobs.find(j=>j.slot==="feeding");
  assert.throws(()=>issue(video.id,motion));
  s.review(id,{assetId:result.assetId,state:"approved",identityConfirmed:true,qualityConfirmed:true,note:"local"});
  const b=issue(video.id,motion);
  assert.equal(d.work(key2,id,b).references[0].sha256,result.sha256);
  assert.equal(d.inbox(key).local.approved,1);
  assert.equal(d.inbox(key2).local.approved,0);
  s.review(id,{assetId:result.assetId,state:"rejected",note:"local"});
  assert.equal(d.inbox(key).local.approved,0);
  assert.throws(()=>d.work(key2,id,b));
  assert.throws(()=>d.deliver(key2,id,b,file));
  assert.equal(s.read(id).assets.length,1);
});
test("scoped Harness restricts tools and never accepts an Agent-provided key path",async t=>{
  const {s,d,dir,key,key2,issue,id}=setup(t);
  const b=createBridge({studioEntry:path.resolve(__dirname,"../scripts/studio.cjs"),workspace:s.home,
    artifactRoot:path.join(dir,"output"),agentProfile:key});
  const grant=issue(), args={projectId:id,data:JSON.stringify({grant})};
  for(const op of ["work","show","create","upload","record","class-start","list","agent-pair","review"])
    await assert.rejects(b.run(op,args));
  await assert.rejects(b.run("agent-work",{projectId:id,data:JSON.stringify({grant,profile:key2})}));
  await assert.rejects(b.run("agent-upload",{...args,file:"../asset.png"}));
  assert.equal((await b.status()).items[0].grant,grant);
  assert.equal((await b.run("agent-work",args)).state,"active");
  assert.equal(d.inbox(key).items[0].state,"active");
});

const {AgentResults}=require("../scripts/lib/agent-results.cjs");
const {randomUUID}=require("node:crypto");
const {ClassDrafts}=require("../scripts/lib/class-drafts.cjs");
const {AcademyOutfits}=require("../scripts/lib/academy-outfit.cjs");
function editionFixture(t,target="academy"){
  const fixture=setup(t,target), {s,d,id,file,issue,key}=fixture;
  const grant=issue();
  d.work(key,id,grant);
  t.mock.method(media,"validateClassroom",()=>{});
  t.mock.method(media,"probe",(f,kind)=>({sha256:media.sha(fs.readFileSync(f)),bytes:fs.statSync(f).size,
    extension:kind==="video"?".mp4":".png",width:1024,height:1024,alpha:true,audio:["aac"]}));
  for(const j of s.read(id).jobs){
    fs.writeFileSync(file,j.slot);
    if(j.agent)d.deliver(key,id,grant,file);
    else s.attach(id,{kind:j.kind,slot:j.slot,jobId:j.id},file);
    s.review(id,{assetId:s.read(id).assets.at(-1).id,state:"approved",note:"fixture",identityConfirmed:true,qualityConfirmed:true});
  }
  const p=s.publish(id,{});
  const version=()=>({projectId:id,revision:s.read(id).revision,publication:p.published.id});
  return {...fixture,grant,p,version};
}
test("an Academy submission must match owner, original, revision and every asset before sharing a scoped result",async t=>{
  const {s,d,id,p,key,key2,grant,version}=editionFixture(t);
  const hs=new AcademyOutfits({}), results=new AgentResults(d,null,hs);
  const workId=randomUUID(), session=randomUUID(), row={id:workId,name:p.name,revision:3,state:"approved",images:5,videos:4,outfits:[]};
  hs.sessions.set(session,{id:session,local:null,token:randomUUID()});
  t.after(()=>clearTimeout(hs.sessions.get(session)?.timer));
  const proof={...row,assets:Object.fromEntries(p.assets.map(v=>[v.slot,{bytes:v.bytes,sha256:v.sha256}]))};
  t.mock.method(globalThis,"fetch",async (url,opt)=>{
    assert.equal(opt.method,"POST");
    const route=new URL(url).pathname;
    assert.ok(["/api/pet-production/creator/projects","/api/pet-production/owner/detail"].includes(route));
    return Response.json({code:0,data:route.endsWith("projects")?{items:[row]}:proof});
  });
  const read=(extra={})=>results.dispatch("result",{...version(),session,workId,...extra});
  await assert.rejects(read({session:randomUUID()}));
  await assert.rejects(read({workId:randomUUID()}));
  proof.assets.feeding.bytes++;
  await assert.rejects(read());
  proof.assets.feeding.bytes--;
  proof.revision++;await assert.rejects(read());proof.revision--;
  const before=s.publicationRecord(p,s.publishedAssets(p)).bytes;
  const ok=await read();
  assert.equal(ok.state,"approved");
  assert.equal(d.inbox(key).items[0].platformResult,undefined);
  const share=(more={})=>results.dispatch("share",{...version(),grants:[grant],ticket:ok.ticket,confirm:true,...more});
  await assert.rejects(share({grants:[grant,randomUUID()]}));
  await assert.rejects(share({confirm:false}));
  await assert.rejects(share({ticket:randomUUID()}));
  await share({state:"published",workId:randomUUID()});
  const delivered=d.inbox(key).items[0].platformResult;
  assert.equal(delivered.state,"approved");
  assert.deepEqual(Object.keys(delivered).sort(),["checkedAt","localVersion","platform","state","until"]);
  assert.equal(d.inbox(key2).items.length,0);
  await assert.rejects(share());
  const after=s.read(id);
  assert.deepEqual(s.publicationRecord(after,s.publishedAssets(after)).bytes,before);
  await results.dispatch("unshare",{...version(),grants:[grant]});
  assert.equal(d.inbox(key).items[0].platformResult,undefined);
  row.state="published";row.petId="bamboo-r1";
  const published=await read();
  assert.equal(published.state,"published");
  d.owner("pause",{});d.owner("resume",{});
  await assert.rejects(share({ticket:published.ticket}));
  await share({ticket:(await read()).ticket});
  assert.equal(d.inbox(key).items[0].platformResult.state,"published");
  d.owner("pause",{});d.owner("resume",{});
  assert.equal(d.inbox(key).items[0].platformResult,undefined);
  await share({ticket:(await read()).ticket});
  s.publish(id,{});
  assert.equal(d.inbox(key).items[0].platformResult,undefined);
});
test("Class uses the 20 sent hashes and 20 transformed hashes, ignores edited, stale, wrong-account or non-live versions",async t=>{
  const {s,d,id,p,key,grant,version}=editionFixture(t,"classroom");
  let owner=media.sha("fixture"),readCount=0;
  const remote={id:"a".repeat(32),revision:2,review_status:"published",live:false,visibility:"published",
    draft:{name:p.name,version_id:"B",images:{},outfits:{academy:{}}}};
  const drafts=new ClassDrafts(s.home,{identify:async()=>({owner}),detail:async target=>{
    assert.equal(target,remote.id);readCount++;return remote;
  }});
  drafts.owner=owner;
  const results=new AgentResults(d,drafts);
  const prepared=await results.dispatch("prepare",version());
  const received={};
  for(const asset of p.assets){
    const [g,i]=asset.slot.split("-");
    (g==="base"?remote.draft.images:remote.draft.outfits.academy)[i]=received[asset.slot]=media.sha(asset.sha256);
  }
  const digest=prepared.digest;
  t.mock.method(drafts.source,"validate",async()=>({digest}));
  const read=()=>results.dispatch("result",version());
  await assert.rejects(read());
  const task={id:drafts.key(owner,digest),target:"classroom",digest,owner,received,projectId:remote.id,fields:{name:p.name}};
  fs.mkdirSync(drafts.dir,{recursive:true});
  drafts.write(task,"saved");
  const initial=fs.readFileSync(drafts.file(task.id));
  assert.equal((await read()).state,"unconfirmed");
  remote.live=true;
  const good=await read();
  assert.equal(good.state,"published");
  results.previews.get(id).expires=Date.now()-1;
  const share=(ticket)=>results.dispatch("share",{...version(),confirm:true,ticket,grants:[grant]});
  await assert.rejects(share(good.ticket));
  remote.draft.images[1]=received["base-10"];
  await assert.rejects(read());
  remote.draft.images[1]=received["base-1"];
  const latest=await read();
  await share(latest.ticket);
  assert.equal(d.inbox(key).items[0].platformResult.state,"published");
  s.change(id,undefined,p=>{p.jobs.find(j=>j.agent).agent.receipt.until=new Date(0).toISOString();return {type:"expire"};});
  assert.equal(d.inbox(key).items[0].platformResult,undefined);
  owner=media.sha("another");
  await assert.rejects(read());
  assert.equal(readCount,4);
  assert.deepEqual(fs.readFileSync(drafts.file(task.id)),initial);
});

test("Studio Academy private handoff blocks changed terms, public duplicates and unintended review before a grant",async t=>{
  const {s,p,version}=editionFixture(t);
  const {AcademySubmission}=require("../scripts/lib/academy-submit.cjs");
  const result=new AcademySubmission(s);
  const {randomBytes}=require("node:crypto");
  const cred=randomBytes(32).toString("hex"), requests=[];
  const fixed={...version(),digest:media.sha(s.publicationRecord(p,s.publishedAssets(p)).bytes)};
  let agreementVersion="1";
  t.mock.method(globalThis,"fetch",async(url,req)=>{
    const route=new URL(url).pathname;
    requests.push(route);
    const send=data=>Response.json({code:0,data});
    if(route==="/api/pet-production/capabilities")return send({scopedAgentGrant:true,maxFileBytes:512,uploadQueue:"mysql"});
    if(route==="/api/health")return send({registrationLegal:{termsPath:"/terms.html",privacyPath:"/privacy.html",termsVersion:"t",privacyVersion:"p"}});
    if(route==="/api/pet-production/agreement"){
      const policy={id:"pet-production-submission",version:agreementVersion,paragraphs:["隔离验证"]};
      return send({...policy,sha256:media.sha(JSON.stringify(policy))});
    }
    if(route==="/api/auth/login")return send({token:cred});
    assert.equal(req.headers.Authorization,"Bearer "+cred);
    if(route==="/api/pet-production/owner/list")return send({projects:[],grants:[]});
    if(route==="/api/pet-library/catalog")return send({pets:[{id:"public",name:p.name}]});
    if(route==="/api/auth/logout")return send({});
    throw Error("not intended");
  });
  assert.equal((await result.dispatch("progress",fixed)).state,"new");
  await assert.rejects(result.dispatch("prepare",{...fixed,digest:media.sha("other")}));
  assert.equal(requests.length,0);
  const body=async()=>({...fixed,ticket:(await result.dispatch("prepare",fixed)).ticket,source:"本人测试素材",
    username:"isolated",password:randomUUID(),accepted:true,confirmed:true});
  const before=await body();
  await assert.rejects(result.dispatch("review",before));
  await assert.rejects(result.dispatch("save",{...before,accepted:false}));
  await assert.rejects(result.dispatch("save",{...before,confirmed:false}));
  await assert.rejects(result.dispatch("save",{...before,source:"Bearer "+randomUUID()}));
  agreementVersion="2";
  await assert.rejects(result.dispatch("save",before),/条款/);
  assert(!requests.includes("/api/auth/login"));
  const valid=await body();
  await assert.rejects(result.dispatch("save",valid),/同名/);
  await assert.rejects(result.dispatch("save",valid),/确认已失效/);
  assert.equal(requests.filter(v=>v==="/api/auth/login").length,1);
  assert.equal(requests.at(-1),"/api/auth/logout");
  assert(!requests.some(v=>/grant|create|submit|upload/.test(v)));
  assert.equal(fs.readdirSync(result.dir).length,0);
  assert.equal(valid.password,"");
});

function batchFixture(t,target="academy"){
  const fixture=setup(t,target), {s,d,id,job,file,image,video}=fixture;
  mockProbe(t);
  t.mock.method(media,"validateClassroom",()=>{});
  const seed=s.attach(id,{kind:job.kind,slot:job.slot,jobId:job.id},file).assets[0];
  s.review(id,{assetId:seed.id,state:"approved",note:"local",identityConfirmed:true,qualityConfirmed:true});
  const plan=(...slots)=>({
    projectId:id,revision:s.read(id).revision,minutes:15,confirm:true,
    tasks:slots.map(slot=>{
      const j=s.read(id).jobs.find(x=>x.slot===slot);
      return {jobId:j.id,workerId:(j.kind==="image"?image:video).id};
    })
  });
  const issueBatch=(...slots)=>d.owner("assign-batch",plan(...slots)).batch;
  return {...fixture,seed,plan,issueBatch};
}
test("one batch reserves exactly the checked jobs atomically, including Class prerequisites",t=>{
  const {s,d,p,id,plan,key,key2,video}=batchFixture(t,"classroom");
  const data=plan("base-1","base-2","academy-10");
  for(const invalid of [
    {...data,revision:p.revision},{...data,confirm:false},{...data,minutes:300},{...data,reference:"bad"},
    plan("base-1","academy-1"),plan("base-2","base-2"),plan("base-2"),
    {...data,tasks:[data.tasks[0],{...data.tasks[1],workerId:video.id}]},
    {...data,tasks:Array(21).fill(data.tasks[0])}
  ])assert.throws(()=>d.owner("assign-batch",invalid));
  assert.equal(s.read(id).revision,data.revision);
  const {batch,revision}=d.owner("assign-batch",data);
  assert.equal(revision,data.revision+1);
  assert.throws(()=>d.owner("assign-batch",data));
  assert.deepEqual(d.inbox(key).items.map(i=>i.batch),[batch,batch,batch]);
  assert(!d.inbox(key2).items.length);
  assert.throws(()=>d.next(key2,id,batch),{status:403});
  assert.throws(()=>d.next(key,id,undefined),{status:400});
  assert.throws(()=>d.work(key,id,d.inbox(key).items[2].grant));
  assert.equal(d.next(key,id,batch).slot,"base-1");
});
test("batch survives restart, isolates role, follows original order and won't deliver after recall",async t=>{
  const {s,d,id,issueBatch,key,key2,dir,file}=batchFixture(t);
  const batch=issueBatch("juvenile","egg","petting");
  const a=d.next(key,id,batch), b=d.next(key2,id,batch);
  assert.equal(a.slot,"egg");assert.equal(b.slot,"petting");assert.equal(a.batchSize,2);
  assert.throws(()=>d.work(key,id,b.grant));
  const originalRevision=s.read(id).revision;
  const bridge=createBridge({studioEntry:path.resolve("scripts/studio.cjs"),workspace:s.home,artifactRoot:dir,agentProfile:key});
  const opts={projectId:id,data:JSON.stringify({batch})};
  for(const wrong of [{batch,grant:b.grant},{grant:b.grant},{batch,profile:key2},{batch:"-"}])
    await assert.rejects(bridge.run("agent-next",{...opts,data:JSON.stringify(wrong)}));
  const first=await bridge.run("agent-next",opts);
  assert.equal(first.resume,true);assert.equal(first.grant,a.grant);
  assert.equal(s.read(id).revision,originalRevision);
  fs.writeFileSync(file,"egg");
  const delivery=d.deliver(key,id,a.grant,file);
  assert.deepEqual(d.deliver(key,id,a.grant,file),delivery);
  const next=d.next(key,id,batch);
  assert.equal(next.slot,"juvenile");
  assert.throws(()=>d.owner("revoke-batch",{projectId:id,batch}));
  d.owner("revoke-batch",{projectId:id,batch,confirm:true});
  assert.throws(()=>d.deliver(key,id,next.grant,file));
  assert.throws(()=>d.next(key2,id,batch));
  assert.equal(d.next(key,id,batch).state,"stopped");
  assert.equal(d.inbox(key).items[0].assetId,delivery.assetId);
  assert.equal(s.read(id).assets.length,2);
  assert.throws(()=>d.owner("revoke-batch",{projectId:id,batch,confirm:true}));
});
test("batch stops on completion, revoked references and global pause without claiming other jobs", t=>{
  const {s,d,id,issueBatch,key,file,seed}=batchFixture(t);
  const batch=issueBatch("egg","baby");
  for(const slot of ["egg","baby"]){
    const task=d.next(key,id,batch);
    assert.equal(task.slot,slot);
    fs.writeFileSync(file,slot);d.deliver(key,id,task.grant,file);
  }
  const second=issueBatch("juvenile","ultimate");
  assert.deepEqual(d.next(key,id,batch),{batch,projectId:id,state:"done",delivered:2});
  const active=d.next(key,id,second);
  s.review(id,{assetId:seed.id,state:"rejected",note:"withdraw"});
  assert.throws(()=>d.deliver(key,id,active.grant,file));
  assert.throws(()=>d.next(key,id,second));
  d.owner("pause",{});d.owner("resume",{});
  assert.throws(()=>d.next(key,id,second),{status:403});
  assert.equal(d.inbox(key).items.filter(x=>x.state==="stopped").length,2);
});

for(const target of ["academy","classroom"])test("local contribution preserves "+target+" history without double counting or platform rewards",async t=>{
  const {s,d,id,key,key2}=editionFixture(t,target);
  const results=new AgentResults(d,null,null);
  const read=()=>results.dispatch("contributions",{projectId:id,revision:s.read(id).revision});
  const original=s.read(id),e=original.assets.find(a=>a.agent);
  const first=await read();
  assert.equal(first.authors.length,1);
  assert.equal(first.authors[0].adopted,1);
  assert(first.draft.includes("AI 协作"));
  assert(!first.draft.includes(e.agent.name));
  assert.equal(first.rows[0].skill,target==="academy"?"成长形态":"基础成长");
  assert.deepEqual(first.rows[0].versions,[1]);
  assert.deepEqual(s.read(id),original);
  s.publish(id,{});
  await assert.rejects(results.dispatch("contributions",{projectId:id,revision:original.revision}));
  const next=await read();
  assert.equal(next.rows.length,1);
  assert.equal(next.authors[0].delivered,1);
  assert.deepEqual(next.rows[0].versions,[1,2]);
  assert.equal(next.authors[0].adopted,1);
  assert(!JSON.stringify(d.inbox(key)).includes("adopted"));
  assert(!d.inbox(key2).items.length);
  s.unpublish(id,{});
  const hidden=await read();
  assert.equal(hidden.authors[0].adopted,0);
  assert.equal(hidden.draft,null);
  s.publish(id,{});
  s.review(id,{assetId:e.id,state:"rejected",note:"请返工"});
  const revoked=await read();
  assert.equal(revoked.authors[0].adopted,0);assert.equal(revoked.authors[0].approved,0);
  assert.equal(revoked.draft,null);assert(revoked.rows[0].canRetry);
  assert.deepEqual(revoked.rows[0].versions,[1,2,3]);
  s.retry(id,{jobId:revoked.rows[0].jobId});
  const last=await read();
  assert(!last.rows[0].canRetry&&last.rows[0].rework);
  assert(!JSON.stringify(last).includes("请返工"));
  s.change(id,undefined,p=>{p.assets.find(v=>v.id===e.id).agent.grant=randomUUID();return {type:"fixture"};});
  const bad=await read();
  assert.equal(bad.unmatched,1);assert.equal(bad.rows.length,0);
});

test("activity only after verified publication, isolated consent, derived slots, stop, expiry and unknown outcomes", async t=>{
  const {s,d,p,version,key}=editionFixture(t);
  const hs=new AcademyOutfits({}), handler=new AgentResults(d,null,hs);
  const workId=randomUUID(),session=randomUUID(),token=randomUUID();
  const row={id:workId,name:p.name,revision:15,state:"published",petId:"current",images:5,videos:4,outfits:[]};
  const proof={...row,state:"approved",assets:Object.fromEntries(p.assets.map(a=>[a.slot,{bytes:a.bytes,sha256:a.sha256}]))};
  hs.sessions.set(session,{id:session,token,local:null});
  t.after(()=>clearTimeout(hs.sessions.get(session)?.timer));
  const adopted=p.jobs.find(j=>j.agent).slot, requests=[];
  let drop=false;
  t.mock.method(globalThis,"fetch",async(url,options)=>{
    assert.equal(options.headers.Authorization,"Bearer "+token);
    const r=new URL(url).pathname;
    const send=data=>Response.json({code:0,data});
    if(r.endsWith("creator/projects"))return send({items:[row]});
    if(r.endsWith("owner/detail"))return send(proof);
    const body=JSON.parse(options.body);requests.push(body);
    const old=row.activity;
    if(r.endsWith("/activity-submit")){
      row.activity={...old,id:randomUUID(),slots:body.slots,revision:old.revision+1,status:"pending"};
      if(drop)throw Error("unconfirmed");
      return send(row.activity);
    }
    assert(r.endsWith("/activity-withdraw"));
    assert.equal(body.id,old.id);
    row.activity={...old,status:"withdrawn",revision:old.revision+1};return send(row.activity);
  });
  const check=()=>handler.dispatch("result",{...version(),session,workId});
  const post=(r,patch={})=>handler.dispatch("activity",{...version(),ticket:r.ticket,confirm:true,intent:"submit",...patch});
  await assert.rejects(post(await check()),{status:403});
  row.activity={protocol:1,status:"new",revision:0,slots:[],available:true};
  const first=await check();
  assert(!JSON.stringify(first).includes(token));
  assert.deepEqual(first.activity.adopted,[adopted]);
  await assert.rejects(post(first,{confirm:false}),{status:403});
  handler.previews.get(p.id).expires=0;
  await assert.rejects(post(first),{status:403});
  const second=await check();d.owner("pause",{});d.owner("resume",{});
  await assert.rejects(post(second),{status:403});
  assert.equal(requests.length,0);
  const fresh=await check();drop=true;
  await assert.rejects(post(fresh,{slots:["egg","feeding"],workId:randomUUID(),label:"private"}),{status:502});
  await assert.rejects(post(fresh),{status:403});
  assert.deepEqual(requests,[{protocol:1,confirmed:true,work:workId,revision:0,slots:[adopted],version:15,disclosure:"author-ai-v1"}]);
  const pending=await check();
  assert.equal(pending.activity.status,"pending");
  d.owner("pause",{});
  const receipt=await post(pending,{intent:"withdraw"});
  assert.equal(receipt.status,"withdrawn");
  assert.equal(requests.length,2);
  assert(!d.inbox(key).items.some(j=>j.platformResult));
  assert.equal(s.read(p.id).revision,p.revision);
});
