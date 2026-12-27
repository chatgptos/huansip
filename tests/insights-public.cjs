"use strict";
// Manual public readback only. Never included in npm test or run during installation.
const assert=require("node:assert/strict");
const path=require("node:path"),fs=require("node:fs"),os=require("node:os");
const {fork}=require("node:child_process");
const {once}=require("node:events");
const root=path.resolve(process.env.S2_RELEASE_DIR||path.join(__dirname,".."));
const {chromium}=require(path.join(root,"node_modules/playwright-core"));
const publicImage=/^https:\/\/(img\.bjcwyuan\.com\/class\/api\/pet-assets\/[0-9a-f]{64}\.webp|class\.bjcwyuan\.com\/api\/(creator-media55\/[0-9a-f]{64}\.webp|community-public\/projects\/[0-9a-f]{32}\/image\/10))$/;

async function verify() {
  const home=fs.mkdtempSync(path.join(os.tmpdir(),"p3-view-"));
  const output=process.argv[2]&&path.resolve(process.argv[2]);
  if(output) fs.mkdirSync(output,{recursive:true});
  const child=fork(path.join(root,"scripts/studio.cjs"),["serve","--workspace",home,"--port","0"],
    {silent:true,windowsHide:true,execArgv:[]});
  let browser;
  try {
    const [{url}]=await once(child,"message",{signal:AbortSignal.timeout(25000)});
    const version=(await (await fetch(url+"/api/health")).json()).version;
    browser=await chromium.launch({channel:"msedge",headless:true});
    const page=await browser.newPage({viewport:{width:1440,height:1030},reducedMotion:"reduce"});
    const errors=[],calls=[];
    page.on("pageerror",e=>errors.push(e.message));
    page.setDefaultTimeout(9000);
    await page.route("**/*",route=>{
      const r=route.request();
      if(r.url().startsWith(url+"/")){
        if(r.url().includes("/insights/v1/")) calls.push(new URL(r.url()).pathname);
        return route.continue();
      }
      if(r.method()==="GET" && r.resourceType()==="image" && publicImage.test(r.url())) return route.continue();
      errors.push("unexpected request");
      return route.abort();
    });
    const button=name=>page.getByRole("button",{name,exact:true}).first();
    await page.goto(url+"/#view=insights");
    await button("Class 公开榜").click();
    assert.equal(calls.length,0);
    assert.equal(await button("打开登录").count(),0);
    const load=async name=>{
      const response=page.waitForResponse(r=>r.url().endsWith("/insights/v1/collect"),{timeout:45000});
      await button(name).click();
      const r=await response;
      assert.deepEqual(r.request().postDataJSON(),{platform:"classroom",audience:"public"});
      if(!r.ok()) throw Error("Reading failed: "+r.status()+" "+await page.innerText("#pi-note"));
      return r.json();
    };
    const data=await load("读取公开榜");
    const {rows,source,at}=data;
    assert.equal(source,"/api/community-public/projects");
    assert.equal(data.audience,"public");
    assert(rows.length>0 && rows.length===new Set(rows.map(r=>r.id)).size);
    assert(rows.every(r=>!r.localId && !r.version && !r.draft));
    const sum=key=>rows.every(r=>r.values[key]!=null)?rows.reduce((n,r)=>n+r.values[key],0):null;
    const live=rows.filter(r=>r.visibility==="published" && r.live===true).length;
    const preview=rows.filter(r=>r.visibility==="preview").length;
    const info={version,source,at,total:rows.length,live,preview,check:rows.length-live-preview,
      support:sum("support"),reservations:sum("reservations"),
      growth10:rows.filter(r=>r.growth===10).length,withExtraOutfit:rows.filter(r=>r.outfits>0).length};
    await page.waitForSelector("#pi-source .pi-number");
    const expected=[info.total,live,info.support,info.reservations].map(v=>v==null?"未提供":v.toLocaleString("zh-CN"));
    assert.deepEqual(await page.locator("#pi-source .pi-number strong").allTextContents(),expected);
    assert.equal(await page.locator("#pi-detail .pi-map select").count(),0);
    const first=page.locator(".pi-entry strong").first();
    const leader=metric=>[...rows].sort((a,b)=>(b.values[metric]??-1)-(a.values[metric]??-1))[0];
    const top=metric=>leader(metric).name;
    assert.equal(await first.textContent(),top("support"));
    const snap=async(name,width,height)=>{
      await page.setViewportSize({width,height});
      await page.evaluate(async()=>{
        scrollTo(0,0);
        await document.fonts.ready;
        await Promise.all([...document.querySelectorAll("#pi-grid img")].map(i=>i.decode().catch(()=>{})));
      });
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      if(output) await page.screenshot({path:path.join(output,name+".png")});
    };
    const firstLive=leader("support");
    if(firstLive.live && firstLive.visibility==="published"){
      const detail=await page.innerText("#pi-detail");
      assert(detail.includes(firstLive.id) && detail.includes(firstLive.name));
      assert.deepEqual(await page.locator("#pi-detail .pi-number strong").allTextContents(),
        [firstLive.values.support,firstLive.values.reservations].map(v=>v==null?"未提供":v.toLocaleString("zh-CN")));
      info.leader={name:firstLive.name,hearts:firstLive.values.support};
    }
    await snap("class-public",1440,1030);
    info.previewImages=await page.locator(".pi-entry img").evaluateAll(images=>
      images.filter(i=>i.naturalWidth>0 && i.src.startsWith("https://")).length);
    await snap("class-phone",390,844);
    await page.selectOption("#pi-sort","reservations");
    assert.equal(await first.textContent(),top("reservations"));
    if(rows.length>8){await button("下一页").click();await button("上一页").click();}
    if(live) {
      await button("已上架 "+live).click();
      assert.equal(await page.locator(".pi-entry").count(),Math.min(8,live));
      await button("全部 "+rows.length).click();
    }
    await page.fill("#pi-search","not-present-000-000");
    assert.equal(await page.isVisible("#pi-detail"),false);
    await page.fill("#pi-search","");
    const repeated=await load("更新公开榜");
    assert.equal(repeated.run,data.run);
    await button("Class 我的作品").click();
    assert.equal(await page.isVisible("#pi-detail"),false);
    await button("Class 公开榜").click();
    await page.locator(".pi-entry").first().click();
    assert((await page.innerText("#pi-detail")).includes(top("support")));
    await snap("class-detail",1440,1030);
    // Only report counts for explicitly requested public works. This lookup never claims ownership.
    for(const name of process.argv.slice(3)){
      const matches=rows.filter(r=>r.name===name);
      console.log(JSON.stringify({name,matches:matches.length,online:matches.filter(r=>r.live && r.visibility==="published").length}));
    }
    assert(calls.every(route=>/\/(collect|progress)$/.test(route)));
    assert.deepEqual(errors,[]);
    console.log(JSON.stringify(info));
  } finally {
    if(browser) await browser.close();
    if(child.exitCode===null) {
      const ended=once(child,"exit");
      child.kill();
      await ended;
    }
    fs.rmSync(home,{recursive:true,force:true});
  }
}
verify().catch(e=>{console.error(e);process.exitCode=1;});
