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
