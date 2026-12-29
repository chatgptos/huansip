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
    this.imports = path.join(home, "class-imports");
    this.roots = roots;
    const sibling=path.join(path.dirname(home),"class-sources.local.json");
    this.config = path.basename(home)===".pet-production" && fs.existsSync(sibling) ?
      sibling : path.join(__dirname, "../../class-sources.local.json");
    this.selection = path.join(home, "class-sources.local.json");
    this.items = new Map();
  }

  // Only persist bytes for loose file selections. ZIPs and directories stay in place.
  async images({ rows, name }) {
    if (!Array.isArray(rows) || rows.length !== 20) throw Error("请分别选择十张基础图和十张学院装");
    const seen = new Set();
    const files = rows.map(({ slot, format, base64 }) => {
      const match = /^(base|academy)-(10|[1-9])$/.exec(slot);
      if (!match || seen.has(slot) || !["webp","png"].includes(format) ||
          typeof base64 !== "string" || base64.length > 699052) throw Error("请核对图片等级、格式和大小");
      seen.add(slot);
      const data = Buffer.from(base64, "base64");
      if (!data.length || data.length > 524288 || data.toString("base64") !== base64) throw Error("图片内容无效或超过 512 KiB");
      return { group: match[1], file: match[2]+"."+format, data };
    });
    if (typeof name !== "string" || !name.trim() || [...name.trim()].length > 60) throw Error("请填写作品名");
    fs.mkdirSync(this.imports, { recursive:true });
    const tmp = fs.mkdtempSync(path.join(path.dirname(this.imports), "class-incoming-"));
    try {
      const meta = { version:1, name:name.trim(), images:{}, outfits:{academy:{}} };
      for (const group of ["base","academy"]) fs.mkdirSync(path.join(tmp,group));
      for (const {group,file,data} of files) {
        fs.writeFileSync(path.join(tmp,group,file), data, {flag:"wx",mode:0o600});
        (group === "base" ? meta.images : meta.outfits.academy)[file.split(".")[0]] = group+"/"+file;
      }
      fs.writeFileSync(path.join(tmp,"project.json"), JSON.stringify(meta), {flag:"wx"});
      const validated = await probe({ action:"read", path:fs.realpathSync(tmp), label:meta.name });
      const digest = sha(JSON.stringify(validated.rows.map(r => [r.slot,r.sha256])));
      const dest = path.join(this.imports,digest);
      if (!fs.existsSync(dest)) fs.renameSync(tmp,dest);
      const file = fs.realpathSync(dest);
      const id = sha(JSON.stringify([file,""])).slice(0,24);
      this.items.set(id, { id, path:file, inner:"", label:meta.name, group:"选图导入" });
      if ((await this.validate(id)).digest !== digest) throw Error("本地副本已变化，请核对导入目录");
      return {id,digest};
    } finally {
      // The unique staging directory only contains files from this request.
      if (fs.existsSync(tmp)) fs.rmSync(tmp,{recursive:true,force:true});
    }
  }

  async choose(kind) {
    if (!["zip", "directory"].includes(kind)) throw Error("请选择 ZIP 或目录");
    const { selected } = await probe({ action: "choose", kind, multiple: kind === "zip" });
    if (!selected) return { canceled: true };
    const roots = [...new Set([selected].flat().map(p => fs.realpathSync(p)))];
    if (!roots.length || roots.length > 100 || roots.some(root => root === path.parse(root).root ||
        (kind === "zip" && !root.toLowerCase().endsWith(".zip"))))
      throw Error("请选择具体目录或至多 100 个投稿包");
    const temp = this.selection + ".part";
    fs.writeFileSync(temp, JSON.stringify({ paths: roots }), { mode: 0o600 });
    fs.renameSync(temp, this.selection);
    return { group: path.basename(roots[0]) };
  }

  async list({only} = {}) {
    if (only) return this.catalog([only], new Set([only]), []);
    const warnings = [];
    const chosen = new Set();
    const roots = [this.projects];
    if (fs.existsSync(this.imports)) roots.unshift(this.imports);
    try {
      if (fs.existsSync(this.selection)) {
        const selected = JSON.parse(fs.readFileSync(this.selection, "utf8"));
        const paths = selected.paths ?? [selected.path];
        if (!Array.isArray(paths) || paths.some(p => typeof p !== "string" || !path.isAbsolute(p))) throw Error();
        paths.forEach(p => chosen.add(p));
        roots.unshift(...paths);
      }
      const custom = this.roots ?? (fs.existsSync(this.config)
        ? JSON.parse(fs.readFileSync(this.config, "utf8").replace(/^\uFEFF/, "")) : []);
      if (!Array.isArray(custom) || !custom.every(p => typeof p === "string" && path.isAbsolute(p))) throw Error();
      roots.push(...custom);
    } catch { warnings.push("请检查 class-sources.local.json 配置"); }
    return this.catalog(roots,chosen,warnings);
  }

  async catalog(roots,chosen,warnings) {
    const items = new Map();
    const sources=[];
    for (const dir of new Set(roots.filter(p => typeof p === "string" && p))) {
      try { sources.push({ dir, root:fs.realpathSync(dir) }); }
      catch { warnings.push(path.basename(dir) + " 读取失败"); }
    }
    for (let i=0; i<sources.length; i+=100) {
      const chunk=sources.slice(i,i+100);
      const groups=await probe({action:"catalogs",paths:chunk.map(s=>s.root)});
      for (const [j,{dir,root}] of chunk.entries()) {
        const rows=groups[j];
        if (!rows || (!rows.length && chosen.has(dir))) {
          warnings.push(path.basename(dir) + " 未识别到投稿包");
          continue;
        }
        for (const row of rows) {
          const id = sha(JSON.stringify([row.path, row.inner])).slice(0, 24);
          // Keep an explicit pick ahead of overlapping configured libraries.
          if (items.has(id)) continue;
          const kind=dir===this.imports ? "images" : /\.zip$/i.test(row.path) ? "zip" : "directory";
          items.set(id, { ...row, id, kind, chosen:chosen.has(dir), group: dir === this.imports ? "选图导入" : path.basename(root) });
        }
      }
    }
    this.items = items;
    return { items: [...items.values()].map(({ id, label, group, kind, chosen }) => ({ id, label, group, kind, chosen })), warnings };
  }

  // The path is derived from the current Studio project, never supplied by a client.
  nativeProject(project) {
    const { idOK } = require("./store.cjs");
    if (!idOK(project.id) || project.target !== "classroom" || project.status !== "published")
      throw Error("请先在本机审核并入库 Class 作品");
    const file=fs.realpathSync(path.join(this.projects,project.id));
    if(path.dirname(file)!==fs.realpathSync(this.projects)) throw Error("项目超出本机作品库");
    const id=sha(JSON.stringify([file,""])).slice(0,24);
    this.items.set(id,{id,path:file,inner:"",label:project.name,group:"本机作品库",kind:"directory"});
    return id;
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
const pickDirectory = async () => (await probe({action:"choose",kind:"directory"})).selected;
module.exports = { ClassSource, sha, pickDirectory };
