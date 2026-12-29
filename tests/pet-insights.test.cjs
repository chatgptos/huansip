"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs"), path=require("node:path"), os=require("node:os"), vm=require("node:vm");
const {Studio}=require("../scripts/lib/store.cjs");
const {PetInsights}=require("../scripts/lib/pet-insights.cjs");
const {ClassInsights,ClassPublicInsights,AcademyInsights}=require("../scripts/lib/insight-sources.cjs");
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
  const reply={viewer:"isolated-principal-1",isAdmin:true,pets:[
    {id:aid,name:"同名",likeCount:4,settings:{directoryVisible:true,rightsStatus:"original"}},
    {id:"blocked",settings:{directoryVisible:true,rightsStatus:"blocked"}},
    {id:"hidden",settings:{directoryVisible:false}},
    {id:"same-name",name:"同名",settings:{directoryVisible:true},liked:true}
  ],feedback:[{id:"7b85b489-80aa-49a7-a472-59660f380987",petId:aid,status:"open",category:"image",
     createdAt:"2026-09-15T00:00:00.000Z",userId:"person",description:"private",contact:"private"}]};
  academy.page={url:()=>official,isClosed:()=>false,evaluate:async(fn,args)=>{
    const context={args,location:{origin:official},localStorage:{getItem:()=>reply.session??"unexported"},
      crypto:require("node:crypto").webcrypto,TextEncoder,
      window:{},AbortSignal,fetch:async(route,o)=>{
        assert.equal(o.method,"POST");
        assert.equal(o.mode,"same-origin");
        assert.equal(o.redirect,"error");
        calls.push(route);
        if(route==="/api/auth/verify") {
          assert.deepEqual(JSON.parse(o.body),{});
          if(reply.switchDuringVerify) reply.session="new-test-session";
          return {ok:true,json:async()=>({code:0,data:{ok:true,userId:reply.viewer,username:"private-account"}})};
        }
        if(reply.feedbackFailure && route.endsWith("admin-feedbacks"))
          return {ok:false,status:reply.feedbackFailure};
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
  assert.deepEqual(f.calls,["/api/auth/verify","/api/pet-library/catalog"]);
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

const pub={...classBody,audience:"public"};
const publicItem={id:cid,name:"同名",author_name:"public-author",has_public_version:true,
  visibility:"published",live:true,review_status:"pending",support_count:10,reservation_count:0,
  growth_count:10,outfit_count:1,updated_at:1798337000,draft:{version_id:"secret-draft"},revision:5,review_note:"secret-note",
  thumbnail:"https://img.bjcwyuan.com/class/api/pet-assets/"+"1".repeat(64)+".webp"};
function response(items,page=1,pages=1,total=items.length) {
  return {status:200,json:async()=>({items,page,pages,total})};
}
test("Class public browser is independent of login, manual links, and private revision history",async t=>{
  const f=setup(t);
  let reads=0;
  f.sources.classPublic=new ClassPublicInsights(f.drafts,async (url,options)=>{
    reads++;
    const expected="https://class.bjcwyuan.com/api/community-public/projects?page=";
    assert.equal(url,expected+reads);
    assert.equal(options.credentials,"omit");
    assert.equal(options.headers,undefined);
    assert.equal(options.redirect,"error");
    assert.equal(options.method||"GET","GET");
    return response([reads===1 ? publicItem : {...publicItem,id:"e".repeat(32),visibility:"preview",
      live:false,support_count:undefined,thumbnail:publicItem.thumbnail+"?query=blocked"}],reads,2,2);
  });
  assert.equal((await f.center.dispatch("progress",pub)).state,"idle");
  const a=await f.center.dispatch("collect",pub);
  assert.equal(a.platform,"classroom");
  assert.equal(a.audience,"public");
  assert.equal(a.rows[0].localId,null);
  assert.equal(a.rows[0].thumbnail,publicItem.thumbnail);
  assert.equal(a.rows[0].growth,10);
  assert.equal(Date.parse(a.rows[0].updatedAt),1798337000000);
  assert.equal(a.rows[0].outfits,1);
  assert.equal(a.rows[1].thumbnail,null);
  assert.equal(a.rows[1].values.support,null);
  assert.equal(a.rows[0].values.reservations,0);
  assert.equal(a.rows[0].live,true);
  assert.doesNotMatch(JSON.stringify(a),/secret-|version_id|pending|blocked/);
  assert.doesNotMatch(f.data(),/public-author|secret-|thumbnail|同名/);
  assert.equal(f.calls.length,0);
  assert.equal((await f.center.dispatch("collect",pub)).run,a.run);
  assert.equal(reads,2);
  const mine=await f.center.dispatch("collect",classBody);
  assert.equal(fs.readdirSync(f.dir).length,2);
  assert.equal(mine.rows[0].values.support,0);
  for(const action of ["link","open"]) await assert.rejects(f.center.dispatch(action,pub),e=>e.status===400);
  await assert.rejects(f.center.dispatch("link",{...classBody,run:a.run,workId:cid,projectId:"fox"}),e=>e.status===409);
  await f.center.dispatch("clear",pub);
  await f.center.dispatch("link",{...classBody,run:mine.run,workId:cid,projectId:"fox"});
  await assert.rejects(f.center.dispatch("collect",{platform:"academy",audience:"public"}),e=>e.status===400);
});
test("Class public refresh aborts on changed catalog, hidden rows, rate limit or an active upload",async t=>{
  const f=setup(t);
  let next=response([publicItem]),reads=0;
  f.sources.classPublic=new ClassPublicInsights(f.drafts,async()=>{reads++;return next;});
  const run=()=>f.center.dispatch("collect",pub);
  await run();
  const first=f.data();
  f.step(61000);
  f.drafts.batch={pending:true};
  await assert.rejects(run(),e=>e.status===409);
  assert.equal(reads,1);
  f.drafts.batch=null;
  for(const failure of [response([publicItem,publicItem]),response([publicItem],1,1,2),
    response([{...publicItem,visibility:"private"}]),response([{...publicItem,has_public_version:false}]),
    {status:429},{status:302}]) {
    f.step();
    next=failure;
    await assert.rejects(run(),e=>failure.status!==429 || e.status===429);
    assert.equal(f.data(),first);
  }
  f.step(86400000);
  next=response([{...publicItem,support_count:11,thumbnail:"/api/community-public/projects/"+cid+"/image/10"}]);
  const b=await run();
  assert.deepEqual(b.rows[0].history.map(i=>i.values.support),[10,11]);
  assert(b.rows[0].thumbnail.startsWith("https://class.bjcwyuan.com/"));
});
test("a Class upload starting during pagination cancels remaining public reads",async t=>{
  const f=setup(t);
  let reads=0;
  f.sources.classPublic=new ClassPublicInsights(f.drafts,async()=>{
    reads++;
    f.drafts.busy=true;
    return response([publicItem],1,2,2);
  });
  const active=f.center.dispatch("collect",pub);
  await assert.rejects(f.center.dispatch("collect",pub),e=>e.status===409);
  await assert.rejects(active,e=>e.status===409);
  assert.equal(reads,1);
  assert(!fs.existsSync(f.dir));
});

test("Same-day comparison uses only the last complete list, never popularity brought by new rows",async t=>{
  const f=setup(t);
  let items=[publicItem,{...publicItem,id:"b".repeat(32),support_count:100},
    {...publicItem,id:"c".repeat(32),support_count:null,reservation_count:3}];
  f.sources.classPublic=new ClassPublicInsights(f.drafts,async()=>response(items));
  const collect=()=>f.center.dispatch("collect",pub);
  const one=await collect();
  assert.equal(one.sample.from,null);
  assert.equal(one.rows[0].change,null);
  assert.deepEqual(one.metrics,{support:"爱心",reservations:"预约"});
  f.step(61000);
  items=[{...publicItem,support_count:8,reservation_count:1},
    {...items[2],support_count:10,reservation_count:5},
    {...publicItem,id:"d".repeat(32),support_count:500}];
  const two=await collect();
  assert.equal(two.sample.from,one.at);
  assert.equal(two.sample.matched,2);
  assert.equal(two.sample.entered,1);
  assert.equal(two.sample.missing,1);
  assert.deepEqual(two.sample.counters.support,{matched:1,net:-2,increased:0,decreased:1});
  assert.deepEqual(two.sample.counters.reservations,{matched:2,net:3,increased:2,decreased:0});
  assert.deepEqual(two.rows[0].change,{entered:false,delta:{support:-2,reservations:1}});
  assert.equal(two.rows[1].change.delta.support,null);
  assert.equal(two.rows[2].change.entered,true);
  assert.equal(two.rows[2].change.delta.support,null);
  assert.equal(two.rows[0].history.length,1);
  assert.equal((await collect()).readings.length,2);
  f.step(61000);
  items=[{...publicItem,id:"b".repeat(32),support_count:200}];
  const three=await collect();
  assert.equal(three.rows[0].change.entered,true);
  assert.equal(three.sample.counters.support.net,null);
  assert.doesNotMatch(JSON.stringify(three.readings),/同名|public-author|thumbnail|[0-9a-f]{32}/);
  f.step(61000);
  items=[];
  const empty=await collect();
  assert.equal(empty.sample.missing,1);
  assert.equal(empty.sample.entered,0);
  assert.equal(empty.sample.counters.support.net,null);
});

test("The previous release is readable after restart, failures preserve it and summaries stay bounded",async t=>{
  const f=setup(t);
  await f.center.dispatch("collect",classBody);
  const file=path.join(f.dir,fs.readdirSync(f.dir)[0]);
  const index=JSON.parse(fs.readFileSync(file,"utf8"));
  delete index.readings;
  fs.writeFileSync(file,JSON.stringify(index));
  const before=f.data();
  f.step();
  f.drafts.busy=true;
  await assert.rejects(f.center.dispatch("collect",classBody));
  assert.equal(f.data(),before);
  f.drafts.busy=false;
  const center=new PetInsights(f.store,f.drafts,f.sources,f.center.clock);
  let last;
  for(let i=1;i<=22;i++){
    f.step();
    f.remote.support_count=i;
    last=await center.dispatch("collect",classBody);
    assert.equal(last.sample.counters.support.net,1);
    assert.equal(last.readings.length,Math.min(i+1,20));
  }
  assert.equal(last.rows[0].history.length,1);
  assert.equal(last.comparisons.length,19);
  assert.equal(last.rows[0].trace.length,19);
  assert.equal(last.comparisons.at(-1).counters.support.net,19);
  assert.equal(last.rows[0].trace.at(-1).values.support,3);
  assert.equal(JSON.parse(f.data()).intraday.length,19);
  assert.doesNotMatch(f.data(),/private-account|hidden|not for storage/);
});

test("Academy and Class retain distinct scope, and a changed account has no preceding observation",async t=>{
  const f=setup(t);
  await f.center.dispatch("collect",classBody);
  const first=await f.center.dispatch("collect",academyBody);
  assert.equal(first.sample.from,null);
  assert.deepEqual(first.metrics,{likes:"喜欢"});
  f.step();
  f.reply.pets[0].likeCount=9;
  const change=await f.center.dispatch("collect",academyBody);
  assert.equal(change.sample.counters.likes.net,5);
  assert.equal(change.sample.counters.likes.matched,1);
  const primary=await f.center.dispatch("collect",classBody);
  assert.equal(primary.sample.counters.support.net,0);
  f.step();
  const account=f.session.identify.bind(f.session);
  f.session.identify=async options=>({...await account(options),owner:"other-scope"});
  const different=await f.center.dispatch("collect",classBody);
  assert.equal(different.sample.from,null);
  assert.deepEqual(different.comparisons,[]);
  assert.deepEqual(different.rows[0].trace,[]);
  assert.equal(different.readings.length,1);
  assert.equal(different.rows[0].change,null);
});

function observedTab(page={}) {
  const {EventEmitter}=require("node:events");
  const {watchLogin}=require("../scripts/lib/official-window.cjs");
  const main={};
  const tab=Object.assign(new EventEmitter(),page,{mainFrame:()=>main});
  watchLogin(tab,official);
  function signal(route="login", status=200, origin=official, frame=main, method="POST") {
    tab.emit("response",{url:()=>origin+"/api/auth/"+route,request:()=>({frame:()=>frame,method:()=>method}),
      ok:()=>status===200,status:()=>status});
  }
  return {tab,signal};
}
test("Window signals do not prove authorization, logout or another sign-in invalidates the run",async t=>{
  const f=setup(t);
  const {tab,signal}=observedTab(f.sources.academy.page);
  f.sources.academy.page=tab;
  const status=run=>f.center.dispatch("progress",{...academyBody,run});
  for(const args of [["login",401],["login",200,"https://example.org"],["login",200,official,{}],
    ["login",200,official,undefined,"GET"],["me",200]]){
    signal(...args);
    assert.equal((await status()).connection,"waiting");
  }
  signal();
  assert.equal((await status()).connection,"detected");
  assert.deepEqual(f.calls,[]);
  assert.equal(fs.existsSync(f.dir),false);
  const {run}=await f.center.dispatch("collect",academyBody);
  assert.equal((await status(run)).connection,"verified");
  assert.equal((await status(run)).current,true);
  assert.equal((await status("stale")).current,false);
  signal("logout");
  assert.equal((await status(run)).connection,"expired");
  signal();
  assert.equal((await status(run)).current,false);
  await assert.rejects(f.center.dispatch("link",{...academyBody,run,workId:aid,projectId:"fox"}),e=>e.status===409);
  tab.isClosed=()=>true;
  assert.equal((await status(run)).connection,"closed");
});
test("Auth change during a read cancels snapshot persistence, before any work is linked",async t=>{
  const f=setup(t);
  const {tab,signal}=observedTab(f.sources.academy.page);
  f.sources.academy.page=tab;
  const evaluate=tab.evaluate;
  tab.evaluate=async(...args)=>{signal();return evaluate(...args);};
  await assert.rejects(f.center.dispatch("collect",academyBody),e=>e.status===401);
  assert.equal(fs.existsSync(f.dir),false);
});
test("A failed login or denied list is not reported as a successful read or a platform error body",async t=>{
  const f=setup(t);
  const {tab,signal}=observedTab(f.sources.academy.page);
  f.sources.academy.page=tab;
  signal();
  const evaluate=tab.evaluate;
  tab.evaluate=async()=>({error:401,detail:"private-details"});
  await assert.rejects(f.center.dispatch("collect",academyBody),e=>e.status===401 && /登录/.test(e.message));
  assert.equal((await f.center.dispatch("progress",academyBody)).connection,"expired");
  signal();
  tab.evaluate=evaluate;
  await f.center.dispatch("collect",academyBody);
  f.session.identify=async()=>{throw Object.assign(Error("private-details"),{status:403});};
  await assert.rejects(f.center.dispatch("collect",classBody),e=>e.status===403 && /Class/.test(e.message) && !e.message.includes("private-details"));
  assert.equal((await f.center.dispatch("progress",classBody)).current,false);
});

test("Complete comparisons survive a restart across the UTC day, including disappearance and unknown counts",async t=>{
  const f=setup(t);
  let items=[publicItem,{...publicItem,id:"a".repeat(32),support_count:null}];
  f.sources.classPublic=new ClassPublicInsights(f.drafts,async()=>response(items));
  const first=await f.center.dispatch("collect",pub);
  f.step(62000);
  items=[{...publicItem,id:"b".repeat(32),support_count:1234}];
  const next=await f.center.dispatch("collect",pub);
  f.step(86400000);
  const load=()=>new PetInsights(f.store,f.drafts,f.sources,f.center.clock).dispatch("collect",pub);
  items=[{...publicItem,support_count:7},{...publicItem,id:"a".repeat(32),support_count:42}];
  const third=await load();
  assert.deepEqual(third.comparisons.map(p=>p.from),[next.at,first.at]);
  assert.equal(third.sample.counters.support.net,null);
  assert.equal(third.comparisons[1].counters.support.net,-3);
  assert.equal(third.comparisons[1].counters.support.matched,1);
  assert.equal(third.rows[0].trace[0].entered,true);
  assert.equal(third.rows[0].trace[1].values.support,10);
  assert.equal(third.rows[1].trace[1].values.support,null);
  assert.equal(third.rows[1].trace[1].delta.support,null);
  assert(!JSON.stringify(third).includes("b".repeat(32)));
  f.step(65000);
  items[0].support_count=12;
  const fourth=await load();
  assert.deepEqual(fourth.rows[0].trace.map(p=>p.delta.support),[5,null,2]);
  assert.equal(fourth.rows[0].history.length,2);
  assert.equal(fourth.comparisons.at(-1).counters.support.net,2);
  assert.equal(fourth.readings.at(-1).counters.support.net,5);
});
test("Older aggregate-only readings are kept in the log, never converted into made-up points",async t=>{
  const f=setup(t);
  const first=await f.center.dispatch("collect",classBody);
  f.step();
  const next=await f.center.dispatch("collect",classBody);
  const file=path.join(f.dir,fs.readdirSync(f.dir)[0]);
  const index=JSON.parse(fs.readFileSync(file,"utf8"));
  delete index.intraday;
  fs.writeFileSync(file,JSON.stringify(index));
  f.step();
  const current=await f.center.dispatch("collect",classBody);
  assert.equal(current.readings[0].at,first.at);
  assert.deepEqual(current.comparisons.map(c=>c.from),[next.at]);
  assert.equal(current.rows[0].trace.length,1);
  f.step(91*86400000);
  const expired=await f.center.dispatch("collect",classBody);
  assert.deepEqual(expired.comparisons,[]);
  assert.equal(expired.sample.from,null);
  assert.equal(expired.readings.length,1);
});

test("Academy keeps links and comparisons separate across users, sessions and unscoped legacy snapshots",async t=>{
  const f=setup(t);
  // rc.6 stored a catalog without proof of ownership. Do not inherit its links.
  const legacyKey=require("node:crypto").createHash("sha256")
    .update(JSON.stringify(["pet-insights-v1","academy","visible-catalog"])).digest("hex");
  fs.mkdirSync(f.dir);
  const file=path.join(f.dir,legacyKey+".json");
  const old=JSON.stringify({version:1,key:legacyKey,history:{},links:{"work:same-name":"fox"}});
  fs.writeFileSync(file,old,{flag:"wx"});
  const read=()=>f.center.dispatch("collect",academyBody);
  const first=await read();
  assert.equal(first.rows[1].localId,null);
  await f.center.dispatch("link",{...academyBody,run:first.run,workId:"same-name",projectId:"fox"});
  const account=f.reply.viewer;
  f.reply.viewer="isolated-principal-2";
  f.step(86400000);
  const second=await read();
  assert.equal(second.rows[1].localId,null);
  assert.equal(second.rows[0].history.length,1);
  assert.equal(second.sample.from,null);
  await assert.rejects(f.center.dispatch("link",{...academyBody,run:first.run,workId:aid,projectId:null}),e=>e.status===409);
  f.reply.viewer=account;
  f.reply.session="another-local-session";
  f.reply.pets[0].likeCount=7;
  f.step();
  const back=await read();
  assert.equal(back.rows[1].localId,"fox");
  assert.equal(back.sample.from,first.at);
  assert.equal(back.rows[0].history.length,2);
  assert.equal(back.rows[0].change.delta.likes,3);
  assert.equal(fs.readdirSync(f.dir).length,3);
  assert.equal(fs.readFileSync(file,"utf8"),old);
  assert.doesNotMatch(JSON.stringify([first,second,back])+f.data(),/isolated-principal|private-account|another-local-session|unexported|account-v2/);
});

test("No Academy identity, stale login or revoked access cannot publish a new snapshot",async t=>{
  const f=setup(t);
  const read=()=>f.center.dispatch("collect",{...academyBody,withFeedback:true});
  for(const viewer of [undefined,null," ",0,-1,{},["not-an-id"]]){
    f.reply.viewer=viewer;
    await assert.rejects(read(),e=>e.status===401);
  }
  f.reply.viewer="member-1";
  f.reply.switchDuringVerify=true;
  await assert.rejects(read(),e=>e.status===401);
  assert(!fs.existsSync(f.dir));
  assert(f.calls.every(x=>x==="/api/auth/verify"));
  f.reply.switchDuringVerify=false;
  const before=await read();
  const good=f.data();
  f.step();
  f.reply.feedbackFailure=401;
  await assert.rejects(read(),e=>e.status===401);
  assert.equal(f.data(),good);
  assert.equal((await f.center.dispatch("progress",{...academyBody,run:before.run})).current,false);
  f.reply.feedbackFailure=403;
  const denied=await read();
  assert.equal(denied.admin,false);
  assert.equal(denied.feedback,null);
  assert.match(denied.feedbackError,/管理员/);
});

test("A 401 from the Academy verify route invalidates the open view",async t=>{
  const f=setup(t);
  const {tab,signal}=observedTab(f.sources.academy.page);
  f.sources.academy.page=tab;
  signal();
  const {run}=await f.center.dispatch("collect",academyBody);
  signal("verify",401);
  const state=await f.center.dispatch("progress",{...academyBody,run});
  assert.equal(state.current,false);
  assert.equal(state.connection,"expired");
});

test("An explicit admin refresh belongs to the verified view and never samples the catalog again",async t=>{
  const f=setup(t);
  const {run}=await f.center.dispatch("collect",academyBody);
  const old=f.data();
  const refresh=()=>f.center.dispatch("feedback",{...academyBody,run});
  await assert.rejects(f.center.dispatch("feedback",{...academyBody,run:"wrong"}),e=>e.status===409);
  await assert.rejects(f.center.dispatch("feedback",{...classBody,run}),e=>e.status===400);
  f.step(2000);
  const response=await refresh();
  assert.equal(response.run,run);
  assert.equal(response.feedback.length,1);
  assert.equal(response.feedback[0].petId,aid);
  assert.doesNotMatch(JSON.stringify(response),/private|contact|description|userId|isolated-principal|scope/);
  assert.equal(f.data(),old);
  assert.deepEqual(f.calls,["/api/auth/verify","/api/pet-library/catalog","/api/auth/verify","/api/pet-library/admin-feedbacks"]);
  await assert.rejects(refresh(),e=>e.status===429);
  f.step(15*60*1000-1900);
  await assert.rejects(refresh(),e=>e.status===409);
  assert.equal(f.calls.length,4);
});
test("Non-admin and switched Academy users cannot retrieve a prior moderator's issues",async t=>{
  const f=setup(t);
  f.reply.isAdmin=false;
  const read=()=>f.center.dispatch("collect",academyBody);
  const refresh=run=>f.center.dispatch("feedback",{...academyBody,run});
  await assert.rejects(refresh((await read()).run),e=>e.status===403);
  f.step();
  f.reply.isAdmin=true;
  const {run}=await read();
  f.reply.viewer="another-viewer";
  await assert.rejects(refresh(run),e=>e.status===401);
  assert(!f.calls.some(s=>s.endsWith("admin-feedbacks")));
  await assert.rejects(refresh(run),e=>e.status===409);
  f.step();
  const other=await read();
  f.reply.feedbackFailure=403;
  await assert.rejects(refresh(other.run),e=>e.status===403);
  assert.equal((await f.center.dispatch("progress",{...academyBody,run:other.run})).current,false);
  await assert.rejects(refresh(other.run),e=>e.status===409);
});

test("Public history can be reopened offline after restart, covering earlier endpoints and missing metrics",async t=>{
  const f=setup(t);
  const read=extra=>new PetInsights(f.store,null,{},f.center.clock).dispatch("history",{...pub,...extra});
  assert.deepEqual((await read()).readings,[]);
  assert(!fs.existsSync(f.dir));
  await f.center.dispatch("collect",classBody);
  assert.deepEqual((await read()).readings,[]);
  const other={...publicItem,id:"a".repeat(32),support_count:900,reservation_count:null};
  let items=[publicItem,other];
  f.sources.classPublic=new ClassPublicInsights(f.drafts,async()=>response(items));
  const first=await f.center.dispatch("collect",pub);
  f.step(61000);
  items=[{...publicItem,support_count:7},{...other,id:"d".repeat(32),support_count:312}];
  const second=await f.center.dispatch("collect",pub);
  f.step(86400000);
  items=[{...publicItem,support_count:15}];
  const third=await f.center.dispatch("collect",pub);
  const baseline=f.data();
  const latest=await read();
  assert.equal(latest.at,third.at);
  assert.deepEqual(latest.readings.map(p=>p.totals),[
    {support:910,reservations:null},{support:319,reservations:null},{support:15,reservations:0}]);
  assert.deepEqual(latest.comparisons.map(p=>p.counters.support.net),[8,5]);
  const old=await read({until:second.at});
  assert.equal(old.at,second.at);
  assert.deepEqual(old.comparisons,[second.sample]);
  assert.equal(old.comparisons[0].counters.support.net,-3);
  assert.deepEqual((await read({until:first.at})).comparisons,[]);
  assert(!JSON.stringify(old).includes(cid));
  assert.doesNotMatch(JSON.stringify(latest),/private-account|hidden|public-author|同名|thumbnail|secret-|work:|localId|run|draft/);
  assert.equal(f.data(),baseline);
});
test("History refuses private selectors, bogus endpoints and damaged or mismatched records",async t=>{
  const f=setup(t);
  for(const b of [classBody,academyBody,{...pub,until:{}},{...pub,until:"bad"},{...pub,key:"other"}])
    await assert.rejects(f.center.dispatch("history",b),e=>e.status===400);
  f.sources.classPublic=new ClassPublicInsights(f.drafts,async()=>response([publicItem]));
  const first=await f.center.dispatch("collect",pub);
  f.step(61000);
  const last=await f.center.dispatch("collect",pub);
  const file=path.join(f.dir,fs.readdirSync(f.dir)[0]);
  const original=JSON.parse(f.data());
  const reset=o=>fs.writeFileSync(file,JSON.stringify(o));
  const read=extra=>f.center.dispatch("history",{...pub,...extra});
  reset({...original,intraday:[]});
  const old=await read();
  assert.equal(old.readings[0].totals,null);
  assert.deepEqual(old.comparisons,[]);
  await assert.rejects(read({until:first.at}),e=>e.status===409);
  await assert.rejects(read({until:"2025-10-19T00:00:00.000Z"}),e=>e.status===409);
  for(const change of [{history:{}},{platform:"academy"},{source:"private"},{at:"-bad-time"},
    {readings:[{at:last.at,count:-1}]},{history:{"work:bad":[{}]}}]) {
    reset({...original,...change});
    const before=f.data();
    await assert.rejects(read(),e=>e.status===409);
    assert.equal(f.data(),before);
  }
  reset({...original,readings:undefined,intraday:undefined});
  assert.deepEqual((await read()).readings,[{at:last.at,count:1,totals:{support:10,reservations:0}}]);
});

test("S5 shares only a selected mapped numeric snapshot with a matching task",async t=>{
  const f=setup(t);
  const {AgentDesk}=require("../scripts/lib/agent-desk.cjs");
  const {Workers}=require("../scripts/lib/workers.cjs");
  const desk=new AgentDesk(new Workers(f.store));
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"pair-test-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const profile=path.join(dir,"user.agent.json");
  const pair=desk.pair(profile,"StudioArt","image");
  const p=f.store.read("fox"),j=p.jobs.find(a=>a.slot==="adult");
  const opts={projectId:p.id,jobId:j.id,workerId:pair.id,minutes:60,revision:p.revision,confirm:true};
  assert.deepEqual(f.center.agentChoices(p),[]);
  const read=await f.center.dispatch("collect",academyBody);
  const choices=f.center.agentChoices(p);
  assert.equal(choices.length,1);
  const reference=choices[0].seal;
  const result=desk.owner("assign",{...opts,reference,counts:{likes:900}},f.center);
  const grant=result.agent.id;
  const got=desk.work(profile,p.id,grant).feedback;
  assert.deepEqual(got,{platform:"academy",at:read.at,workId:aid,counts:{likes:4}});
  assert(!JSON.stringify(desk.inbox(profile)).includes("likes"));
  assert(!JSON.stringify(f.store.publicationRecord(f.store.read(p.id),[]).manifest).includes("likes"));
  desk.owner("revoke",{projectId:p.id,jobId:j.id,grant});
  assert(!JSON.stringify(f.store.read(p.id)).includes("likes"));
  f.step(16*60*1000);
  assert.deepEqual(f.center.agentChoices(p),[]);
  opts.revision=f.store.read(p.id).revision;
  assert.throws(()=>desk.owner("assign",{...opts,reference},f.center),/失效/);
  const noRef=desk.owner("assign",opts,f.center);
  assert(!desk.work(profile,p.id,noRef.agent.id).feedback);
});
test("S5 excludes private, non-live, unrelated and stale Class reads; zero survives",async t=>{
  const f=setup(t),p=f.store.create({id:"caa",name:"同名",identity:"Only explicit mappings are used",target:"classroom"});
  const first=await f.center.dispatch("collect",classBody);
  await f.center.dispatch("link",{...classBody,projectId:p.id,workId:cid,run:first.run});
  assert.deepEqual(f.center.agentChoices(p),[]);
  f.remote.live=true;f.remote.review_status="approved";f.step();
  const next=await f.center.dispatch("collect",classBody);
  assert.deepEqual(f.center.agentChoices(p)[0].snapshot.counts,{support:0});
  assert.deepEqual(f.center.agentChoices(f.store.read("fox")),[]);
  await f.center.dispatch("link",{...classBody,projectId:null,workId:cid,run:next.run});
  assert.deepEqual(f.center.agentChoices(p),[]);
});
