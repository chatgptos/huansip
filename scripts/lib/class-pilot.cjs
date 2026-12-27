// S1 check only. No login, upload, grant, or review calls. Local assets stay on this device.
const fs = require("node:fs");
const path = require("node:path");
const { ClassSource, pickDirectory } = require("./class-source.cjs");
const { ClassDrafts } = require("./class-drafts.cjs");
const { slots } = require("./classroom-target.cjs");
const { python, build } = require("./runtime.cjs");

const normalize = s => s.normalize("NFKC").replace(/\s+/gu, "").toLowerCase();
const isProject = id => typeof id === "string" && /^[0-9a-f]{32}$/.test(id);
const isDigest = s => typeof s === "string" && /^[a-f0-9]{64}$/.test(s);

// The pilot needs only duplicate keys. The data center projects the same
// validated pages into a different, public-only set of fields.
function pilotRow(p) {
  return {name:normalize(p.name), live:p.live === true && p.review_status === "published"};
}
async function publicList(get = fetch, {project=pilotRow, progress}={}) {
  const all = new Map();
  let pages, total;
  for (let page = 1; ; page++) {
    const url = "https://class.bjcwyuan.com/api/community-public/projects?page=" + page;
    const r = await get(url, {redirect:"error", credentials:"omit", signal:AbortSignal.timeout(8500)});
    if (r.status !== 200) throw Error("Class 公开目录读取失败");
    const data = await r.json();
    if (page === 1) { pages = data.pages; total = data.total; }
    if (!Number.isSafeInteger(pages) || pages < 1 || pages > 50 ||
        data.page !== page || data.pages !== pages || data.total !== total ||
        !Number.isSafeInteger(total) || total < 0 || !Array.isArray(data.items) ||
        data.items.length > 100 || all.size + data.items.length > total) throw Error("目录分页发生变化");
    for (const p of data.items) {
      if (!isProject(p.id) || all.has(p.id) || typeof p.name !== "string" || !normalize(p.name))
        throw Error("目录不完整");
      all.set(p.id,project(p));
    }
    progress?.(all.size,total);
    if (page === pages) break;
  }
  if (all.size !== total) throw Error("目录数量发生变化");
  return all;
}

function receipts(drafts) {
  const records = new Map();
  for (const status of drafts.tasks()) {
    const t = drafts.read(status.task);
    if (!isDigest(t.digest)) throw Error("本地任务缺少摘要，请先核对工作区");
    const remote = status.remote, verified = status.verifiedDraft;
    const id = isProject(status.projectId) ? status.projectId : null;
    const ok = !!(id && status.state === "saved" && verified?.projectId === id &&
      Number.isSafeInteger(verified.revision) && remote?.mapped === true &&
      Number.isSafeInteger(remote.revision) && remote.revision >= verified.revision &&
      Number.isFinite(Date.parse(remote.checkedAt)) && status.confirmed === 20 &&
      slots.every(slot => isDigest(t.received[slot])) && new Set(Object.values(t.received)).size === 20);
    // Never export author/session fields, raw responses, source paths, prompts or errors.
    const entry = {
      projectId:id, verified:ok, confirmed:status.confirmed,
      via:["ui","cli","batch"].includes(status.via) ? status.via : "other",
      revision:Number.isSafeInteger(remote?.revision) ? remote.revision : null,
      checkedAt:Number.isFinite(Date.parse(remote?.checkedAt)) ? new Date(remote.checkedAt).toISOString() : null,
      reviewStatus:/^[a-z_]{1,30}$/.test(remote?.status || "") ? remote.status : null,
    };
    const entries = records.get(t.digest) || [];
    entries.push(entry);
    records.set(t.digest,entries);
  }
  return records;
}

