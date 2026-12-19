const fs = require("node:fs");
const path = require("node:path");
const { execFile } = require("node:child_process");
const { createHash } = require("node:crypto");
const sha = (data) => createHash("sha256").update(data).digest("hex");

function probe(input) {
  return new Promise((resolve, reject) => {
    const proc = execFile(process.env.PET_STUDIO_PYTHON || "python",
      ["-I", path.join(__dirname, "../class-pack.py")],
      { windowsHide: true, timeout: input.action === "choose" ? 180000 : 45000, maxBuffer: 18 * 1024 * 1024 },
      (err, output) => {
        if (err) return reject(Error("无法读取素材，请检查 Python、Pillow 与目录大小"));
        try {
          const result = JSON.parse(output);
          if (result.error) throw Error(result.error);
          resolve(result);
        } catch (error) { reject(error); }
      });
    proc.stdin.on("error", () => {});
    proc.stdin.end(JSON.stringify(input));
  });
}

class ClassSource {
  constructor(home, roots) {
    this.projects = path.join(home, "projects");
    this.roots = roots;
    this.config = path.join(__dirname, "../../class-sources.local.json");
    this.selection = path.join(home, "class-sources.local.json");
    this.items = new Map();
  }

  async choose(kind) {
    if (!["zip", "directory"].includes(kind)) throw Error("请选择 ZIP 或目录");
    const { selected } = await probe({ action: "choose", kind });
    if (!selected) return { canceled: true };
    const root = fs.realpathSync(selected);
    if (root === path.parse(root).root || (kind === "zip" && !root.toLowerCase().endsWith(".zip")))
      throw Error("请选择具体投稿包或宠物目录");
    const candidates = await probe({ action: "list", path: root });
    if (!candidates.length) throw Error("未识别到 Class 目录或素材包");
    const temp = this.selection + ".part";
    fs.writeFileSync(temp, JSON.stringify({ path: root }), { mode: 0o600 });
    fs.renameSync(temp, this.selection);
    return { id: sha(JSON.stringify([candidates[0].path, candidates[0].inner])).slice(0, 24) };
  }

  async list() {
    const items = new Map(), warnings = [];
    const roots = [this.projects];
    try {
      if (fs.existsSync(this.selection))
        roots.unshift(JSON.parse(fs.readFileSync(this.selection, "utf8")).path);
      const custom = this.roots ?? (fs.existsSync(this.config)
        ? JSON.parse(fs.readFileSync(this.config, "utf8").replace(/^\uFEFF/, "")) : []);
      if (!Array.isArray(custom) || !custom.every(p => typeof p === "string" && path.isAbsolute(p))) throw Error();
      roots.push(...custom);
    } catch { warnings.push("请检查 class-sources.local.json 配置"); }
    for (const dir of new Set(roots.filter(p => typeof p === "string" && p))) {
      try {
        const root = fs.realpathSync(dir);
        for (const row of await probe({ action: "list", path: root })) {
          const id = sha(JSON.stringify([row.path, row.inner])).slice(0, 24);
          items.set(id, { ...row, id, group: path.basename(root) });
        }
      } catch (e) { warnings.push(path.basename(dir) + " 读取失败"); }
    }
    this.items = items;
    return { items: [...items.values()].map(({ id, label, group }) => ({ id, label, group })), warnings };
  }

  async validate(id) {
    if (!this.items.has(id)) await this.list();
    const row = this.items.get(id);
    if (!row) throw Error("找不到所选 Class 作品，请刷新目录");
    const pack = await probe({ ...row, action: "read" });
    const signature = pack.rows.map(r => [r.slot, r.sha256]);
    pack.digest = sha(JSON.stringify(signature));
    pack.id = id;
    return pack;
  }
}
module.exports = { ClassSource, sha };
