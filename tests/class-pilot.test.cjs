const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const {check,publicList,receipts,save}=require("../scripts/lib/class-pilot.cjs");
const {sha}=require("../scripts/lib/class-source.cjs");
const {slots}=require("../scripts/lib/classroom-target.cjs");
const id="a".repeat(32);
function source(names) {
  return {
    async list(opts) {
      assert.deepEqual(opts,{only:"mine"});
      return {items:names.map((_,id)=>({id})),warnings:[]};
    },
    async validate(i) {
      if (!names[i]) throw Error("not for output");
      const [name,digest=name]=names[i];
      return {fields:{name,author_name:"not for output"},digest:sha(digest),rows:slots.map(slot=>({slot}))};
    }
  };
}
const empty=async()=>new Map();

test("100 sets, 1+2+7 suggestions, same ZIP skipped, public match never a receipt",async()=>{
  const names=Array.from({length:100},(_,n)=>["宠"+n]);
  const map=new Map([[id,{name:"宠0",live:true}]]);
  const r=await check(source([...names,["宠0"]]),"mine",new Map(),async()=>map);
  assert.equal(r.distinct,100);
  assert.equal(r.rows[0].result,"review-name");
  assert.equal(r.rows[100].sameAs,1);
  assert.equal(r.verifiedLocalIds,0);
  assert.equal(r.uploads,0);
  assert.deepEqual(r.proposed,[[2],[3,4],[5,6,7,8,9,10,11]]);
  assert.doesNotMatch(JSON.stringify(r),/not for output/);
  await assert.rejects(check(source([...names,["宠101"]]),"mine",new Map(),empty),/100/);
});

test("invalid pack, renamed copy and unrelated same name are held; outage never recommends",async()=>{
  const s=source([null,["D","x"],["Ｄ","y"],["A","a"],["Z","a"],["B"]]);
  const r=await check(s,"mine",new Map(),empty);
  assert.deepEqual(r.rows.map(x=>x.result),["invalid","review-name","review-name","review-name","duplicate","candidate"]);
  const offline=await check(s,"mine",new Map(),async()=>{throw Error("timeout")});
  assert.equal(offline.publicTotal,null);
  assert.deepEqual(offline.proposed,[[],[],[]]);
  assert.doesNotMatch(JSON.stringify(offline),/not for output/);
});

test("fixed public GET pages exclude local metadata, reject incomplete and duplicate ids",async()=>{
  const get=async(url,opts)=>{
    assert.match(url,/^https:\/\/class\.bjcwyuan\.com\/api\/community-public\/projects\?page=[12]$/);
    assert.equal(opts.redirect,"error");assert.equal(opts.credentials,"omit");
    assert.equal(opts.body,undefined);assert.equal(opts.headers,undefined);
    const page=Number(url.slice(-1));
    return {status:200,json:async()=>({items:[{id:page===1?id:"b".repeat(32),name:"Test",live:true,review_status:"published"}],page,pages:2,total:2})};
  };
  assert.equal((await publicList(get)).size,2);
  await assert.rejects(publicList(async()=>({status:401})));
  for(const total of [1,2]){
    await assert.rejects(publicList(async url=>({status:200,json:async()=>({
      items:[{name:"Test",id}],page:Number(url.slice(-1)),pages:total===1?2:1,total:2})})));
  }
});

test("only complete saved records count; duplicates and damaged mappings remain pending",async()=>{
  const task={digest:sha("A"),received:Object.fromEntries(slots.map(slot=>[slot,sha(slot)]))};
  const status={state:"saved",via:"ui",confirmed:20,projectId:id,verifiedDraft:{projectId:id,revision:2},
    remote:{revision:3,checkedAt:"2026-12-20T10:12:15.000Z",mapped:true,status:"published"},
    error:"not for output",owner:"not for output"};
  const history=(items)=>receipts({tasks:()=>items,read:()=>task});
  const run=items=>check(source([["A"]]),"mine",history(items),async()=>new Map([[id,{name:"a",live:true}]]));
  const r=await run([status]);
  assert.equal(r.rows[0].publicIdLive,true);
  assert.equal(r.verifiedLocalIds,1);
  assert.doesNotMatch(JSON.stringify(r),/not for output/);
  for(const items of [[status,status],[{...status,state:"interrupted"}],[{...status,confirmed:19}],
    [{...status,remote:{...status.remote,mapped:false}}],[{...status,projectId:"b".repeat(32)}]]) {
    const pending=await run(items);
    assert.equal(pending.verifiedLocalIds,0);
    assert.equal(pending.rows[0].result,"check-original");
  }
  task.received[slots[0]]=task.received[slots[1]];
  assert.equal((await run([status])).verifiedLocalIds,0);
});

test("a receipt file cannot overwrite earlier evidence",t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"s1-export-"));
  const file=path.join(dir,"report.json");
  t.after(()=>{fs.unlinkSync(file);fs.rmdirSync(dir);});
  save(file,{uploads:0});
  assert.throws(()=>save(file,{other:true}),{code:"EEXIST"});
  assert.throws(()=>save(file+".bat",{}));
  assert.deepEqual(JSON.parse(fs.readFileSync(file)),{uploads:0});
});
