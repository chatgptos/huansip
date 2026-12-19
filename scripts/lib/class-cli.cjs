const fs = require("node:fs");
const path = require("node:path");
const { setTimeout: sleep } = require("node:timers/promises");
const actions = ["list", "validate", "start", "status", "refresh", "retry", "resume", "batchstatus", "batchstart"];

async function runClass(home, action, { id, digest, task, wait } = {}) {
  if (!actions.includes(action)) throw Error("只允许 Class 草稿查询、校验、上传和续传");
  if (["validate", "start"].includes(action) && !/^[a-f0-9]{24}$/.test(id))
    throw Error("需要 class-list 返回的本机 --id");
  if (["start","batchstart"].includes(action) && !/^[a-f0-9]{64}$/.test(digest))
    throw Error("需要 class-validate 返回的 --digest");
  if ((task || ["retry", "resume", "refresh", "batchstart"].includes(action)) && !/^[a-f0-9]{64}$/.test(task))
    throw Error("需要 --task 任务号");
  const file = path.join(home, "server.json");
  if (!fs.existsSync(file)) throw Error("请先在同一工作区启动 huansip");
  const server = JSON.parse(fs.readFileSync(file, "utf8"));
  if (!Number.isInteger(server.port) || server.port < 1 || server.port > 65535 ||
      path.resolve(server.workspace) !== path.resolve(home))
    throw Error("本机工作区与服务不一致");
  const base = "http://127.0.0.1:" + server.port;
  async function request(route, options) {
    const r = await fetch(base + route, { ...options, redirect: "error", signal: AbortSignal.timeout(60000) })
      .catch(() => { throw Error("本机服务未响应，请检查工作台并查询原任务"); });
    const data = await r.json();
    if (!r.ok) throw Error(data.error || "工作台请求失败");
    return data;
  }
  const { csrf, doctor } = await request("/api/state");
  if (!csrf || path.resolve(doctor.workspace) !== path.resolve(home)) throw Error("工作台身份不匹配");
  const call = (method, input) => request("/api/classroom/" + method, {
    method: "POST", headers: { "Content-Type": "application/json", "X-Studio-CSRF": csrf, "X-Studio-Client": "cli" },
    body: JSON.stringify(input),
  });
  if (action.startsWith("batch")) {
    const batch = await call(action, {task,digest});
    if (!wait || action !== "batchstart") return batch;
    for (;;) {
      await sleep(1500);
      const status = await call("batchstatus", {task});
      if (!status.active) {
        if (status.state !== "complete") process.exitCode=2;
        return status;
      }
    }
  }
  const input = action === "start" ? { id, digest } : action === "validate" ? { id } : { task };
  let result = await call(action === "retry" ? "resume" : action, input);
  if (wait && result.task) {
    while (!["saved", "failed", "interrupted"].includes(result.state)) {
      await sleep(900);
      result = await call("status", { task: result.task });
    }
    if (result.state !== "saved") process.exitCode = 2;
  }
  return result;
}
module.exports = { runClass, actions };
