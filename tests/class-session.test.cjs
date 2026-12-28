const {test} = require("node:test");
const assert = require("node:assert/strict");
const {ClassSession} = require("../scripts/lib/class-session.cjs");
const {ClassDrafts} = require("../scripts/lib/class-drafts.cjs");
const vm = require("node:vm");
const origin = "https://class.bjcwyuan.com";
function session() {
  const api = new ClassSession();
  const replies = [], calls = [];
  api.page = {
    url: () => origin, isClosed: () => false,
    evaluate(fn, args) {
      return vm.runInNewContext("("+fn+")(args)", { URL, AbortSignal, args, location:{origin},
        fetch: async (url, options) => {
          assert.equal(options.mode, "same-origin");
          assert.equal(options.credentials, "same-origin");
          assert.equal(options.redirect, "error");
          calls.push(url);
          const [status, data] = replies.shift();
          return {ok:status===200, status, json:async()=>data};
        }});
    }
  };
  return { api, replies, calls };
}
test("official login and permission checks use the same browser and invalidate stale grants", async () => {
  const {api, replies, calls} = session();
  const service = new ClassDrafts(".",api);
  const user = {id:1, username:"author"};
  replies.push([401], [200,{user}], [200,{can_create:true}], [200,{user}], [401]);
  await assert.rejects(service.connect(),/401.*账号/);
  assert.equal((await service.connect()).canCreate,true);
  service.grants.set("draft", {});
  await assert.rejects(service.author(),/401.*创作中心/);
  assert.equal(service.grants.size,0);
  assert.equal(service.owner,null);
  assert.equal(calls[2],origin+"/api/developer/community/self");
  api.page.url = () => "https://example.invalid";
  await assert.rejects(api.create({}),/登录/);
  assert.equal(calls.length,5);
});
test("author quota must come from a fresh server limit and contribution, not storage or defaults", async () => {
  const {api, replies} = session();
  const service = new ClassDrafts(".",api);
  for (const [limit, used, remaining] of [[6,3,3],[5,5,0],[4,5,0],[undefined,1,null],[3,undefined,null],["5",1,null]]) {
    replies.push([200,{user:{id:1,username:"author"}}],
      [200,{can_create:true,project_limit:limit,storage_limit_bytes:999,contribution:{projects:used}}]);
    const {quota} = await service.connect();
    if (remaining === null) assert.equal(quota,null);
    else {
      assert.equal(quota.used,used);
      assert.equal(quota.limit,limit);
      assert.equal(quota.remaining,remaining);
      assert.ok(Date.parse(quota.checkedAt));
      assert.equal(quota.source, "/api/developer/community/self");
    }
  }
});
test("a closed window or lost permission never starts a draft", async () => {
  const {api, replies} = session();
  const service = new ClassDrafts(".",api);
  replies.push([200,{user:{id:1,username:"author"}}],[200,{can_create:false}]);
  assert.equal((await service.connect()).canCreate,false);
  api.page.isClosed = () => true;
  await assert.rejects(service.author(),/登录/);
  assert.equal(service.owner,null);
});

test("outfit protocol is explicit and bound to this authenticated creator",async()=>{
  const {api,replies}=session(),id="c".repeat(32);
  const user={id:7,username:"owner",license:{workspace_id:id}};
  const self={can_create:true,outfit_protocol:1,license_version:"community-gift-v1",
    pet_publisher:{workspace_id:id,revision:3,code:null}};
  for(const row of [{...self,outfit_protocol:0},{...self,license_version:"other"},
    {...self,pet_publisher:{...self.pet_publisher,code:"PUBLISHER_PAUSED"}},
    {...self,pet_publisher:{workspace_id:"b".repeat(32)}}]){
    replies.push([200,{user}],[200,row]);
    assert.equal((await api.identify({outfits:true})).outfits,undefined);
  }
  replies.push([200,{user}],[200,self],[200,{user}],[200,self]);
  assert.equal((await api.identify()).outfits,undefined);
  assert.deepEqual((await api.identify({outfits:true})).outfits,{publisher_id:id,publisher_revision:3});
});

