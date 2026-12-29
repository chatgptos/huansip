#!/usr/bin/env node
const fs = require("node:fs"),
  path = require("node:path"),
  http = require("node:http"),
  crypto = require("node:crypto"),
  { Studio, fail } = require("./lib/store.cjs"),
  { labels } = require("./lib/prompts.cjs");
const args = process.argv.slice(2),
  cmd = args.shift() || "help",
  opt = (name) => {
    const i = args.findIndex((a) => a === name || a.startsWith(name + "="));
    return i < 0
      ? undefined
      : args[i].includes("=")
        ? args[i].slice(args[i].indexOf("=") + 1)
        : args[i + 1];
  },
  skill = path.resolve(__dirname, ".."),
  {homeOf,python,build} = require("./lib/runtime.cjs"),
  home = homeOf(opt("--workspace")),
  out = (x) => console.log(JSON.stringify(x, null, 2));
const input = () =>
  opt("--json")
    ? JSON.parse(opt("--json"))
    : opt("--input")
      ? JSON.parse(fs.readFileSync(path.resolve(opt("--input"))))
      : {};
if (cmd === "help") {
  console.log(`宠物生产台 / Node 22+，不安装npm依赖
node scripts/studio.cjs serve [--workspace DIR] [--port 13120]
node scripts/studio.cjs agent-guide
node scripts/studio.cjs agent-pair --profile ABSOLUTE.agent.json --worker NAME --kind image|video
node scripts/studio.cjs agent-inbox --profile ABSOLUTE.agent.json
node scripts/studio.cjs agent-next --profile ABSOLUTE.agent.json --id ID --batch UUID
node scripts/studio.cjs agent-work --profile ABSOLUTE.agent.json --id ID --grant UUID
node scripts/studio.cjs agent-upload --profile ABSOLUTE.agent.json --id ID --grant UUID --file OUTPUT
node scripts/studio.cjs create --input brief.json [--workspace DIR]
node scripts/studio.cjs class-list | class-validate --id LOCAL_ID
node scripts/studio.cjs class-pilot --source DIR [--out NEW.json]  (选宠排重和回执核对，无上传)
node scripts/studio.cjs class-start --id LOCAL_ID --digest SHA256 [--wait]
node scripts/studio.cjs class-status [--task TASK] | class-refresh --task TASK
node scripts/studio.cjs class-retry | class-resume --task TASK [--wait]
node scripts/studio.cjs class-batchstatus [--task 批次号]
node scripts/studio.cjs class-batchstart --task 批次号 --digest SHA256 [--wait]
Class 命令连接同一工作台服务，需在发布中心连接账号并授权指定作品或批次才可上传。
node scripts/studio.cjs list | show --id ID | next [--id ID]

node scripts/studio.cjs skin-list --id ID | skin-save --id ID --input skin.json

node scripts/studio.cjs skin-pack --id ID --skin UUID --revision N --confirm-local --out NEW.skin.zip
node scripts/studio.cjs skin-inspect --id ID --source FILE.skin.zip
node scripts/studio.cjs skin-receive --id ID --source FILE.skin.zip --digest SHA256 --revision LOCAL_N
node scripts/studio.cjs skin-claim --id ID --input task.json | skin-finish --id ID --input task.json
node scripts/studio.cjs claim --id ID --json '{"jobId":"...","worker":"..."}'
node scripts/studio.cjs work --worker AI_NAME [--id ID] [--kind image]
node scripts/studio.cjs heartbeat | finish --input worker-progress.json
node scripts/studio.cjs upload --id ID --file ARTIFACT --input attachment.json
node scripts/studio.cjs activity
node scripts/studio.cjs record --id ID --input progress.json
node scripts/studio.cjs attach --id ID --file ARTIFACT --json '{"kind":"image","slot":"adult","source":"tool/task"}'
node scripts/studio.cjs review --id ID --input review.json
node scripts/studio.cjs publish --id ID | unpublish --id ID
node scripts/studio.cjs export --id ID --out EMPTY_DIR
node scripts/studio.cjs academy-check --id ID  (只核对本机九项与版本摘要)
node scripts/studio.cjs doctor | account --provider superdesign [--open]
所有操作可用 --workspace DIR。上架仅写本地作品库；生产部署另行授权。`);
  process.exit(0);
}
function doctor() {
  process.env.PET_STUDIO_PYTHON ||= python();
  let ffprobe = false;
  let pillow = false;
  try { require('node:child_process').execFileSync(process.env.PET_STUDIO_PYTHON||'python',['-c','from PIL import Image'],{windowsHide:true,stdio:'ignore',timeout:5000});pillow=true;} catch {}
  try {
    require("./lib/media.cjs").command("ffprobe", ["-version"]);
    ffprobe = true;
  } catch {}
  return {
    node: process.version,
    build,
    workspace: home,
    ffprobe,
    imageProbe: pillow ? 'Pillow real image decode' : (ffprobe ? 'ffprobe' : 'unavailable'),
    nativeImageGeneration: "由当前AI检查自己的工具清单；本机探测不冒充可用",
    providers: [
      { id: "native", account: "使用宿主已授权的图片生成工具；通常无需另注册" },
      {
        id: "superdesign",
        account: "复用CLI已有登录；没有账号时走官方登录/注册，验证码由本人完成",
        url: "https://superdesign.dev",
      },
    ],
  };
}
const guide=()=>JSON.parse(fs.readFileSync(path.join(skill,"references","agent-v1.json"),"utf8"));
if (cmd === "agent-guide") { out(guide());process.exit(0); }
if (cmd === "doctor") {
  out(doctor());
  process.exit(0);
}
if (cmd === "account") {
  if (opt("--provider") !== "superdesign") fail("支持的外部注册入口为superdesign");
  const url = "https://superdesign.dev";
  if (args.includes("--open")) {
    const cp = require("node:child_process");
    if (process.platform === "win32")
      cp.execFileSync(
        "powershell.exe",
        ["-NoProfile", "-Command", "Start-Process -WindowStyle Hidden 'https://superdesign.dev'"],
        { windowsHide: true },
      );
    else
      cp.spawn(process.platform === "darwin" ? "open" : "xdg-open", [url], {
        detached: true,
        stdio: "ignore",
      }).unref();
  }
  out({
    state: "awaiting-real-provider-authentication",
    url,
    note: "这里只打开官方入口，未假报已注册/已授权；AI按references/providers.md检测CLI真实状态。",
  });
  process.exit(0);
}
// Do not initialize or change a workspace for the read-only S1 check.
if (cmd === "class-pilot") {
  require("./lib/class-pilot.cjs").main(home,opt("--source"),opt("--out"),args.includes("--pick"))
    .catch(e=>{
      console.error(e.code==="EEXIST" ? "结果已存在，请指定新的文件名" :
        e.code ? "请核对目录、文件名及读写权限" : e.message);
      process.exitCode=1;
    });
  return;
}
if (cmd === "academy-check" && (!fs.existsSync(path.join(home,"studio.json")) ||
    !fs.existsSync(path.join(home,"projects")))) {
  console.error("未找到原工作区，请核对 --workspace，未创建新库。");
  process.exitCode = 1;
  return;
}
const store = new Studio(home),
  workers = new (require("./lib/workers.cjs").Workers)(store),
  agents = new (require("./lib/agent-desk.cjs").AgentDesk)(workers),
  id = opt("--id");