async function check(source, input, history, catalog = publicList, progress = ()=>{}) {
  const {items,warnings} = await source.list({only:input});
  if (warnings.length || !items.length || items.length > 200)
    throw Error("请选择有效的 Class 作品目录，单次至多 100 只及其配套 ZIP");
  const rows = [], byDigest = new Map();
  for (const item of items) {
    let pack;
    try { pack = await source.validate(item.id); } catch {}
    if (!pack || !isDigest(pack.digest) || pack.rows.length !== 20 ||
        !pack.fields?.name?.trim() || [...pack.fields.name].length > 60 || /[\x00-\x1f\x7f]/.test(pack.fields.name)) {
      rows.push({at:rows.length+1, result:"invalid"});
    } else {
      const row = {at:rows.length+1, name:pack.fields.name.trim(), digest:pack.digest};
      const group = byDigest.get(pack.digest) || [];
      group.push(row);
      byDigest.set(pack.digest,group);
      rows.push(row);
    }
    progress(rows.length,items.length);
  }
  if (byDigest.size > 100) throw Error("单次最多 100 只不同宠物，请按目录拆分");
  let records;
  try { records = await catalog(); } catch { records = null; }
  const names = new Map();
  for (const g of byDigest.values()) for (const key of new Set(g.map(r=>normalize(r.name))))
    names.set(key, (names.get(key) || 0) + 1);
  const selected = [], saved = new Set();
  for (const [digest,group] of byDigest) {
    const [first,...copies] = group;
    for (const copy of copies) { copy.result="duplicate"; copy.sameAs=first.at; }
    const keys = new Set(group.map(r=>normalize(r.name)));
    const ids = records ? [...records].filter(([,v])=>keys.has(v.name)).map(([id])=>id) : [];
    const existing = history.get(digest) || [];
    if (ids.length) first.publicNameMatches=ids;
    if (existing.length) {
      first.receipts=existing;
      first.result="check-original";
      if (existing.length === 1 && existing[0].verified) {
        const id=existing[0].projectId;
        first.result="saved";
        first.publicIdLive=records ? records.get(id)?.live === true : null;
        saved.add(id);
      }
    } else if (!records) first.result="catalog-unavailable";
    else if (ids.length || keys.size!==1 || names.get(normalize(first.name))>1) first.result="review-name";
    else {
      first.result="candidate";
      if (selected.length < 10) selected.push(first.at);
    }
  }
  return {schema_version:1, platform:"classroom", version:build.version, commit:build.commit,
    checkedAt:new Date().toISOString(), publicTotal:records?.size ?? null,
    sources:rows.length, distinct:byDigest.size, verifiedLocalIds:saved.size, uploads:0,
    proposed:[selected.slice(0,1),selected.slice(1,3),selected.slice(3)],rows};
}

function save(file, report) {
  if (path.extname(file).toLowerCase()!==".json") throw Error("请指定新的 JSON 文件");
  fs.writeFileSync(file, JSON.stringify(report,null,2)+"\n", {flag:"wx", mode:0o600});
}

async function main(home,source,out,pick) {
  process.env.PET_STUDIO_PYTHON ||= python();
  if (!source && pick) source=await pickDirectory();
  if (!source || !source.trim()) throw Error("请指定 --source 本机宠物素材目录");
  const root=fs.realpathSync(source);
  if (root===path.parse(root).root) throw Error("请勿选择整块磁盘");
  if (pick && !out) out="S1-Class-"+Date.now()+".json";
  const report=await check(new ClassSource(home),root,receipts(new ClassDrafts(home)),publicList,
    (i,n)=>{ if(i===1||i%10===0||i===n)console.error("本机校验",i,"/",n); });
  if (!out) console.log(JSON.stringify(report,null,2));
  else {
    save(out,report);
    console.log("结果",out);
    console.log("不同素材",report.distinct,"已核对本地作品号",report.verifiedLocalIds,"本次上传 0");
    const selected=report.proposed.flat().map(at=>report.rows[at-1].name);
    console.log("候选",selected.length,selected.join("、"));
    console.log("同名需核对",report.rows.filter(r=>r.result==="review-name").length,
      "原任务需处理",report.rows.filter(r=>r.result==="check-original").length,
      "校验未过",report.rows.filter(r=>r.result==="invalid").length);
  }
  if (report.publicTotal===null) {
    console.error("公开目录不完整，已保留本地结果，暂停推荐。");
    process.exitCode=2;
  }
}
module.exports={main,check,publicList,receipts,save};