test("a supplement cannot replace a prior look or inherit another edition's receipt",()=>{
  const {ClassOutfits}=require("../scripts/lib/class-outfit.cjs");
  const adapter=new ClassOutfits(null,null);
  const l={name:"local",key:"suit",digest:"a".repeat(64),hashes:["b".repeat(64)]};
  const levels=Object.fromEntries(Array.from({length:10},(_,i)=>[i+1,String(i).repeat(64)]));
  const a={owner:"owner",outfits:{publisher_revision:3}},old="b".repeat(32);
  const p={id:"c".repeat(32),revision:4,name:"local",visibility:"published",live:true,
    review_status:"published",submission_id:"d".repeat(32),draft:{version_id:"e".repeat(32),outfits:{suit:levels}}};
  assert.equal(adapter.view(l,p,a).state,"blocked");
  p.draft.outfit_editions={suit:{digests:l.hashes,submission_id:old}};
  const result=adapter.view(l,p,a);
  assert.equal(result.submission,old);
  assert.equal(result.state,"published");
  assert.equal(adapter.view(l,{...p,live:false},a).state,"delivery");
  assert.notEqual(result.seal,adapter.view(l,p,{...a,owner:"another"}).seal);
  assert.notEqual(result.seal,adapter.view(l,p,{...a,outfits:{publisher_revision:4}}).seal);
  assert.throws(()=>adapter.view(l,{...p,name:"renamed"},a),/原作品/);
});

test("Class skin publication refuses local transfer previews and limited sets before contacting Class",async()=>{
  const {ClassOutfits}=require("../scripts/lib/class-outfit.cjs");
  const v={id:"skin",target:"classroom",type:"wizard",versions:[{revision:1,imported:{digest:"local"}}]};
  const adapter=new ClassOutfits({list:()=>({variants:[v]})},null);
  const b={id:v.id,revision:1};
  await assert.rejects(adapter.list(b),/交接包/);
  for(const type of ["academy","mid_autumn","fishing"]){
    v.type=type;
    await assert.rejects(adapter.list(b),/请选择/);
  }
});

test("Class wish chooser only reads an author's bound work and refuses stale or changed requests",async()=>{
  const {ClassOutfits}=require("../scripts/lib/class-outfit.cjs");
  const a={owner:"sandbox",account:"author",creatorRequests:true,outfits:{publisher_id:"b".repeat(32),publisher_revision:1}};
  const item={id:"a".repeat(32),project_id:"c".repeat(32),name:"小云",theme:"星月魔法",outfit_key:"wizard",
    revision:2,state:"making",visible:true,label:"制作中",purpose:"课堂奖励",booking:{base:"d".repeat(32)},private_data:"never copy"};
  const p={name:item.name,id:item.project_id,draft:{version_id:item.booking.base},review_status:"published",live:true,visibility:"published"};
  const calls=[];
  const drafts={owner:a.owner,authorInfo:async()=>a,batch:{},api:{
    request:async(route,method="GET")=>{
      assert.equal(method,"GET");calls.push(route);return {page:1,more:false,items:[item]};
    },
    detail:async id=>{assert.equal(id,p.id);return p;}
  }};
  const src={name:item.name,target:"classroom"};
  const adapter=new ClassOutfits({source:()=>src},drafts);
  const view=await adapter.dispatch("outfitwishes",{});
  assert(!JSON.stringify(view).includes("never copy"));
  const link=view.items[0].link;
  const pick=()=>adapter.dispatch("outfitpick",{projectId:"local",link});
  assert.equal((await pick()).wish.key,"wizard");
  assert.equal(calls[0],"/developer/community/wishes?scope=author&page=1&filter=active");
  await assert.rejects(adapter.wishes({filter:"moderation"}),/进度和页码/);
  await assert.rejects(adapter.wishes({page:0}),/进度和页码/);
  await assert.rejects(adapter.linked({link},a,item.name,"bee"),/重新选择/);
  await assert.rejects(adapter.pick({link:{...link,project:"1".repeat(32)}}),/重新选择/);
  item.revision++;await assert.rejects(pick(),/重新选择/);item.revision--;
  item.state="cancelled";await assert.rejects(pick(),/重新选择/);item.state="making";
  a.outfits.publisher_revision++;await assert.rejects(pick(),/重新选择/);a.outfits.publisher_revision--;
  p.draft.version_id="e".repeat(32);await assert.rejects(pick(),/版本不一致/);
  a.creatorRequests=false;await assert.rejects(pick(),/未开放/);
  a.creatorRequests=true;drafts.owner="other";await assert.rejects(pick(),/重新连接/);
  drafts.owner=a.owner;drafts.batch.running=true;await assert.rejects(pick(),/批量/);
});
