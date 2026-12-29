// Offline only. Use approved local sample files and a new directory on each run.
const fs=require("node:fs"),path=require("node:path"),os=require("node:os"),cp=require("node:child_process");
const {once}=require("node:events"),assert=require("node:assert/strict"),crypto=require("node:crypto");
const base=path.resolve(process.env.S5_RELEASE_DIR||path.join(__dirname,".."));
const {chromium}=require(path.join(base,"node_modules/playwright-core"));
const entry=path.join(base,"scripts/studio.cjs");
const {createBridge}=require(path.join(base,"integrations/deepseek-harness/bridge.cjs"));
const hash=f=>crypto.createHash("sha256").update(fs.readFileSync(f)).digest("hex");
async function run(){
  const [origin,other,shots]=process.argv.slice(2).map(p=>fs.realpathSync(p));
  const source=path.join(origin,"project.json"),initial=hash(source),sample=JSON.parse(fs.readFileSync(source));
  const orig=slot=>{
    const a=sample.assets.find(a=>a.slot===slot&&sample.published.assetIds.includes(a.id));
    const file=fs.realpathSync(path.join(origin,a.file));
    assert(file.startsWith(origin+path.sep)&&hash(file)===a.sha256);
    return file;
  };
  const home=fs.mkdtempSync(path.join(os.tmpdir(),"hs-agent-s5-"));
  const workspace=path.join(home,"studio"),art=path.join(home,"art");
  const profile=k=>path.join(home,k+".agent.json");
  const cmd=(operation,...args)=>JSON.parse(cp.execFileSync(process.execPath,[entry,operation,"--workspace",workspace,...args],
    {windowsHide:true,timeout:45000,encoding:"utf8"}));
  const image=(op,...args)=>cmd("agent-"+op,"--profile",profile("image"),...args);
  const projectId="s5-bamboo",classId="s5-class";
  const create=(id,name,target)=>cmd("create","--json",JSON.stringify({name,id,target,identity:"使用本机已有作品进行离线协作交付和原尺寸审核验证"}));
  const academy=create(projectId,sample.name,"academy"),classroom=create(classId,"龙猫","classroom");
  const adult=academy.jobs.find(j=>j.slot==="adult"),feeding=academy.jobs.find(j=>j.slot==="feeding");
  const classArt=classroom.jobs.find(j=>j.slot==="base-10");
  const paint=image("pair","--worker","云朵画师","--kind","image");
  const movie=cmd("agent-pair","--profile",profile("video"),"--worker","月光动画","--kind","video");
  const bridge=createBridge({studioEntry:entry,workspace,artifactRoot:art,agentProfile:profile("video")});
  const file=orig("feeding");
  fs.copyFileSync(file,path.join(art,path.basename(file)),fs.constants.COPYFILE_EXCL);
  const child=cp.fork(entry,["serve","--port","0","--workspace",workspace],{cwd:base,silent:true,windowsHide:true,env:{...process.env,S5_RECEIPT_TEST:"isolated"},
    execArgv:["--require",path.join(__dirname,"agent-results-offline.cjs")]});
  let browser,page;
  const errors=[];
  const events=[];child.on("message",e=>{if(e.created||e.uploaded||e.sent)events.push(e);});
  try{
    const [{url}]=await once(child,"message",{signal:AbortSignal.timeout(35000)});
    assert.match(url,/^http:\/\/127\.0\.0\.1:\d+$/);
    const guide=await fetch(url+"/api/agents/v1/guide").then(r=>r.json());
    assert.deepEqual(guide,cmd("agent-guide"));
    assert.equal((await fetch(url+"/api/agents/v1/pause",{method:"POST",body:"{}"})).status,403);
    browser=await chromium.launch({channel:process.env.CLASS_TEST_BROWSER||"msedge",headless:true});
    const context=await browser.newContext({viewport:{width:1360,height:890},reducedMotion:"reduce"});
    context.setDefaultTimeout(9500);
    await context.route("**/*",r=>{
      const u=new URL(r.request().url());
      if(u.origin===url||["data:","blob:"].includes(u.protocol))return r.continue();
      errors.push(u.origin);return r.abort();
    });
    page=await context.newPage();
    page.on("pageerror",e=>errors.push(e.message));
    const btn=(scope,name)=>scope.getByRole("button",{name,exact:true});
    const queue=async id=>{await page.goto(url+"/#project="+id+"&tab=jobs");await page.getByText("AI制作队列",{exact:true}).waitFor();};
    const row=j=>page.locator('[data-job="'+j.id+'"]');
    const shot=async(name,scope=page)=>{
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"overflow");
      await scope.screenshot({path:path.join(shots,name+".png"),animations:"disabled"});
    };
    const modal=page.locator("dialog.agent-dialog[open]");
    const assign=async(j,w,photo)=>{
      await btn(row(j),"分配给 AI").click();
      const picker=modal.getByLabel("接手工作位");
      assert.equal(await picker.inputValue(),w.id);
      assert.equal(await picker.locator("option").count(),1);
      if(photo)await shot(photo,modal);
      await btn(modal,"确认分配").click();
      const prompt=await modal.locator(".agent-prompt").textContent();
      assert(!prompt.includes(home)&&!prompt.includes(sample.name)&&!prompt.includes(w.name));
      const id=prompt.match(/[a-f0-9]{8}-[a-f0-9-]{27}/)[0];
      await btn(modal,"完成").click();
      return id;
    };
    const store=new (require(path.join(base,"scripts/lib/store.cjs")).Studio)(workspace);
    if(process.env.S5_TEAM_ONLY==="1"){
      await teamCheck();
      assert.deepEqual(errors,[]);assert.equal(hash(source),initial);
      return;
    }
    await queue(projectId);
    const first=await assign(adult,paint,"01-assign");
    const args=["--id",projectId,"--grant",first];
    assert.equal(image("work",...args).resume,false);
    assert.equal(image("work",...args).resume,true);
    await row(adult).getByText("已接手",{exact:true}).waitFor();
    await page.evaluate(()=>scrollTo(0,0));await shot("02-queue");
    const receipt=image("upload",...args,"--file",orig("adult"));
    assert.equal(receipt.review,"pending");
    assert.deepEqual(image("upload",...args,"--file",orig("adult")),receipt);
    await btn(row(adult),"查看产物").click();
    await page.locator("#asset-dialog[open]").waitFor();
    const review=page.locator("#review-form");
    for(const name of ["qualityConfirmed","identityConfirmed"])await review.locator("[name="+name+"]").check();
    await review.locator("textarea").fill("仅在隔离工作区复核原有样例");
    await btn(review,"审核通过").click();
    await page.locator("#asset-dialog").waitFor({state:"hidden"});
    await page.getByRole("tab",{name:"AI任务",exact:true}).click();
    assert.equal(image("inbox").local.approved,1);
    await page.setViewportSize({width:390,height:844});
    const second=await assign(feeding,movie,"03-video-mobile");
    const task={projectId,data:JSON.stringify({grant:second})};
    const assignment=await bridge.run("agent-work",task);
    assert.equal(assignment.references[0].sha256,hash(orig("adult")));
    assert.equal((await bridge.status()).items.length,1);
    const delivered=await bridge.run("agent-upload",{...task,file:path.basename(file)});
    assert.equal(delivered.review,"pending");assert.equal(delivered.sha256,hash(file));
    await row(feeding).getByText("已交回",{exact:true}).waitFor();
    await page.locator(".agent-delivery").filter({hasText:"月光动画"}).click();
    await page.locator("#asset-view video").evaluate(async v=>{v.muted=true;await v.play();});
    await page.waitForFunction(()=>document.querySelector("#asset-view video")?.currentTime>0.1);
    await btn(page.locator("#review-form"),"关闭").click();
    await page.getByText(/2 个助手已配对.*1 份待审核/).waitFor();
    await page.locator("#panel").evaluate(el=>el.scrollIntoView());
    await shot("04-review-mobile");
    await page.setViewportSize({width:1360,height:890});
    await page.evaluate(()=>scrollTo(0,0));await shot("05-review");
    await queue(classId);
    const old=await assign(classArt,paint);
    await btn(page,"暂停协作").click();
    await btn(page,"恢复协作").click();
    await row(classArt).getByText("已停止",{exact:true}).waitFor();
    assert.equal(image("inbox").items.find(x=>x.grant===old).state,"stopped");
    await btn(row(classArt),"收回任务").click();
    const current=await assign(classArt,paint);
    assert.notEqual(current,old);
    const classArgs=["--id",classId,"--grant",current];
    assert.equal(image("work",...classArgs).slot,"base-10");
    assert.equal(image("upload",...classArgs,"--file",other).review,"pending");
    await row(classArt).getByText("已交回",{exact:true}).waitFor();
    const state=await fetch(url+"/api/state").then(r=>r.json());
    for(const k of ["image","video"])assert(!JSON.stringify(state).includes(JSON.parse(fs.readFileSync(profile(k))).key));
    assert.equal(state.projects.flatMap(p=>p.assets).length,3);
    assert(state.projects.every(p=>!p.published));
    // Continue both deliveries into the unchanged local library, then check owner-only
    // confirmation and Agent projections against offline platform fixtures.
    for(const id of [projectId,classId]){
      const classRoot=path.resolve(path.dirname(other),"..");
      for(const j of store.read(id).jobs){
        if(!j.assetId){
          const [group,num]=j.slot.split("-");
          const source=id===projectId?orig(j.slot):path.join(classRoot,group==="base"?"suit":group,num+".webp");
          store.attach(id,{kind:j.kind,slot:j.slot,jobId:j.id},source);
        }
        const asset=store.read(id).assets.find(a=>a.slot===j.slot);
        if(asset.review.state!=="approved")store.review(id,{assetId:asset.id,state:"approved",qualityConfirmed:true,
          identityConfirmed:true,note:"本机测试样例"});
      }
      store.publish(id,{});
    }
    await page.reload();await queue(classId);
    await btn(page,"前往发布中心").click();
    await page.locator("#class-preview").waitFor({state:"visible"});
    await page.waitForFunction(()=>document.querySelectorAll("#class-art img").length===20);
    await page.locator("#class-connect").click();
    await page.locator("#class-meta [name=author_name]").fill("隔离账号");
    await page.locator("#class-meta [name=summary]").fill("本机离线核对");
    await page.locator("#class-upload").click();
    await page.locator("#class-tasks").getByText(/20 张映射一致/).waitFor();
    await queue(classId);
    await page.locator(".agent-outcomes").waitFor();
    await page.evaluate(()=>scrollTo(0,0));await shot("06-class");
    await btn(page,"核对投稿结果").click();
    await modal.getByText(/私人草稿/).waitFor();
    await modal.locator("input").check();await shot("07-class-receipt",modal);
    await btn(modal,"分享状态 1 小时").click();
    await btn(page,"撤回分享").waitFor();
    const inbox=(id)=>image("inbox").items.find(t=>t.projectId===id).platformResult;
    assert.equal(inbox(classId).state,"draft");
    assert(!inbox(projectId));
    await btn(page,"撤回分享").click();
    await page.locator(".agent-sharing").waitFor({state:"hidden"});
    assert(!inbox(classId));
    await queue(projectId);
    await btn(page,"前往发布中心").click();
    await page.locator("#academy-projects .edition-summary").getByText("九项核对通过").waitFor();
    const progress=page.locator(".academy-submit");
    const owner=page.locator("dialog.academy-dialog[open]");
    const confirm=async (step,button,snap)=>{
      await btn(progress,step).click();
      await owner.getByLabel("学院主账号").fill("本机隔离样例");
      await owner.getByLabel("学院密码").fill(crypto.randomUUID());
      const source=owner.getByLabel("素材来源和权属");
      if(step==="准备存稿")await source.fill("原作品本机隔离演练，不对外发布");
      else assert(await source.getAttribute("readonly")!==null);
      const action=btn(owner,button);
      assert(await action.isDisabled());
      await owner.getByRole("checkbox").first().check();
      assert(await action.isDisabled());
      await owner.getByRole("checkbox").last().check();
      if(snap)await shot(snap,owner);
      await action.click();
      await btn(owner,"完成").waitFor({timeout:35000});
    };
    await confirm("准备存稿","上传并保存私人草稿","10-private-login");
    await owner.getByText(/回执中断/).waitFor();
    assert.equal(events.filter(e=>e.uploaded).length,3);
    await btn(owner,"完成").click();
    await page.reload();
    await queue(projectId);await btn(page,"前往发布中心").click();
    await confirm("继续原稿","续传并回读");
    await owner.getByText("已保存私人草稿").waitFor();
    await shot("11-private-draft",owner);
    assert.equal(new Set(events.filter(e=>e.uploaded).map(e=>e.uploaded)).size,9);
    assert.equal(events.filter(e=>e.uploaded).length,9);
    assert.equal(events.filter(e=>e.created).length,1);
    assert(!events.some(e=>e.sent));
    await btn(owner,"完成").click();
    await page.setViewportSize({width:390,height:844});
    await confirm("核对并送审","确认送审","12-review-mobile");
    await owner.getByText(/已送审 · 等待审核/).waitFor();
    assert.deepEqual(events.filter(e=>e.sent).map(e=>e.sent),events.filter(e=>e.created).map(e=>e.created));
    await btn(owner,"完成").click();
    await shot("13-submitted-mobile",progress);
    console.log("PASS isolated Windows owner. 3rd ACK lost, reload, resume original ID, 9 unique uploads, authenticated verification, independent review.");
    await queue(projectId);
    await page.setViewportSize({width:390,height:844});
    await btn(page,"核对投稿结果").click();
    const ss=page.locator("dialog.ward-projects[open]");
    await ss.getByLabel("学院主账号").fill("仅限隔离机");
    await ss.getByLabel("学院密码").fill(crypto.randomUUID());
    await ss.getByRole("checkbox").check();
    await btn(ss,"连接学院账号").click();
    await btn(ss,"与本机版本核对").click();
    await modal.getByText(/尚未确认上架/).waitFor();
    assert(await btn(modal,"分享状态 1 小时").isDisabled());
    await modal.getByRole("checkbox",{name:/月光动画/}).check();
    await shot("08-academy-receipt-mobile",modal);
    await btn(modal,"分享状态 1 小时").click();
    await btn(page,"撤回分享").waitFor();
    assert.equal((await bridge.status()).items[0].platformResult.state,"approved");
    assert(!inbox(projectId));
    await page.setViewportSize({width:1360,height:890});
    await page.evaluate(()=>scrollTo(0,0));await shot("09-academy");
    await btn(page,"撤回分享").click();
    await page.locator(".agent-sharing").waitFor({state:"hidden"});
    assert(!(await bridge.status()).items[0].platformResult);
    console.log("PASS Offline fixtures. Owner-only Class original 20-slot private draft with transformed receipts, Academy 5+4 review vs publish, selected agent, revoke.");
    await teamCheck();
    async function teamCheck(){
    // A fresh local project, with two paired clients and no production calls.
    const teamId="s5-team";
    const team=create(teamId,"青竹狸 · 春日来信","academy");
    const master=team.jobs.find(j=>j.slot==="adult");
    const anchor=store.attach(teamId,{kind:"image",slot:"adult",jobId:master.id},orig("adult")).assets[0];
    store.review(teamId,{assetId:anchor.id,state:"approved",identityConfirmed:true,qualityConfirmed:true,note:"本机隔离参考图"});
    await page.goto(url+"/");await queue(teamId);
    await btn(page,"批量分工").click();
    assert(await btn(modal,"确认分工").isDisabled());
    assert.equal(await modal.getByRole("checkbox").count(),7);
    const choose=async label=>modal.getByRole("checkbox",{name:label,exact:true}).check();
    await choose("幻兽蛋");await choose("幼年");
    await choose("喂养");await choose("抚摸");
    await shot("14-batch-desktop",modal);
    await page.setViewportSize({width:390,height:844});
    assert(await modal.evaluate(m=>m.scrollWidth<=m.clientWidth+1&&m.querySelector(".agent-batch-scroll").getBoundingClientRect().bottom<=m.querySelector("footer").getBoundingClientRect().top+1));
    await shot("15-batch-mobile",modal);
    await btn(modal,"确认分工").click();
    await btn(modal,"复制图片指令").waitFor();
    const batch=image("inbox").items.find(x=>x.projectId===teamId).batch;
    assert(batch);
    await shot("16-batch-prompt",modal);
    await context.grantPermissions(["clipboard-read","clipboard-write"],{origin:url});
    await btn(modal,"复制图片指令").click();
    await modal.getByText("已复制。",{exact:true}).waitFor();
    const prompt=await page.evaluate(()=>navigator.clipboard.readText());
    assert(prompt.includes(batch)&&prompt.includes(teamId)&&prompt.includes(paint.id.slice(0,8))&&!prompt.includes(home));
    await btn(modal,"完成").click();
    const take=()=>image("next","--id",teamId,"--batch",batch);
    const vcmd={projectId:teamId,data:JSON.stringify({batch})};
    const egg=take();
    assert.equal(egg.slot,"egg");assert(take().resume);
    const motion=await bridge.run("agent-next",vcmd);
    assert.equal(motion.slot,"feeding");
    assert.equal(motion.references[0].sha256,anchor.sha256);
    await bridge.run("agent-upload",{projectId:teamId,data:JSON.stringify({grant:motion.grant}),file:path.basename(file)});
    const hand=t=>image("upload","--id",teamId,"--grant",t.grant,"--file",orig(t.slot));
    const deliveredEgg=hand(egg);
    assert.equal(hand(egg).assetId,deliveredEgg.assetId);
    const baby=take();assert.equal(baby.slot,"baby");hand(baby);
    assert.equal(take().state,"done");
    await page.reload();
    await page.getByText(/1 项待交回/).waitFor();
    await btn(page,"查看分工").click();
    await btn(modal,"收回未交付任务").click();
    await btn(modal,"确认收回本批剩余任务").click();
    await page.locator(".agent-batch-line").waitFor({state:"hidden"});
    assert.equal((await bridge.run("agent-next",vcmd)).state,"stopped");
    assert.equal(store.read(teamId).assets.length,4);
    console.log("PASS team. Desktop and mobile, scoped copy, CLI image + Harness MP4, stop remaining, three pending deliveries kept.");
    }
    assert.deepEqual(errors,[]);assert.equal(hash(source),initial);
    console.log("PASS scoped desktop + mobile. Two clients, Academy image approval, reviewed reference, original MP4 via Harness, stop and reassign Class image. Three local artifacts, no external requests.");
  }catch(e){
    if(page){await page.screenshot({path:path.join(shots,"failure.png")}).catch(()=>{});
      console.error("UI",errors.slice(0,2),await page.locator("#notice").textContent({timeout:500}).catch(()=>""));}
    if(page)console.error("DIALOG",await page.locator("dialog.academy-dialog[open] [role=status]").textContent({timeout:300}).catch(()=>"closed"));
    throw e;
  }finally{
    await browser?.close();
    if(child.pid&&child.exitCode===null){const exit=once(child,"exit");child.kill();await exit;}
    fs.rmSync(home,{recursive:true,force:true});
  }
}
run().catch(e=>{console.error(e.message.slice(0,700));process.exitCode=1;});
