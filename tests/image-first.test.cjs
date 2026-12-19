const { test } = require("node:test");
const assert = require("node:assert/strict");
const { Studio } = require("../scripts/lib/store.cjs");
const { images, videos } = require("../scripts/lib/prompts.cjs");
const { sha } = require("../scripts/lib/media.cjs");
const os = require("node:os"), path=require("node:path"),fs=require("node:fs");

test("academy staged versions do not change the Class contract or previous editions", t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "p3-mode-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const store = new Studio(dir);
  const meta = {name:"test", identity:"offline unit test metadata only"};
  const p = store.create({...meta, id:"unit-pet"});
  store.create({...meta, id:"class-fox",target:"classroom"});
  const first = {mediaMode:"image-first"};
  assert.throws(()=>store.publish("class-fox",first),/Class/);
  assert.throws(()=>store.publish(p.id,first),/审核/);
  // Only test version selection; no model, encoding or production data.
  function approved(kind,slots) {
    store.change(p.id,undefined,project=>{
      for(const slot of slots) {
        const data=Buffer.from(slot);
        fs.writeFileSync(path.join(path.dirname(store.file(p.id)),slot), data);
        project.assets.push({id:slot,file:slot,kind,slot,sha256:sha(data),review:{state:"approved"}});
      }
      return {type:"fixture"};
    });
  }
  approved("image",images);
  assert.throws(()=>store.publish(p.id,{}),/审核/);
  assert.deepEqual(store.publish(p.id,first).published.videoPending,videos);
  const exported=store.export(p.id,path.join(dir,"r1")).manifest;
  assert.equal(exported.pet.mediaMode,"image-first");
  assert.equal(exported.assets.length,5);
  approved("video",videos.slice(0,1));
  assert.deepEqual(store.publish(p.id,first).published.videoPending,videos.slice(1));
  approved("video",videos.slice(1));
  const result=store.publish(p.id,{});
  assert.deepEqual(result.publications.map(v=>v.assetIds.length),[5,6,9]);
  assert.equal(result.published.mediaMode,undefined);
  assert.equal(result.published.version,3);
});
