const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { ClassDrafts } = require("../scripts/lib/class-drafts.cjs");
const { ClassSession } = require("../scripts/lib/class-session.cjs");
const { sha } = require("../scripts/lib/class-source.cjs");
const { slots } = require("../scripts/lib/classroom-target.cjs");

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "draft-test-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const fields = { name: "测试", author_name: "离线", summary: "无外部请求", source_note: "测试输入" };
  const pack = { id: "demo", fields, digest: sha("demo"),
    rows: slots.map(slot => ({ slot, width: 512, height: 512, base64: "fixture" })) };
  const source = { validate: async () => pack };
  const api = {
    owner: "account-1", creates: 0, uploads: [], saves: 0,
    async identify() { return { owner: this.owner, canCreate: true }; },
    async create(meta) {
      this.creates++;
      const draft = { ...meta, images: {}, outfits: { academy: {} } };
      this.p = { id: "a".repeat(32), revision: 1, review_status: "draft", draft, ...meta };
      if (this.lostCreate) throw Error("lost POST");
      return this.p;
    },
    async list() { return { items: this.p ? [this.p] : [], pages: 1 }; },
    async detail(id) { assert.equal(id, this.p.id); return this.p; },
    async upload(id, row) {
      assert.equal(id, this.p.id);
      if (this.failAt === this.uploads.length) throw Error("network");
      this.uploads.push(row.slot);
      return { sha256: sha(this.duplicate ? "same" : row.slot), width: 512, height: 512 };
    },
    async save(id, draft) {
      this.saves++;
      assert.equal(draft.license_accepted, false);
      assert.equal(draft.revision, this.p.revision);
      assert.equal(Object.keys(draft.images).length, 10);
      assert.equal(Object.keys(draft.outfits.academy).length, 10);
      this.p.draft = draft;
      this.p.revision++;
      if (this.lostSave) throw Error("lost PUT");
    },
  };
  const open = async () => {
    const service = new ClassDrafts(dir, api, source);
    await service.connect();
    return service;
  };
  const body = { id: pack.id, digest: pack.digest, fields };
  return { api, open, body, pack, dir };
}

test("manual draft: wait for GET, 20 server hashes, no duplicate on repeat", async t => {
  const { api, open, body, dir } = fixture(t);
  const s = await open();
  const { task } = await s.start(body);
  await s.finished;
  const result = s.status(task);
  assert.equal(result.state, "saved");
  const transfer = s.read(task).transfer;
  assert.equal(transfer.platform,"classroom");
  assert.equal(transfer.taskId,task);
  assert.equal(transfer.digest,body.digest);
  assert.equal(transfer.phase,"saved");
  assert.equal(transfer.remoteState,"draft");
  assert.equal(transfer.projectId,result.projectId);
  assert.equal(Object.keys(transfer.confirmed).length,20);
  assert.equal(transfer.confirmed["base-1"],sha("base-1"));
  assert.equal(result.remote.mapped, true);
  assert.equal(api.p.draft.images["1"], sha("base-1"));
  assert.equal(api.p.draft.outfits.academy["10"], sha("academy-10"));
  await s.start(body);
  assert.equal(api.creates, 1);
  assert.equal(api.uploads.length, 20);
  assert.equal(api.saves, 1);
  api.p.review_status = "pending";
  assert.equal((await s.refresh({ task })).remote.status, "pending");
  assert.equal(s.read(task).transfer.remoteState,"pending");
  assert(!fs.readFileSync(path.join(dir, "class-drafts", task + ".json"), "utf8").includes("fixture"));
});

test("zero author allowance stops new drafts but allows original ID recovery and existing uploads", async t => {
  const {api,open,body}=fixture(t);
  api.identify=async()=>({owner:api.owner,canCreate:true,quota:{remaining:api.remaining}});
  api.remaining=0;
  const s=await open(), job=await s.start(body);
  await s.finished;
  assert.equal(api.creates,0);
  assert.equal(s.read(job.task).httpStatus,422);
  api.remaining=1;
  api.lostCreate=true;
  await s.start(job);
  await s.finished;
  api.remaining=0;
  api.failAt=2;
  await s.start(job);
  await s.finished;
  assert.equal(s.status(job.task).confirmed,2);
  api.failAt=-1;
  await s.start(job);
  await s.finished;
  assert.equal(s.status(job.task).state,"saved");
  assert.equal(api.creates,1);
  assert.equal(api.uploads.length,20);
});

