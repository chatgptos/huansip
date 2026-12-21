// Offline, with four user-selected sample packs. Screenshots never enter the release.
const fs=require("node:fs"),path=require("node:path"),os=require("node:os"),assert=require("node:assert/strict");
const root=path.resolve(process.env.S1_RELEASE_DIR || path.join(__dirname,".."));
const {chromium}=require(path.join(root,"node_modules/playwright-core"));
const {fork,execFileSync}=require("node:child_process");
const {once}=require("node:events");
const {createBridge}=require(path.join(root,"integrations/deepseek-harness/bridge.cjs"));
async function main() {
  const source=fs.realpathSync(process.argv[2]), pictures=path.resolve(process.argv[3]);
  fs.mkdirSync(pictures,{recursive:true});
  const home=fs.mkdtempSync(path.join(os.tmpdir(),"huansip-s1-"));
  const entry=path.join(root,"scripts/studio.cjs");
  const cli=(...args)=>JSON.parse(execFileSync(process.execPath,[entry,...args,"--workspace",home],{windowsHide:true,encoding:"utf8"}));
  const child=fork(entry,["serve","--port","0","--workspace",home],{silent:true,windowsHide:true,
    env:{...process.env,S1_TEST_422:"1"},execArgv:["--require",require.resolve("./class-offline.cjs")]});
  let browser;
  try {
    const [{url}]=await once(child,"message",{signal:AbortSignal.timeout(25000)});
    const health=await (await fetch(url+"/api/health")).json();
    assert.equal(health.capabilities.classBatches,1);
    assert.equal(health.version,require(path.join(root,"package.json")).version);
    if(process.env.S1_RELEASE_DIR) {
      assert.match(health.build.commit,/^[a-f0-9]{40}$/);
      assert.equal(health.build.commit,require(path.join(root,"release.json")).commit);
    }
    fs.writeFileSync(path.join(home,"class-sources.local.json"),JSON.stringify({paths:[source]}));
    browser=await chromium.launch({channel:"msedge",headless:true});
    const p=await browser.newPage({viewport:{width:1366,height:768}});
    p.setDefaultTimeout(16000);
    const errors=[];
    p.on("pageerror",e=>errors.push(e.message));
    let dismissNext = false;
    p.on("dialog", d => {
      if (!dismissNext) return d.accept();
      dismissNext = false;
      return d.dismiss();
    });
    await p.route("**/*",r=>r.request().url().startsWith(url+"/")?r.continue():r.abort());
    await p.goto(url+"/#view=drafts");
    await p.waitForSelector("#class-pet option",{state:"attached"});
    assert.equal(await p.isVisible("#batch-area"),true);
    assert.equal(await p.isVisible("#single-service"),false);
    const entries=cli("class-list").items;
    const labels=await p.locator("#class-pet option").allTextContents();
    for (const [index,item] of entries.entries()) {
      assert(item.chosen);
      assert(labels[index].includes(item.kind==="zip"?" · ZIP · ":" · 目录 · "));
    }
    const chosenZip=entries.find(e=>e.kind==="zip" && fs.existsSync(path.join(source,e.label+".zip")));
    if(chosenZip) {
      // Mimic the native chooser result without an interactive desktop prompt.
      const chosenFile=path.join(home,"class-sources.local.json");
      await p.selectOption("#class-pet",entries.find(e=>e.id!==chosenZip.id).id);
      await p.route(url+"/api/classroom/choose",r=>{
        fs.writeFileSync(chosenFile,JSON.stringify({paths:[path.join(source,chosenZip.label+".zip"),source]}));
        return r.fulfill({json:{group:"picked"}});
      });
      await p.click("#class-zip");
      await p.waitForFunction(id=>document.querySelector("#class-pet").value===id,chosenZip.id);
      assert.equal(await p.locator("#class-pet option").count(),entries.length);
      fs.writeFileSync(chosenFile,JSON.stringify({paths:[source]}));
      await p.click("#class-reload");
      await p.waitForFunction(()=>!document.querySelector("#class-pet").disabled);
    }
    if(process.env.S1_RELEASE_DIR) assert.equal(await p.locator(".local-badge").getAttribute("title"),health.build.commit);
    const items=[...new Map(cli("class-list").items.map(row=>[row.label,row])).values()].slice(0,4);
    assert.equal(items.length,4);
    const snap=async name=>{
      const bounds=await p.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);
      assert(bounds[0]<=bounds[1]+1, name+" overflow "+bounds);
      await p.screenshot({path:path.join(pictures,name+".png"),fullPage:true});
    };
    await p.click("#class-connect");
    await p.waitForFunction(()=>document.querySelector("#session-info").textContent.includes("额度未返回"));
    await p.waitForFunction(()=>document.querySelector("#class-identity").textContent.includes("offline"));
    const bridge=createBridge({studioEntry:entry,workspace:home,artifactRoot:path.join(home,"artifacts")});
    const run=(method,data)=>bridge.run("class-"+method,{data:JSON.stringify(data)});
    for(const [i,{id}] of items.slice(0,3).entries()){
      await p.selectOption("#class-pet",id);
      await p.click("#class-check");
      await p.waitForFunction(()=>{const images=[...document.querySelectorAll("#class-art img")];return images.length===20 && images.every(img=>img.naturalWidth);});
      await p.fill('#class-meta [name=author_name]',"离线检查");
      await p.fill('#class-meta [name=summary]',"仅在本机验证");
      if(!i){
        await snap("01-preview-1366");
        await p.click("#class-upload");
        await p.getByText(/Class HTTP 422/).first().waitFor();
        const [failed]=cli("class-status");
        const original=fs.readFileSync(path.join(home,"class-drafts",failed.task+".json"));
        assert.equal(failed.confirmed,0);
        assert.equal((await run("refresh",{task:failed.task})).preflight.next,"create");
        await p.setViewportSize({width:390,height:844});
        await p.getByRole("button",{name:"核对额度与原稿"}).click();
        const resume=p.getByRole("button",{name:"新建并保存私稿"});
        await resume.waitFor();
        await p.getByText(/只读核对，未上传/).waitFor();
        await snap("01-recheck-390");
        dismissNext = true;
        await resume.click();
        assert.equal(dismissNext,false);
        assert.deepEqual(fs.readFileSync(path.join(home,"class-drafts",failed.task+".json")),original);
        await resume.click();
        await p.getByText(/20 张映射一致/).first().waitFor();
        await p.setViewportSize({width:1366,height:768});
      }else{
        await p.click("#class-grant");
        await p.getByText(/已允许 CLI/).waitFor();
        const {digest}=cli("class-validate","--id",id);
        if(i===1){
          const a=cli("class-start","--id",id,"--digest",digest);
          const failure=cli("class-status","--task",a.task);
          assert.equal(failure.confirmed,6,JSON.stringify({state:failure.state,via:failure.via,source:failure.source,id,initial:a.state,seen:cli("class-status").map(t=>[t.via,t.name,t.confirmed,t.error])}));
          assert.equal(cli("class-resume","--task",a.task,"--wait").state,"saved");
        }else{
          const a=await run("start",{id,digest});
          const done=await run("status",{task:a.task});
          assert.equal(done.state,"saved");
        }
      }
    }
    await p.click("#batch-area summary");
    await p.click('#batch-items input[value="'+items[3].id+'"]');
    await p.fill("#batch-author","离线检查");
    await p.fill("#batch-summary","{name} 校验测试");
    await p.click("#batch-check");
    await p.waitForSelector("#batch-grant:visible");
    await p.setViewportSize({width:390,height:844});
    await snap("02-batch-390");
    await p.click("#batch-grant");
    await p.getByText("撤销 CLI 批次授权").waitFor();
    const [b]=cli("class-batchstatus").items;
    const ready=await run("batchstatus",{task:b.id});
    assert(ready.bytes>0);
    await run("batchstart",{task:b.id,digest:ready.digest});
    await p.waitForFunction(()=>document.querySelector("#batch-info").textContent.includes("全部已核对"));
    const final=cli("class-batchstatus","--task",b.id);
    assert.equal(final.saved,1);
    assert.equal(cli("class-status").filter(t=>t.state==="saved").length,4);
    await p.setViewportSize({width:1366,height:768});
    await p.click("#class-jobs");
    await snap("03-result-1366");
    await p.route(url+"/api/health",r=>r.fulfill({json:{capabilities:{classDrafts:1}}}));
    await p.reload();
    await p.waitForSelector("#single-service:visible");
    assert.equal(await p.isVisible("#batch-area"),false);
    assert.equal(await p.locator("#class-zip").innerText(),"选 ZIP");
    await snap("04-compat-1366");
    assert.deepEqual(errors,[]);
    console.log("OFFLINE Edge 1366/390, 4x20, UI, CLI restart, Harness, batch grant & readback passed");
  } finally {
    await browser?.close();child.kill();
    if(child.exitCode===null) await once(child,"exit").catch(()=>{});
    fs.rmSync(home,{recursive:true,force:true});
  }
}
main().catch(e=>{console.error(e); process.exitCode=1;});
