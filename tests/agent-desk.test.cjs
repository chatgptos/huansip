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
