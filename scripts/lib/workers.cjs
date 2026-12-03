// Local authoring workers, not an AI model server or a business database.
const fs = require("node:fs"),
  path = require("node:path"),
  crypto = require("node:crypto");
const { fail } = require("./store.cjs"),
  now = () => new Date().toISOString();
const text = (v, n = 600) => (typeof v === "string" ? v.trim().slice(0, n) : "");
class Workers {
  constructor(store) {
    this.store = store;
    this.file = path.join(store.home, "workers.json");
  }
  read() {
    if (!fs.existsSync(this.file)) return { version: 1, workers: [] };
    if (fs.lstatSync(this.file).isSymbolicLink()) fail("工作状态文件不允许链接", 403);
    const d = JSON.parse(fs.readFileSync(this.file, "utf8"));
    if (d.version !== 1 || !Array.isArray(d.workers)) fail("工作状态格式无效");
    return d;
  }
  save(data) {
    const temp = this.file + "." + crypto.randomUUID() + ".tmp";
    try {
      fs.writeFileSync(temp, JSON.stringify(data, null, 2) + "\n", { flag: "wx", mode: 0o600 });
      fs.renameSync(temp, this.file);
    } finally {
      if (fs.existsSync(temp)) fs.unlinkSync(temp);
    }
  }
  note(w, message, level = "info") {
    w.lastSeenAt = now();
    w.logs.push({
      id: crypto.randomUUID(),
      at: w.lastSeenAt,
      message: text(message),
      level: ["info", "warn", "error"].includes(level) ? level : "info",
    });
    w.logs = w.logs.slice(-20);
  }
  worker(data, id) {
    const w = data.workers.find((w) => w.id === id);
    if (!w) fail("AI工作位不存在，请先work领取", 404);
    return w;
  }
  assignment(w, p, j, resume = false) {
    return {
      state: resume ? "resume" : "claimed",
      workerId: w.id,
      projectId: p.id,
      lease: j.lease,
      projectRevision: p.revision,
      job: {
        ...this.store.status(p).jobs.find((x) => x.id === j.id),
        references: this.store
          .status(p)
          .jobs.find((x) => x.id === j.id)
          .references.map((a) => ({ ...a, localFile: this.store.assetFile(p, a) })),
      },
      note: resume
        ? "继续原任务；存在平台ID时先查原任务，不重新付费。"
        : "使用真实生成工具；上传后仍须原尺寸检查和审核，不自动付款或上线。",
    };
  }
  claimNext(input = {}) {
    return this.store.lock(() => {
      if (input.kind && !["image", "video"].includes(input.kind)) fail("制作类型仅支持image/video");
      const data = this.read();
      let w;
      if (input.workerId) {
        w = this.worker(data, input.workerId);
        if (w.current) {
          const p = this.store.read(w.current.projectId),
            j = p.jobs.find((j) => j.id === w.current.jobId);
          if (
            j &&
            j.workerId === w.id &&
            j.lease === w.current.lease &&
            !["completed", "rejected"].includes(j.status)
          ) {
            if (input.lease !== j.lease) fail("继续原工作位须提供原lease", 409);
            w.connected = true;
            this.note(w, "恢复原任务：" + j.label);
            this.save(data);
            return this.assignment(w, p, j, true);
          }
          w.current = null;
        }
      } else {
        if (data.workers.length >= 32) fail("工作位已满，请用已有workerId继续", 409);
        w = {
          id: crypto.randomUUID(),
          name: text(input.worker, 80) || "local-ai",
          connected: true,
          current: null,
          startedAt: now(),
          lastSeenAt: now(),
          logs: [],
        };
        data.workers.push(w);
      }
      const projects = input.projectId ? [this.store.read(input.projectId)] : this.store.list();
      let chosen;
      for (const p of projects) {
        const j = p.jobs.find(
          (j) =>
            j.status === "queued" &&
            !j.supersededBy &&
            (!input.kind || j.kind === input.kind) &&
            this.store.ready(p, j),
        );
        if (j) {
          chosen = { p, j };
          break;
        }
      }
      if (!chosen) {
        w.connected = true;
        this.note(w, "暂无可执行任务；检查参考图审核或在途平台任务。");
        this.save(data);
        return { state: "idle", workerId: w.id, note: "没有自动重开在途或已完成的任务。" };
      }
      const { p, j } = chosen;
      j.worker = w.name;
      j.workerId = w.id;
      j.status = "claimed";
      j.claimedAt = now();
      j.lease = crypto.randomUUID();
      w.connected = true;
      w.current = { projectId: p.id, jobId: j.id, lease: j.lease };
      this.note(w, "领取 " + p.name + " · " + j.label);
      this.store.save(p, { type: "claimed", jobId: j.id, worker: w.name, workerId: w.id });
      this.save(data);
      return this.assignment(w, p, j);
    });
  }
  touch(input = {}, finish = false) {
    return this.store.lock(() => {
      const data = this.read(),
        w = this.worker(data, input.workerId);
      if (w.current) {
        if (input.lease !== w.current.lease) fail("工作位lease不匹配", 409);
        const p = this.store.read(w.current.projectId),
          j = p.jobs.find((j) => j.id === w.current.jobId);
        if (!j || j.workerId !== w.id || j.lease !== input.lease) fail("任务归属已变化", 409);
        if (j.status === "completed") w.current = null;
      }
      w.connected = !finish;
      this.note(
        w,
        text(input.message) ||
          (finish ? "AI会话结束；未完成任务保持原归属，未重新排队。" : "AI更新工作状态"),
        input.level,
      );
      this.save(data);
      return {
        workerId: w.id,
        current: w.current ? { projectId: w.current.projectId, jobId: w.current.jobId } : null,
        connected: w.connected,
      };
    });
  }
  activity() {
    const d = this.read(),
      time = Date.now();
    return {
      at: now(),
      workers: d.workers.map((w) => ({
        id: w.id,
        name: w.name,
        lastSeenAt: w.lastSeenAt,
        connected: w.connected,
        active: w.connected && time - Date.parse(w.lastSeenAt) < 90000,
        state: w.current
          ? w.connected && time - Date.parse(w.lastSeenAt) < 90000
            ? "working"
            : "waiting"
          : "idle",
        current: w.current ? { projectId: w.current.projectId, jobId: w.current.jobId } : null,
      })),
      logs: d.workers
        .flatMap((w) => w.logs.map((e) => ({ ...e, workerId: w.id, worker: w.name })))
        .sort((a, b) => b.at.localeCompare(a.at))
        .slice(0, 40),
    };
  }
}
module.exports = { Workers };
