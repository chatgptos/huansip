"use strict";
// Run manually. Default uses intercepted responses only. --anonymous loads two
// public sign-in pages with empty profiles. Never fill forms or read user data.
const path=require("node:path"),assert=require("node:assert/strict");
const root=path.resolve(process.env.S2_RELEASE_DIR || path.join(__dirname,".."));
const {chromium}=require(path.join(root,"node_modules/playwright-core"));
const {ClassSession}=require(path.join(root,"scripts/lib/class-session.cjs"));
const {ClassInsights,AcademyInsights}=require(path.join(root,"scripts/lib/insight-sources.cjs"));
const {official}=require(path.join(root,"scripts/academy-agent.cjs"));
const live=process.argv.includes("--anonymous");
const launch=chromium.launch.bind(chromium);
async function verify(platform, status=200) {
  const classroom=platform==="classroom";
  const api=classroom?new ClassSession():new AcademyInsights();
  const source=classroom?new ClassInsights({api}):api;
  const site=classroom?"https://class.bjcwyuan.com":official;
  let page, requests=[];
  chromium.launch=async options=>{
    const b=await launch({...options,headless:true});
    const newPage=b.newPage.bind(b);
    b.newPage=async opt=>{
      page=await newPage(opt);
      await page.route("**/*",async route=>{
        const req=route.request(), u=new URL(req.url());
        if(live){
          if(/\/api\/(?:auth\/(?:login|register|logout)|developer\/community|pet-library)/.test(u.pathname))
            return route.abort();
          return route.continue();
        }
        if(u.origin!==site) return route.abort();
        requests.push(req.method()+" "+u.pathname);
        if(u.pathname==="/") return route.fulfill({status,contentType:"text/html",body:"<main>offline</main>"});
        if(["/api/auth/login","/api/auth/logout"].includes(u.pathname))
          return route.fulfill({status:200,json:{}});
        if(!classroom && u.pathname==="/api/auth/verify")
          return route.fulfill({status:200,json:{code:0,data:{ok:true,userId:"private-id",nickname:"private-name"}}});
        if(!classroom && u.pathname==="/api/pet-library/catalog")
          return route.fulfill({status:200,json:{code:0,data:{pets:[{id:"sample",name:"作品",settings:{directoryVisible:true},likeCount:4}]}}});
        return route.abort();
      });
      return page;
    };
    return b;
  };
  try {
    if(status!==200) {
      await assert.rejects(source.open(),e=>e.loginPage && e.status===status);
      assert.equal(source.ready(),false);
      console.log(platform,"blocked landing",status);
      return;
    }
    await source.open();
    assert.equal(new URL(page.url()).origin,site);
    if(!classroom) assert.equal(new URL(page.url()).hash,"#/auth");
    assert.equal(source.ready(),true);
    const entry=source.connection();
    assert.equal(entry.phase,"waiting");
    if(live){
      await page.locator("input[type=password]:visible").first().waitFor({timeout:18000});
      assert.equal(source.connection(),entry);
      console.log(platform,"official login form visible, no account used");
      return;
    }
    await source.open();
    assert.equal(source.connection(),entry);
    await page.evaluate(()=>fetch("/api/auth/login",{method:"POST"}).then(r=>r.ok));
    const account=source.connection();
    assert.notEqual(account,entry);
    assert.equal(account.phase,"detected");
    if(!classroom) {
      await page.evaluate(()=>localStorage.setItem("tt-auth-token","temporary-test-value"));
      const view=await source.collect(()=>{},false);
      assert.match(view.scope,/^account-v2:[a-f0-9]{64}$/);
      assert.equal(view.rows[0].values.likes,4);
      assert.doesNotMatch(JSON.stringify(view),/private-id|private-name|temporary-test-value/);
    }
    await page.evaluate(()=>fetch("/api/auth/logout",{method:"POST"}).then(r=>r.ok));
    assert.equal(source.connection().phase,"expired");
    assert.notEqual(account,source.connection());
    assert.deepEqual(requests.filter(r=>r.includes("/api/")),["POST /api/auth/login",
      ...(classroom?[]:["POST /api/auth/verify","POST /api/pet-library/catalog"]),"POST /api/auth/logout"]);
    console.log(platform,"isolated Edge sign-in, reuse and invalidation OK");
  } finally {
    await api.disconnect();
    chromium.launch=launch;
  }
}
(async()=>{
  await verify("academy");
  await verify("classroom");
  if(!live) {
    await verify("academy",403);
    await verify("classroom",429);
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
