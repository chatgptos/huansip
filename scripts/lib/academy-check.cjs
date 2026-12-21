// Read one local edition only. No exports, credentials, tickets or platform calls.
const fs = require("node:fs");
const crypto = require("node:crypto");
const { fail } = require("./store.cjs");
const { labels, videos } = require("./prompts.cjs");
const { sha } = require("./media.cjs");
const { official } = require("../academy-agent.cjs");
const forms = ["egg", "baby", "juvenile", "adult", "ultimate"];
const slots = [...forms, ...videos];
const pending = new WeakSet();

async function checkFile(store, p, asset) {
  try {
    const file = store.assetFile(p, asset);
    const stat = await fs.promises.stat(file);
    if (!stat.isFile() || stat.size !== asset.bytes || !stat.size || stat.size > 32 * 1024 * 1024)
      return "size";
    const hash = crypto.createHash("sha256");
    for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
    return hash.digest("hex") === asset.sha256 ? "ok" : "changed";
  } catch { return "unreadable"; }
}

async function checkEdition(store, id, revision) {
  if (pending.has(store)) fail("正在核对另一份学院作品，请稍候", 409);
  pending.add(store);
  try {
    const p = store.read(id);
    if (p.id !== id || (p.target && p.target !== "academy")) fail("请选择学院本机作品");
    if (revision !== undefined && p.revision !== revision) fail("作品版本已变化，请刷新进度", 409);
    const saved = p.status === "published" && p.published;
    const frozen = saved ? store.publishedAssets(p) : [];
    const rows = [];
    let newer = false;
    for (const slot of slots) {
      const kind = forms.includes(slot) ? "image" : "video";
      const latest = store.current(p, kind, slot);
      const a = saved ? frozen.find(x => x.kind === kind && x.slot === slot) : latest;
      if (saved && latest?.id !== a?.id) newer = true;
      const row = {slot, kind, label:labels[slot], state:"missing"};
      if (a) {
        row.state = a.review?.state === "approved" ? await checkFile(store, p, a)
          : a.review?.state === "rejected" ? "rejected" : "pending";
        if (row.state === "ok") Object.assign(row, {
          assetId:a.id, sha256:a.sha256, bytes:a.bytes, width:a.width, height:a.height,
        });
      }
      rows.push(row);
    }
    const current = store.read(id);
    if (current.revision !== p.revision || current.published?.id !== p.published?.id)
      fail("核对期间版本已改变，请刷新进度后再试", 409);
    const good = rows.filter(r => r.state === "ok");
    const complete = good.length === slots.length && new Set(good.map(r=>r.sha256)).size === slots.length;
    const ready = !!saved && complete && frozen.length === slots.length;
    return { id, revision:p.revision, localVersion:saved ? saved.version : null,
      checkedAt:new Date().toISOString(), origin:official, newer, ready, rows,
      images:good.filter(r=>r.kind==="image").length, videos:good.filter(r=>r.kind==="video").length,
      manifestSha256:ready ? sha(store.publicationRecord(p, frozen).bytes) : null };
  } finally { pending.delete(store); }
}

module.exports = { checkEdition };
