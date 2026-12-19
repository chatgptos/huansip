// Use one existing pack to exercise loose selections. No network, model or login.
const {ClassSource, sha} = require("../scripts/lib/class-source.cjs");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),"huansip-files-"));
  try {
    fs.mkdirSync(path.join(dir,"projects"));
    const lib = new ClassSource(dir, [path.resolve(process.argv[2])]);
    const {items} = await lib.list();
    const pack = await lib.validate(items[0].id);
    const payload = {name:"Class 本机选图", rows:pack.rows.slice().reverse()};
    const {id,digest} = await lib.images(payload);
    assert.equal(digest,pack.digest);
    assert.equal((await lib.images(payload)).id,id);
    const reopened = new ClassSource(dir,[]);
    assert.equal((await reopened.list()).items[0].label,payload.name);
    const saved = await reopened.validate(id);
    assert.equal(saved.rows.length,20);
    for(const row of saved.rows)assert.equal(sha(Buffer.from(row.base64,"base64")),row.sha256);
    await assert.rejects(lib.images({...payload,rows:payload.rows.slice(1)}),/十张/);
    await assert.rejects(lib.images({...payload,rows:payload.rows.map((x,i)=>i?x:{...x,slot:"../out"})}),/等级/);
    await assert.rejects(lib.images({...payload,rows:payload.rows.map((x,i)=>i?x:{...x,base64:"YQ=="})}));
    assert.equal((await reopened.list()).items.length,1);
    console.log("PASS 20 selected files, digests, reopen, dedupe, invalid and unsafe inputs");
  } finally { fs.rmSync(dir,{force:true,recursive:true}); }
})().catch(e=>{console.error(e);process.exitCode=1});