test("422 read-only preflight checks author, allowance and name without opening files or writing checkpoints", async t => {
  const {api,open,body}=fixture(t);
  let create=api.create;
  api.create=async()=>{ throw Object.assign(Error("Class HTTP 422"),{status:422}); };
  const s=await open(), {task}=await s.start(body);
  await s.finished;
  api.create=create;
  const file=s.file(task), original=fs.readFileSync(file);
  const validate=s.source.validate;
  s.source.validate=()=>assert.fail("no local image reads");
  const probe=async()=> (await s.dispatch("refresh",{task},"cli")).preflight;
  assert.equal((await probe()).next,"hold");
  api.identify=async()=>({owner:api.owner,canCreate:true,quota:{remaining:api.remaining}});
  api.remaining=0;
  assert.match((await probe()).message,/已满/);
  api.remaining=10;
  assert.equal((await probe()).next,"create");
  api.list=async()=>({page:1,pages:1,total:2,items:[]});
  assert.match((await probe()).message,/不完整/);
  api.list=async()=>({page:1,pages:1,total:1,items:[{id:"b".repeat(32),name:"测 试"}]});
  assert.match((await probe()).message,/同名/);
  api.owner="other";
  await assert.rejects(probe(),/身份已改变/);
  assert.deepEqual(fs.readFileSync(file),original);
  assert.equal(api.creates+api.uploads.length+api.saves,0);
  s.source.validate=validate;
  api.owner="account-1";
  await s.connect();
  await s.start({task});await s.finished;
  assert.match(s.status(task).error,/同名/);
  assert.equal(api.creates,0);
  api.list=async()=>({page:1,pages:1,total:0,items:[]});
  await s.start({task});await s.finished;
  assert.equal(api.creates,1);
  assert.equal(s.status(task).confirmed,20);
});

test("lost reply can be inspected at zero allowance without binding an ID or changing the intended action", async t => {
  const {api,open,body}=fixture(t);
  api.lostCreate=true;
  const s=await open(),{task}=await s.start(body);await s.finished;
  api.identify=async()=>({owner:api.owner,canCreate:true,quota:{remaining:0}});
  const before=fs.readFileSync(s.file(task));
  const {preflight}=await s.refresh({task});
  assert.equal(preflight.next,"resume");
  assert.equal(preflight.projectId,api.p.id);
  assert.deepEqual(fs.readFileSync(s.file(task)),before);
  api.p.live=true;
  assert.equal((await s.refresh({task})).preflight.next,"hold");
  api.p.live=false;
  api.p.revision++;
  await s.start({task,expected:preflight});await s.finished;
  assert.match(s.status(task).error,/重新核对/);
  assert.equal(api.uploads.length,0);
  await s.start({task,expected:(await s.refresh({task})).preflight});await s.finished;
  assert.equal(api.creates,1);
  assert.equal(s.status(task).state,"saved");
});

test("Class refuses an empty revision of a previously public project even with the same marker", async t => {
  const {api,open,body}=fixture(t);
  const s=await open();
  api.failAt=0;
  const job=await s.start(body);
  await s.finished;
  api.failAt=-1;
  api.p.has_public_version=true;
  await s.start(job);
  await s.finished;
  assert.match(s.status(job.task).error,/已有公开版本/);
  assert.equal(api.uploads.length,0);
  assert.equal(api.saves,0);
});

test("ambiguous Class marker does not pick one of the drafts after a lost reply", async t => {
  const {api,open,body}=fixture(t);
  api.lostCreate=true;
  const s=await open(),job=await s.start(body);
  await s.finished;
  api.list=async page=>({pages:2,items:[{...api.p,id:String(page).repeat(32)}]});
  await s.start(job);
  await s.finished;
  assert.match(s.status(job.task).error,/标记不唯一/);
  assert.equal(api.creates,1);
  assert.equal(api.uploads.length,0);
});

test("resume after slot 7 fails and service restarts, reject cross-account retry", async t => {
  const { api, open, body } = fixture(t);
  const s = await open();
  api.failAt = 6;
  const job = await s.start(body);
  await s.finished;
  assert.equal(s.status(job.task).confirmed, 6);
  const legacy=s.read(job.task);
  assert.equal(legacy.transfer.phase,"failed");
  assert.equal(Object.keys(legacy.transfer.confirmed).length,6);
  delete legacy.transfer;
  s.write(legacy,"failed"); // rc.2 receipt
  api.failAt = -1;
  api.owner = "other";
  await assert.rejects((await open()).start(job), /原 Class/);
  api.owner = "account-1";
  const restarted = await open();
  await restarted.start(job);
  await restarted.finished;
  assert.equal(restarted.status(job.task).state, "saved");
  assert.equal(api.creates, 1);
  assert.equal(api.uploads.length, 20);
  assert.equal(new Set(api.uploads).size, 20);
});

