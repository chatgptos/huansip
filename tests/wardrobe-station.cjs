/* Optional station parity checks. Only explicit local source trees; no application entry
   point, web calls, production fixtures or database access. No installation writes. */
const assert=require("node:assert/strict");
const fs=require("node:fs"), path=require("node:path"), os=require("node:os");
const {execFileSync}=require("node:child_process");
const {sha}=require("../scripts/lib/media.cjs");
const {describe}=require("../scripts/lib/skin-specs.cjs");

function academy(source){
  const {handle}=require(path.resolve(source,"domain/cosmetics.cjs"));
  const spec=describe({target:"academy"}),beastId="jade-tanuki-r1-studio";
  const beast=require(path.resolve(source,"domain/beast-identifiers.cjs")).find(beastId);
  assert(beast.availableSkinSlots.includes("skin2"));
  for(const [i,s] of spec.slots.entries())
    assert(fs.existsSync(path.join(source,"public/beasts",beast.series,beastId.replaceAll("-","_"),"skin2",(i+1)+"_"+s.key+".webp")));
  for(const profile of spec.fitting.profiles){
    const owned=profile.id==="locked"?[]:["owned","closed"].includes(profile.id)?["egg"]:[profile.id];
    for(let i=0;i<10;i++){
      const existing={id:"local",classId:"example",beastId,level:i+1,availableScore:51,
        unlockedSkins:{skin2:{[beastId]:owned},skin3:{other:["ultimate"]}}};
      const before=structuredClone(existing),db={students:[existing],settings:{example:{skinSystem:{
        background:{unlockEnabled:profile.id!=="closed",redemptionMode:profile.id==="owned"?"all-stages":"per-stage"}}}}};
      let count=0,out;
      const ctx={u:{id:"local"},db,c:{id:"example"},route:"/api/students/equip-skin",
        p:{requestId:"local-"+profile.id+i,studentId:existing.id,slot:2,expectedBeastId:beastId,expectedCost:0},
        save:()=>count++,ok:result=>{out=result;},fail:(message,status)=>{throw Object.assign(Error(message),{status});}};
      if(profile.levels[i]){
        assert(handle(ctx));
        assert.equal(out.unlockedSkins.equipped[beastId],2);
        const receipt=out.receiptId;
        assert(handle(ctx));
        assert.equal(out.receiptId,receipt);
        assert.equal(count,1);
        assert.deepEqual(existing.unlockedSkins.skin3,before.unlockedSkins.skin3);
      }else{
        assert.throws(()=>handle(ctx),e=>e.status===403);
        assert.equal(count,0);
        assert.deepEqual(existing,before);
      }
      for(const key of ["beastId","level","availableScore"])assert.equal(existing[key],before[key]);
      assert.equal(db.redeems.length,0);
    }
  }
  console.log("Academy: original equip handler, per form / all / disabled, old pet, points, idempotency OK");
}
function classroom(source,php){
  const base=path.resolve(source),dir=fs.mkdtempSync(path.join(os.tmpdir(),"workshop-adopt-"));
  try{
    fs.mkdirSync(path.join(dir,"storage"));
    const manifest=fs.readFileSync(path.join(base,"reference/outfit-supplements-chinchilla.json"));
    fs.writeFileSync(path.join(dir,"storage/outfit-supplements-chinchilla.json"),
      JSON.stringify({manifest_sha256:sha(manifest)}),{flag:"wx"});
    const data=JSON.parse(execFileSync(php,["-n","-d","allow_url_fopen=0",path.join(__dirname,"wardrobe-station.php"),base,dir],
      {windowsHide:true,timeout:12000,encoding:"utf8"}));
    for(const scenario of describe({target:"classroom"}).fitting.profiles)
      assert.deepEqual(data.status[scenario.id],scenario.levels);
    for(let level=1;level<=10;level++){
      const file=path.join(base,"public/local/outfit-supplements/chinchilla/wizard",level+".webp");
      assert.equal(data.urls[level-1],"/api/pet-assets/"+sha(fs.readFileSync(file))+".webp");
    }
    const catalog=JSON.parse(fs.readFileSync(path.join(base,"reference/chinchilla-fishing-catalog.json")));
    const poses=Object.fromEntries(describe({target:"classroom"},"fishing").slots.map(({key})=>{
      const pic=fs.readFileSync(path.join(base,"public/local/fishing-skin-previews",key+".webp"));
      return [key,{bytes:pic.length,sha256:sha(pic)}];
    }));
    const points=require("../scripts/lib/skin-specs.cjs").reference(catalog,poses);
    assert.deepEqual(points,{hip:data.fishing.hip,rodTips:data.fishing.rodTips});
    console.log("Class: six local files matched and hip + six rod tips agree with BridgeAssets");
    console.log("Class: original changeStudentOutfit, 10 installed level paths / asset hashes, ownership and availability OK");
  }finally{
    if(path.dirname(dir)===os.tmpdir()&&path.basename(dir).startsWith("workshop-adopt-"))
      fs.rmSync(dir,{recursive:true,force:true});
  }
}
const [hs,cs,php]=process.argv.slice(2);
assert(hs&&cs&&php,"supply local Academy tree, Class tree and PHP CLI path");
academy(hs);
classroom(cs,php);
