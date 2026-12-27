// Original desktop process, Edge and the Class PHP dispatcher in a disposable MySQL fixture.
// The browser stubs sign-in only. Both user actions and review go through the real routes.
// Requires a fresh local Class test tree, php-gd + PDO, and PET_OPERATOR_FIXTURE=isolated.
const fs=require("node:fs"),os=require("node:os"),path=require("node:path"),assert=require("node:assert/strict");
const {spawn}=require("node:child_process"),{createInterface}=require("node:readline");
const root=path.resolve(process.env.S3_RELEASE_DIR||path.join(__dirname,".."));
const lib=name=>require(path.join(root,"scripts/lib",name+".cjs"));
const {chromium}=require(path.join(root,"node_modules/playwright-core"));
const [checkout,php,shots]=process.argv.slice(2).map(x=>fs.realpathSync(x));
const hub=path.join(checkout,"public/local/developer-hub");
const home=fs.mkdtempSync(path.join(os.tmpdir(),"s3-outfit-"));
const store=new (lib("store").Studio)(home),wardrobe=new (lib("wardrobe").Wardrobe)(store);
const id="chinchilla-fit";
async function example(){
  store.create({id,name:"龙猫",target:"classroom",identity:"这是一份供本机隔离审阅的龙猫成长装扮样例"});
  const art=(key,i)=>path.join(checkout,"public/local/outfit-supplements/chinchilla",key,i+".webp");
  for(const set of ["base","academy"])for(let i=10;i>0;i--)
    store.attach(id,{kind:"image",slot:set+"-"+i,revision:store.read(id).revision},art(set==="base"?"suit":set,i));
  const rows=Array.from({length:10},(_,i)=>({slot:"academy-"+(i+1),format:"webp",base64:fs.readFileSync(art("wizard",i+1)).toString("base64")}));
  await wardrobe.save({target:"classroom",projectId:id,type:"wizard",name:"星月魔法",author:"本地演练",category:"日常",note:"本机样例",
    rights:"local-preview",revision:0,rows});
}
async function run(){
  assert.equal(process.env.PET_OPERATOR_FIXTURE,"isolated");
  assert.equal(process.env.DB_HOST,"127.0.0.1");
  assert.ok(!fs.existsSync(path.join(checkout,"storage")));
  const proc=spawn(php,["-d","extension=gd",path.join(__dirname,"outfit-class.php")],
    {cwd:checkout,windowsHide:true,stdio:["pipe","pipe","inherit"]});
  const stream=createInterface({input:proc.stdout})[Symbol.asyncIterator]();
  async function next(){
    const row=await stream.next();assert.ok(!row.done,"PHP fixture closed");
    return JSON.parse(row.value);
  }
  let browser,page,admin;
  try{
    await example();
    const seed=await next();
    assert.match(seed.id,/^[a-f0-9]{32}$/);
    let queue=Promise.resolve();
    function request(...args){
      return queue=queue.then(async()=>{proc.stdin.write(JSON.stringify(args)+"\n");return next();});
    }
    const errors=[],slots=[];
    browser=await chromium.launch({channel:"msedge",headless:true});
    const site="https://class.bjcwyuan.com";
    async function siteWindow(who){
      const tab=await browser.newPage({viewport:{width:1340,height:880},serviceWorkers:"block"});
      tab.setDefaultTimeout(7500);
      tab.on("pageerror",e=>errors.push(e.message));
      await tab.route("**/*",async route=>{
        const req=route.request(),u=new URL(req.url());
        if(u.origin!==site)return route.abort();
        const key=u.pathname.slice(4);
        if(u.pathname==="/")return route.fulfill({contentType:"text/html",body:"<!doctype html><title>Isolated</title>"});
        const file=new Map([["/developer-hub","index.html"],["/developer-hub-script","main.js"],["/developer-hub-style","style.css"]]).get(key);
        if(file)return route.fulfill({path:path.join(hub,file)});
        if(key==="/auth/me")return route.fulfill({json:{user:{id:1,login_username:"本地演练",is_platform_admin:who==="admin",license:{workspace_id:seed.workspace}}}});
        if(key==="/platform-admin/developers")return route.fulfill({json:{items:[],page:1,pages:1}});
        if(!key.startsWith("/developer/community/"))return route.abort();
        const payload=req.postDataJSON();
        const res=await request(who,req.method(),key.slice("/developer/community/".length)+u.search,payload);
        if(res.data.image)return route.fulfill({contentType:"image/webp",body:Buffer.from(res.data.image,"base64")});
        if(key.endsWith("/assets")){
          slots.push(payload.import_slot);
          if(slots.length===4&&res.status===200)return route.abort(); // server committed; receipt lost
        }
        return route.fulfill({status:res.status,json:res.data});
      });
      return tab;
    }
    const owner=await siteWindow("owner");
    await owner.goto(site);
    lib("class-session").ClassSession.prototype.open=async function(){this.page=owner;return {opened:true};};
    const start=new Promise(resolve=>process.send=resolve);
    const entry=path.join(root,"scripts/studio.cjs");
    process.argv=[process.execPath,entry,"serve","--workspace",home,"--port","0"];
    require(entry);
    const {url}=await start;
    page=await browser.newPage({viewport:{width:1380,height:928},reducedMotion:"reduce",serviceWorkers:"block"});
    page.on("pageerror",e=>errors.push(e.message));
    page.setDefaultTimeout(9000);
    await page.route("**/*",r=>r.request().url().startsWith(url+"/")?r.continue():r.abort());
    const shot=(p,name)=>p.screenshot({path:path.join(shots,name+".png")});
    const click=(p,name)=>p.getByRole("button",{name,exact:true}).click();
    const show=async()=>{
      await page.goto(url+"/#view=skins&pet="+id);
      await click(page,"Class 装扮投稿");
    };
    await show();
    const d=page.locator(".wardrobe-post");
    await click(d,"打开 Class 登录");
    await click(d,"连接账号");
    await d.locator("textarea").fill("本机龙猫样例 · 仅用于隔离验收");
    await d.getByRole("checkbox").check();
    await shot(page,"01-Private");
    await click(d,"仅保存私人草稿");
    await d.getByText(/核对已保存的等级后继续/).waitFor();
    assert.deepEqual(slots,[0,1,2,3]);
    await page.reload();await click(page,"Class 装扮投稿");
    await d.getByText(/私人草稿.*4 \/ 10/).waitFor();
    await d.getByRole("checkbox").check();
    await shot(page,"02-Resume");
    await click(d,"续传剩余图片");
    await d.getByText(/私人草稿.*10 \/ 10/).waitFor();
    assert.deepEqual(slots,Array.from({length:10},(_,i)=>i));
    await click(d,"确认送审");await d.getByText(/请本人确认年龄/).waitFor();
    for(const c of await d.getByRole("checkbox").all())await c.check();
    await page.setViewportSize({width:390,height:844});
    await d.locator("footer").scrollIntoViewIfNeeded();
    assert.ok(await d.evaluate(e=>e.scrollWidth<=e.clientWidth+1));
    await shot(page,"03-Mobile");
    await click(d,"确认送审");await d.getByText(/等待管理员审核/).waitFor();
    await page.setViewportSize({width:1380,height:928});
    await shot(page,"04-Pending");
    admin=await siteWindow("admin");
    await admin.goto(site+"/api/developer-hub#review");
    await click(admin,"核对装扮与原图");
    const modal=admin.locator("#work-dialog");
    await modal.locator("img").evaluateAll(els=>Promise.all(els.map(e=>{e.loading="eager";return e.decode();})));
    assert.equal(await modal.locator("img").count(),20);
    assert.equal(await modal.getByText("允许预览预约").count(),0);
    await shot(admin,"05-Admin");
    await admin.setViewportSize({width:390,height:844});
    assert.ok(await modal.evaluate(e=>e.scrollWidth<=e.clientWidth+1));
    await shot(admin,"06-AdminMobile");
    await click(modal,"通过并上架装扮");
    await modal.waitFor({state:"hidden"});
    await click(d,"刷新状态");await d.getByText(/已进入 Class 目录/).waitFor();
    await shot(page,"07-LiveLocal");
    assert.deepEqual(await request("owner","GET","done",null),{ok:true});
    assert.equal(slots.length,10);assert.deepEqual(errors,[]);
    console.log("LOCAL ONLY · Edge → PHP/MySQL → review → claim → equip → restore; 4+6 slots, one project, no duplicates");
  }catch(e){
    for(const p of [page,admin].filter(Boolean))console.error((await p.locator("body").innerText()).slice(-440));
    console.error(errors,proc.exitCode);
    throw e;
  }finally{
    proc.stdin.end();await browser?.close();
  }
}
run().then(()=>process.exit(0),err=>{console.error(err);process.exit(1);});
