'use strict';
// Local S4 only. Starts the existing Academy fixture and never opens a public site.
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const {randomBytes,randomUUID} = require('node:crypto');
const env = process.env;
assert.equal(env.HS_TEST_FIXTURE,'isolated');
const hs = path.resolve(env.HS_S4_ROOT), evidence = path.resolve(env.HS_S4_EVIDENCE);
const media = path.resolve(env.HS_S4_MEDIA || path.join(hs,'../../public'));
const {start} = require(path.join(hs,'ops/academy-outfit-local.cjs'));
const {chromium} = require(path.join(env.S3_RELEASE_DIR,'node_modules/playwright-core'));
const petId='jade-tanuki-r1-studio';
function pages(browser,{people,origin},errors) {
    async function page(role,mobile,legacy) {
      const tab=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1280,height:910},deviceScaleFactor:1});
      tab.on('pageerror',err=>errors.push(err.message.slice(0,100)));
      tab.setDefaultTimeout(9000);
      await tab.addInitScript(token=>localStorage.setItem('tt-auth-token',token),people[role]);
      await tab.route('**/*',async r=>{
        const url=new URL(r.request().url());
        if(url.origin!==origin){errors.push('external request');return r.abort();}
        const file=url.pathname;
        if(legacy && file==='/pet-library.js')return r.fulfill({path:path.join(hs,'frontend/public/compat/runtime/pet-library.js'),contentType:'application/javascript'});
        if(/^\/(beasts(-thumb)?|brand|uploads\/videos|pet-interactions\/previews)\/[a-zA-Z0-9_/-]+\.(png|jpg|webp|mp4)$/.test(file)){
          const src=path.join(media,file);
          if(fs.existsSync(src))return r.fulfill({path:src});
        }
        return r.continue();
      });
      await tab.goto(origin+'/pet-library.html?standalone=1');
      const click=name=>tab.getByRole('button',{name,exact:true}).click();
      const panel=tab.locator('[data-pet-tab="creators"]');
      const card=panel.locator('[data-pet="'+petId+'"]');
      const snap=async name=>{
        await tab.waitForFunction(()=>Array.from(document.querySelectorAll('.petlib-creators img')).every(i=>i.complete&&i.naturalWidth>0));
        assert(await tab.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'horizontal overflow');
        await panel.evaluate(p=>p.scrollIntoView({block:'start'}));
        await tab.screenshot({path:path.join(evidence,name+'.png'),animations:'disabled'});
      };
      await tab.getByRole('tab',{name:'创作者小屋'}).click();
      await card.waitFor({state:'visible'});
      return {tab,click,panel,card,snap};
    }
    return page;
}
module.exports={pages};
async function run() {
  const t=await start(Array.from({length:5},()=>randomBytes(32).toString('hex')),'测试原作',{creators:true});
  const {post,people,origin}=t;
  let browser;
  try {
    fs.mkdirSync(evidence,{recursive:true});
    const get=role=>post(role,'creator/home');
    await post('other','creator/home',{},404,true);
    await post('unauthorized','creator/home',{},401);
    await post('author','creator/queue',{},403);
    await post('author','creator/mark',{petId:'unknown',kind:'saved',enabled:true},404);
    const mine=await post('author','creator/projects');
    assert.equal(mine.items.length,1);
    assert.equal(mine.items[0].state,'approved');
    assert.equal(mine.items[0].petId,null);
    assert.equal(mine.items[0].images,5);
    assert(!/owner|assets|token|authorization|logs/.test(JSON.stringify(mine)));
    assert.deepEqual((await post('other','creator/projects')).items,[]);
    const current=await get('author');
    assert(current.pets.some(p=>p.id===petId && p.canWish));
    const msg={petId,theme:'forest',requestId:randomUUID()};
    const first=await post('other','creator/wish',msg);
    assert.deepEqual(await post('other','creator/wish',msg),first);
    await post('other','creator/wish',{...msg,theme:'ocean'},409);
    await post('other','creator/wish',{...msg,requestId:randomUUID()},409);
    await post('author','creator/cancel',first,404);
    await post('other','creator/cancel',first);
    assert.equal((await get('other')).wishes[0].status,'cancelled');
    console.log('PASS role, flag, hidden ID, idempotent wish, withdrawal, owner isolation');
    browser=await chromium.launch({channel:env.CLASS_TEST_BROWSER||'msedge',headless:true});
    const errors=[];
    const page=pages(browser,t,errors);
    const reader=await page('author',true,false);
    const {tab,click,panel,card,snap}=reader;
    assert.equal(await panel.getByText('处理心愿').count(),0);
    await panel.getByRole('button',{name:'＋ 关注系列'}).first().click();
    await panel.getByRole('button',{name:'已关注系列'}).waitFor();
    await click('收藏青竹狸');
    await card.getByRole('button',{name:'取消收藏青竹狸'}).waitFor();
    await snap('Academy-01-Collection');
    await click('已关注');
    await card.waitFor();
    await click('收藏');
    assert.equal(await panel.locator('article').count(),1);
    assert(!(await get('other')).pets.some(p=>p.saved||p.following));
    await click('查看青竹狸');
    const dialog=tab.getByRole('dialog');
    assert((await dialog.locator('figure img').count())>=5);
    await dialog.getByRole('button',{name:'装扮许愿'}).click();
    await dialog.locator('select').selectOption('space');
    await click('送出心愿');
    await panel.getByText('等候接单',{exact:true}).waitFor();
    const match=(await get('author')).wishes[0];
    assert.equal(match.theme,'星空旅行');
    const staff=await page('admin',false,true);
    await staff.click('处理心愿');
    const staffRow=staff.panel.locator('.creator-request').filter({hasText:'青竹狸 · 星空旅行'});
    await staffRow.waitFor();
    await staff.snap('Academy-02-Queue');
    await staffRow.getByRole('button',{name:'接下心愿'}).click();
    await staffRow.getByText('制作中',{exact:true}).waitFor();
    await post('author','creator/handle',{...match,decision:'accept'},403);
    await post('admin','creator/handle',{...match,decision:'close',reason:'later'},409);
    const accepted=(await get('author')).wishes[0];
    await post('admin','creator/handle',{...accepted,decision:'finish',edition:'invalid',confirmed:true},409);
    await post('author','creator/cancel',accepted,409);
    await click('刷新进度');
    await card.getByText('制作中',{exact:true}).waitFor();
    await snap('Academy-03-Progress');
    await staffRow.getByRole('button',{name:'暂缓'}).click();
    await staff.tab.getByRole('dialog').locator('select').selectOption('later');
    await staff.click('确认暂缓');
    await staffRow.waitFor({state:'detached'});
    await click('刷新进度');
    await card.getByText('暂缓 · 暂未排期',{exact:true}).waitFor();
    await click('我的投稿');
    await panel.getByText('审核通过，尚未确认上架',{exact:true}).waitFor();
    await snap('Academy-04-Owner');
    await staff.click('我的投稿');
    await staff.panel.getByText(/还没有学院投稿/).waitFor();
    await tab.getByRole('tab',{name:'发现幻兽'}).click();
    await tab.getByRole('tab',{name:'创作者小屋'}).click();
    await click('收藏');
    await click('取消收藏青竹狸');
    await panel.getByText(/还没有收藏/).waitFor();
    assert.equal((await get('author')).wishes[0].status,'closed');
    assert.deepEqual(errors,[]);
    console.log('PASS original Academy desktop/compatible and mobile: collection, favorites, growth, wish, accept, stale guard, no fake receipt, deferral');
  } finally {
    if(browser) await browser.close();
    await t.close();
  }
}
if(require.main===module)run().catch(e=>{console.error(String(e.stack||e).slice(0,900));process.exitCode=1;});
