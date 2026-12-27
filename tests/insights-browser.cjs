"use strict";
const path=require("node:path"), fs=require("node:fs"), os=require("node:os");
const {fork}=require("node:child_process");
const {once}=require("node:events");
const assert=require("node:assert/strict");
const root=path.resolve(process.env.S2_RELEASE_DIR || path.join(__dirname,".."));
const {chromium}=require(path.join(root,"node_modules/playwright-core"));
const {Studio,idOK}=require(path.join(root,"scripts/lib/store.cjs"));

function populate(store) {
  // Optional visual check: read only the supplied local studio, never its class-sources
  // or its session, worker logs, private receipts or draft folders.
  if(process.env.S2_PROJECTS) {
    const base=fs.realpathSync(process.env.S2_PROJECTS);
    for(const dir of fs.readdirSync(base,{withFileTypes:true})) {
      if(!dir.isDirectory() || !idOK(dir.name)) continue;
      const folder=path.join(base,dir.name), f=path.join(folder,"project.json");
      if(!fs.lstatSync(f).isFile()) continue;
      const p=JSON.parse(fs.readFileSync(f,"utf8"));
      assert.equal(p.id,dir.name);
      const copy=path.dirname(store.file(p.id));
      fs.mkdirSync(copy);
      p.events=[];
      p.jobs=p.jobs.map(({kind,slot,status,id,dependsOn})=>({kind,slot,status,id,dependsOn}));
      p.assets=p.assets.map(({id,kind,slot,review,file})=>{
        if(kind==="image") {
          const image=fs.realpathSync(path.resolve(folder,file));
          assert(image.startsWith(folder+path.sep));
          assert(/^[0-9a-f-]{36}$/.test(id));
          const target=id+path.extname(image);
          fs.copyFileSync(image,path.join(copy,target),fs.constants.COPYFILE_EXCL);
          file=target;
        }
        return {id,kind,slot,review:{state:review?.state},file};
      });
      fs.writeFileSync(store.file(p.id),JSON.stringify(p),{flag:"wx"});
    }
  } else {
    for(let i=0;i<10;i++) store.create({id:"sample-"+i,name:"测试伙伴 "+i,identity:"Sample files for checking a local project, offline."});
  }
  return store.list();
}
async function test() {
  const home=fs.mkdtempSync(path.join(os.tmpdir(),"p3-data-check-"));
  let browser, child;
  try {
    const store=new Studio(home), entries=populate(store);
    assert(entries.length>=9);
    const original=entries.map(p=>JSON.stringify(p));
    const pictures=process.argv[2] && path.resolve(process.argv[2]);
    if(pictures) fs.mkdirSync(pictures,{recursive:true});
    // Earlier UTC observations in the temp workspace exercise the trend
    // without writing to an author's archive or using a real account.
    require("./insights-offline.cjs");
    const {ClassDrafts}=require(path.join(root,"scripts/lib/class-drafts.cjs"));
    const {PetInsights}=require(path.join(root,"scripts/lib/pet-insights.cjs"));
    const fake=new ClassDrafts(home);
    await fake.api.open();
    const list=fake.api.listForInsights.bind(fake.api);
    for(const days of [40,2,1]){
      fake.api.listForInsights=async page=>{
        const data=await list(page);
        data.items[0].support_count=1;
        data.items[2].id="9".repeat(32); // The present-day third work is new to this feed.
        data.items[1].support_count=days===40?15:10-3*days;
        return data;
      };
      const seed=new PetInsights(store,fake,null,()=>Date.now()-days*86400000);
      await seed.dispatch("collect",{platform:"classroom"});
    }
    const past=new PetInsights(store,fake,null,()=>Date.now()-3600000);
    const get=past.sources.classPublic.collect.bind(past.sources.classPublic);
    past.sources.classPublic.collect=async callback=>{
      const view=await get(callback);
      view.rows[0].values.support=4;
      view.rows[1].values.support=null;
      view.rows[2].values.support=10;
      return view;
    };
    await past.dispatch("collect",{platform:"classroom",audience:"public"});
    child=fork(path.join(root,"scripts/studio.cjs"),["serve","--workspace",home,"--port","0"],
      {silent:true,windowsHide:true,execArgv:["--require",require.resolve("./insights-offline.cjs")]});
    const [{url}]=await Promise.race([
      once(child,"message",{signal:AbortSignal.timeout(30000)}),
      once(child,"exit").then(([code])=>{throw Error("Workbench exited before startup: "+code);})
    ]);
    const health=await (await fetch(url+"/api/health")).json();
    assert.equal(health.capabilities.petInsights,1);
    assert.equal(health.version,require(path.join(root,"package.json")).version);
    assert.equal((await fetch(url+"/api/insights/v1/collect",{method:"POST",body:"{}"})).status,403);
    browser=await chromium.launch({channel:"msedge",headless:true});
    for(const width of [1366,390]) {
      const p=await browser.newPage({viewport:{width,height:width===390?844:768},reducedMotion:"reduce"});
      p.setDefaultTimeout(6500);
      // Both viewports use the same local server. Honour its five-second per-site cooldown.
      if(width===390) await new Promise(resolve=>setTimeout(resolve,5100));
      const errors=[], calls=[];
      p.on("pageerror",e=>errors.push(e.message));
      await p.route("**/*",r=>r.request().url().startsWith(url+"/")?r.continue():r.abort());
      p.on("request",r=>calls.push(new URL(r.url()).pathname));
      const click=label=>p.getByRole("button",{name:label,exact:true}).first().click();
      const screen=async name=>{
        await p.evaluate(async()=>{await document.fonts.ready; await Promise.all(Array.from(document.images,i=>i.decode().catch(()=>{})));});
        assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,name+" overflow "+width);
        await p.evaluate(()=>scrollTo(0,0));
        if(pictures) await p.screenshot({path:path.join(pictures,name+"-"+width+".png"),fullPage:true});
      };
      await p.goto(url+"/#view=insights");
      await p.waitForSelector("#pi-results .pi-entry");
      assert.equal(calls.filter(x=>x.includes("/insights/v1/")).length,0);
      assert.equal(await p.locator("#pi-results .pi-entry").count(),8);
      if(process.env.S2_PROJECTS) assert(await p.locator(".pi-cover img").evaluate(async i=>{
        await i.decode(); return i.naturalWidth>0 && i.getAttribute("src").startsWith("/media/");
      }));
      await screen("local");
      await click("下一页");
      assert.equal(await p.locator("#pi-results .pi-entry").count(),entries.length-8);
      await p.fill("#pi-search",entries[1].id);
      await p.locator("#pi-results .pi-entry").first().click();
      assert((await p.innerText("#pi-detail")).includes(entries[1].name));
      await p.fill("#pi-search","not-a-real-id");
      assert.equal(await p.isVisible("#pi-detail"),false);
      await p.fill("#pi-search","");
      await click("Class 我的作品");
      const reads=()=>calls.filter(r=>r.endsWith("/insights/v1/collect")).length;
      if(width===1366) {
        await p.locator(".pi-session.closed").waitFor();
        assert.equal(await p.getByRole("button",{name:"读取数据",exact:true}).count(),0);
        assert.equal(reads(),0);
        await screen("class-login");
        await click("登录并读取");
      } else {
        // Reuse the original Class publishing window without another login.
        await p.locator(".pi-session.verified").waitFor();
        assert.equal(reads(),0);
        await click("读取数据");
      }
      await p.waitForSelector("#pi-results .pi-entry").catch(async err=>{
        console.log("offline Class screen",await p.textContent("#pi-note"),errors);
        throw err;
      });
      await p.selectOption("#pi-sort","net-support");
      if(width===1366) {
        assert.match(await p.locator(".pi-entry").first().innerText(),/海星/);
        assert.match(await p.locator(".pi-entry").nth(1).innerText(),/爱心变化 −1/);
        assert.match(await p.locator(".pi-entry").last().innerText(),/新出现/);
        await click("有增长 1");
        assert.equal(await p.locator(".pi-entry").count(),1);
        assert.match(await p.innerText("#pi-detail"),/较上次 \+3/);
        await click("有下降 1");
        assert.match(await p.innerText("#pi-detail"),/较上次 −1/);
        await p.locator("#pi-movement button").filter({hasText:"新出现"}).click();
        assert.match(await p.innerText("#pi-detail"),/上次读数中未见/);
        await click("不限 3");
      } else {
        // Same workspace, same counts. A second complete read has no movement.
        assert.equal(await p.getByRole("button",{name:"新出现 0",exact:true}).isDisabled(),true);
        assert.equal(await p.getByRole("button",{name:"有增长 0",exact:true}).isDisabled(),true);
        assert.match(await p.innerText("#pi-detail"),/较上次 0/);
      }
      await p.locator(".pi-entry").filter({hasText:"海星伙伴"}).click();
      assert.equal(await p.locator(".pi-leaderboard").count(),0);
      const anchor=p.getByLabel("对照起点",{exact:true});
      const lastBefore=await anchor.locator("option").count();
      assert.equal(lastBefore,width===1366?3:4);
      await anchor.selectOption({index:lastBefore-1});
      assert.match(await p.innerText("#pi-detail"),/较起点 −5/);
      assert.equal(await p.getByLabel("趋势时间范围",{exact:true}).inputValue(),"reads");
      await p.locator(".pi-range-body summary").click();
      assert.equal(await p.locator(".pi-times .pi-time").count(),lastBefore+1);
      assert.match(await p.locator(".pi-times .pi-time").last().innerText(),/起点/);
      await screen("compare-start");
      await anchor.selectOption({index:0});
      assert.equal(reads(),1);
      const log=p.locator(".pi-observation summary");
      await log.click();
      assert.equal(await p.locator(".pi-log>div").count(),width===1366?5:6);
      assert.match(await p.locator(".pi-summary-line").innerText(),width===1366?/本次未见 1/:/本次未见 0/);
      await screen("deltas-isolated");
      await log.click();
      await p.selectOption("#pi-sort","support");
      assert.match(await p.locator(".pi-entry").first().innerText(),/海星/);
      assert.match(await p.locator(".pi-entry").last().innerText(),/未提供/);
      await p.getByText("管理本机关联",{exact:true}).click();
      await p.selectOption(".pi-map select",entries[0].id);
      await click("保存关联");
      await p.waitForFunction(name=>document.querySelector("#pi-detail").textContent.includes(name),entries[0].name);
      assert.equal(await p.locator(".pi-column").count(),3);
      assert.match(await p.innerText("#pi-detail"),/净变化 \+6/);
      await p.selectOption('select[aria-label="趋势时间范围"]',"90");
      assert.equal(await p.locator(".pi-column").count(),4);
      assert.match(await p.innerText("#pi-detail"),/净变化 −5/);
      await p.selectOption('select[aria-label="趋势时间范围"]',"7");
      await p.selectOption('select[aria-label="趋势指标"]',"reservations");
      assert.match(await p.innerText("#pi-detail"),/净变化 0/);
      await p.selectOption('select[aria-label="趋势指标"]',"support");
      assert.match(await p.innerText("#pi-detail"),/净变化 \+6/);
      assert.equal(reads(),1);
      await p.locator(".pi-session.verified").waitFor();
      await click("核对公开状态");
      await p.getByRole("button",{name:"当前版在架 1",exact:true}).waitFor();
      await click("另有公开版 1");
      assert.equal(await p.locator(".pi-entry").count(),1);
      assert.match(await p.innerText("#pi-detail"),/公开名 · 旧版海星/);
      assert.match(await p.innerText("#pi-detail"),/审核中/);
      await click("榜中未见 1");
      assert.match(await p.innerText("#pi-detail"),/隔离测试 · 草稿/);
      assert.doesNotMatch(await p.innerText("#pi-detail"),/公开名称/);
      await click("全部 3");
      await screen("class-isolated");
      await click("查看公开版");
      assert.match(await p.innerText("#pi-detail"),/公开名 · 旧版海星/);
      assert.equal(await p.locator(".pi-entry").count(),1);
      assert.equal(await p.locator(".pi-map").count(),0);
      assert.doesNotMatch(await p.innerText("#insight-panel"),/本机关联|旧版海星 · 审核中|隔离测试 · 海星伙伴/);
      await p.fill("#pi-search","");
      const readsBeforeRank=reads();
      const board=p.locator(".pi-leaderboard");
      await board.locator("summary").click();
      assert.equal(await board.locator(".pi-leader").count(),2);
      const winner=board.locator(".pi-leader").first();
      assert.equal(await winner.locator(":scope > strong").textContent(),"16");
      await board.getByLabel("署名排行指标").selectOption("net-support");
      assert.match(await winner.innerText(),/1 \/ 2 份可比/);
      assert.equal(await winner.locator(".pi-delta").innerText(),"+4");
      assert.equal(await board.locator(".pi-leader").last().locator(".pi-delta").innerText(),"−2");
      await screen("byline-growth");
      await board.getByLabel("署名排行指标").selectOption("reservations");
      assert.deepEqual(await board.locator(".pi-leader b").allTextContents(),["1","1"]);
      await winner.click();
      assert.equal(await p.locator("#pi-authors select").inputValue(),"测试作者");
      assert.equal(await p.locator("#pi-sort").inputValue(),"reservations");
      assert.equal(await p.locator(".pi-entry").count(),2);
      assert.equal(reads(),readsBeforeRank);
      await p.selectOption("#pi-authors select","测试作者");
      assert.equal(await p.locator(".pi-entry").count(),2);
      await p.selectOption("#pi-authors select","测试作者甲");
      assert.equal(await p.locator(".pi-entry").count(),1);
      assert.match(await p.innerText("#pi-detail"),/隔离测试 · 草稿/);
      await p.fill("#pi-search","不存在的名字");
      assert.equal(await p.isVisible("#pi-detail"),false);
      await p.fill("#pi-search","");
      await click("本机档案");
      assert.equal(await p.locator(".pi-links button").count(),1);
      await click("幻兽学院");
      const before=reads();
      await screen("academy-login");
      await click("登录并读取");
      await p.locator(".pi-session.waiting").waitFor();
      await screen("academy-waiting");
      await click("停止等待");
      assert.equal(reads(),before);
      await click("我已登录，读取数据");
      await p.locator(".pi-session.verified").waitFor();
      assert.equal(reads(),before+1);
      await click("读取反馈摘要");
      await p.locator("#pi-source button",{hasText:"更新反馈摘要"}).waitFor();
      assert.equal(reads(),before+1);
      assert.equal(calls.filter(r=>r.endsWith("/insights/v1/feedback")).length,1);
      await p.getByText("学院反馈 · 最近 1 条",{exact:true}).click();
      await p.waitForSelector(".pi-issue");
      assert.doesNotMatch(await p.innerText("#insight-panel"),/do-not-display/);
      await screen("academy-isolated");
      await p.getByText("管理本机关联",{exact:true}).click();
      await p.selectOption(".pi-map select",entries[0].id);
      await click("保存关联");
      await p.getByRole("button",{name:"查看本机档案",exact:true}).waitFor();
      const beforeLinks=reads();
      await click("查看本机档案");
      assert.equal(await p.inputValue("#pi-search"),"");
      await p.getByRole("button",{name:"全部档案 "+entries.length,exact:true}).waitFor();
      await click("两站关联 1");
      assert.equal(await p.locator(".pi-entry").count(),1);
      const linked=p.locator(".pi-linked");
      assert.equal(await linked.count(),2);
      assert.match(await linked.first().innerText(),/爱心\s*10/);
      assert.match(await linked.first().innerText(),/预约\s*1/);
      assert.match(await linked.last().innerText(),/喜欢\s*21/);
      assert.match(await linked.last().innerText(),/待跟进 1 条/);
      assert.doesNotMatch(await linked.last().innerText(),/do-not-display|爱心/);
      await linked.last().locator("summary").click();
      assert.match(await linked.last().innerText(),/互动或进化/);
      await screen("profiles-isolated");
      await click("全部档案 "+entries.length);
      assert.equal(await p.locator(".pi-entry").count(),8);
      await screen("profiles-all");
      await linked.first().locator("button").click();
      assert.match(await p.innerText("#pi-detail"),/隔离测试 · 海星伙伴/);
      await click("查看本机档案");
      await linked.last().locator("button").click();
      assert.match(await p.innerText("#pi-detail"),/隔离测试 · 雪地/);
      assert.equal(reads(),beforeLinks);
      await click("关闭连接");
      await p.waitForFunction(()=>!document.querySelector(".pi-issue"));
      await click("本机档案");
      assert.equal(await p.locator(".pi-linked.academy").count(),0);
      assert.equal(await p.locator(".pi-linked.classroom").count(),1);
      assert.doesNotMatch(await p.innerText("#pi-detail"),/待跟进|互动或进化|雪地/);
      await click("全部作品");
      await click("数据中心");
      await click("Class 我的作品");
      assert.equal(await p.isVisible(".pi-entry"),false);
      await click("发布中心");
      await p.waitForSelector("#draft-panel");
      await click("本机作品库");
      await p.waitForSelector("#overview");
      assert.equal(calls.filter(r=>/\/(start|publish|resume|upload|claim-next)$/.test(r)).length,0);
      assert.deepEqual(errors,[]);
      await p.close();
      console.log("OK",width,entries.length,"local records, isolated platforms, no writes to publishing");
    }
    assert.deepEqual(store.list().map(p=>JSON.stringify(p)),original);
  } finally {
    await browser?.close();
    if(child && child.exitCode===null) {const exit=once(child,"exit");child.kill();await exit;}
    fs.rmSync(home,{recursive:true,force:true});
  }
}
test().catch(err=>{ console.error(err);process.exitCode=1; });
