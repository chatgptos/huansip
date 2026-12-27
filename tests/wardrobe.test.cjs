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

function baseCopy({data,store}, changed=false) {
  const {sha}=require("../scripts/lib/media.cjs");
  store.change(data.projectId,undefined,p=>{
    p.assets=describe(p).slots.map(({base},n)=>{
      const buf=Buffer.from(image(base,55+n+Number(changed)).base64,"base64");
      const file=base+".png";
      fs.writeFileSync(path.join(path.dirname(store.file(p.id)),file),buf,{flag:"wx"});
      return {slot:base,file,kind:"image",id:base,sha256:sha(buf)};
    });
    return {type:"base"};
  });
}
test("single skin archive travels between workspaces without publishing, migrating defaults, overwriting or duplicating",async t=>{
  const a=setup(t),b=setup(t),c=setup(t);
  baseCopy(a);baseCopy(b);baseCopy(c,true);
  const projectId=a.data.projectId;
  const before=b.store.read(projectId);
  const initial=await a.skins.save({...a.data,note:"PRIVATE_NOTE_DO_NOT_COPY",
    rows:["egg","baby","juvenile","adult","ultimate"].map((s,i)=>image(s,i+1))});
  const args={projectId,id:initial.id,revision:1,confirmLocal:true};
  a.skins.update("wear",args);
  await assert.rejects(a.skins.dispatch("pack",{...args,confirmLocal:false}),/本人|确认/);
  const result=await a.skins.dispatch("pack",args);
  assert(!Buffer.from(result.archive,"base64").includes("PRIVATE_NOTE_DO_NOT_COPY"));
  assert.equal((await a.skins.dispatch("pack",args)).digest,result.digest);
  const body={projectId,archive:result.archive,revision:0};
  const info=await b.skins.dispatch("inspect",body);
  assert.equal(info.preview.length,5);
  assert.equal(info.revision,0);
  assert.equal(b.skins.list(body).variants.length,0);
  assert.equal(fs.existsSync(b.skins.catalog),false);
  await assert.rejects(c.skins.dispatch("inspect",body),/不匹配/);
  await assert.rejects(b.skins.dispatch("receive",body),/预览/);
  body.confirmDigest=info.digest;
  const imported=await b.skins.dispatch("receive",body);
  assert.equal(imported.id,initial.id);
  assert.equal((await b.skins.dispatch("receive",body)).reused,true);
  assert.equal((await b.skins.dispatch("inspect",body)).existing,1);
  assert.equal(b.skins.list(body).selected,null);
  const next=await a.skins.save({...a.data,id:args.id,revision:1,rows:[image("baby",36)]});
  const revised=await a.skins.dispatch("pack",{...args,revision:next.revision});
  const other={...body,archive:revised.archive,confirmDigest:revised.digest};
  await assert.rejects(b.skins.dispatch("receive",other),/预览后/);
  assert.equal((await b.skins.dispatch("receive",{...other,revision:1})).revision,2);
  assert.equal((await b.skins.dispatch("receive",body)).revision,1);
  assert.equal(b.skins.list(body).variants[0].versions.length,2);
  assert.equal(fs.readdirSync(b.skins.media).length,6);
  assert.deepEqual(b.store.read(projectId),before);
  const bad=Buffer.from(revised.archive,"base64");
  bad[bad.indexOf("skin.json")+43]^=1;
  await assert.rejects(b.skins.dispatch("inspect",{...body,archive:bad.toString("base64")}),/损坏/);
  assert.equal(b.skins.list(body).variants[0].versions.length,2);
});
test("Class transfer matches original Class drawings, ignores machine ID and never imports as an Academy pet",async t=>{
  const a=setup(t),b=setup(t);
  const pack={digest:"d".repeat(64),fields:{name:"甲"},rows:Array.from({length:10},(_,n)=>({slot:"base-"+(n+1),sha256:String(n).repeat(64)}))};
  a.skins.remember(pack);
  const projectId="pack:"+pack.digest;
  const local=await a.skins.save({...a.data,target:"classroom",type:"wizard",projectId,
    rows:pack.rows.map((_,n)=>image("academy-"+(n+1),n+1))});
  const pkg=await a.skins.dispatch("pack",{...local,projectId,confirmLocal:true});
  b.skins.remember({...pack,digest:"a".repeat(64)});
  const body={projectId:"pack:"+"a".repeat(64),archive:pkg.archive};
  const seen=await b.skins.dispatch("inspect",body);
  assert.equal(seen.manifest.files.length,10);
  assert.equal((await b.skins.dispatch("receive",{...body,revision:0,confirmDigest:seen.digest})).id,local.id);
  assert.equal(b.skins.list(body).uses.length,0);
  baseCopy(b);
  await assert.rejects(b.skins.dispatch("inspect",{...body,projectId:b.data.projectId}),/不匹配/);
});

