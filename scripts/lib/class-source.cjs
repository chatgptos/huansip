const fs = require("node:fs");
const path = require("node:path");
const { execFile } = require("node:child_process");
const { createHash } = require("node:crypto");
const sha = (data) => createHash("sha256").update(data).digest("hex");

function probe(input) {
  return new Promise((resolve, reject) => {
    const proc = execFile(process.env.PET_STUDIO_PYTHON || "python",
      ["-I", path.join(__dirname, "../class-pack.py")],
      { windowsHide: true, timeout: 45000, maxBuffer: 18 * 1024 * 1024 },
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
    const file = path.join(__dirname, "../../class-sources.local.json");
    this.roots = [path.join(home, "projects"), ...(roots ??
      (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : []))];
    this.items = new Map();
  }

  async list() {
    const items = new Map(), warnings = [];
    for (const dir of new Set(this.roots)) {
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
