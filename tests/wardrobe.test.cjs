const {test}=require("node:test");
const assert=require("node:assert/strict"), fs=require("node:fs"), path=require("node:path"),
  os=require("node:os"), z=require("node:zlib");
const {Studio}=require("../scripts/lib/store.cjs");
const {Wardrobe}=require("../scripts/lib/wardrobe.cjs");
const {describe}=require("../scripts/lib/skin-specs.cjs");

// Minimal RGBA byte fixtures exercise real decoders. No images from the workspace.
function image(slot,color=1,opaque=false) {
  const int=n=>{const b=Buffer.alloc(4);b.writeUInt32BE(n);return b;};
  const chunk=(tag,payload)=>{
    const data=Buffer.concat([Buffer.from(tag),payload]);
    return Buffer.concat([int(payload.length),data,int(z.crc32(data))]);
  };
  const rgba=Buffer.alloc(1025*256);
  rgba.writeUInt32BE(color*256+255,1025*120+1+4*120);
  if(opaque)rgba[4]=255;
  const bytes=Buffer.concat([Buffer.from("89504e470d0a1a0a","hex"),
    chunk("IHDR",Buffer.concat([int(256),int(256),Buffer.from([8,6,0,0,0])])),
    chunk("IDAT",z.deflateSync(rgba)),chunk("IEND",Buffer.alloc(0))]);
  return {slot,format:"png",base64:bytes.toString("base64")};
}
function setup(t) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"huansip-wardrobe-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const store=new Studio(dir), skins=new Wardrobe(store);
  for(const [id,target] of [["test-hs","academy"],["test-class","classroom"]])
    store.create({id,target,name:"本机作品",quality:{minImageWidth:256},identity:"local wardrobe validation fixture"});
  const data={name:"衣服",target:"academy",projectId:"test-hs",category:"节日",author:"本人",type:"skin2",
    note:"测试",rights:"local-preview",revision:0,rows:[image("egg")]};
  return {store,skins,data};
}
test("local wardrobe keeps history, original projects and pending jobs unchanged",async t=>{
  const {store,skins,data}=setup(t);
  const before=store.read(data.projectId);
  const first=await skins.save(data);
  assert.equal(first.missing.length,4);
  assert.equal((await skins.save(data)).reused,true);
  const update={...data,id:first.id,revision:1,rows:["baby","juvenile","adult","ultimate"].map((s,i)=>image(s,i+2))};
  assert.throws(()=>skins.update("wear",update),/补齐/);
  const req=skins.update("reserve",{...update,detail:"补缺",due:"2030-01-01"}).request;
  assert.equal(skins.update("reserve",{...update,detail:"补缺",due:req.due}).reused,true);
  const take={...update,requestId:req.id,worker:"A"};
  skins.update("claim",take);
  assert.throws(()=>skins.update("claim",{...take,worker:"B"}),/认领/);
  assert.throws(()=>skins.update("finish",take),/补齐/);
  const result=await skins.save(update);
  assert.deepEqual(result.missing,[]);
  assert.equal((await skins.save(update)).revision,2);
  await assert.rejects(skins.save({...update,rows:[image("baby",22)]}),/其他窗口/);
  assert.equal(skins.update("finish",take).request.status,"done");
  const v2={...update,revision:2};
  skins.update("wear",v2);
  assert.equal(skins.update("wear",v2).reused,true);
  const current=new Wardrobe(store).list(data);
  assert.equal(current.selected.revision,2);
  assert.equal(current.uses.length,1);
  assert.deepEqual(Object.keys(current.variants[0].versions[0].assets),["egg"]);
  assert.equal(fs.readdirSync(skins.media).length,5);
  skins.update("wear",{...v2,id:null});
  const more=skins.update("reserve",{...v2,detail:"更换形态",due:req.due}).request;
  assert.equal(skins.update("cancel",{...v2,requestId:more.id}).request.status,"cancelled");
  assert.equal(skins.list(data).selected,null);
  assert.deepEqual(store.read(data.projectId),before);
});
test("cross-site family is opt-in only, assets and selection stay separate", async t=>{
  const {skins,data}=setup(t);
  const hs=await skins.save(data);
  const other={...data,target:"classroom",projectId:"test-class",type:"wizard",rows:[image("academy-10",11)]};
  assert.equal(skins.list(other).variants.length,0);
  await assert.rejects(skins.save({...other,id:hs.id}),/不匹配/);
  await assert.rejects(skins.save({...other,type:"skin2"}),/规格/);
  const link={...other,linkId:hs.id};
  assert.equal((await skins.save(link)).id,hs.id);
  assert.equal((await skins.save(link)).reused,true);
  assert.equal(skins.list(other).variants[0].slots.length,10);
  assert.equal(skins.list(data).variants[0].slots.length,5);
  assert.equal(skins.list(other).linkable.length,0);
  assert.equal(skins.list(other).selected,null);
  assert.equal(skins.list(data).variants[0].versions.length,1);
});
test("invalid upload, repeated artwork, unsafe locations and modified bytes are refused", async t=>{
  const {skins,data}=setup(t);
  await assert.rejects(skins.save({...data,rights:"publish"}),/本机/);
  await assert.rejects(skins.save({...data,rows:[image("../base")]}),/位置/);
  await assert.rejects(skins.save({...data,rows:[image("egg"),image("adult")]}),/重复/);
  await assert.rejects(skins.save({...data,rows:[{...image("adult"),format:"webp"}]}),/扩展/);
  await assert.rejects(skins.save({...data,projectId:"test-class",type:"suit",target:"classroom",
    rows:[image("academy-2",1,true)]}),/透明/);
  assert.throws(()=>skins.file("../file.png"),/无效/);
  assert.equal(skins.list(data).variants.length,0);
  await skins.save(data);
  const file=skins.list(data).variants[0].versions[0].assets.egg.file;
  fs.appendFileSync(skins.file(file),"changed");
  assert.throws(()=>skins.file(file),/摘要/);
});
test("existing form boundaries and validated Class packs use different lookup rules",t=>{
  const {skins}=setup(t);
  const p={target:"academy",formLevelStarts:[1,2,4,6,9]};
  assert.deepEqual(describe(p).levelMap,[0,1,1,2,2,3,3,3,4,4]);
  const pack={digest:"a".repeat(64),fields:{name:"local"},rows:[]};
  const projectId="pack:"+pack.digest;
  assert.throws(()=>skins.list({projectId}),/重新预览/);
  skins.remember(pack);
  assert.deepEqual(skins.list({projectId}).spec.levelMap,[0,1,2,3,4,5,6,7,8,9]);
  assert.throws(()=>skins.dispatch("publish",{projectId}),/未开放/);
});

test("six fishing poses are a separate Class preview, never a default outfit or Academy skin",async t=>{
  const {skins,data}=setup(t);
  const set={...data,type:"fishing",target:"classroom",projectId:"test-class"};
  const poses=skins.list(set).spec.fishing.slots;
  set.rows=poses.map((p,i)=>image(p.key,i+1));
  const result=await skins.save(set);
  assert.deepEqual(result.missing,[]);
  assert.throws(()=>skins.update("wear",{...set,id:result.id,revision:1}),/钓鱼/);
  assert.equal(skins.list(data).linkable.length,0);
  assert.deepEqual(skins.list(data).spec.historyMap,[0,1,1,2,2,3,3,3,4,4]);
  await assert.rejects(skins.save({...data,type:"fishing"}),/平台/);
});
