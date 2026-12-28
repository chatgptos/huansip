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
// The real Class classroom extension reads its public feed and media from
// the same isolated PHP fixture after review. All other traffic stays blocked.
async function checkClassroom({browser,request,shots,checkout,seed,errors}){
  const p=await browser.newPage({viewport:{width:1366,height:850},serviceWorkers:"block",reducedMotion:"reduce"});
  p.setDefaultTimeout(5250);
  const origin="http://127.0.0.1:39791", visits=[],writes=[];
  let failNext=false,holdNext=false,release;
  const latch=new Promise(res=>{release=res;});
  p.on("pageerror",e=>errors.push(e.message));
  const extra="/community-public/projects/"+seed.id+"/image/";
  const empty=new Map([
    ["/community-discovery/preferences",{enabled:true,icons:true,miniapp_guide:false,onboarding_done:true}],
    ["/classes",[]],["/pets/selection",{pets:[]}],["/pet-reactions",{supported:[],counts:{}}],
    ["/pets/image-urls",{}],["/integrations/public",{}],["/community-discovery/collection",{}]
  ]);
  await p.route("**/*",async r=>{
    const u=new URL(r.request().url());
    if(u.origin!==origin)return r.abort();
    const url=u.pathname;
    if(url==="/")return r.fulfill({contentType:"text/html",body:'<!doctype html><html lang="zh"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>body{margin:0}</style><div id="root"><div data-bp-discovery-slot></div></div><script src="/community-classroom.js"></script></html>'});
    const local=new Map([["/community-classroom.js","community-classroom.js"],["/api/community-discovery-style","community-discovery.css"],
      ["/api/pet-skin-library-style","pet-skin-library.css"],["/api/pet-skin-library-script","pet-skin-library.js"]]);
    if(local.has(url))return r.fulfill({path:path.join(checkout,"public/local",local.get(url))});
    if(!url.startsWith("/api/"))return r.abort();
    const key=url.slice(4);
    if(r.request().method()!=="GET"&&key!=="/pets/image-urls"){
      writes.push(key);return r.abort();
    }
    if(empty.has(key))return r.fulfill({json:empty.get(key)});
    if(key==="/community-discovery/feed"||key==="/pet-skins"){
      const res=await request("ordinary","GET",key+u.search,null);
      if(res.status!==200)errors.push("feed "+res.status);
      return r.fulfill({status:res.status,json:res.data});
    }
    if(key.startsWith(extra)){
      visits.push(key+u.search);
      if(failNext&&u.search==="?outfit=wizard"){failNext=false;return r.fulfill({status:503,body:""});}
      if(holdNext&&u.search==="?outfit=wizard"){holdNext=false;await latch;}
      const res=await request("ordinary","GET",key+u.search,null);
      if(res.status!==200){errors.push("image "+res.status);return r.abort();}
      return r.fulfill({contentType:"image/webp",body:Buffer.from(res.data.image,"base64")});
    }
    return r.abort();
  });
  try{
    await p.goto(origin);
    await p.getByRole("button",{name:"查看龙猫的装扮"}).click();
    const dialog=p.locator("dialog[open]"),img=dialog.locator(".bp-d-touch img");
    const theme=name=>dialog.getByRole("button",{name,exact:true});
    const slider=dialog.getByRole("slider",{name:"成长等级"});
    const setLevel=value=>slider.evaluate((input,v)=>{input.value=v;input.dispatchEvent(new Event("input"));},value);
    async function check(key,n){
      const src="/api"+extra+n+(key?"?outfit="+key:"");
      await p.waitForFunction(v=>{const i=document.querySelector("dialog[open] .bp-d-touch img");return i?.getAttribute("src")===v&&i.naturalWidth>0;},src);
      assert.equal(await img.getAttribute("src"),src);
      assert.equal(await slider.inputValue(),String(n));
      assert.equal(await dialog.locator(".bp-d-looks [aria-pressed=true]").count(),1);
    }
    await check("",10);
    assert(!visits.some(v=>v.includes("wizard")));
    failNext=true;
    await theme("星月魔法").click();
    await dialog.getByRole("status").filter({hasText:"没加载好"}).waitFor();
    await check("",10);
    await theme("星月魔法").click();await check("wizard",10);
    await dialog.screenshot({path:path.join(shots,"08-Class-Wardrobe.png"),animations:"disabled"});
    const before=visits.length;
    await slider.evaluate(input=>{for(let n=9;n>=1;n--){input.value=n;input.dispatchEvent(new Event("input"));}});
    await check("wizard",1);
    assert.equal(visits.length-before,1,"slider must collapse a drag to one read");
    // The first response arrives after the user has already changed clothes.
    holdNext=true;
    const arrived=p.waitForRequest(r=>r.url().endsWith("/image/7?outfit=wizard"));
    await setLevel(7);await arrived;
    const finished=p.waitForResponse(r=>r.url().endsWith("/image/7?outfit=wizard"));
    await theme("日常造型").click();await check("",7);release();await finished;
    await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    await check("",7);
    await theme("星月魔法").click();await check("wizard",7);
    for(let i=2;i<=9;i++){await setLevel(i);await check("wizard",i);}
    await p.setViewportSize({width:390,height:844});
    assert(await dialog.evaluate(d=>d.scrollWidth<=d.clientWidth+1));
    await dialog.screenshot({path:path.join(shots,"09-Class-Wardrobe-Mobile.png"),animations:"disabled"});
    await theme("日常造型").click();await check("",9);
    await theme("学院装").click();await check("academy",9);
    assert.equal(await dialog.locator("a.bp-d-look-link:visible").count(),0);
    await theme("星月魔法").click();await check("wizard",9);
    const focus="community-"+seed.id+"-wizard";
    await dialog.getByRole("link",{name:/在皮肤库查看/}).click();
    await p.waitForURL("**/#/settings?section=pet-skins&skin="+focus);
    // Mount the existing Settings pane in the fixture, without the unrelated
    // account, payment, statistics and messaging portions of Class.
    await p.addScriptTag({url:origin+"/api/pet-skin-library-script"});
    await p.evaluate(()=>{
      const panel=document.createElement("section");
      panel.className="bp-skin-library";
      document.querySelector("#root").replaceChildren(panel);
      window.unmountLook=window.mountPetSkinLibrary(panel,{embedded:true});
    });
    const gallery=p.locator(".bp-skin-library");
    await gallery.locator('[data-skin="'+focus+'"]').waitFor();
    assert.equal(await gallery.locator("[data-skin]").count(),1);
    assert(await gallery.getByRole("button",{name:"免费认领"}).isEnabled());
    await gallery.getByRole("button",{name:"全部皮肤"}).click();
    await gallery.locator("[data-skin]").nth(1).waitFor();
    assert.equal(new URL(p.url()).hash,"#/settings?section=pet-skins");
    await p.evaluate(()=>window.unmountLook());
    assert.deepEqual(writes,[]);
    assert.deepEqual(errors,[]);
    console.log("PASS Class classroom | ordinary account, 10 approved levels, one read per drag, recovery, stale reply, no writes");
  }catch(e){
    console.error("Reader",e.message.slice(0,185),errors.slice(0,3),visits.slice(-2),(await p.locator("body").innerText()).slice(-150));
    throw e;
  }finally{release();await p.close();}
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
  const errors=[],slots=[];
  let browser,page,admin,reader,creator;
  try{
    await example();
    const seed=await next();
    assert.match(seed.id,/^[a-f0-9]{32}$/);
    let queue=Promise.resolve();
    function request(...args){
      return queue=queue.then(async()=>{proc.stdin.write(JSON.stringify(args)+"\n");return next();});
    }
    const channel=process.env.CLASS_TEST_BROWSER==="chrome"?"chrome":"msedge";
    browser=await chromium.launch({channel,headless:true});
    const site="https://class.bjcwyuan.com";
    async function siteWindow(who){
      const tab=await browser.newPage({viewport:{width:1340,height:880},serviceWorkers:"block"});
      tab.setDefaultTimeout(7500);
      tab.on("pageerror",e=>errors.push(e.message));
      await tab.route("**/*",async route=>{
        const req=route.request(),u=new URL(req.url());
        if(u.origin!==site)return route.abort();
        const key=u.pathname.slice(4);
        if(u.pathname==="/")return route.fulfill({contentType:"text/html",body:"<!doctype html><meta charset=utf-8><title>Isolated</title>"});
        const file=new Map([["/developer-hub","index.html"],["/developer-hub-script","main.js"],["/developer-hub-style","style.css"]]).get(key);
        if(file)return route.fulfill({path:path.join(hub,file)});
        if(key==="/auth/me")return route.fulfill({json:{user:{id:1,login_username:"本地演练",is_platform_admin:who==="admin",license:{workspace_id:seed.workspace}}}});
        if(key==="/platform-admin/developers")return route.fulfill({json:{items:[],page:1,pages:1}});
        if(key.startsWith("/community-public/projects/")){
          const res=await request("ordinary","GET",key+u.search,null);
          if(res.data.image)return route.fulfill({contentType:"image/webp",body:Buffer.from(res.data.image,"base64")});
          return route.fulfill({status:res.status,json:res.data});
        }
        if(who==="ordinary"){
          if(key==="/pet-skin-library-style"||key==="/pet-skin-library-script")
            return route.fulfill({path:path.join(checkout,"public/local/pet-skin-library."+(key.endsWith("style")?"css":"js"))});
          if(key==="/community-support/"+seed.id){
            const res=await request("ordinary",req.method(),key,null);
            return route.fulfill({status:res.status,json:res.data});
          }
          if(key==="/pet-skins"){
            const res=await request("ordinary","GET",key+u.search,null);
            if(res.data.image)return route.fulfill({contentType:"image/webp",body:Buffer.from(res.data.image,"base64")});
            return route.fulfill({status:res.status,json:res.data});
          }
          if(!key.startsWith("/developer/community/creators/")&&key!=="/developer/community/wishes"&&!key.startsWith("/developer/community/creator-social"))return route.abort();
        }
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
    const creatorFlow=process.env.COMMUNITY_CREATOR_REQUESTS==="1";
    let wishes;
    const profileFlow=creatorFlow&&process.env.COMMUNITY_CREATOR_PROFILES==="1";
    const bookingFlow=creatorFlow&&process.env.COMMUNITY_CREATOR_BOOKINGS==="1";
    async function testProfile(){
      const edit=()=>click(creator,"编辑作者名片");
      await edit();
      const form=creator.locator("#work-dialog");
      await form.getByLabel("公开昵称").fill("春日画室");
      await form.getByLabel("创作简介").fill("把自然里的小惊喜，画成陪伴你成长的伙伴。");
      await form.getByLabel(/创作方式/).selectOption("assisted");
      await click(form,"等级 5");
      await click(form,"动物伙伴");
      await click(form,"装扮设计");
      await click(form,"保存名片草稿");
      await form.getByText(/草稿已保存/).waitFor();
      await click(form,"关闭");
      await edit();
      assert.equal(await form.getByLabel("公开昵称").inputValue(),"春日画室");
      await click(form,"名片送审");
      await form.getByText(/请先确认头像/).waitFor();
      await form.getByRole("checkbox").check();
      await form.locator("img").evaluateAll(els=>Promise.all(els.map(e=>{e.loading="eager";return e.decode();})));
      const submitPoint=await form.getByRole("button",{name:"名片送审"}).boundingBox();
      assert.ok(submitPoint.y>0&&submitPoint.y+submitPoint.height<creator.viewportSize().height);
      await shot(creator,"Profile-01-Editor");
      await creator.setViewportSize({width:390,height:844});
      assert.ok(await form.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
      await form.locator(".byline-demo").scrollIntoViewIfNeeded();
      await shot(creator,"Profile-02-Mobile");
      await click(form,"名片送审");
      await form.getByText(/名片已送审/).waitFor();
      await click(form,"关闭");
      await creator.setViewportSize({width:1340,height:880});
      const publicView=await request("ordinary","GET","creators/"+seed.id,null);
      assert.equal(publicView.data.profile,null);
      const judge=await siteWindow("admin");
      await judge.goto(site+"/api/developer-hub#review");
      await judge.getByText("创作者名片审核",{exact:true}).click();
      const board=judge.locator(".byline-moderation");
      await board.locator(".byline-preview img").evaluate(e=>{e.loading="eager";return e.decode();});
      await board.evaluate(el=>el.scrollIntoView({block:"center",behavior:"instant"}));
      await board.screenshot({path:path.join(shots,"Profile-03-Review.png")});
      await judge.setViewportSize({width:390,height:844});
      assert.ok(await board.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
      judge.once("dialog",d=>d.accept());
      await click(board,"通过并公开名片");
      await board.getByText("春日画室 · 已公开").waitFor();
      await judge.close();
      await click(wishes,"刷新进度");
      await wishes.getByText("春日画室",{exact:true}).waitFor();
      const count=key=>wishes.locator('[data-metric="'+key+'"]').innerText();
      assert.equal(await count("works"),"1");
      assert.equal(await count("fulfilled"),"0");
      await click(wishes,"♡ 送爱心");
      await wishes.getByText(/· 1 颗爱心/).waitFor();
      assert.equal(await count("hearts"),"1");
      await wishes.locator(".creator-nameplate img").evaluate(el=>el.decode());
      await wishes.getByText("作品动态",{exact:true}).click();
      await wishes.getByText(/版本上架/).waitFor();
      await wishes.evaluate(el=>{el.scrollTop=0;});
      assert.ok(await wishes.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
      await shot(reader,"Profile-04-Public");
      console.log("Class profile: private draft, consent, admin approval, public reader and verified activity OK");
    }
    async function testSocial(){
      await click(wishes,"关注作者");
      await wishes.getByText("已关注",{exact:true}).waitFor();
      await click(wishes,"收藏作品");
      await wishes.getByText("已收藏",{exact:true}).waitFor();
      await wishes.locator(".studio-notes summary").first().click();
      await wishes.getByLabel("选择留言").selectOption("growth");
      await click(wishes,"留言送审");
      await wishes.getByText(/我的留言 · 待审核/).waitFor();
      const mod=await siteWindow("admin");
      await mod.goto(site+"/api/developer-hub#review");
      await mod.getByText("留言与举报审核",{exact:true}).click();
      const panel=mod.locator(".feedback-panel");
      await panel.getByText("最喜欢长大后的模样。",{exact:true}).waitFor();
      await panel.screenshot({path:path.join(shots,"Social-Review.png")});
      mod.once("dialog",d=>d.accept());
      await click(panel,"通过留言");
      await panel.getByText(/处理结果 · 已公开/).waitFor();
      await mod.close();
      await creator.getByText("收到的留言",{exact:true}).click();
      const inbox=creator.locator(".feedback-panel");
      await inbox.getByLabel("选择回复").selectOption("idea");
      creator.once("dialog",d=>d.accept());
      await click(inbox,"发送回复");
      await inbox.getByText(/已回复 · 收到啦/).waitFor();
      await creator.setViewportSize({width:390,height:844});
      assert.ok(await inbox.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
      await creator.setViewportSize({width:1340,height:880});
      await click(wishes,"关闭");
      await click(reader,"我的清单");
      await click(wishes,"查看作品");
      await wishes.getByText("已收藏",{exact:true}).waitFor();
      await click(wishes,"返回我的清单");
      await click(wishes,"收藏");
      await wishes.getByRole("button",{name:"移出收藏"}).waitFor();
      await shot(reader,"Social-Saved");
      await click(wishes,"查看作品");
      await wishes.locator(".studio-notes summary").first().click();
      await wishes.getByText(/作者回复 · 收到啦/).waitFor();
      await wishes.locator(".studio-notes").evaluate(el=>el.scrollIntoView({block:"center",behavior:"instant"}));
      assert.ok(await wishes.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
      await shot(reader,"Social-Reply");
      console.log("Class private shelf, anonymous message, review and author reply OK");
    }
    async function testWish(){
      reader=await siteWindow("ordinary");
      await reader.goto(site+"/#/settings?section=pet-skins");
      await reader.setViewportSize({width:390,height:844});
      await reader.addScriptTag({url:site+"/api/pet-skin-library-script"});
      await reader.evaluate(()=>{
        const panel=document.createElement("section");
        panel.className="bp-skin-library";
        document.body.style.margin="0";
        document.body.append(panel);
        window.mountPetSkinLibrary(panel,{embedded:true});
      });
      await click(reader,"学长皮肤");
      await reader.getByRole("button",{name:/查看创作者/}).first().click();
      wishes=reader.getByRole("dialog",{name:"创作者与皮肤心愿"});
      await click(wishes,"♡ 送爱心");
      await wishes.getByText(/· 1 颗爱心/).waitFor();
      await click(wishes,"刷新进度");
      await wishes.locator('button[aria-pressed="true"]').waitFor();
      const profile=await request("owner","GET","creators/"+seed.id,null);
      assert.equal(profile.data.work.support,1);assert.equal(profile.data.work.supported,false);
      await click(wishes,"♥ 已支持");
      await wishes.getByText(/· 0 颗爱心/).waitFor();
      await wishes.getByLabel("想要的装扮").selectOption("wizard");
      await wishes.getByLabel("用在什么场合").selectOption("festival");
      await wishes.locator("img").evaluate(img=>img.decode());
      assert.ok(await wishes.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
      await shot(reader,"S4-01-Wish");
      await click(wishes,"发送心愿");
      await wishes.getByText("等作者回应").waitFor();
      creator=await siteWindow("owner");
      await creator.goto(site+"/api/developer-hub#works");
      if(profileFlow)await testProfile();

      if(process.env.COMMUNITY_CREATOR_SOCIAL==="1")await testSocial();
      await creator.getByText("收到的皮肤心愿").click();
      const box=creator.locator(".wish-panel");
      if(bookingFlow){
        const consent=box.getByRole("checkbox",{name:"我已阅读，并同意本次预约约定"});
        assert.equal(await consent.isChecked(),false);
        await click(box,"确认预约");
        await box.getByText(/请先阅读并勾选/).waitFor();
        await box.getByLabel("开工期限").selectOption("7");
        await consent.check();
        await box.getByText(/请先阅读并勾选/).waitFor({state:"hidden"});
        await creator.setViewportSize({width:390,height:844});
        assert.ok(await box.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
        await box.screenshot({path:path.join(shots,"Booking-01-Plan.png")});
        await click(box,"确认预约");
        await box.getByText(/前开工/).waitFor();
        await creator.setViewportSize({width:1340,height:880});
        await click(wishes,"刷新进度");
        await wishes.getByText("作者已预约",{exact:true}).waitFor();
        await wishes.getByText(/约定在.+前开工/).waitFor();
        await wishes.getByText(/约定在.+前开工/).evaluate(el=>el.scrollIntoView({block:"center",behavior:"instant"}));
        await shot(reader,"Booking-02-Reader");
      }else await click(box,"认领心愿");
      await shot(creator,"S4-02-Creator");
      creator.once("dialog",dialog=>dialog.accept());
      await click(box,"开始制作并关联");
      await box.getByText(/节日活动 · 制作中/).waitFor();
      await creator.setViewportSize({width:390,height:844});
      assert.ok(await box.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
      await box.scrollIntoViewIfNeeded();
      await shot(creator,"S4-03-Mobile");
      await creator.close();
    }
    if(creatorFlow)await testWish();
    const d=page.locator(".wardrobe-post");
    const inbox=page.getByRole("dialog",{name:"收到的 Class 心愿"});
    async function pickWish(first){
      await click(page,"收到的心愿");
      if(first){
        await click(inbox,"打开 Class 登录");
        await click(inbox,"连接账号");
      }
      await inbox.getByText("龙猫 · 星月魔法").waitFor();
      if(first){
        await inbox.getByText("制作中",{exact:true}).waitFor();
        await shot(page,"S4-Desk-01-Wishes");
        await page.setViewportSize({width:390,height:844});
        assert(await inbox.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
        await shot(page,"S4-Desk-02-Mobile");
        await click(inbox,"另外导入一套");
        const editor=page.getByRole("dialog",{name:/导入皮肤/});
        await editor.waitFor();
        assert.equal(await editor.locator('[name=type]').inputValue(),"wizard");
        assert.equal(await editor.locator('[name=type]').isDisabled(),true);
        await editor.locator('[name=name]').fill("星月节日新装");
        await editor.locator('[name=author]').fill("本地演练");
        await editor.locator('[name=note]').fill("隔离测试演练用图");
        await editor.locator("input[multiple]").setInputFiles(Array.from({length:10},(_,i)=>
          path.join(checkout,"public/local/outfit-supplements/chinchilla/wizard",(10-i)+".webp")));
        await editor.getByText(/本次选中 10 张/).waitFor();
        await click(editor,"保存到本机");
        await editor.waitFor({state:"hidden"});
        await page.locator(".ward-wish-binding").getByText("本机装扮 · 星月节日新装").waitFor();
        assert.equal(slots.length,0);
        await page.setViewportSize({width:1380,height:928});
      }else{
        const saved=inbox.locator(".ward-wish-option").filter({hasText:"星月节日新装"});
        await click(saved,"接着制作");
      }
      await inbox.waitFor({state:"detached"});
      await page.locator(".ward-wish-binding").getByText("龙猫 · 星月魔法").waitFor();
      if(first)await shot(page,"S4-Desk-03-Linked");
      await click(page,"Class 装扮投稿");
      await d.getByText(/已关联心愿/).waitFor();
    }
    if(creatorFlow){
      await page.goto(url+"/#view=skins&pet="+id);
      await pickWish(true);
    }else{
      await show();
      await click(d,"打开 Class 登录");
      await click(d,"连接账号");
    }
    await d.locator("textarea").fill("本机龙猫样例 · 仅用于隔离验收");
    await d.getByRole("checkbox").check();
    await shot(page,"01-Private");
    await click(d,"仅保存私人草稿");
    await d.getByText(/核对已保存的等级后继续/).waitFor();
    assert.deepEqual(slots,[0,1,2,3]);
    await page.reload();
    if(creatorFlow)await pickWish(false);else await click(page,"Class 装扮投稿");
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
    if(creatorFlow){
      await click(wishes,"刷新进度");
      await wishes.getByText("审核中",{exact:true}).waitFor();
      assert.equal(await wishes.getByRole("button",{name:"查看成果",exact:true}).count(),0);
      await admin.getByText("心愿管理",{exact:true}).click();
      await admin.locator(".wish-panel").getByText(/节日活动 · 审核中/).waitFor();
    }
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
    if(creatorFlow){
      await click(d,"关闭");
      await click(page,"收到的心愿");
      await inbox.getByLabel("心愿进度").selectOption("all");
      await inbox.getByText("已上架",{exact:true}).waitFor();
      assert.equal(await inbox.getByRole("button",{name:"接着制作"}).count(),0);
      await shot(page,"S4-Desk-04-Delivered");
      await click(inbox,"关闭");
    }
    if(creatorFlow){
      await click(wishes,"刷新进度");
      await wishes.getByText("已上架",{exact:true}).waitFor();
      if(bookingFlow){
        const board=admin.locator(".wish-panel");
        await board.getByLabel("筛选心愿").selectOption("unverified");
        await board.getByText("待复核",{exact:true}).waitFor();
        await board.getByText("查看预约约定与记录",{exact:true}).click();
        await board.getByText(/投稿回执 /).waitFor();
        assert.ok(await board.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
        await board.screenshot({path:path.join(shots,"Booking-03-MobileReview.png")});
        await admin.setViewportSize({width:1340,height:880});
        await board.screenshot({path:path.join(shots,"Booking-04-Review.png")});
        await click(board,"退回贡献");
        await board.getByText("请选择需要核对的原因。",{exact:true}).waitFor();
        admin.once("dialog",d=>d.accept());
        await click(board,"确认贡献");
        await board.getByText("贡献已确认",{exact:true}).waitFor();
        await board.getByLabel("筛选心愿").selectOption("verified");
        await board.getByText("贡献已确认",{exact:true}).waitFor();
        await click(wishes,"刷新进度");
        if(profileFlow)await wishes.getByText("已有 1 份心愿成果通过贡献复核",{exact:true}).waitFor();
        console.log("Class S4 author booking, reader deadline and independent credit review OK");
      }
      if(profileFlow){
        await wishes.getByText("春日画室",{exact:true}).waitFor();
        await wishes.getByText("作品动态",{exact:true}).click();
        assert.deepEqual(await wishes.locator('.creator-totals dd').allTextContents(),["1","1","1"]);
        await wishes.getByText(/可试穿 · 星际|可试穿 · 星月魔法/).waitFor();
        await wishes.evaluate(el=>{el.scrollTop=0;});
        await shot(reader,"Profile-05-Activity");
      }
      await shot(reader,"S4-04-Delivered");
      // Returning reader can get there without remembering the original card.
      await click(wishes,"关闭");
      await click(reader,"我的心愿");
      await wishes.getByText("节日活动 · 已上架",{exact:true}).waitFor();
      await shot(reader,"S4-05-History");
      await click(wishes,"查看成果");
      await reader.locator('[data-skin="community-'+seed.id+'-wizard"]').waitFor();
      assert.equal(await reader.locator("[data-skin]").count(),1);
      // A cancellation racing a bulk action must not close the wrong request or stop the next row.
      const dest="creators/"+seed.id;
      const version=(await request("ordinary","GET",dest,null)).data.work.version;
      const requestOne=async key=>{
        const res=await request("ordinary","POST",dest,{purpose:"daily",outfit_key:key,base_version:version});
        assert.equal(res.status,200);
        return res.data;
      };
      const a=await requestOne("baby"),b=await requestOne("bee");
      await admin.goto(site+"/api/developer-hub#review");
      await admin.reload();
      await admin.getByText("心愿管理",{exact:true}).click();
      const panel=admin.locator(".wish-panel");
      await panel.getByLabel("筛选心愿").selectOption("active");
      const inputs=panel.getByRole("checkbox");
      await inputs.nth(1).waitFor();
      assert.equal(await inputs.count(),2);
      for(const input of await inputs.all())await input.check();
      const revoked=await request("ordinary","POST","wishes/"+a.id,{action:"cancel",revision:a.revision});
      assert.equal(revoked.data.state,"cancelled");
      admin.once("dialog",dialog=>dialog.accept());
      await click(panel,"关闭所选心愿");
      await panel.getByText(/已关闭 1 条，未确认 1 条/).waitFor();
      assert.equal(await panel.locator('input:checked').count(),1);
      const history=(await request("ordinary","GET","wishes?scope=mine",null)).data.items;
      assert.equal(history.find(row=>row.id===b.id).state,"closed");
      assert.equal(history.find(row=>row.id===a.id).state,"cancelled");
      await admin.setViewportSize({width:1280,height:920});
      await panel.evaluate(el=>el.scrollIntoView({block:"center",behavior:"instant"}));
      assert.ok(await panel.evaluate(el=>el.getBoundingClientRect().top>84));
      await panel.screenshot({path:path.join(shots,"S4-06-Moderation.png")});
      await reader.close();
      console.log("LOCAL S4 · reader wish, creator claim & link, moderation, same reader follows exact reviewed outfit");
    }
    await checkClassroom({browser,request,shots,checkout,seed,errors});
    assert.deepEqual(await request("owner","GET","done",null),{ok:true});
    assert.equal(slots.length,10);assert.deepEqual(errors,[]);
    console.log("LOCAL ONLY · "+channel+" → PHP/MySQL → review → claim → equip → restore; 4+6 slots, one project, no duplicates");
  }catch(e){
    for(const p of [page,admin,reader,creator].filter(p=>p&&!p.isClosed()))console.error((await p.locator("body").innerText()).slice(-98));
    console.error(errors,proc.exitCode);
    throw e;
  }finally{
    proc.stdin.end();await browser?.close();
  }
}
run().then(()=>process.exit(0),err=>{console.error(err);process.exit(1);});
