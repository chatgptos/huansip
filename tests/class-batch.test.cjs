const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const {ClassDrafts}=require("../scripts/lib/class-drafts.cjs");
const {sha}=require("../scripts/lib/class-source.cjs");

function setup(t) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"class-queue-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const ids=Array.from({length:104},(_,i)=>sha(String(i)).slice(0,24));
  const source={
    items:new Map(ids.map(id=>[id,{label:id}])),
    async validate(id){
      if(this.invalid===id)throw Error("缺少图片");
      const digest=sha(this.changed===id?"changed":id);
      const rows=Array.from({length:20},(_,i)=>({slot:(i<10?"base":"academy")+"-"+(1+i%10),width:512,height:512}));
      return {id,digest,rows,fields:{name:id}};
    }
  };
  const api={
    author:"test-owner", projects:new Map(), sent:0, saves:0,
    async identify(){return {owner:this.author,canCreate:true};},
    async create(meta){
      const id=sha(meta.name).slice(0,32);
      assert(!this.projects.has(id),"draft duplicated");
      this.projects.set(id,{id,revision:1,review_status:"draft",draft:{...meta,images:{},outfits:{academy:{}}}});
      return this.projects.get(id);
    },
    async detail(id){return this.projects.get(id);},
    async upload(id,row){
      if (this.sent===this.stopAt){this.stopAt=null;throw Object.assign(Error("HTTP 401"),{status:401});}
      this.sent++;
      return {sha256:sha(id+row.slot),width:512,height:512};
    },
    async save(id,fields){
      assert.equal(fields.license_accepted,false);
      assert.equal(Object.keys(fields.images).length,10);
      assert.equal(Object.keys(fields.outfits.academy).length,10);
      const p=this.projects.get(id); p.revision++; p.draft=fields;
      this.saves++;
    },
  };
  const open=async()=>{const d=new ClassDrafts(dir,api,source);await d.connect();return d;};
  const defaults={summary:"介绍 {name}",author_name:"test",source_note:"test fixture"};
  async function pilot(d) {
    for(const id of ids.slice(100,103)) {
      await d.start({id,digest:sha(id),fields:{name:id,...defaults}});
      await d.finished;
    }
  }
  return {ids,source,api,open,pilot,defaults};
}

test("100 pets / 2000 confirmations: manual pilot, CLI consent, expired session, restart, owner isolation",async t=>{
  const {ids,api,open,pilot,defaults}=setup(t);
  let d=await open();
  const b=await d.dispatch("batchcheck",{ids:ids.slice(0,100),defaults});
  await d.batch.done;
  const ready=d.batch.status(b.id);
  assert.equal(ready.checked,100);
  assert.equal(ready.rows[0].fields.summary,"介绍 "+ids[0]);
  const request={task:b.id,digest:ready.digest};
  await assert.rejects(d.dispatch("batchstart",request),/3 只/);
  await pilot(d);
  const prior=api.sent;
  await assert.rejects(d.dispatch("batchgrant",request,"cli"),/CLI/);
  await assert.rejects(d.dispatch("batchstart",request,"cli"),/授权/);
  await d.dispatch("batchgrant",request);
  api.stopAt=prior+26;
  await d.dispatch("batchstart",request,"cli");
  await d.batch.done;
  const paused=d.batch.status(b.id);
  assert.equal(paused.state,"paused");
  assert.equal(paused.saved,1);
  assert.equal(paused.rows[1].confirmed,6);
  api.author="other"; d=await open();
  await assert.rejects(d.dispatch("batchstart",request),/原作者/);
  api.author="test-owner";d=await open();
  await assert.rejects(d.dispatch("batchstart",request,"cli"),/授权/);
  await d.dispatch("batchstart",request);
  await d.batch.done;
  const complete=await d.dispatch("batchstatus",request,"cli");
  assert.equal(complete.state,"complete",complete.error);
  assert.equal(complete.saved,100);
  assert.equal(api.sent-prior,2000);
  assert.equal(api.saves,103);
  assert(complete.rows.every(row=>row.projectId && row.confirmed===20 && !row.fields));
  await assert.rejects(d.dispatch("batchstart",request),/没有待上传/);
});
test("limit, invalid source, pause preflight, changed bytes and skip old drafts",async t=>{
  const {ids,api,open,pilot,defaults,source}=setup(t);
  const d=await open();
  await assert.rejects(d.dispatch("batchcheck",{ids,defaults}),/100/);
  await pilot(d);
  source.invalid=ids[2];
  const b=await d.dispatch("batchcheck",{ids:[...ids.slice(0,3),ids[100]],defaults});
  await d.dispatch("batchpause",{task:b.id});
  await d.batch.done;
  assert.equal(d.batch.status(b.id).state,"paused");
  await d.dispatch("batchcheck",{task:b.id});
  await d.batch.done;
  const ready=d.batch.status(b.id);
  assert.equal(ready.checked,3);
  source.changed=ids[1];
  const args={task:b.id,digest:ready.digest};
  await d.dispatch("batchstart",args);
  await d.batch.done;
  const end=d.batch.status(b.id);
  assert.deepEqual(end.rows.map(r=>r.state),["saved","failed","invalid","saved"]);
  assert.equal(api.saves,4);
  assert.equal(end.state,"partial");
});
