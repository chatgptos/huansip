/* Real local files supplied by the maintainer, never bundled. No online accounts or writes. */
const fs=require("node:fs"), path=require("node:path"), os=require("node:os");
const assert=require("node:assert/strict"), {fork}=require("node:child_process"),{once}=require("node:events");
const app=path.resolve(process.env.S3_RELEASE_DIR||path.join(__dirname,".."));
const {chromium}=require(path.join(app,"node_modules/playwright-core"));
const {Studio}=require(path.join(app,"scripts/lib/store.cjs"));
const {sha}=require(path.join(app,"scripts/lib/media.cjs"));
async function main(){
  const [project,garment,ref,shots]=process.argv.slice(2).map(p=>fs.realpathSync(p));
  const home=fs.mkdtempSync(path.join(os.tmpdir(),"workshop-skins-")),store=new Studio(home);
  const source=path.join(project,"project.json"),before=sha(fs.readFileSync(source));
  const p=JSON.parse(fs.readFileSync(source));
  assert.ok(p.published?.assetIds.length===9);
  const dir=path.dirname(store.file(p.id));
  fs.mkdirSync(dir);
  const copy={};
  for(const key of ["name","id","published","quality","target","formLevelStarts","edition","revision","status","updatedAt","series"])
    copy[key]=p[key];
  copy.jobs=[];copy.events=[];
  copy.assets=p.assets.filter(a=>p.published.assetIds.includes(a.id)).map(a=>{
    const f=fs.realpathSync(path.resolve(project,a.file));
    assert(f.startsWith(project+path.sep)&&sha(fs.readFileSync(f))===a.sha256);
    const file=a.id+path.extname(f);
    assert(/^[a-f0-9-]+\.(png|webp|mp4)$/.test(file));
    fs.copyFileSync(f,path.join(dir,file),fs.constants.COPYFILE_EXCL);
    return {id:a.id,kind:a.kind,sha256:a.sha256,slot:a.slot,file,width:a.width,height:a.height,bytes:a.bytes,review:{state:a.review.state}};
  });
  fs.writeFileSync(store.file(p.id),JSON.stringify(copy),{flag:"wx"});
  const hs=fs.readdirSync(garment).filter(f=>f.endsWith(".webp")).sort().map(f=>path.join(garment,f));
  const set=key=>Array.from({length:10},(_,i)=>path.join(ref,key,(i+1)+".webp"));
  const child=fork(path.join(app,"scripts/studio.cjs"),["serve","--workspace",home,"--port","0"],{silent:true,windowsHide:true,cwd:app});
  let browser,page;
  const errors=[],outside=[];
  try{
    const [{url}]=await once(child,"message",{signal:AbortSignal.timeout(30000)});
    const health=await(await fetch(url+"/api/health")).json();
    assert.equal(health.capabilities.skins,1);
    assert.equal((await fetch(url+"/api/skins/v1/list",{method:"POST"})).status,403);
    browser=await chromium.launch({channel:"msedge",headless:true});
    page=await browser.newPage({viewport:{width:1366,height:768},reducedMotion:"reduce"});
    page.setDefaultTimeout(8000);
    page.on("pageerror",e=>errors.push(String(e)));
    page.on("response",r=>{if(r.status()>=400)errors.push(r.status()+" "+new URL(r.url()).pathname);});
    await page.route("**/*",r=>{
      const dest=r.request().url();
      if(dest.startsWith(url+"/")||/^(data|blob):/.test(dest))return r.continue();
      outside.push(new URL(dest).hostname);return r.abort();
    });
    const view=page.locator("#skin-panel"), dialog=view.locator("dialog[open]");
    const click=async (text,scope=view)=>scope.getByRole("button",{name:text,exact:true}).click();
    const capture=async name=>{
      await page.evaluate(async()=>{await document.fonts.ready;
        await Promise.all([...document.querySelectorAll("#skin-panel img")].filter(i=>i.getClientRects().length).map(i=>i.decode()));});
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"页面超宽 "+name);

    assert.equal(await page.innerText("#notice"),"");
      await page.screenshot({path:path.join(shots,name+".png"),fullPage:true});
    };
    const add=async (files,edit=false,classroom=false)=>{
      await click(edit?"补齐皮肤":"＋ 导入皮肤");
      if(!edit){
        await dialog.locator('[name="name"]').fill(classroom?"星月魔法":"秋杏");
        await dialog.locator('[name="author"]').fill(classroom?"Class 本机示例":"幻兽学院");
        await dialog.locator('[name="category"]').selectOption("限定");
        if(classroom)await dialog.locator('[name="type"]').selectOption("wizard");
        await dialog.locator('[name="note"]').fill(classroom?"龙猫装扮 · 本机试穿":"花园来信 · 本机试穿");
      }
      await dialog.locator("input[multiple]").setInputFiles([...files].reverse());
      if(edit)await capture("complete-missing");
      await click("保存到本机", dialog);
      await dialog.waitFor({state:"hidden"});
      await view.locator(".ward-message").filter({hasText:edit?"已保存 R2":"已保存 R1"}).waitFor();
    };
    async function adoption(classroom){
      await click("领养换装");
      const chooser=dialog.getByLabel("模拟换装条件"),caption=dialog.locator(".ward-adopt-result");
      const imgs=dialog.locator(".ward-adopt-split img"),levels=dialog.locator(".ward-lv-choice");
      assert.equal(await levels.count(),10);
      assert.match(await caption.innerText(),/10\/10/);
      const same=async()=>await imgs.first().getAttribute("src")===await imgs.last().getAttribute("src");
      for(let i=0;i<10;i++){
        await levels.nth(i).click();
        const file=classroom?set("wizard")[i]:hs[Math.floor(i/2)];
        assert.equal(await imgs.last().getAttribute("src"),"/skin-media/"+sha(fs.readFileSync(file))+".webp");
      }
      await capture(classroom?"class-adopt":"academy-adopt");


      await click("恢复原装",dialog);
      assert(await same());
      assert.match(await caption.innerText(),/保留已解锁装扮/);
      await levels.nth(1).click();assert(await same());
      await capture(classroom?"class-original":"academy-original");
      await click("重新穿上",dialog);assert(!await same());
      await levels.nth(9).click();assert(!await same());
      if(!classroom){
        await chooser.selectOption("baby");
        assert.match(await caption.innerText(),/2\/10/);
        assert(await same());
        await levels.nth(2).click();
        assert(!await same());
        await capture("academy-conditional");
        await levels.nth(4).click();assert(await same());
      }
      for(const key of ["locked","closed",...(classroom?["unsupported"]:[])]){
        await chooser.selectOption(key);
        assert(await same());
        assert.match(await caption.innerText(),/保持原装 · 0\/10/);


        assert(await dialog.locator(".ward-adopt-switch").isDisabled());
      }
      await click("返回试穿",dialog);
      assert.equal(await page.inputValue(".ward-range"),"10");
    }
    const exchange=async (tag,total,toSecond=false)=>{
      const downloaded=path.join(home,tag+".skin.zip");
      await click("导出皮肤包");
      const wait=page.waitForEvent("download");
      await click("下载 ZIP",dialog);
      const item=await wait;
      await item.saveAs(downloaded);
      assert(fs.statSync(downloaded).size>100);
      await click("接收皮肤包");
      await dialog.locator('input[type="file"]').setInputFiles(downloaded);
      await dialog.getByText("原装匹配",{exact:true}).waitFor();
      assert.equal(await dialog.locator(".ward-transfer-strip img").count(),total);
      await capture(tag+"-match");
      await click("查看已有版本",dialog);
      await view.locator(".ward-message").filter({hasText:"没有重复保存"}).waitFor();
      if(!toSecond)return;
      const nextDir=path.join(home,"other-workspace");
      const next=new Studio(nextDir);
      fs.cpSync(dir,path.dirname(next.file(p.id)),{recursive:true,errorOnExist:true,force:false});
      const second=fork(path.join(app,"scripts/studio.cjs"),["serve","--workspace",nextDir,"--port","0"],{silent:true,windowsHide:true,cwd:app});
      const tab=await browser.newPage({viewport:{width:1366,height:768}});
      tab.setDefaultTimeout(8500);
      tab.on("pageerror",e=>errors.push(String(e)));
      try{
        const [info]=await once(second,"message",{signal:AbortSignal.timeout(30000)});
        await tab.route("**/*",r=>{
          const dest=r.request().url();
          if(dest.startsWith(info.url+"/")||/^(data|blob):/.test(dest))return r.continue();
          outside.push(new URL(dest).hostname);return r.abort();
        });
        await tab.goto(info.url+"/#view=skins&pet="+p.id);
        await tab.getByRole("button",{name:"接收皮肤包"}).click();
        await tab.locator('dialog[open] input[type=file]').setInputFiles(downloaded);
        await tab.getByText("存为本机 R1").waitFor();
        assert(!fs.existsSync(path.join(nextDir,"skins-v1/registry.json")));
        await tab.locator(".ward-transfer-strip img").evaluateAll(nodes=>Promise.all(nodes.map(n=>n.decode())));
        await tab.screenshot({path:path.join(shots,"receive.png")});
        await tab.getByRole("button",{name:"存入本机衣橱"}).click();
        await tab.getByText("已接收「秋杏」",{exact:false}).waitFor();
        assert.equal(await tab.getAttribute(".ward-stage img","src"),"/skin-media/"+sha(fs.readFileSync(hs[4]))+".webp");
        assert.deepEqual(next.read(p.id),JSON.parse(JSON.stringify(copy)));
      }finally{
        await tab.close();
        if(second.exitCode===null){const done=once(second,"exit");second.kill();await done;}
      }
    };
    await page.goto(url+"/#project="+p.id+"&tab=assets");

    await page.waitForSelector(".asset-card");
    assert.equal(await page.innerText("#notice"),"");
    assert.equal(await page.locator(".asset-card").count(),9);
    await click("试穿皮肤",page.locator("#tabs"));
    await view.locator(".ward-stage img").waitFor();
    const base=await page.getAttribute(".ward-stage img","src");
    await add(hs.slice(0,2));
    assert.match(await page.innerText(".ward-info"),/待补 3 张/);
    await page.locator(".ward-more summary").first().click();
    await click("预约补制");
    await dialog.locator('[name="due"]').fill("2030-04-03");
    await click("保存预约",dialog);
    await click("认领补制");
    await dialog.locator('[name="worker"]').fill("本机创作者");
    await click("确认认领",dialog);
    await view.locator(".ward-more").filter({hasText:"补制中"}).waitFor();
    await add(hs.slice(2),true);
    await click("标记完成");
    await view.locator(".ward-more").filter({hasText:"已完成"}).first().waitFor({state:"attached"});
    await click("设为默认试穿");
    await view.getByText("取消默认试穿").waitFor();
    await page.reload();
    await view.getByText("取消默认试穿").waitFor();
    await page.selectOption("#ward-rev","1");
    await view.locator(".ward-missing").waitFor();
    await page.selectOption("#ward-rev","2");
    await page.evaluate(()=>scrollTo(0,0));
    await capture("academy-1366");

    await exchange("academy",5,true);

    await adoption(false);

    await click("对照 Class 历史分级");
    await page.locator(".ward-form").nth(1).click();
    assert.equal(await page.inputValue(".ward-range"),"2");
    await click("返回学院分级");
    await page.locator(".ward-range").press("End");
    await page.emulateMedia({reducedMotion:"no-preference"});
    await click("抽卡预览");
    await page.locator(".ward-card-face img").waitFor({state:"attached"});
    await page.locator(".ward-cards").evaluate(node=>Promise.all(node.getAnimations({subtree:true}).map(a=>a.finished)));
    await capture("academy-card");
    assert(await page.locator(".ward-card-face").evaluate(node=>{const b=node.getBoundingClientRect();return node.contains(document.elementFromPoint(b.left+b.width/2,b.top+b.height/2));}),"翻面后必须显示当前皮肤");
    await page.keyboard.press("Escape");
    assert.equal(await page.locator(".ward-deal").count(),0);

    await page.emulateMedia({reducedMotion:"reduce"});
    await click("对比原装");
    assert.equal(await page.getAttribute(".ward-stage img","src"),base);
    await click("返回试穿");
    for(let i=0;i<5;i++){
      await page.locator(".ward-form").nth(i).click();
      assert.equal(await page.getAttribute(".ward-stage img","src"),"/skin-media/"+sha(fs.readFileSync(hs[i]))+".webp");
      assert.equal(await page.inputValue(".ward-range"),String(i*2+1));
    }
    await click("升级预览");
    assert.equal(await page.inputValue(".ward-range"),"10");
    await click("加分 +1");
    assert.equal(await page.innerText(".ward-burst"),"+1");
    for(const key of ["evolution","feeding","petting","bathing"]){
      await page.click('[data-clip="'+key+'"]');
      await page.waitForFunction(()=>document.querySelector(".ward-picture video")?.currentTime>0.1);
      if(key==="evolution")await capture("academy-video");
      await click("返回试穿");
      assert.equal(await page.locator("#skin-panel video").count(),0);
    }
    await page.setViewportSize({width:390,height:844});
    await capture("academy-390");
    await page.setViewportSize({width:1440,height:900});
    await page.click("#draft-center");
    await page.click("#loose-files summary");
    await page.fill("#loose-name","龙猫 · 本机样例");
    await page.setInputFiles("#loose-base",set("suit"));
    await page.setInputFiles("#loose-academy",set("academy"));
    await page.click("#loose-check");
    await page.click("#class-wear");
    await view.locator(".ward-form").first().waitFor();
    assert.equal(await view.locator(".ward-form").count(),10);
    assert.equal(await view.locator("video,[data-clip]").count(),0);
    await add(set("wizard"),false,true);
    await page.evaluate(()=>scrollTo(0,0));
    await capture("class-1440");
    for(let i=0;i<10;i++){
      await page.locator(".ward-form").nth(i).click();
      assert.equal(await page.getAttribute(".ward-stage img","src"),"/skin-media/"+sha(fs.readFileSync(set("wizard")[i]))+".webp");
    }
    await page.setViewportSize({width:390,height:844});
    await capture("class-390");

    await exchange("class",10);

    await adoption(true);
    await view.locator(".ward-pick").nth(1).click();
    assert.match(await page.getAttribute(".ward-stage img","src"),/^data:image/);

    const fishing=path.join(ref,"../../fishing-skin-previews");
    await click("导入钓鱼六姿态");
    await dialog.locator('[name="name"]').fill("星月钓鱼伙伴");
    await dialog.locator('[name="author"]').fill("Class 本机示例");
    await dialog.locator('[name="note"]').fill("本机动作样例");
    const poses=["idle","windup","cast","wait","bite","reel"];
    await dialog.locator("input[multiple]").setInputFiles(poses.map(key=>path.join(fishing,key+".webp")));
    await click("保存到本机",dialog);
    await dialog.waitFor({state:"hidden"});
    await click("连播动作");
    await view.getByText("6 / 6",{exact:true}).waitFor();
    assert.equal(await page.locator(".ward-form").count(),6);
    assert.equal(await page.locator(".ward-reveal").count(),0);

    assert.equal(await page.locator(".ward-wear").count(),0);
    await page.setViewportSize({width:1366,height:768});
    await page.evaluate(()=>scrollTo(0,0));
    await capture("class-fishing");

    await click("标记支点和竿尖");
    const manifest=path.join(ref,"../../../../reference/chinchilla-fishing-catalog.json");
    const refPos=JSON.parse(fs.readFileSync(manifest)).items[0].fishing;
    assert(await dialog.getByRole("button",{name:"保存定位"}).isDisabled());
    await dialog.locator(".ward-target").click();
    await click("竿尖位置",dialog);
    await dialog.locator(".ward-target").click({position:{x:67,y:85}});
    await dialog.getByText("2 / 7 已定位").waitFor();
    await dialog.locator('input[type="file"]').setInputFiles(manifest);
    await dialog.getByText("7 / 7 已定位").waitFor();
    await click("待机",dialog);
    const marker=dialog.locator(".ward-dot.tip");
    const x=async()=>marker.evaluate(n=>Number.parseFloat(n.style.left)/100);
    const point=refPos.rodTips.idle;
    assert(Math.abs((await x())-point.x)<0.0001);
    await dialog.locator(".ward-target").press("ArrowRight");
    assert(Math.abs((await x())-point.x-.001)<0.0001);
    await dialog.locator(".ward-target").press("ArrowLeft");
    await capture("fishing-pins");
    await page.setViewportSize({width:390,height:844});
    await capture("fishing-pins-390");
    await click("保存定位",dialog);
    await view.getByText("支点和六个竿尖已定位").waitFor();
    assert.equal(await page.inputValue("#ward-rev"),"2");
    await page.selectOption("#ward-rev","1");
    assert.equal(await view.getByText("支点和六个竿尖已定位").count(),0);
    await page.selectOption("#ward-rev","2");
    await page.setViewportSize({width:1366,height:768});
    await exchange("fishing",6);
    await page.click("#insights");await page.locator("#insight-panel").waitFor();
    await page.click("#skins");await page.locator(".ward-stage").waitFor();
    assert.equal(before,sha(fs.readFileSync(source)));
    assert.deepEqual(store.read(copy.id),JSON.parse(JSON.stringify(copy)));
    assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);
    console.log("PASS",health.version,health.build.commit,"Class catalog pose registration + keyboard, 10 levels per adoption, 5/10/6 skin packages, secondary workspace import, card, historical adapter, fishing x6, local 2+3, reservation, R1/R2, default reload, 5 levels, 4 films, Class preview + 10 outfit images, 1366/1440/390, no external requests");
  }catch(e){
    if(page)console.error("UI",await page.locator("#notice,.ward-message,.ward-status,#source-info").allTextContents(),errors);
    throw e;
  }finally{
    if(browser)await browser.close();
    if(child.exitCode===null){const done=once(child,"exit"); child.kill();await done;}
    if(path.dirname(home)===os.tmpdir()&&path.basename(home).startsWith("workshop-skins-"))
      fs.rmSync(home,{force:true,recursive:true});
  }
}
main().catch(e=>{console.error(e);process.exitCode=1;});