test("lost create and save replies recover by reading, never repeating mutations", async t => {
  const { api, open, body } = fixture(t);
  const s = await open();
  api.lostCreate = api.lostSave = true;
  const job = await s.start(body);
  await s.finished;
  assert.equal(s.status(job.task).state, "failed");
  await s.start(job);
  await s.finished;
  assert.equal(s.status(job.task).confirmed, 20);
  await s.start(job);
  await s.finished;
  assert.equal(s.status(job.task).state, "saved");
  assert.equal(api.creates, 1);
  assert.equal(api.saves, 1);
  assert.equal(api.uploads.length, 20);
});

test("changed images, server duplicates, revision conflicts and concurrent jobs are blocked", async t => {
  const { api, open, body, pack } = fixture(t);
  const s = await open();
  await assert.rejects(s.start({ ...body, digest: "stale" }), /变化/);
  assert.equal(api.creates, 0);
  api.duplicate = true;
  const starting = s.start(body);
  await assert.rejects(s.start(body), /另一份/);
  const job = await starting;
  await s.finished;
  assert.match(s.status(job.task).error, /重复/);
  api.p.revision++;
  await s.start(job);
  await s.finished;
  assert.match(s.status(job.task).error, /编辑/);
  pack.digest = sha("changed");
  await assert.rejects(s.start(job), /素材/);
  assert.equal(api.saves, 0);
});

test("Class session restricts calls to the site, reports status, never returns login token", async () => {
  const s = new ClassSession();
  const origin = "https://class.bjcwyuan.com";
  s.page = { isClosed: () => false, url: () => origin, async evaluate(fn, args) {
    return require("node:vm").runInNewContext("("+fn+")(args)", { URL, AbortSignal, args, location:{origin},
      fetch: async (url, options) => {
        assert.equal(options.redirect, "error");
        assert.equal(new URL(url).origin, origin);
        const user = { id: "me", username: "author" };
        return { status: 200, ok: true, async json() {
          return url.endsWith("/me") ? { user, token: "private" } : { can_create: true };
        }};
      }
    });
  }};
  assert(!JSON.stringify(await s.identify()).includes("private"));
  await s.disconnect();
  await assert.rejects(s.identify(), /登录/);
});

test("CLI limited to one authorized digest after first manual success", async t => {
  const { api, open, body, pack } = fixture(t);
  const s = await open();
  await assert.rejects(s.dispatch("grant", body, "cli"), /权限/);
  await assert.rejects(s.dispatch("grant", body), /人工/);
  await s.start(body);
  await s.finished;
  pack.digest = body.digest = sha("next");
  await assert.rejects(s.start(body, "cli"), /允许 CLI/);
  await s.grant(body);
  await s.start({ ...body, fields: { name: "ignored" } }, "cli");
  await s.finished;
  assert.equal(api.creates, 2);
  assert.equal(api.p.draft.name, body.fields.name);
  assert.equal(s.tasks()[0].via, "cli");
  await assert.rejects(s.start(body, "cli"), /允许 CLI/);
});

test("verified manual draft remains eligible after review, publication and restart", async t => {
  const { api, open, body, pack, dir } = fixture(t);
  const s = await open();
  const { task } = await s.start(body);
  await s.finished;
  const old = s.read(task);
  assert.equal(old.remote.status, "draft");
  // Simulate a receipt created by the previous workbench.
  delete old.verifiedDraft;
  fs.writeFileSync(path.join(dir, "class-drafts", task + ".json"), JSON.stringify(old));
  api.p.review_status = "pending";
  api.p.submission_id = "submission-1";
  api.p.revision++;
  const pending = await s.refresh({ task });
  assert.equal(pending.remote.status, "pending");
  assert.equal(s.manualVerified(api.owner), true);
  assert.equal(pending.verifiedDraft.revision, 2);
  api.p.review_status = "published";
  api.p.visibility = "published";
  api.p.live = true;
  api.p.revision++;
  const current = await s.refresh({ task });
  assert.equal(current.remote.live, true);
  assert.equal(current.remote.submissionId, "submission-1");
  assert.deepEqual(current.verifiedDraft, pending.verifiedDraft);
  pack.digest = body.digest = sha("second");
  const reopened = await open();
  assert.equal((await reopened.grant(body)).granted, true);
  assert.equal(reopened.manualVerified("unrelated"), false);
  assert.equal(api.creates, 1);
  assert.equal(api.saves, 1);
});
