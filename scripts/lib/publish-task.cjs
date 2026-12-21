// One sequential draft runner. Adapters own identity, transport, remote hash
// semantics and consent. The runner never submits for review or calls a model.
const fs = require("node:fs");
const { randomUUID } = require("node:crypto");
const hex = /^[0-9a-f]{64}$/;

function saveJSON(file, record) {
  if (fs.existsSync(file) && !fs.lstatSync(file).isFile()) throw Error("断点路径无效");
  const tmp = file + "." + randomUUID() + ".part";
  fs.writeFileSync(tmp, JSON.stringify(record), {flag:"wx", mode:0o600, flush:true});
  fs.renameSync(tmp, file);
}

// Normalized local view embedded in the existing private receipt. Does not store
// credentials, author names, local paths, buffers or a guessed public status.
async function runDraft({ record, platform, taskId, digest, rows, adapter, persist }) {
  const slots = new Set(rows.map(r=>r.slot));
  if (!taskId || !platform || !hex.test(digest) || !slots.size || slots.size !== rows.length ||
      rows.some(r=>!/^[-_a-z0-9]+$/i.test(r.slot))) throw Error("任务或素材清单无效");
  const prior = record.transfer;
  if (prior && (prior.version !== 1 || prior.platform !== platform || prior.taskId !== taskId ||
      prior.digest !== digest || prior.total !== rows.length ||
      (prior.projectId && prior.projectId !== record.projectId))) throw Error("平台、任务或原稿不一致，停止写入");
  const transfer = record.transfer = {version:1, platform, taskId, digest, total:rows.length,
    projectId:record.projectId || null, confirmed:{...prior?.confirmed}, phase:"checking"};
  function checkpoint(phase, current = null) {
    if (transfer.projectId && transfer.projectId !== record.projectId) throw Error("原作品号变化，停止写入");
    transfer.projectId = record.projectId || null;
    transfer.phase = phase;
    transfer.current = current;
    transfer.updatedAt = new Date().toISOString();
    persist(phase, current);
  }
  function confirmed(row) {
    const remote = adapter.confirmedHash(row);
    if (remote != null && !hex.test(remote)) throw Error("素材回执无效");
    if (transfer.confirmed[row.slot] && transfer.confirmed[row.slot] !== remote)
      throw Error("已确认的素材与原回执不一致，请核对原作品");
    if (remote) transfer.confirmed[row.slot] = remote;
    return !!remote;
  }
  try {
    checkpoint("checking");
    const {readOnly = false} = await adapter.open();
    if (!record.projectId) throw Error("尚未确认平台作品号");
    checkpoint("checking");
    // Reconcile every slot before the first write, including lost responses.
    const missing = rows.filter(row=>!confirmed(row));
    if (readOnly && missing.length) throw Error("非可写作品缺少素材，停止操作");
    for (const row of missing) {
      if (confirmed(row)) continue;
      checkpoint("uploading", row.slot);
      await adapter.put(row);
      if (!confirmed(row)) throw Error("未回读到本次素材，保留原任务");
      checkpoint("uploading");
    }
    if (!readOnly && adapter.save) {
      checkpoint("saving");
      await adapter.save();
    }
    checkpoint("verifying");
    const result = await adapter.verify();
    if (result.id !== record.projectId || !rows.every(confirmed)) throw Error("平台作品或文件回读不完整");
    transfer.remoteState = result.state;
    checkpoint(result.state === "draft" ? "saved" : "read-only");
    return result;
  } catch (e) {
    transfer.errorStatus = Number.isInteger(e.status) ? e.status : null;
    checkpoint("failed", transfer.current);
    throw e;
  }
}
module.exports={runDraft,saveJSON};