function demo() {
  const source = path.join(skill, "assets/examples");
  if (!fs.existsSync(source)) fail("此开发副本尚未装入样例；可用import-academy导入实际素材");
  return store.lock(() => {
    const result = [];
    for (const row of fs
      .readdirSync(source, { withFileTypes: true })
      .filter((d) => d.isDirectory())) {
      const dir = path.join(source, row.name),
        p = JSON.parse(fs.readFileSync(path.join(dir, "project.json"))),
        dest = store.file(p.id);
      if (fs.existsSync(dest)) {
        result.push({ id: p.id, state: "preserved-existing" });
        continue;
      }
      for (const a of p.assets) {
        const f = path.resolve(dir, a.file);
        if (
          !f.startsWith(dir + path.sep) ||
          fs.lstatSync(f).isSymbolicLink() ||
          crypto.createHash("sha256").update(fs.readFileSync(f)).digest("hex") !== a.sha256
        )
          fail("样例素材校验失败");
      }
      for (const a of p.assets) {
        const d = path.resolve(path.dirname(dest), a.file);
        fs.mkdirSync(path.dirname(d), { recursive: true });
        fs.copyFileSync(path.join(dir, a.file), d, fs.constants.COPYFILE_EXCL);
      }
      fs.writeFileSync(dest, JSON.stringify(p, null, 2) + "\n", { flag: "wx" });
      result.push({ id: p.id, state: "imported-real-history", assets: p.assets.length });
    }
    return result;
  });
}
async function serve() {
  const drafts = new (require("./lib/class-drafts.cjs").ClassDrafts)(home);

  const insights = new (require("./lib/pet-insights.cjs").PetInsights)(store,drafts);

  const skins = new (require("./lib/wardrobe.cjs").Wardrobe)(store);

  const outfits = new (require("./lib/class-outfit.cjs").ClassOutfits)(skins,drafts);
  const academyOutfits = new (require("./lib/academy-outfit.cjs").AcademyOutfits)(skins);
  const submissions = new (require("./lib/academy-submit.cjs").AcademySubmission)(store);
  const results = new (require("./lib/agent-results.cjs").AgentResults)(agents,drafts,academyOutfits);
  const csrf = crypto.randomBytes(24).toString("hex"),
    capabilities = doctor(),
    mime = {
      ".html": "text/html; charset=utf-8",
      ".js": "application/javascript; charset=utf-8",
      ".css": "text/css; charset=utf-8",
      ".png": "image/png",
      ".webp": "image/webp",
      ".mp4": "video/mp4",
      ".json": "application/json",
      ".svg": "image/svg+xml",
    },
    assets = path.join(skill, "assets"),
    json = (res, status, data) => {
      res.writeHead(status, {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      });
      res.end(JSON.stringify(data));
    };
  let port;
  const readBody = async (req, limit = 1048576) => {
    let size = 0,
      parts = [];
    for await (const b of req) {
      size += b.length;
      if (size > limit) fail("请求过大", 413);
      parts.push(b);
    }
    return parts.length ? JSON.parse(Buffer.concat(parts)) : {};
  };
  const file = (req, res, target) => {
    const stat = fs.statSync(target),
      ext = path.extname(target),
      headers = {
        "Content-Type": mime[ext] || "application/octet-stream",
        "X-Content-Type-Options": "nosniff",
        "Accept-Ranges": "bytes",
        "Cache-Control":
          ext === ".mp4" || ext === ".webp" || ext === ".png" ? "private, max-age=300" : "no-store",
      };
    let start = 0,
      end = stat.size - 1,
      status = 200;
    const match = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || "");
    if (req.headers.range && !match) {
      res.writeHead(416, { "Content-Range": "bytes */" + stat.size });
      return res.end();
    }
    if (match) {
      start = Number(match[1]);
      end = match[2] ? Math.min(Number(match[2]), end) : end;
      if (start > end || start >= stat.size) {
        res.writeHead(416, { "Content-Range": "bytes */" + stat.size });
        return res.end();
      }
      status = 206;
      headers["Content-Range"] = `bytes ${start}-${end}/${stat.size}`;
    }
    headers["Content-Length"] = end - start + 1;
    res.writeHead(status, headers);
    if (req.method === "HEAD") return res.end();
    fs.createReadStream(target, { start, end }).pipe(res);
  };
  const server = http.createServer(async (req, res) => {
    try {
      if (req.headers.host !== "127.0.0.1:" + port) fail("仅允许本机127.0.0.1访问", 403);
      const url = new URL(req.url, "http://127.0.0.1:" + port),
        route = url.pathname;
      if (
        ["POST", "PUT"].includes(req.method) &&
        ((req.headers.origin && req.headers.origin !== "http://127.0.0.1:" + port) ||
          req.headers["x-studio-csrf"] !== csrf)
      )
        fail("本地操作验证失败，请从工作台操作", 403);
      const skinFile = /^\/skin-media\/([a-f0-9]{64}\.(?:webp|png))$/.exec(route);
      if (["GET","HEAD"].includes(req.method) && skinFile)
        return file(req,res,skins.file(skinFile[1]));
      const skin = /^\/api\/skins\/v1\/([a-z]+)$/.exec(route);
      if (req.method==="POST" && skin) {
        try {
          const limit=skin[1]==="reference"?1100000:["inspect","receive","save"].includes(skin[1])?42*1024*1024:4096;
          const body=await readBody(req,limit);
          if(skin[1].startsWith("hs")){
            if(req.headers["x-studio-client"]==="cli"||req.headers.origin!=="http://127.0.0.1:"+port)
              fail("请在原工作台中本人确认学院投稿",403);
            return json(res,200,await academyOutfits.dispatch(skin[1],body));
          }
          if(skin[1].startsWith("outfit")){
            if(req.headers["x-studio-client"]==="cli")fail("请在本机工作台确认皮肤投稿",403);
            return json(res,200,await outfits.dispatch(skin[1],body));
          }
          return json(res,200,await skins.dispatch(skin[1],body));
        } catch (error) { error.skin=true; throw error; }
      }
      const stats = /^\/api\/insights\/v1\/([a-z]+)$/.exec(route);
      if (req.method === "POST" && stats) {
        const result = await insights.dispatch(stats[1], await readBody(req, 2048));
        return json(res, 200, result);
      }
      const academy=/^\/api\/academy\/v1\/(prepare|progress|save|review)$/.exec(route);
      if(req.method==="POST"&&academy){
        try{
          if(req.headers.origin!=="http://127.0.0.1:"+port||req.headers["x-studio-client"]==="cli"||
             !req.headers["content-type"]?.startsWith("application/json"))
            fail("请由本人在生产台确认学院投稿",403);
          return json(res,200,await submissions.dispatch(academy[1],await readBody(req,12288)));
        }catch(e){
          // A platform error body may contain account information. Keep it out of the UI.
          if(e.academyRemote){
            const reason=({401:"请核对本人授权有效期",403:"请联系平台核对权限",409:"请核对原稿版本",
              413:"素材超过平台限制",429:"平台繁忙，请稍后再试"})[e.status]||"请在学院核对原稿状态";
            e.message="学院 HTTP "+e.status+"，"+reason+"。保留本机回执，请勿重复建稿。";
          }
          e.academy=true;throw e;
        }
      }
      const draft = /^\/api\/classroom\/([a-z]+)$/.exec(route);
      if (req.method === "POST" && draft) {
        const result = await drafts.dispatch(draft[1], await readBody(req, draft[1] === "images" ? 15 * 1024 * 1024 : undefined),
          req.headers["x-studio-client"] === "cli" ? "cli" : "ui");

        if(draft[1]==="validate" && result.rows?.length===20)skins.remember(result);
        return json(res, 200, result);
      }
      if(req.method==="GET" && route==="/api/agents/v1/guide")return json(res,200,guide());
      if(req.method==="GET" && route==="/api/agents/v1/progress"){
        const p=store.read(url.searchParams.get("id"));
        const updated=p.revision!==Number(url.searchParams.get("revision"));
        return json(res,200,{roster:agents.roster(),project:updated?store.status(p):null});
      }
      const ownerCommand=/^\/api\/agents\/v1\/(assign|assign-batch|revoke|revoke-batch|pause|resume|references|prepare|result|share|unshare|contributions|activity)$/.exec(route);
      if(req.method==="POST" && ownerCommand){
        try{
          if(req.headers.origin!=="http://127.0.0.1:"+port||req.headers["x-studio-client"]==="cli")
            fail("仅限本人在生产台管理协作授权",403);
          const body=await readBody(req,ownerCommand[1]==="assign-batch"?4096:2048);
          if(["prepare","result","share","unshare","contributions","activity"].includes(ownerCommand[1]))
            return json(res,200,await results.dispatch(ownerCommand[1],body));
          if(ownerCommand[1]==="references")return json(res,200,{choices:insights.agentChoices(store.read(body.projectId))});
          return json(res,200,agents.owner(ownerCommand[1],body,insights));
        }catch(e){e.agent=true;throw e;}
      }
      if (req.method === "GET" && route === "/api/state")
        return json(res, 200, {
          csrf,
          projects: store.list().map((p) => store.status(p)),
          agentDesk: agents.roster(),
          labels,
          doctor: capabilities,
        });
      if (req.method === "GET" && route === "/api/next") {
        const projects = store
          .list()
          .filter((p) => !url.searchParams.get("id") || p.id === url.searchParams.get("id"));
        return json(
          res,
          200,
          projects.flatMap((p) =>
            store
              .status(p)
              .jobs.filter((j) => j.ready)
              .map((j) => ({ projectId: p.id, projectRevision: p.revision, ...j })),
          ),
        );
      }
      if (req.method === "GET" && route === "/api/activity")
        return json(res, 200, workers.activity());
      if (req.method === "POST" && route === "/api/workers/claim-next")
        return json(res, 200, workers.claimNext(await readBody(req)));
      if (req.method === "POST" && route === "/api/workers/heartbeat")
        return json(res, 200, workers.touch(await readBody(req)));
      if (req.method === "POST" && route === "/api/workers/finish")
        return json(res, 200, workers.touch(await readBody(req), true));
      const media = /^\/media\/([a-z0-9-]+)\/([a-f0-9-]+)$/.exec(route);
      if (["GET", "HEAD"].includes(req.method) && media) {
        const p = store.read(media[1]),
          a = p.assets.find((a) => a.id === media[2]);
        if (!a) fail("素材不存在", 404);
        return file(req, res, store.assetFile(p, a));
      }
      const upload = /^\/api\/projects\/([a-z0-9-]+)\/upload$/.exec(route);
      if (req.method === "PUT" && upload) {
        const ext = path.extname(url.searchParams.get("name") || "").toLowerCase();
        if (![".png", ".webp", ".mp4"].includes(ext)) fail("只支持PNG/WebP/MP4");
        const dir = path.join(home, "uploads");
        fs.mkdirSync(dir, { recursive: true });
        const temp = path.join(dir, crypto.randomUUID() + ext);
        let fd,
          size = 0;
        try {
          fd = fs.openSync(temp, "wx");
          for await (const b of req) {
            size += b.length;
            if (size > 32 * 1024 * 1024) fail("单个素材不能超过32MB", 413);
            fs.writeSync(fd, b);
          }
          fs.closeSync(fd);
          fd = null;
          const p = store.attach(
            upload[1],
            {
              kind: url.searchParams.get("kind"),
              slot: url.searchParams.get("slot"),
              revision: url.searchParams.has("revision")
                ? url.searchParams.get("revision")
                : undefined,
              source: "local-browser-upload",
              jobId: url.searchParams.get("jobId") || undefined,
              workerId: url.searchParams.get("workerId") || undefined,
              lease: url.searchParams.get("lease") || undefined,
            },
            temp,
          );
          if (url.searchParams.get("workerId"))
            workers.touch({
              workerId: url.searchParams.get("workerId"),
              lease: url.searchParams.get("lease"),
              message:
                "已上传 " + p.name + " · " + url.searchParams.get("slot") + "，等待原尺寸审核。",
            });
          return json(res, 200, store.status(p));
        } finally {
          if (fd !== null && fd !== undefined) fs.closeSync(fd);
          if (fs.existsSync(temp)) fs.unlinkSync(temp);
        }
      }
      const preflight = /^\/api\/projects\/([a-z0-9-]+)\/academycheck$/.exec(route);
      if (req.method === "POST" && preflight) {
        const {revision} = await readBody(req, 1024);
        if (!Number.isSafeInteger(revision)) fail("请刷新本机作品版本");
        return json(res, 200, await require("./lib/academy-check.cjs").checkEdition(store, preflight[1], revision));
      }
      if (req.method === "POST" && route === "/api/projects")
        return json(res, 201, store.status(store.create(await readBody(req))));
      const action =
        /^\/api\/projects\/([a-z0-9-]+)\/(claim|record|review|retry|publish|unpublish|export)$/.exec(
          route,
        );
      if (req.method === "POST" && action) {
        const body = await readBody(req);
        if (action[2] === "export") {
          const target = path.join(home, "exports", action[1] + "-" + Date.now()),
            data = store.export(action[1], target);
          return json(res, 200, { path: data.path, files: data.files });
        }
        const result = store[action[2]](action[1], body);
        if (action[2] === "record" && body.workerId)
          workers.touch({
            workerId: body.workerId,
            lease: body.lease,
            message: body.note || "已登记真实平台状态：" + body.state,
          });
        return json(res, 200, store.status(result));
      }
      if (req.method === "GET" && route === "/api/health")
        return json(res, 200, { status: "ok", kind: "local-pet-production", build, version:build.version, capabilities:{academyMerit:1,academyActivity:1,agentContributions:1,agentBatches:1,academySubmission:1,agentDesk:1,agentResults:1,autoWorker:1,upload:1,classDrafts:1,classBatches:1,classPreflight:1,academyCheck:1,petInsights:1,skins:1,skinTransfer:1,skinFitting:1,skinAnchors:1,classOutfits:1,classWishes:1,academyProgress:1,academyOutfits:1,skinRestore:1} });
      const targets = {
        "/": "studio.html",
        "/studio.js": "studio.js",
        "/agents.js": "agents.js",
        "/agents.css": "agents.css",
        "/drafts.js": "drafts.js",
        "/skins.js": "skins.js",
        "/skins.css": "skins.css",
        "/insights.js": "insights.js",
        "/insights.css": "insights.css",
        "/drafts.css": "drafts.css",
        "/studio.css": "studio.css",
        "/logo.svg": "logo.svg",
      };
      if (["GET", "HEAD"].includes(req.method) && targets[route])
        return file(req, res, path.join(assets, targets[route]));
      fail("页面或接口不存在", 404);
    } catch (e) {
      if (!res.headersSent) {
        const request_id=crypto.randomUUID();
        const status=Number.isInteger(e.status) && e.status>=400 && e.status<=599 ? e.status : 400;
        const error=e.code || e instanceof SyntaxError ? "请检查操作参数、文件权限或可用空间" : e.message;
        json(res,status,{error, request_id, ...(e.academy?{code:"ACADEMY_"+status}:e.agent?{code:"AGENT_"+status}:e.insight ? {code:"PET_DATA_"+status} : e.skin ? {code:"SKIN_"+status} : {})});
      }
      else res.destroy();
    }
  });
  server.listen(Number(opt("--port") || 13120), "127.0.0.1", () => {
    port = server.address().port;
    const state = {
      pid: process.pid,
      port,
      url: "http://127.0.0.1:" + port,
      workspace: home,
      command: process.argv,
    };
    fs.writeFileSync(path.join(home, "server.json"), JSON.stringify(state, null, 2));
    out({ url: state.url, workspace: home, pid: process.pid });
    if (process.send) process.send(state);
  });
  server.on("error", (e) => {
    console.error(
      e.code === "EADDRINUSE"
        ? "端口已被使用；改用 --port 0 获取空闲端口，不要停止其他服务"
        : e.message,
    );
    process.exitCode = 1;
  });
}
(async () => {
  if (cmd === "serve") return serve();
  if(cmd.startsWith("agent-")){
    const profile=opt("--profile"), grant=opt("--grant");
    try{
      if(cmd==="agent-pair")return out(agents.pair(profile,opt("--worker"),opt("--kind")));
      if(cmd==="agent-inbox")return out(agents.inbox(profile));
      if(cmd==="agent-next")return out(agents.next(profile,id,opt("--batch")));
      if(cmd==="agent-work")return out(agents.work(profile,id,grant));
      if(cmd==="agent-upload")return out(agents.deliver(profile,id,grant,opt("--file")));
      fail("未知 Agent 操作",404);
    }catch(e){
      const status=e.status||400;
      console.error(JSON.stringify({code:"AGENT_"+status,error:e.code||e instanceof SyntaxError?"请检查本机配对配置与素材文件":e.message}));
      process.exitCode=1;return;
    }
  }
  if (cmd.startsWith("skin-")) {
    const {Wardrobe,cliRows}=require("./lib/wardrobe.cjs");
    const action=cmd.slice(5), payload=input();
    if (action==="save")payload.rows=cliRows(payload.files);
    const wardrobe=new Wardrobe(store);
    if(action==="pack"){
      const file=opt("--out");
      if(!file?.endsWith(".zip"))fail("请指定 --out 新文件.skin.zip");
      const {archive,...result}=await wardrobe.dispatch(action,{projectId:id,id:opt("--skin"),
        revision:Number(opt("--revision")),confirmLocal:args.includes("--confirm-local")});
      fs.writeFileSync(file,Buffer.from(archive,"base64"),{flag:"wx",mode:0o600});
      return out(result);
    }
    if(["inspect","receive"].includes(action)){
      const archive=require("./lib/skin-transfer.cjs").fileData(opt("--source"));
      const {preview,...result}=await wardrobe.dispatch(action,{projectId:id,archive,
        confirmDigest:opt("--digest"),revision:action==="inspect"?0:Number(opt("--revision"))});
      return out(result);
    }
    return out(await wardrobe.dispatch(action,{...payload,projectId:id}));
  }
  if (cmd === "academy-check") return out(await require("./lib/academy-check.cjs").checkEdition(store, id));
  if (cmd.startsWith("class-")) {
    const { runClass } = require("./lib/class-cli.cjs");
    return out(await runClass(home, cmd.slice(6), {
      id, digest: opt("--digest"), task: opt("--task"), wait: args.includes("--wait"),
    }));
  }
  if (cmd === "demo") return out(demo());
  if (cmd === "init") return out({ workspace: home });
  if (cmd === "create") return out(store.status(store.create(input())));
  if (cmd === "list") return out(store.list().map((p) => store.status(p)));
  if (cmd === "show") return out(store.status(store.read(id)));
  if (cmd === "work")
    return out(
      workers.claimNext({
        ...input(),
        ...(id ? { projectId: id } : {}),
        ...(opt("--worker") ? { worker: opt("--worker") } : {}),
        ...(opt("--kind") ? { kind: opt("--kind") } : {}),
      }),
    );
  if (cmd === "heartbeat" || cmd === "finish") return out(workers.touch(input(), cmd === "finish"));
  if (cmd === "activity") return out(workers.activity());
  if (cmd === "next")
    return out(
      store
        .list()
        .filter((p) => !id || p.id === id)
        .flatMap((p) =>
          store
            .status(p)
            .jobs.filter((j) => j.ready)
            .map((j) => ({ projectId: p.id, projectRevision: p.revision, ...j })),
        ),
    );
  if (["claim", "record", "review", "retry", "publish", "unpublish"].includes(cmd)) {
    const data = input(),
      p = store[cmd](id, data);
    if (cmd === "record" && data.workerId)
      workers.touch({
        workerId: data.workerId,
        lease: data.lease,
        message: data.note || "已登记真实平台状态：" + data.state,
      });
    return out(store.status(p));
  }
  if (cmd === "attach" || cmd === "upload") {
    const data = input(),
      p = store.attach(id, data, path.resolve(opt("--file")));
    if (data.workerId)
      workers.touch({
        workerId: data.workerId,
        lease: data.lease,
        message: "已上传 " + p.name + " · " + data.slot + "，等待原尺寸审核。",
      });
    return out(store.status(p));
  }
  if (cmd === "export") return out(store.export(id, path.resolve(opt("--out"))));
  fail("未知命令，运行 help 查看用法");
})().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