test("Class fishing anchor versions verify all six actual files, retain no platform rights, and reset after a changed pose",async t=>{
  const a=setup(t),b=setup(t);
  const pack={digest:"b".repeat(64),fields:{name:"本机钓鱼"},rows:Array.from({length:10},(_,n)=>({slot:"base-"+(n+1),sha256:String(n).repeat(64)}))};
  a.skins.remember(pack);b.skins.remember(pack);
  const projectId="pack:"+pack.digest;
  const shape=describe({target:"classroom"},"fishing");
  const req={...a.data,type:"fishing",target:"classroom",projectId,rows:shape.slots.map((s,i)=>image(s.key,i+1))};
  const {id}=await a.skins.save(req);
  const args={projectId,id,revision:1};
  const initial=a.skins.list(args).variants[0].versions[0];
  const tips=Object.fromEntries(shape.slots.map((s,i)=>[s.key,{x:i/10,y:.25}]));
  const fishing={hip:{x:.5,y:.75},rodTips:tips,poses:initial.assets};
  const catalog={schema:1,items:[{kind:"skin",reviewer:"do-not-transfer",status:"approved",fishing}]};
  const found=a.skins.dispatch("reference",{...args,catalog});
  assert.deepEqual(found.anchors,{hip:fishing.hip,rodTips:tips});
  assert.equal(a.skins.list(req).variants[0].versions.length,1);
  const wrong=structuredClone(catalog);
  wrong.items[0].fishing.poses.cast.sha256="0".repeat(64);
  assert.throws(()=>a.skins.dispatch("reference",{...args,catalog:wrong}),/匹配/);
  const invalid=structuredClone(found.anchors);
  invalid.rodTips.wait.y=1.05;
  assert.throws(()=>a.skins.dispatch("calibrate",{...args,anchors:invalid}),/坐标/);
  const edit={...args,anchors:found.anchors};
  const saved=a.skins.dispatch("calibrate",edit);
  assert.equal(saved.revision,2);
  assert.equal(a.skins.dispatch("calibrate",edit).reused,true);
  assert.equal(fs.readdirSync(a.skins.media).length,6);
  assert(!a.skins.list(args).variants[0].versions[0].anchors);
  const zip=await a.skins.dispatch("pack",{...args,revision:2,confirmLocal:true});
  const payload={projectId,archive:zip.archive,revision:0};
  const check=await b.skins.dispatch("inspect",payload);
  assert.deepEqual(check.manifest.anchors,found.anchors);
  assert(!JSON.stringify(check).includes("do-not-transfer"));
  await b.skins.dispatch("receive",{...payload,confirmDigest:check.digest});
  const imported=b.skins.list(args).variants[0].versions[0];
  assert.deepEqual(imported.anchors,found.anchors);
  assert.equal(imported.rights,"local-preview");
  await a.skins.save({...req,id,revision:2,rows:[image("bite",77)]});
  const history=a.skins.list(args).variants[0].versions;
  assert.deepEqual(history[1].anchors,found.anchors);
  assert(!history[2].anchors);
});
