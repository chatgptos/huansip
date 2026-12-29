// Original desktop app + Academy 052 handlers in a loopback-only MySQL fixture.
// The preloader can only redirect to 127.0.0.1. Not included in the release.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const {fork}=require('node:child_process'),{once}=require('node:events');
const official='https://ai.guogunag.com';
if(process.env.HS_OUTFIT_CHILD==='yes'){
  const endpoint=process.env.HS_OUTFIT_LOOPBACK;
  assert.match(endpoint,/^http:\/\/127\.0\.0\.1:\d+$/);
  const raw=global.fetch;
  let puts=0;
  global.fetch=async(url,opt={})=>{
    const u=new URL(url);
    assert.equal(u.origin,official);
    const response=await raw(endpoint+u.pathname+u.search,opt);
    if(opt.method==='PUT'){
      assert(response.ok,'unexpected PUT status '+response.status);
      process.send({put:true});
      if(++puts===2){
        await response.arrayBuffer();
        throw Error('本地演练 · 第 2 张回执中断');
      }
    }
    return response;
  };
}else if(require.main===module)main().catch(e=>{console.error(e.stack);process.exit(1);});

async function main(){
  const app=path.resolve(process.env.S3_RELEASE_DIR||path.join(__dirname,'..'));
  const {chromium}=require(path.join(app,'node_modules/playwright-core'));
  const {Studio}=require(path.join(app,'scripts/lib/store.cjs'));
  const {Wardrobe}=require(path.join(app,'scripts/lib/wardrobe.cjs'));
  const {sha}=require(path.join(app,'scripts/lib/media.cjs'));
  const [project,garment,shots]=process.argv.slice(2).map(s=>fs.realpathSync(s));
  const home=fs.mkdtempSync(path.join(shots,'local-')),store=new Studio(home),wardrobe=new Wardrobe(store);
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
  const slots=['egg','baby','juvenile','adult','ultimate'];
  const files=fs.readdirSync(garment).filter(f=>f.endsWith('.webp')).sort();
  assert.equal(files.length,5);
  const rows=files.map((f,i)=>({slot:slots[i],format:'webp',base64:fs.readFileSync(path.join(garment,f)).toString('base64')}));
  await wardrobe.save({target:'academy',projectId:p.id,type:'skin2',name:'秋杏',author:'本机试穿',category:'限定',note:'隔离联调',rights:'local-preview',revision:0,rows});
  const hashes=slots.map(s=>copy.assets.find(a=>a.slot===s).sha256);
  const fixture=await require(path.resolve(process.env.HS_FIXTURE_ROOT,'ops/academy-outfit-local.cjs')).start(hashes,p.name,{creators:true});
  const {pwd,post,origin,people,original}=fixture;
  let browser,page,admin,puts=0,child;
  const errors=[],outside=[];
  try{
    const env={...process.env,HS_OUTFIT_CHILD:'yes',HS_OUTFIT_LOOPBACK:origin};
    delete env.HS_LOCAL_TEST_PASSWORD;
    child=fork(path.join(app,'scripts/studio.cjs'),['serve','--workspace',home,'--port','0'],
      {cwd:app,env,execArgv:['--require',__filename],silent:true,windowsHide:true});
    child.on('message',m=>{if(m.put)puts++;});
    const [{url}]=await once(child,'message',{signal:AbortSignal.timeout(20000)});
    browser=await chromium.launch({channel:process.env.CLASS_TEST_BROWSER||'msedge',headless:true});
    const context=await browser.newContext({viewport:{width:1280,height:834},reducedMotion:'reduce'});
    context.setDefaultTimeout(7500);
    await context.route('**/*',route=>{
      const u=new URL(route.request().url());
      if([origin,url].includes(u.origin)||['blob:','data:'].includes(u.protocol))return route.continue();
      outside.push(u.hostname);return route.abort();
    });
    page=await context.newPage();
    page.on('pageerror',e=>errors.push(e.message));
    const view=page.locator('#skin-panel'),dlg=view.locator('dialog[open]');
    const btn=(scope,title)=>scope.getByRole('button',{name:title,exact:true});
    const click=title=>btn(dlg,title).click();
    const status=()=>post('author','owner/outfit-list',{originalHashes:hashes,key:'skin2'}).then(o=>o.items[0].outfit);
    const photo=async(name,scope=dlg)=>{
      assert(await scope.evaluate(d=>d.scrollWidth<=d.clientWidth+1),'horizontal overflow');
      await scope.screenshot({path:path.join(shots,name+'.png'),animations:'disabled'});
    };
    const connect=async()=>{
      await btn(view,'学院装扮投稿').click();
      await dlg.getByLabel('学院主账号').fill('creator');
      await dlg.getByLabel('学院密码').fill(pwd);
      await dlg.locator('input[type=checkbox]').check();
      await click('连接学院账号');
      await btn(dlg,'刷新状态').waitFor();
    };
    await page.goto(url+'/#view=skins&pet='+p.id);
    await view.locator('.ward-pick').filter({hasText:'秋杏'}).click();
    await connect();
    assert.equal(await status(),null);
    await dlg.getByLabel('素材来源').fill('本机五形态存档 · 仅隔离验图');
    await photo('01-private');
    await dlg.getByLabel('学院密码').fill(pwd);
    await dlg.locator('input[type=checkbox]').check();
    await click('仅保存私人草稿');
    await dlg.getByText(/第 2 张回执中断/).waitFor({timeout:35000});
    const partial=await status();
    assert.equal(Object.keys(partial.assets).length,2);
    await click('关闭');await connect();
    await dlg.getByText('私人草稿  ·  2 / 5').waitFor();
    await dlg.getByLabel('学院密码').fill(pwd);
    await dlg.locator('input[type=checkbox]').check();
    await click('续传剩余图片');
    await btn(dlg,'确认送审').waitFor({timeout:45000});
    const draft=await status();
    assert.equal(draft.id,partial.id);assert.equal(puts,5);
    assert.equal(draft.state,'draft');assert(!draft.submittedAt);
    assert.equal((await post('admin','admin/outfit-list')).items.some(t=>t.id===draft.id),false);
    await photo('02-five');
    await page.setViewportSize({width:390,height:830});await photo('03-mobile');
    await page.setViewportSize({width:1280,height:834});
    await click('确认送审');assert.equal((await status()).state,'draft');
    await dlg.locator('input[type=checkbox]').check();await click('确认送审');
    await dlg.getByText(/已交学院审核/).waitFor();
    assert.equal((await status()).state,'pending');
    await photo('04-submitted');
    admin=await context.newPage();admin.on('pageerror',e=>errors.push(e.message));
    await admin.addInitScript(t=>localStorage.setItem('tt-auth-token',t),people.admin);
    await admin.goto(origin+'/operations-admin.html?standalone=1&tab=pets');
    await btn(admin,'查看待审装扮').click();
    const card=admin.locator('details').filter({hasText:'秋杏'}).last();
    await card.locator('summary').click();
    await btn(card,'通过审核').waitFor();
    assert.equal(await card.locator('img').count(),5);
    await photo('05-admin',card);
    await admin.setViewportSize({width:390,height:840});await photo('05-admin-mobile',card);
    await admin.setViewportSize({width:1280,height:834});
    await card.locator('input[type=checkbox]').check();
    await card.locator('textarea').fill('隔离审核已核对');
    await card.locator('input[type=password]').fill(pwd);
    await btn(card,'通过审核').click();
    await admin.getByText(/秋杏 · 审核通过，未公开/).waitFor();
    await click('刷新状态'); await dlg.getByText(/已完成装扮审核/).waitFor();
    await photo('06-approved');
    await click('关闭');
    await page.goto(url+'/#view=drafts');
    await page.locator('#publish-platform').selectOption('academy');
    await btn(page,'我的学院投稿').click();
    const records=page.getByRole('dialog',{name:'我的学院投稿'});
    await records.getByLabel('学院主账号').fill('creator');
    await records.getByLabel('学院密码').fill(pwd);
    const accept=records.locator('input[type=checkbox]');
    assert.equal(await accept.isChecked(),false);
    await accept.check();
    await btn(records,'连接学院账号').click();
    await records.locator('.ward-project-child').getByText(/秋杏/).waitFor();
    assert.equal(await records.locator('input[type=password]').count(),0);
    assert.equal(await records.getByRole('button',{name:/上传|送审|保存/}).count(),0);
    assert.match(await records.locator('.ward-project-child').innerText(),/审核通过，尚未确认上架/);
    assert.match(await records.locator('.ward-project-child').innerText(),/形态图 5\/5/);
    await records.locator('summary').first().click();
    const ids=await records.locator('code').allTextContents();
    assert.deepEqual(ids,[original.id,draft.id]);
    await page.setViewportSize({width:1280,height:840});await photo('07-author',records);
    const done=page.waitForResponse(r=>r.url().endsWith('/hsprojects'));
    await btn(records,'刷新状态').click();
    assert.equal((await done).status(),200);
    await records.locator('.ward-project-child').waitFor();
    await page.setViewportSize({width:390,height:830});await photo('08-author-mobile',records);
    const closed=page.waitForResponse(r=>r.url().endsWith('/hsclose'));
    await btn(records,'关闭').click();
    assert.equal((await closed).status(),200);
    console.log('PASS author-only Academy publication lookup, matching both IDs, manual refresh and disconnect');
    const verified=await status();
    assert.equal(verified.id,draft.id);assert.equal(verified.originalId,original.id);
    assert.equal(verified.state,'approved');assert.equal(verified.adoptable,false);
    assert.equal(sha(fs.readFileSync(source)),before);
    const receipt=fs.readFileSync(path.join(home,'skins-v1','academy-receipts',draft.id+'.json'),'utf8');
    assert.equal(JSON.parse(receipt).transfer.remoteState,'approved');
    assert(![pwd,people.author,'hsxy_pa_'].some(secret=>receipt.includes(secret)));
    assert.equal(puts,5);assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);
    if(process.env.HS_WEAR_LAB && process.env.HS_TEST_FIXTURE==='isolated')
      await require(path.resolve(process.env.HS_FIXTURE_ROOT,'ops/academy-wear-local.cjs')).verify({fixture,id:draft.id,shots,browser});
    console.log('PASS local Academy original > 2 lost reply > 3 resumed > 5 private > consent > pending > admin preview > approved, not published. 5 PUT. No external request.');
  }catch(e){
    console.error('Stage',puts,(await page?.locator('.hs-ward-post .ward-status').textContent({timeout:500}).catch(()=>''))?.slice(0,160),errors.slice(0,3));
    throw e;
  }finally{
    await browser?.close();if(child?.pid)child.kill();await fixture.close();
  }
}
