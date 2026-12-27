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
  // Optional earlier public snapshot. Copy just the public index into the temporary
  // workspace; no author workspace, private receipts, or account data are traversed.
  let previous;
  if(process.env.S2_PUBLIC_BASELINE){
    const key=require("node:crypto").createHash("sha256")
      .update(JSON.stringify(["pet-insights-v1","classroom","class-public-v1"])).digest("hex");
    const file=path.join(process.env.S2_PUBLIC_BASELINE,"pet-insights-v1",key+".json");
    assert(fs.lstatSync(file).isFile());
    previous=JSON.parse(fs.readFileSync(file,"utf8"));
    assert.equal(previous.key,key);
    assert.equal(previous.source,"/api/community-public/projects");
    const {Studio}=require(path.join(root,"scripts/lib/store.cjs"));
    new Studio(home);
    fs.mkdirSync(path.join(home,"pet-insights-v1"));
    fs.copyFileSync(file,path.join(home,"pet-insights-v1",key+".json"),fs.constants.COPYFILE_EXCL);
  }
  const offline=process.env.S2_OFFLINE_ONLY==="1";
  const block=path.join(home,"no-network.cjs");
  if(offline) fs.writeFileSync(block,'global.fetch=()=>{throw Error("Unexpected network")};',{flag:"wx"});
  const child=fork(path.join(root,"scripts/studio.cjs"),["serve","--workspace",home,"--port","0"],
    {silent:true,windowsHide:true,execArgv:offline?['--require',block]:[]});
  let browser;
  try {
    const [{url}]=await Promise.race([
      once(child,"message",{signal:AbortSignal.timeout(30000)}),
      once(child,"exit").then(([code])=>{throw Error("Workbench exited before startup: "+code);})
    ]);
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
      if(!offline && r.method()==="GET" && r.resourceType()==="image" && publicImage.test(r.url())) return route.continue();
      errors.push("unexpected request");
      return route.abort();
    });
    const button=name=>page.getByRole("button",{name,exact:true}).first();
    await page.goto(url+"/#view=insights");
    await button("Class 公开榜").click();
    assert.equal(calls.length,0);
    assert.equal(await button("打开登录").count(),0);
    if(offline) {
      assert(previous,"S2_PUBLIC_BASELINE required for offline history smoke");
      const saved=path.join(home,"pet-insights-v1",previous.key+".json");
      const raw=fs.readFileSync(saved);
      assert.equal((await fetch(url+"/api/insights/v1/history",{method:"POST",body:"{}"})).status,403);
      const watch=async name=>{
        const response=page.waitForResponse(r=>r.url().endsWith("/insights/v1/history"));
        await button(name).click();
        const result=await (await response).json();
        await page.waitForSelector(".pi-interval");
        return result;
      };
      const data=await watch("本机记录");
      assert.equal(data.at,previous.at);
      assert.equal(data.readings.length,previous.readings.length);
      assert.equal(await page.isVisible("#pi-grid"),false);
      const start=page.getByLabel("起点",{exact:true}), end=page.getByLabel("终点",{exact:true});
      const stats=page.locator(".pi-stat .pi-delta").first();
      const value=n=>n==null?"无对照":(n>0?"+":"")+n.toLocaleString("zh-CN").replace("-","−");
      const base=data.comparisons.at(-1);
      assert(data.comparisons.length>=2,"Supply at least three complete reads");
      assert.equal(await start.inputValue(),base.from);
      assert.equal(await stats.textContent(),value(base.counters.support.net));
      assert.equal(await page.locator(".pi-samples tbody tr").count(),previous.readings.length);
      for(const [width,height] of [[1366,768],[390,844]]) {
        await page.setViewportSize({width,height});
        await page.evaluate(async()=>{scrollTo(0,0);await document.fonts.ready;});
        assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1 &&
          document.querySelector(".pi-samples-wrap").scrollWidth<=document.querySelector(".pi-samples-wrap").clientWidth+1));
        if(output) await page.screenshot({path:path.join(output,"history-"+width+".png"),fullPage:width===390});
      }
      const downloading=page.waitForEvent("download");
      await button("导出汇总 CSV").click();
      const downloaded=await downloading;
      const csv=fs.readFileSync(await downloaded.path(),"utf8");
      const csvRows=csv.trim().split("\r\n");
      assert.equal(csvRows.length,data.readings.length+1);
      assert.deepEqual(csvRows.slice(1),data.readings.map(p=>[p.at,p.count,p.totals?.support,p.totals?.reservations].join(",")));
      assert.doesNotMatch(csv,/work:|https?:|author|credential|[a-f0-9]{32}/i);
      if(output) await downloaded.saveAs(path.join(output,"public-totals.csv"));
      await start.selectOption(data.comparisons[0].from);
      assert.equal(await stats.textContent(),value(data.comparisons[0].counters.support.net));
      assert.equal(calls.length,1);
      const changeEnd=async at=>{
        const response=page.waitForResponse(r=>r.url().endsWith("/insights/v1/history"));
        await end.selectOption(at);
        const result=await (await response).json();
        await page.waitForFunction(()=>!document.querySelector("#pi-source button").disabled);
        assert.equal(await end.inputValue(),at);
        return result;
      };
      const past=await changeEnd(data.comparisons[0].from);
      assert.equal(await stats.textContent(),value(past.comparisons.at(-1).counters.support.net));
      await changeEnd(base.from);
      assert.equal(await stats.count(),0);
      await button("返回公开榜").click();
      assert.equal(await page.locator(".pi-interval").count(),0);
      await page.reload();
      await button("Class 公开榜").click();
      const reopened=await watch("本机记录");
      assert.deepEqual(reopened,data);
      assert.deepEqual(fs.readFileSync(saved),raw);
      assert(calls.every(p=>p.endsWith("/history")));
      assert.deepEqual(errors,[]);
      console.log(JSON.stringify({version,offline:true,readings:data.readings,base}));
      return;
    }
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
    if(previous){
      assert.equal(data.sample.from,previous.at);
      const old=new Map(Object.entries(previous.history).filter(([,h])=>h.at(-1).at===previous.at)
        .map(([id,h])=>[id.slice(5),h.at(-1).values]));
      const pairs=rows.filter(r=>old.has(r.id));
      assert.equal(data.sample.matched,pairs.length);
      assert.equal(data.sample.entered,rows.length-pairs.length);
      assert.equal(data.sample.missing,old.size-pairs.length);
      for(const k of ["support","reservations"]){
        const matches=pairs.filter(r=>r.values[k]!=null && old.get(r.id)[k]!=null);
        const delta=matches.reduce((n,r)=>n+r.values[k]-old.get(r.id)[k],0);
        assert.equal(data.sample.counters[k].net,matches.length?delta:null);
        assert.equal(data.sample.counters[k].matched,matches.length);
      }
      const inc=pairs.filter(r=>r.change.delta.support>0);
      const topGain=inc.sort((a,b)=>b.change.delta.support-a.change.delta.support)[0];
      info.comparison=data.sample;
      await page.selectOption("#pi-sort","net-support");
      if(topGain){
        assert.equal(await first.textContent(),topGain.name);
        info.gain={name:topGain.name,prior:old.get(topGain.id).support,now:topGain.values.support};
      }
      if(data.sample.entered>0){
        await button("新出现 "+data.sample.entered).click();
        assert.equal(await page.locator(".pi-entry").count(),Math.min(data.sample.entered,8));
        assert((await page.innerText("#pi-detail")).includes("不计入净变化"));
        await snap("class-new",1440,1100);
        await button("不限 "+rows.length).click();
      }
      await snap("class-changes",1440,1100);
      await page.locator(".pi-observation summary").click();
      await snap("class-readings",1440,1190);
      await page.locator(".pi-observation summary").click();
    } else {
      assert.equal(data.sample.from,null);
      assert.equal(await page.isVisible("#pi-movement"),false);
    }
    const byline=rows.find(r=>r.author)?.author;
    if(byline){
      const same=rows.filter(r=>r.author===byline);
      await page.selectOption("#pi-authors select",byline);
      assert.equal(await page.locator(".pi-entry").count(),Math.min(same.length,8));
      assert((await page.innerText("#pi-authors")).includes("筛选结果 "+same.length+" 份"));
      await page.selectOption("#pi-sort","time");
      assert.equal(await first.textContent(),same[0].name);
      await snap("class-byline",1440,1100);
      await page.selectOption("#pi-authors select","");
    }
    if(byline) {
      const authors=new Set(rows.map(r=>r.author).filter(Boolean));
      info.signatures=authors.size;
      const counts=new Map();
      for(const author of authors) {
        const works=rows.filter(r=>r.author===author);
        if(works.every(r=>r.values.support!=null))
          counts.set(author,works.reduce((sum,r)=>sum+r.values.support,0));
      }
      const reads=calls.filter(x=>x.endsWith("/collect")).length;
      const board=page.locator(".pi-leaderboard");
      await board.locator("summary").click();
      assert.equal(await board.locator(".pi-leader").count(),Math.min(authors.size,5));
      if(counts.size) {
        const leader=board.locator(".pi-leader").first();
        const shown=await leader.locator(".pi-leader-label strong").textContent();
        assert.equal(counts.get(shown),Math.max(...counts.values()));
        assert.equal(await leader.locator(":scope > strong").textContent(),counts.get(shown).toLocaleString("zh-CN"));
      }
      if(authors.size>5) {
        await button("下一组").click();
        assert.equal(await board.locator(".pi-leader").count(),Math.min(authors.size-5,5));
        await button("上一组").click();
      }
      if(data.sample.from) await board.getByLabel("署名排行指标").selectOption("net-support");
      info.timepoints=data.comparisons.length+1;
      if(data.comparisons.length>1) {
        const start=page.getByLabel("对照起点",{exact:true});
        const old=data.comparisons.at(-1);
        await start.selectOption(old.from);
        const values=rows.map(r=>r.trace.at(-1).delta.support).filter(Number.isSafeInteger);
        const net=values.length?values.reduce((a,b)=>a+b,0):null;
        assert.equal(net,old.counters.support.net);
        info.selected={from:old.from,net};
        const label=net===null?"无对照":(net>0?"+":"")+net.toLocaleString("zh-CN").replace("-","−");
        assert.equal(await page.locator(".pi-summary-line .pi-delta").first().textContent(),label);
      }
      await snap("class-signatures",1440,1280);
      await snap("class-signatures-phone",390,1050);
      if(data.comparisons.length>1) await page.getByLabel("对照起点",{exact:true}).selectOption({index:0});
      if(await board.evaluate(d=>d.open)) await board.locator("summary").click();
      assert.equal(calls.filter(x=>x.endsWith("/collect")).length,reads);
    }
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
      console.log(JSON.stringify({name,matches:matches.length,online:matches.filter(r=>r.live && r.visibility==="published").length,
        values:matches.length===1?matches[0].values:null}));
    }
    const beforeHistory=calls.length;
    await button("本机记录").click();
    await page.waitForSelector(".pi-interval");
    assert.equal(await page.getByLabel("终点",{exact:true}).inputValue(),data.at);
    assert.deepEqual(await page.locator(".pi-samples tbody tr").first().locator("td").allTextContents(),
      [info.total,info.support,info.reservations].map(n=>n==null?"未提供":n.toLocaleString("zh-CN")));
    assert.deepEqual(calls.slice(beforeHistory),["/api/insights/v1/history"]);
    await snap("history-live",1366,850);
    await button("返回公开榜").click();
    assert.equal(await first.textContent(),top("support"));
    assert(calls.slice(0,beforeHistory).every(route=>/\/(collect|progress)$/.test(route)));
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
