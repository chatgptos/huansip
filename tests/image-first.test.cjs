const { test } = require("node:test");
const assert = require("node:assert/strict");
const { Studio } = require("../scripts/lib/store.cjs");
const { checkEdition } = require("../scripts/lib/academy-check.cjs");
const { images, videos } = require("../scripts/lib/prompts.cjs");
const { sha } = require("../scripts/lib/media.cjs");
const os = require("node:os"), path=require("node:path"),fs=require("node:fs");

test("academy staged versions do not change the Class contract or previous editions", async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "p3-mode-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const store = new Studio(dir);
  const meta = {name:"test", identity:"offline unit test metadata only"};
  const p = store.create({...meta, id:"unit-pet"});
  store.create({...meta, id:"class-fox",target:"classroom"});
  await assert.rejects(checkEdition(store,"class-fox"),/学院/);
  const first = {mediaMode:"image-first"};
  assert.throws(()=>store.publish("class-fox",first),/Class/);
  assert.throws(()=>store.publish(p.id,first),/审核/);
  // Only test version selection; no model, encoding or production data.
  function approved(kind,slots) {
    store.change(p.id,undefined,project=>{
      for(const slot of slots) {
        const data=Buffer.from(slot);
        fs.writeFileSync(path.join(path.dirname(store.file(p.id)),slot), data);
        project.assets.push({id:slot,file:slot,kind,slot,bytes:data.length,sha256:sha(data),review:{state:"approved"}});
      }
      return {type:"fixture"};
    });
  }
  approved("image",images);
  assert.throws(()=>store.publish(p.id,{}),/审核/);
  assert.deepEqual(store.publish(p.id,first).published.videoPending,videos);
  const exported=store.export(p.id,path.join(dir,"r1")).manifest;
  const firstCheck=await checkEdition(store,p.id);
  assert.equal(firstCheck.ready,false);
  assert.equal(firstCheck.images,5);
  assert.equal(firstCheck.videos,0);
  assert.equal(firstCheck.manifestSha256,null);
  assert.equal(exported.pet.mediaMode,"image-first");
  assert.equal(exported.assets.length,5);
  approved("video",videos.slice(0,1));
  const later=await checkEdition(store,p.id);
  assert.equal(later.newer,true);
  assert.equal(later.videos,0);
  assert.deepEqual(store.publish(p.id,first).published.videoPending,videos.slice(1));
  approved("video",videos.slice(1));
  const result=store.publish(p.id,{});
  assert.deepEqual(result.publications.map(v=>v.assetIds.length),[5,6,9]);
  assert.equal(result.published.mediaMode,undefined);
  assert.equal(result.published.version,3);
  const before=fs.readFileSync(store.file(p.id));
  await assert.rejects(checkEdition(store,p.id,result.revision-1),/版本/);
  const pending=checkEdition(store,p.id,result.revision);
  await assert.rejects(checkEdition(store,p.id),/稍候/);
  const checked=await pending;
  assert.equal(checked.ready,true);
  assert.equal(checked.rows.length,9);
  assert(!JSON.stringify(checked).includes(dir));
  assert(!fs.existsSync(path.join(dir,"exports")));
  const out=path.join(dir,"r3");
  store.export(p.id,out);
  assert.equal(checked.manifestSha256,sha(fs.readFileSync(path.join(out,"publication.json"))));
  fs.writeFileSync(path.join(path.dirname(store.file(p.id)),"egg"),"bad");
  const broken=await checkEdition(store,p.id);
  assert.equal(broken.ready,false);
  assert.equal(broken.rows.find(x=>x.slot==="egg").state,"changed");
  assert.deepEqual(fs.readFileSync(store.file(p.id)),before);
});
