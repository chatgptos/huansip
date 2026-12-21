const fs = require("node:fs");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { setTimeout: sleep } = require("node:timers/promises");
const { ClassSource, sha } = require("./class-source.cjs");
const { ClassSession } = require("./class-session.cjs");
const { runDraft, saveJSON } = require("./publish-task.cjs");
const hex = /^[a-f0-9]{64}$/;
const projectId = /^[a-f0-9]{32}$/;
const now = () => new Date().toISOString();

function fieldsFor(input) {
  const fields = {};
  for (const [key, max] of Object.entries({ name: 60, summary: 600, author_name: 40, source_note: 2000 })) {
    const v = typeof input?.[key] === "string" ? input[key].trim() : "";
    if ((!v && key !== "source_note") || [...v].length > max || /[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(v))
      throw Error("请核对作品名、简介、署名和来源长度");
    fields[key] = v;
  }
  return fields;
}

function mapped(task, p) {
  const draft = p.draft;
  return Object.keys(task.received).length === 20 && draft &&
    Object.entries(task.received).every(([slot, digest]) => {
      const [group, level] = slot.split("-");
      return (group === "base" ? draft.images : draft.outfits?.academy)?.[level] === digest;
    });
}

// Preserve the author's successful first draft separately from the latest review state.
function verifiedDraft(task) {
  if (task.verifiedDraft?.projectId === task.projectId && task.projectId) return task.verifiedDraft;
  const r = task.remote;
  if (task.state === "saved" && r?.status === "draft" && r.mapped &&
      task.projectId && Object.keys(task.received).length === 20)
    return { projectId: task.projectId, revision: r.revision, checkedAt: r.checkedAt };
}

function inspect(task, p) {
  if (!projectId.test(p?.id) || p.id !== task.projectId || !Number.isInteger(p.revision) ||
      !p.review_status || !p.draft) throw Error("Class 作品回读无效");
  task.verifiedDraft ??= verifiedDraft(task);
  task.remote = { revision: p.revision, status: p.review_status,
    submissionId: p.submission_id || null, versionId: p.draft.version_id || null,
    live: typeof p.live === "boolean" ? p.live : null,
    visibility: p.visibility, checkedAt: now(), mapped: !!mapped(task, p) };
  return task.remote.mapped && Object.entries(task.fields).every(([k, v]) => p.draft[k] === v);
}

class ClassDrafts {
  constructor(home, api = new ClassSession(), source = new ClassSource(home)) {
    this.api = api;
    this.source = source;
    this.dir = path.join(home, "class-drafts");
    this.busy = false;
    this.grants = new Map();
    this.batch = new (require("./class-batch.cjs").ClassBatch)(home, this, fieldsFor);
  }

  file(id) {
    if (!hex.test(id)) throw Error("无效任务 ID");
    return path.join(this.dir, id + ".json");
  }

  read(id) {
    const file = this.file(id);
    if (!fs.existsSync(file)) throw Error("本机没有该任务");
    const task = JSON.parse(fs.readFileSync(file, "utf8"));
    if (task.id !== id || task.target !== "classroom" || (task.projectId && !projectId.test(task.projectId)))
      throw Error("任务与平台不匹配");
    return task;
  }

  write(task, state) {
    task.state = state;
    if (state === "saved") task.verifiedDraft ??= verifiedDraft(task);
    task.updatedAt = now();
    saveJSON(this.file(task.id), task);
  }

  status(id) {
    const t = this.read(id);
    const interrupted = !["saved", "failed"].includes(t.state) && this.active !== id;
    return { task: id, name: t.fields.name, source: t.source, target: t.target, via: t.via,
      state: interrupted ? "interrupted" : t.state, confirmed: Object.keys(t.received).length,
      current: t.current, projectId: t.projectId, verifiedDraft: verifiedDraft(t), remote: t.remote, error: t.error, updatedAt: t.updatedAt };
  }

  tasks() {
    if (!fs.existsSync(this.dir)) return [];
    return fs.readdirSync(this.dir).filter(n => /^[a-f0-9]{64}\.json$/.test(n))
      .map(n => this.status(n.slice(0, 64))).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async validate({ id }, preview) {
    const pack = await this.source.validate(id);
    const grant = this.grants.get(this.key(this.owner, pack.digest));
    const granted = !!(grant && grant.source === id && Date.now() < grant.until);
    return { ...pack, granted, rows: preview ? pack.rows : pack.rows.map(({ base64, ...r }) => r) };
  }

  forget() {
    this.owner = null;
    this.batch.permit = null;
    this.grants.clear();
  }

  async identity() {
    try { return await this.api.identify(); }
    catch (error) { if (error.status === 401) this.forget(); throw error; }
  }

  async connect() {
    const identity = await this.identity();
    if (this.owner !== identity.owner || !identity.canCreate) {
      this.grants.clear();
      this.batch.permit = null;
    }
    this.owner = identity.owner;
    const { owner, ...display } = identity;
    return display;
  }

  async author(write = true) {
    return (await this.authorInfo(write)).owner;
  }

  async authorInfo(write = true) {
    const expected = this.owner;
    if (!expected) throw Object.assign(Error("请先在工作台连接 Class 账号"), {status:401});
    const account = await this.identity();
    if (account.owner !== expected || this.owner !== expected) {
      this.forget();
      throw Error("登录身份已改变，请重新连接并核对账号");
    }
    if (write && !account.canCreate) {
      this.grants.clear();
      throw Object.assign(Error("该账号暂无开发协作创作权限"), {status:403});
    }
    return account;
  }

  key(owner, digest) { return sha("classroom:" + owner + ":" + digest); }

  manualVerified(owner) {
    return this.tasks().some(row => row.via === "ui" && row.state === "saved" &&
      row.remote?.mapped && row.verifiedDraft && this.read(row.task).owner === owner);
  }

  async grant(body) {
    const owner = await this.author();
    const p = await this.source.validate(body.id);
    if (p.digest !== body.digest) throw Error("图片已更改，请重新校验");
    const key = this.key(owner, p.digest);
    if (body.revoke) { this.grants.delete(key); return { granted: false }; }
    if (!this.manualVerified(owner)) throw Error("请先人工上传一只，确认 Class 回读 20 张和草稿状态");
    const fields = fieldsFor(body.fields);
    this.grants.set(key, { fields, source: p.id, until: Date.now() + 3600000 });
    return { granted: true, task: key };
  }

  lock() {
    if (this.busy) throw Error("正在处理另一份 Class 草稿");
    fs.mkdirSync(this.dir, { recursive: true });
    const lock = path.join(this.dir, "active.lock");
    try {
      fs.writeFileSync(lock, String(process.pid), { flag: "wx" });
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
      const pid = Number(fs.readFileSync(lock, "utf8"));
      if (pid > 0) {
        try { process.kill(pid, 0); }
        catch (e) {
          if (e.code === "ESRCH") {
            fs.unlinkSync(lock);
            return this.lock();
          }
        }
      }
      throw Error("同一目录已有 Class 任务运行");
    }
    this.busy = true;
    return () => { this.busy = false; this.active = null; fs.unlinkSync(lock); };
  }

  async start(body, via = "ui", expectedOwner) {
    const unlock = this.lock();
    let running = false;
    try {
      const prior = body.task ? this.read(body.task) : null;
      const pack = await this.source.validate(prior?.source || body.id);
      if (pack.digest !== (prior?.digest || body.digest)) throw Error("素材已变化，请重新校验，不能覆盖原稿");
      const {owner, quota} = await this.authorInfo(), id = this.key(owner, pack.digest);
      if (expectedOwner && expectedOwner !== owner) throw Error("请使用原 Class 作者账号");
      if (prior && (prior.id !== id || prior.owner !== owner)) throw Error("请使用原 Class 作者账号");
      const grant = this.grants.get(id);
      if (via === "cli" && (!grant || grant.source !== pack.id || grant.until < Date.now()))
        throw Error("请在工作台为这只宠物允许 CLI 存草稿");
      const old = prior || (fs.existsSync(this.file(id)) ? this.read(id) : null);
      if (old?.state === "saved") return this.status(id);
      const fields = prior?.fields || fieldsFor(via === "cli" ? grant.fields : body.fields);
      if (old && JSON.stringify(fields) !== JSON.stringify(old.fields))
        throw Error("已有同图任务，请按原任务继续，勿重复创建");
      const task = old || { id, target: "classroom", source: pack.id, digest: pack.digest,
        owner, via, fields, received: {}, marker: "huansip-" + randomUUID() };
      this.active = id;
      task.quota = quota ?? null;
      task.httpStatus = null;
      task.error = null;
      this.write(task, "checking");
      this.finished = this.transfer(task, pack).catch(error => {
        if (error.status === 401) this.forget();
        task.httpStatus = error.status || null;
        task.error = error.message;
        this.write(task, "failed");
      }).finally(unlock);
      running = true;
      return this.status(id);
    } finally { if (!running) unlock(); }
  }

  async refresh({ task: id }) {
    const release = this.lock();
    try {
      const task = this.read(id);
      if (!task.projectId) throw Error("尚无作品号，请从原任务继续核对建稿回执");
      if (await this.author(false) !== task.owner) throw Error("请使用原 Class 作者账号");
      const p = await this.api.detail(task.projectId);
      const verified = inspect(task, p);
      if (task.transfer) {
        task.transfer.remoteState = p.review_status;
        task.transfer.updatedAt = task.remote.checkedAt;
        task.transfer.phase = !verified ? "failed" : p.review_status === "draft" ? "saved" : "read-only";
      }
      if (verified) { task.error = null; task.current = null; }
      else if (task.state === "saved") task.error = "站内草稿或映射已变化，请到 Class 查看";
      this.write(task, verified ? "saved" : "failed");
      return this.status(id);
    } finally { release(); }
  }

  async ensureProject(t) {
    if (t.projectId) return;
    let project;
    if (t.creating) {
      // Class has no create idempotency key. A lost response must never trigger a second POST.
      for (let page = 1; page <= 10; page++) {
        const list = await this.api.list(page);
        if (!Number.isSafeInteger(list.pages) || list.pages > 10 || !Array.isArray(list.items))
          throw Error("原稿列表不完整，请到 Class 核对，禁止重复创建");
        for (const p of list.items) {
          if (p.summary !== t.marker) continue;
          if (project || p.name !== t.fields.name) throw Error("原稿标记不唯一或名称已改变，请到 Class 核对");
          project = p;
        }
        if (page >= list.pages) break;
      }
      if (!project) throw Error("创建结果待核对，未找到原标记，已阻止重复建稿");
    } else {
      if (t.quota?.remaining === 0)
        throw Object.assign(Error("Class 作者作品额度已满，请核对作者后台后从原任务继续"), {status:422});
      t.creating = true;
      this.write(t, "creating");
      try {
        project = await this.api.create({ name: t.fields.name, summary: t.marker, author_name: t.fields.author_name });
      } catch (e) {
        if ([401, 403, 413, 422, 429].includes(e.status)) t.creating = false;
        throw e;
      }
    }
    if (!projectId.test(project?.id) || !Number.isInteger(project.revision) ||
        (t.creating && project.review_status !== "draft")) throw Error("未确认真实作品 ID");
    t.projectId = project.id;
    t.revision = project.revision;
    this.write(t, "checking");
  }

  async transfer(t, pack) {
    const service = this;
    let saved;
    const adapter = {
      async open() {
        await service.ensureProject(t);
        const p = await service.api.detail(t.projectId);
        if (inspect(t, p)) {
          saved = p;
          return {readOnly:true};
        }
        if (p.live || p.has_public_version || ["published","preview"].includes(p.visibility))
          throw Error("作品已有公开版本，只允许查看，请核对原稿");
        if (p.revision !== t.revision || p.review_status !== "draft" || p.draft.summary !== t.marker ||
            Object.keys(p.draft.images || {}).length || Object.keys(p.draft.outfits?.academy || {}).length)
          throw Error("原稿已被编辑或送审，停止写入");
        return {};
      },
      // Class decodes and re-encodes the original. Compare the server's digest
      // with its own saved draft mapping, not the hash of the input file.
      confirmedHash: row => t.received[row.slot],
      async put(row) {
        let asset;
        for (let attempt=0; ;attempt++) {
          try { asset = await service.api.upload(t.projectId, row); break; }
          catch (e) {
            if (e.status !== 429 || attempt >= 2) throw e;
            await sleep(2500 * (attempt + 1));
          }
        }
        if (!hex.test(asset.sha256) || asset.width !== row.width || asset.height !== row.height)
          throw Error(row.slot + " 的服务器摘要或尺寸异常");
        if (Object.values(t.received).includes(asset.sha256)) throw Error(row.slot + " 转码后与其他图片重复");
        t.received[row.slot] = asset.sha256;
      },
      async save() {
        const images = {}, academy = {};
        for (const row of pack.rows) {
          const [group, level] = row.slot.split("-");
          (group === "base" ? images : academy)[level] = t.received[row.slot];
        }
        if (await service.author() !== t.owner) throw Error("Class 账号已变化");
        await service.api.save(t.projectId, { ...t.fields, revision: t.revision, images,
          outfits: { academy }, license_accepted: false });
      },
      async verify() {
        const actual = saved || await service.api.detail(t.projectId);
        if (!inspect(t, actual) || (!saved && (actual.review_status !== "draft" || actual.revision <= t.revision ||
          actual.live || actual.has_public_version || ["published","preview"].includes(actual.visibility))))
          throw Error("站点未确认完整草稿，请刷新原作品");
        return {id:actual.id,state:actual.review_status};
      }
    };
    return runDraft({record:t,platform:t.target,taskId:t.id,digest:pack.digest,rows:pack.rows,adapter,
      persist:(phase,current)=>{
        t.current=current;
        if (phase==="saved" || phase==="read-only") this.complete(t);
        else this.write(t,phase);
      }});
  }
  complete(t) {
    this.grants.delete(t.id);
    t.current = null;
    this.write(t, "saved");
  }

  async dispatch(action, body, channel = "ui") {
    if (action.startsWith("batch")) return this.batch.dispatch(action, body, channel);
    if ((this.batch.running || this.batch.pending) && !["status", "validate"].includes(action)) throw Error("请先暂停当前批次并等待本只完成");
    if (action === "list") return this.source.list();
    if (action === "validate") return this.validate(body, channel === "ui");
    if (action === "status") return body.task ? this.status(body.task) : this.tasks();
    if (action === "refresh") return this.refresh(body);
    if (action === "start" || action === "resume") {
      if (action === "resume" ? !body.task : !!body.task) throw Error("任务参数不匹配");
      return this.start(body, channel);
    }
    if (channel !== "ui") throw Error("CLI 无此操作权限");
    if (this.busy) throw Error("正在处理 Class 任务，请稍后再试");
    if (action === "images") return this.source.images(body);
    if (action === "choose") return this.source.choose(body.kind);
    if (action === "login") {
      this.forget();
      return this.api.open();
    }
    if (action === "connect") return this.connect();
    if (action === "grant") return this.grant(body);
    if (action === "disconnect") {
      this.forget();
      return this.api.disconnect();
    }
    throw Error("未知 Class 草稿操作");
  }
}
module.exports = { ClassDrafts };
