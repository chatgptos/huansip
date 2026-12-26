"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs"), path=require("node:path"), os=require("node:os"), vm=require("node:vm");
const {Studio}=require("../scripts/lib/store.cjs");
const {PetInsights}=require("../scripts/lib/pet-insights.cjs");
const {ClassInsights,AcademyInsights}=require("../scripts/lib/insight-sources.cjs");
const {ClassSession}=require("../scripts/lib/class-session.cjs");
const {official}=require("../scripts/academy-agent.cjs");
const cid="f".repeat(32), aid="fox-r1-studio";
const classBody={platform:"classroom"}, academyBody={platform:"academy"};
function setup(t) {
  const home=fs.mkdtempSync(path.join(os.tmpdir(),"huansip-insights-"));
  t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
  const store=new Studio(home);
  const p=store.create({id:"fox",name:"同名",identity:"Only the local edition ID may attach this project."});
  store.change(p.id,1,project=>{
    project.published={version:1,id:"old",at:project.createdAt};
    return {type:"published-local"};
  });
  const remote={id:cid,name:"同名",review_status:"pending",visibility:"published",live:false,
    revision:3,support_count:0,reservation_count:null,draft:{version_id:"v1",identity:"not for storage"}};
  const session=new ClassSession();
  session.ready=()=>true;
  let calls=[];
  session.request=async(route,method="GET")=>{
    assert.equal(method,"GET");
    calls.push(route);
    if(route==="/auth/me") return {user:{id:1,username:"private-account",license:{workspace_id:"hidden"}}};
    if(route==="/developer/community/self") return {contribution:{projects:1,hearts:5,style_expectations:6}};
    assert.equal(route,"/developer/community/projects?size=100&page=1");
    return {page:1,pages:1,total:1,items:[remote]};
  };
  const drafts={api:session};
  const academy=new AcademyInsights();
  const reply={isAdmin:true,pets:[
    {id:aid,name:"同名",likeCount:4,settings:{directoryVisible:true,rightsStatus:"original"}},
    {id:"blocked",settings:{directoryVisible:true,rightsStatus:"blocked"}},
    {id:"hidden",settings:{directoryVisible:false}},
    {id:"same-name",name:"同名",settings:{directoryVisible:true},liked:true}
  ],feedback:[{id:"7b85b489-80aa-49a7-a472-59660f380987",petId:aid,status:"open",category:"image",
     createdAt:"2026-09-15T00:00:00.000Z",userId:"person",description:"private",contact:"private"}]};
  academy.page={url:()=>official,isClosed:()=>false,evaluate:async(fn,args)=>{
    const context={args,location:{origin:official},localStorage:{getItem:()=>"unexported"},
      window:{},AbortSignal,fetch:async(route,o)=>{
        assert.equal(o.method,"POST");
        assert.equal(o.mode,"same-origin");
        assert.equal(o.redirect,"error");
        calls.push(route);
        assert.ok(["/api/pet-library/catalog","/api/pet-library/admin-feedbacks"].includes(route));
        return {ok:true,json:async()=>({code:0,data:route.endsWith("/catalog") ? reply : {items:reply.feedback}})};
      }};
    return JSON.parse(JSON.stringify(await vm.runInNewContext("("+fn+")(args)",context)));
  }};
  const sources={academy,classroom:new ClassInsights(drafts)};
  let now=Date.parse("2026-01-01T00:00:00Z");
  const center=new PetInsights(store,drafts,sources,()=>now);
  const dir=path.join(home,"pet-insights-v1");
  const data=()=>fs.readdirSync(dir).map(f=>fs.readFileSync(path.join(dir,f),"utf8")).join("");
  return {center,remote,session,store,reply,drafts,calls,sources,dir,data,step:(ms=6000)=>now+=ms};
}
test("Class reads only owned pages, zero and unknown are distinct, account totals never attributed to a pet",async t=>{
  const f=setup(t);
  const a=await f.center.dispatch("collect",classBody);
  assert.equal(a.rows[0].localId,null);
  assert.deepEqual(a.rows[0].values,{support:0,reservations:null});
  assert.equal(a.rows[0].live,false);
  assert.equal(a.contributor.values.hearts,5);
  assert.equal(a.contributor.values.style_expectations,6);
  assert.doesNotMatch(JSON.stringify(a)+f.data(),/private-account|hidden|not for storage/);
  await assert.rejects(f.center.dispatch("collect",classBody),e=>e.status===429);
  assert.equal(f.calls.length,5);
});
test("Academy joins exact local export ID only, filters hidden pets, feedback is restricted, transient and redacted",async t=>{
  const f=setup(t);
  const a=await f.center.dispatch("collect",academyBody);
  assert.equal(a.rows.length,2);
  assert.equal(a.rows[0].localId,"fox");
  assert.equal(a.rows[1].localId,null);
  assert.equal(a.rows[1].values.likes,null);
  assert.deepEqual(f.calls,["/api/pet-library/catalog"]);
  const b=await f.center.dispatch("collect",{...academyBody,withFeedback:true});
  assert.equal(b.feedback[0].category,"image");
  assert.doesNotMatch(JSON.stringify(b),/unexported|private|person|description|contact/);
  assert.doesNotMatch(f.data(),/7b85b489|feedback|private|person|description|contact/);
  f.reply.isAdmin=false;
  f.step();
  const c=await f.center.dispatch("collect",{...academyBody,withFeedback:true});
  assert.equal(c.feedback,null);
  assert.equal(f.calls.filter(c=>c.endsWith("feedbacks")).length,1);
});
test("Explicit reversible links are account-scoped, bounded and cannot alter project or publication",async t=>{
  const f=setup(t);
  const old=f.store.read("fox");
  const {run}=await f.center.dispatch("collect",classBody);
  const body={...classBody,run,workId:cid,projectId:"fox"};
  await assert.rejects(f.center.dispatch("link",{...body,workId:aid}),e=>e.status===409);
  await assert.rejects(f.center.dispatch("link",{...body,projectId:"../../"}),e=>e.status===404);
  await f.center.dispatch("link",body);
  f.step();
  const next=await f.center.dispatch("collect",classBody);
  assert.equal(next.rows[0].localId,"fox");
  await assert.rejects(f.center.dispatch("link",body),e=>e.status===409);
  const oldRequest=f.session.request;
  f.session.request=async p=>p==="/auth/me"?{user:{username:"second",id:2}}:oldRequest(p);
  f.step(86400000);
  const other=await f.center.dispatch("collect",classBody);
  assert.equal(other.rows[0].localId,null);
  assert.equal(other.rows[0].history.length,1);
  f.session.request=oldRequest;
  f.step();
  const again=await f.center.dispatch("collect",classBody);
  await f.center.dispatch("link",{...body,run:again.run,projectId:null});
  f.step();
  assert.equal((await f.center.dispatch("collect",classBody)).rows[0].localId,null);
  assert.deepEqual(f.store.read("fox"),old);
});
test("UTC daily snapshots replace, later days append, failures on one site never advance the other",async t=>{
  const f=setup(t);
  await f.center.dispatch("collect",classBody);
  f.step(); f.remote.support_count=14;
  const a=await f.center.dispatch("collect",classBody);
  assert.equal(a.rows[0].history.length,1);
  f.step(86400000);f.remote.support_count=7;
  const b=await f.center.dispatch("collect",classBody);
  assert.deepEqual(b.rows[0].history.map(r=>r.values.support),[14,7]);
  const last=f.data();
  f.step();
  f.session.listForInsights=async()=>({items:[f.remote,f.remote],page:1,pages:1,total:2});
  await assert.rejects(f.center.dispatch("collect",classBody),/重复/);
  assert.equal(f.data(),last);
  assert.equal((await f.center.dispatch("collect",academyBody)).rows[0].values.likes,4);
});
test("Disconnects, partial pages, account changes, concurrent refresh and active publishing are fail closed",async t=>{
  const f=setup(t);
  f.drafts.batch={running:"task"};
  await assert.rejects(f.center.dispatch("collect",classBody),e=>e.status===409);
  await assert.rejects(f.center.dispatch("open",classBody),e=>e.status===409);
  f.drafts.batch={};
  f.step();
  f.session.listForInsights=async()=>({items:[],page:1,pages:1,total:1});
  await assert.rejects(f.center.dispatch("collect",classBody),/不一致/);
  f.step();
  let release;
  f.session.listForInsights=()=>new Promise(resolve=>release=resolve);
  const pending=f.center.dispatch("collect",classBody);
  await new Promise(resolve=>setImmediate(resolve));
  await assert.rejects(f.center.dispatch("collect",classBody),e=>e.status===409);
  f.drafts.owner="changed";
  release({items:[f.remote],page:1,pages:1,total:1});
  await assert.rejects(pending,e=>e.status===401);
  f.step();
  f.session.ready=()=>false;
  await assert.rejects(f.center.dispatch("collect",classBody),e=>e.status===401);
  assert.equal(fs.existsSync(f.dir),false);
  await assert.rejects(f.center.dispatch("collect",{platform:"__proto__"}),e=>e.status===400);
});
test("Corrupt cache is preserved and a stale mapping cannot replace another run",async t=>{
  const f=setup(t);
  const {run}=await f.center.dispatch("collect",classBody);
  f.step(901000);
  await assert.rejects(f.center.dispatch("link",{...classBody,run,workId:cid,projectId:"fox"}),e=>e.status===409);
  const file=path.join(f.dir,fs.readdirSync(f.dir)[0]);
  fs.writeFileSync(file,"{");
  await assert.rejects(f.center.dispatch("collect",classBody),e=>e.status===409);
  assert.equal(fs.readFileSync(file,"utf8"),"{");
});
