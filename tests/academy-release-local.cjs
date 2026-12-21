// Run against one already approved Academy project in a NEW isolated folder.
// Never connect this fixture to the user's 13121 instance or sign a site agreement.
const fs = require("node:fs"), path = require("node:path"), assert = require("node:assert/strict");
const {fork} = require("node:child_process"), {once} = require("node:events");
const hash = f => require("node:crypto").createHash("sha256").update(fs.readFileSync(f)).digest("hex");
const json = f => JSON.parse(fs.readFileSync(f,"utf8"));
const app = path.resolve(process.env.S1_RELEASE_DIR || path.join(__dirname,".."));
const {chromium}=require(path.join(app,"node_modules/playwright-core"));
const slots=["adult","egg","baby","juvenile","ultimate","feeding","petting","bathing","evolution"];

async function run() {
  assert(process.argv[2] && process.argv[3], "Pass an existing approved project directory and a new output directory");
  const original=fs.realpathSync(process.argv[2]), output=path.resolve(process.argv[3]);
  const source=path.join(original,"project.json"), before=hash(source), pet=json(source);
  assert(!output.toLowerCase().startsWith(original.toLowerCase()+path.sep));
  assert(!pet.target||pet.target==="academy");
  const chosen=slots.map(slot=>{
    const a=pet.assets.find(a=>a.slot===slot && pet.published?.assetIds.includes(a.id));
    assert(a && a.review?.state==="approved" && !a.warnings?.length,slot+" has no approved original");
    const file=fs.realpathSync(path.resolve(original,a.file));
    assert(file.startsWith(original+path.sep) && hash(file)===a.sha256);
    return {...a,file};
  });
  fs.mkdirSync(output);
  const home=path.join(output,"workspace");
  const server=fork(path.join(app,"scripts/studio.cjs"),["serve","--workspace",home,"--port","0"],
    {silent:true,windowsHide:true,cwd:app});
  server.stdout.resume();server.stderr.resume();
  const report={name:pet.name,preApproved:true,onlineUploads:0,versions:[],media:[]};
  let browser,phase="startup";
  try {
    const [{url}]=await once(server,"message",{signal:AbortSignal.timeout(30000)});
    assert(/^http:\/\/127\.0\.0\.1:\d+$/.test(url) && !url.endsWith(":13121"));
    const health=await (await fetch(url+"/api/health")).json();
    report.build=health.build.commit;report.version=health.version;
    assert.equal(health.kind,"local-pet-production");
    if(process.env.S1_RELEASE_DIR)assert.equal(report.build,json(path.join(app,"release.json")).commit);
    browser=await chromium.launch({channel:"msedge",headless:true});
    const page=await browser.newPage({viewport:{width:1440,height:1010},serviceWorkers:"block"});
    page.setDefaultTimeout(17000);
    const issues=[];
    await page.route("**/*",route=>{
      if(new URL(route.request().url()).origin===url)return route.continue();
      issues.push("external request");return route.abort();
    });
    page.on("pageerror",()=>issues.push("page error"));
    const button=name=>page.getByRole("button",{name,exact:true});
    const tab=name=>page.getByRole("tab",{name,exact:true}).click();
    const clickAndWait=async(part,action)=>{
      const [response]=await Promise.all([page.waitForResponse(r=>r.url().includes(part)&&r.request().method()!=="GET",{timeout:45000}),action()]);
      if(!response.ok())throw Error(phase+" "+part+" HTTP "+response.status());
      if (part==="/api/projects" || part==="/export") return response.json();
    };
    await page.goto(url);
    phase="create";
    await page.locator("#create").click();
    await page.selectOption("#create-form [name=target]","academy");
    const id="s1-check-studio";
    for(const [k,v] of Object.entries({id,name:pet.name,identity:pet.identity,edition:"S1 本地验证"}))
      await page.fill("#create-form [name="+k+"]",v);
    await page.selectOption("#create-form [name=series]",pet.series);
    const created=await clickAndWait("/api/projects",()=>button("创建生产任务").click());
    assert.equal(created.id,id);
    const project=()=>json(path.join(home,"projects",id,"project.json"));
    const snap=async label=>page.screenshot({path:path.join(output,label+".png"),fullPage:true});
    for(const a of chosen) {
      phase=a.slot;
      await tab("图片与视频");
      const card=page.locator('[data-slot="'+a.kind+'.'+a.slot+'"]');
      await card.getByText("导入产物",{exact:true}).click();
      await clickAndWait("/upload?",()=>page.locator("#upload").setInputFiles(a.file));
      const local=project().assets.find(x=>x.slot===a.slot);
      assert.equal(local.sha256,a.sha256);
      assert.equal(local.review.state,"pending");
      await card.getByText("原尺寸 / 审核",{exact:true}).click();
      const media=page.locator("#asset-dialog "+(a.kind==="video"?"video":"img")).first();
      const data=await media.evaluate(async node=>{
        if(node.tagName==="IMG"){await node.decode();return {width:node.naturalWidth,height:node.naturalHeight};}
        node.muted=true;
        await node.play();
        await new Promise((resolve,reject)=>{
          const timer=setTimeout(()=>reject(Error("playback timeout")),14000);
          node.addEventListener("ended",()=>{clearTimeout(timer);resolve();},{once:true});
        });
        const range=await fetch(node.src,{headers:{Range:"bytes=1-32"}});
        return {width:node.videoWidth,height:node.videoHeight,frames:node.getVideoPlaybackQuality().totalVideoFrames,
          duration:node.duration,ended:node.ended,range:range.status,bytes:(await range.arrayBuffer()).byteLength};
      });
      assert.equal(data.width,a.width);assert.equal(data.height,a.height);
      if(a.kind==="video"){
        assert(data.ended && data.frames>2 && data.range===206 && data.bytes===32 && Math.abs(data.duration-a.duration)<0.15);
        assert(local.audio.includes("aac"));
        data.audio=local.audio;
        if(a.slot==="evolution"){
          await media.evaluate(node=>new Promise(resolve=>{
            node.addEventListener("seeked",resolve,{once:true});node.currentTime=node.duration*0.63;
          }));
          await snap("video-preview");
        }
      }
      report.media.push({slot:a.slot,sha256:a.sha256,...data});
      // Replay ONLY the original recorded local review for byte-identical artifacts, never the site review.
      await page.fill("#review-form textarea","本地验证复用原档已审记录，摘要一致。"+a.review.note);
      for(const key of ["identityConfirmed","qualityConfirmed"])await page.check('#review-form [name='+key+']');
      await clickAndWait("/review",()=>page.locator('#review-form [value=approved]').click());
      await page.waitForSelector("#asset-dialog",{state:"hidden"});
      console.log("checked",phase,data.width,data.frames||"image");
      if(!["ultimate","evolution"].includes(a.slot))continue;
      const first=a.slot==="ultimate";
      phase=first?"image-first":"complete";
      if(!first)await snap("nine-slots");
      await tab("生产流程");
      const label=first?"图片先入库 · 视频后补":"保存新的本机版本";
      await clickAndWait("/publish",()=>button(label).click());
      const published=project().published;
      assert.equal(published.assetIds.length,first?5:9);
      if(first)assert.deepEqual([...published.videoPending].sort(),slots.slice(5).sort());
      const result=await clickAndWait("/export",()=>button("导出素材包").click());
      const manifest=path.join(result.path,"publication.json"),j=json(manifest);
      assert.equal(j.protocol,1);assert.equal(j.assets.length,first?5:9);
      for(const row of j.assets)assert.equal(hash(path.join(result.path,row.file)),chosen.find(a=>a.slot===row.slot).sha256);
      report.versions.push({local:published.version,slots:j.assets.length,manifest:hash(manifest),relative:path.relative(output,result.path)});
    }
    assert.equal(project().publications.length,2);
    phase="academy-preflight";
    const editionHash=hash(path.join(home,"projects",id,"project.json"));
    await page.click("#draft-center");
    await page.selectOption("#publish-platform","academy");
    await button("核对投稿素材").click();
    await page.getByText("九项核对通过",{exact:true}).waitFor();
    const check=page.locator(".edition-check");
    assert.equal(await check.locator(".edition-item").count(),9);
    await page.waitForFunction(()=>[...document.querySelectorAll(".edition-item img")].filter(i=>i.naturalWidth).length===5);
    assert.ok((await check.textContent()).includes(report.versions[1].manifest));
    await page.setViewportSize({width:1366,height:768});
    await snap("academy-preflight-1366");
    await page.setViewportSize({width:390,height:844});
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    await snap("academy-preflight-390");
    // File matching is local to the browser. These in-memory fixtures never
    // become checkpoints or live platform IDs, and are not included in screenshots.
    const proof={id:require("node:crypto").randomUUID(),origin:"https://ai.guogunag.com",revision:1,state:"draft",
      ownerDetail:true,ownerList:true,manifestSha256:report.versions[1].manifest,checkedAt:new Date().toISOString(),
      assets:chosen.map(({slot,bytes,sha256})=>({slot,bytes,sha256}))};
    const requests=[];
    page.on("request",r=>{if(r.method()!=="GET")requests.push(r.method());});
    const compare=async(value,pattern)=>{
      await check.locator('input[type=file]').setInputFiles({name:"fixture.json",mimeType:"application/json",
        buffer:Buffer.from(JSON.stringify(value))});
      await check.getByRole("status").filter({hasText:pattern}).waitFor();
    };
    await compare(proof,/版本与九项素材一致/);
    await compare({...proof,manifestSha256:report.versions[0].manifest},/无法匹配/);
    assert(!(await check.textContent()).includes(proof.id));
    await compare({...proof,manifestSha256:undefined},/缺少版本摘要/);
    await compare({...proof,assets:proof.assets.slice(1)},/无法匹配/);
    const partial={origin:proof.origin,projectId:proof.id,manifestSha256:proof.manifestSha256,requestId:"test-task",
      transfer:{version:1,platform:"academy",taskId:"test-task",total:9,digest:proof.manifestSha256,
        projectId:proof.id,confirmed:{adult:proof.assets[0].sha256}}};
    await compare(partial,/本地断点/);
    await compare({...partial,origin:"https://example.invalid"},/无法匹配/);
    assert.deepEqual(requests,[]);
    assert.equal(hash(path.join(home,"projects",id,"project.json")),editionHash);
    console.log("S1 Academy edition, desktop + mobile, proof and checkpoint files checked offline");
    assert.equal(hash(source),before);
    for(const a of chosen)assert.equal(hash(a.file),a.sha256);
    for(const v of report.versions)assert.equal(hash(path.join(output,v.relative,"publication.json")),v.manifest);
    assert.deepEqual(issues,[]);
    report.sourceUnchanged=true;
    fs.writeFileSync(path.join(output,"acceptance.json"),JSON.stringify(report,null,2),{flag:"wx"});
    console.log("PASS",report.version,report.name,report.media.length,"original slots, R1 images, R2 complete");
  }catch(e) {
    console.error("Stage",phase);throw e;
  }finally{
    await browser?.close();
    if(server.exitCode===null)server.kill();
  }
}
run().catch(e=>{console.error(e.stack);process.exitCode=1;});
