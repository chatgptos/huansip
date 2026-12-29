const fs = require("node:fs"),
  path = require("node:path"),
  crypto = require("node:crypto"),
  { images, videos, plan, required } = require("./prompts.cjs"),
  media = require("./media.cjs");
const fail = (message, status = 400) => {
    throw Object.assign(Error(message), { status });
  },
  idOK = (s) => typeof s === "string" && /^[a-z][a-z0-9-]{2,55}$/.test(s),
  text = (v, max = 3000) => (typeof v === "string" ? v.trim().slice(0, max) : ""),
  now = () => new Date().toISOString(),
  uid = () => crypto.randomUUID();
const editionPetId = (id, version) => id.replace(/-studio$/, "") + "-r" + version + "-studio";
class Studio {
  constructor(home) {
    this.home = path.resolve(home);
    const marker = path.join(this.home, "studio.json");
    if (fs.existsSync(this.home) && fs.readdirSync(this.home).length && !fs.existsSync(marker))
      fail("目录不是宠物生产工作区，请选择空目录", 409);
    fs.mkdirSync(this.home, { recursive: true });
    if (!fs.existsSync(marker))
      fs.writeFileSync(marker, JSON.stringify({ kind: "hsxy-pet-production", version: 1 }), {
        flag: "wx",
      });
    if (JSON.parse(fs.readFileSync(marker)).kind !== "hsxy-pet-production")
      fail("工作区标识不匹配", 409);
    fs.mkdirSync(path.join(this.home, "projects"), { recursive: true });
  }
  file(id) {
    if (!idOK(id)) fail("项目ID无效");
    return path.join(this.home, "projects", id, "project.json");
  }
  read(id) {
    const f = this.file(id);
    if (!fs.existsSync(f)) fail("项目不存在", 404);
    if (
      fs.lstatSync(f).isSymbolicLink() ||
      !fs.realpathSync(f).startsWith(fs.realpathSync(this.home) + path.sep)
    )
      fail("项目文件超出工作区", 403);
    return JSON.parse(fs.readFileSync(f));
  }
  list() {
    return fs
      .readdirSync(path.join(this.home, "projects"), { withFileTypes: true })
      .filter((d) => d.isDirectory() && idOK(d.name))
      .map((d) => this.read(d.name))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }
  lock(work) {
    const lock = path.join(this.home, ".write.lock");
    let fd;
    try {
      fd = fs.openSync(lock, "wx");
    } catch {
      fail("另一个制作操作正在保存，请稍后重试", 423);
    }
    try {
      return work();
    } finally {
      fs.closeSync(fd);
      fs.unlinkSync(lock);
    }
  }
  save(p, what) {
    p.revision++;
    p.updatedAt = now();
    p.events.push({ id: uid(), at: p.updatedAt, ...what });
    if (p.events.length > 1000) p.events = p.events.slice(-1000);
    const f = this.file(p.id),
      tmp = f + "." + uid() + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(p, null, 2) + "\n", { flag: "wx" });
    fs.renameSync(tmp, f);
    return p;
  }
  change(id, revision, work) {
    return this.lock(() => {
      const p = this.read(id);
      if (revision !== undefined && Number(revision) !== p.revision)
        fail("记录已更新，请重新载入后操作", 409);
      const event = work(p);
      return event===null ? p : this.save(p, event);
    });
  }
  create(input) {
    return this.lock(() => {
      const id = text(input.id, 56);
      if (!idOK(id)) fail("ID须为3–56位小写字母、数字和短横线");
      if (fs.existsSync(this.file(id))) fail("项目ID已存在", 409);
      const name = text(input.name, 40),
        identity = text(input.identity);
      if (!name || identity.length < 15) fail("请填写名字和不少于15字的身份特征");
      if(input.target && !["academy","classroom"].includes(input.target)) fail("未知目标产品");
      const quality = {
        minImageWidth: Number(input.quality?.minImageWidth || (input.target === "classroom" ? 512 : 1024)),
        minVideoWidth: Number(input.quality?.minVideoWidth || 720),
      };
      if (
        !Number.isSafeInteger(quality.minImageWidth) ||
        quality.minImageWidth < (input.target === 'classroom' ? 128 : 256) ||
        quality.minImageWidth > 4096 ||
        !Number.isSafeInteger(quality.minVideoWidth) ||
        quality.minVideoWidth < 320 ||
        quality.minVideoWidth > 2160
      )
        fail("质量尺寸范围无效");
      const p = {
        id,
        name,
        target: input.target || "academy",
        summary: text(input.summary,180),
        author_name: text(input.author_name,100),
        source_note: text(input.source_note,4000),
        edition: text(input.edition, 30),
        identity,
        style: text(input.style),
        palette: Array.isArray(input.palette)
          ? input.palette.slice(0, 8).map((c) => text(c, 30))
          : [],
        series: ["dreamy", "cosmic", "hot-blooded", "mythology"].includes(input.series)
          ? input.series
          : "dreamy",
        levelCount: 10,
        formLevelStarts: [1, 3, 5, 7, 9],
        quality,
        revision: 0,
        createdAt: now(),
        updatedAt: now(),
        status: "draft",
        jobs: [],
        assets: [],
        events: [],
        published: null,
      };
      p.jobs = plan(p).map((j) => ({
        ...j,
        id: uid(),
        status: "queued",
        worker: null,
        generation: null,
        cost: null,
        assetId: null,
        createdAt: now(),
      }));
      fs.mkdirSync(path.dirname(this.file(id)), { recursive: true });
      return this.save(p, { type: "created", note: p.target === "classroom" ? "已准备十级基础与十级主题套装；无需视频" : "已自动准备五形态和四动作提示词" });
    });
  }
  assetFile(p, a) {
    const root = path.resolve(this.home, "projects", p.id),
      f = path.resolve(root, a.file);
    if (
      !f.startsWith(root + path.sep) ||
      !fs.existsSync(f) ||
      fs.lstatSync(f).isSymbolicLink() ||
      !fs.realpathSync(f).startsWith(fs.realpathSync(root) + path.sep) ||
      !fs.realpathSync(root).startsWith(fs.realpathSync(this.home) + path.sep)
    )
      fail("素材文件无效", 404);
    return f;
  }
  current(p, kind, slot) {
    return [...p.assets].reverse().find((a) => a.kind === kind && a.slot === slot);
  }
  ready(p, j) {
    return j.dependsOn.every((k) => {
      const [kind, slot] = k.split("."),
        a = this.current(p, kind, slot);
      return a && a.review?.state === "approved";
    });
  }
  status(p) {
    const jobs = p.jobs.map((j) => ({
      ...j,
      ready: j.status === "queued" && this.ready(p, j),
      references: j.dependsOn
        .map((k) => {
          const [kind, slot] = k.split(".");
          const a = this.current(p, kind, slot);
          return a ? { assetId: a.id, kind, slot, file: a.file, sha256: a.sha256 } : null;
        })
        .filter(Boolean),
    }));
    return {
      ...p,
      jobs,
      progress: {
        assets: p.assets.length,
        approved: p.assets.filter((a) => a.review?.state === "approved").length,
        required: required(p).images.length + required(p).videos.length,
        completedSlots: [
          ...required(p).images.map((s) => ["image", s]),
          ...required(p).videos.map((s) => ["video", s]),
        ].filter(([k, s]) => this.current(p, k, s)?.review?.state === "approved").length,
      },
    };
  }
  claim(id, input) {
    return this.change(id, input.revision, (p) => {
      const j =
        p.jobs.find((j) => j.id === input.jobId) ||
        (input.jobId ? null : p.jobs.find((j) => j.status === "queued" && this.ready(p, j)));
      if (!j) fail("没有可领取的任务", 409);
      if (j.status !== "queued" || !this.ready(p, j)) fail("任务已领取或参考图尚未审核通过", 409);
      j.worker = text(input.worker, 80) || "local-ai";
      j.status = "claimed";
      j.claimedAt = now();
      j.lease = uid();
      return { type: "claimed", jobId: j.id, worker: j.worker };
    });
  }
  record(id, input) {
    return this.change(id, input.revision, (p) => {
      const j = p.jobs.find((j) => j.id === input.jobId);
      if (!j) fail("任务不存在", 404);
      this.assertWorker(j, input);
      if (["completed", "rejected"].includes(j.status))
        fail("已产出任务不能覆盖，请新建制作版本", 409);
      const state = input.state;
      if (!["quoted", "running", "blocked", "failed"].includes(state)) fail("任务状态无效");
      const nextId = text(input.generationId, 150);
      if (state === "running" && !nextId) fail("开始生成须登记真实平台任务ID");
      if (
        j.generation?.id &&
        nextId !== j.generation.id &&
        !["failed", "blocked"].includes(j.status)
      )
        fail("原平台任务尚未结束，先查询原ID，不能另起任务重复付费", 409);
      j.attempts ||= [];
      j.status = state;
      j.generation = {
        provider: text(input.provider, 80),
        id: nextId,
        note: text(input.note, 1000),
        recordedAt: now(),
      };
      if (input.credits !== undefined) {
        const value = Number(input.credits);
        if (!Number.isFinite(value) || value < 0 || value > 100000) fail("费用无效");
        j.cost = { credits: value, charged: input.charged === true };
      }
      j.attempts.push({ ...j.generation, state, cost: j.cost });
      return { type: "provider-status", jobId: j.id, state, generationId: nextId };
    });
  }
  assertWorker(job, input) {
    if(job?.agent){
      const {held,authorized}=require("./agent-desk.cjs");
      if(held(job)&&!input[authorized])fail("该项已单独授权，请先在制作队列撤销授权",409);
    }
    if (
      input.workerId &&
      (!job ||
        !input.jobId ||
        job.id !== input.jobId ||
        job.workerId !== input.workerId ||
        job.lease !== input.lease)
    )
      fail("任务归属或lease不匹配", 409);
  }
  retry(id, input) {
    return this.change(id, input.revision, (p) => {
      const old = p.jobs.find((j) => j.id === input.jobId);
      if (!old || old.supersededBy) fail("原任务不存在或已有返工任务", 409);
      const asset = this.current(p, old.kind, old.slot);
      if (old.status !== "completed" || !asset || asset.review?.state !== "rejected")
        fail("只有已产出并被退回的任务可创建返工；在途平台任务先查原ID", 409);
      if (p.jobs.length >= 200) fail("本档案任务已满，请归档后新建", 409);
      const j = {
        id: uid(),
        kind: old.kind,
        slot: old.slot,
        label: old.label,
        prompt: old.prompt,
        dependsOn: [...old.dependsOn],
        status: "queued",
        worker: null,
        generation: null,
        cost: null,
        assetId: null,
        createdAt: now(),
        previousJobId: old.id,
        iteration: (old.iteration || 1) + 1,
      };
      old.supersededBy = j.id;
      p.jobs.push(j);
      return { type: "rework-created", jobId: j.id, previousJobId: old.id };
    });
  }
  attach(id, input, file) {
    const {authorized,held}=require("./agent-desk.cjs");
    const kind = input.kind,
      slot = input.slot;
    const profile=required(this.read(id));
    if (!(kind === "image" ? profile.images : kind === "video" ? profile.videos : []).includes(slot))
      fail("素材工位无效");
    const meta = media.probe(file, kind);
    if(this.read(id).target === 'classroom')media.validateClassroom(file);
    return this.change(id, input.revision, (p) => {
      const job =
        p.jobs.find((j) => j.id === input.jobId) ||
        [...p.jobs].reverse().find((j) => j.kind === kind && j.slot === slot && !j.supersededBy);
      const reserved=p.jobs.find(j=>j.kind===kind && j.slot===slot && held(j));
      if(reserved&&reserved!==job)fail("该项已有协作授权，不能从旧任务写入",409);
      this.assertWorker(job, input);
      const same = p.assets.find(
        (a) => a.kind === kind && a.slot === slot && a.sha256 === meta.sha256,
      );
      if(input[authorized]){
        input[authorized](p,job);
        if(job.agent.state==="delivered"){
          if(same?.id===job.agent.assetId)return null;
          fail("这项任务已交付，不能覆盖原结果",409);
        }
        if(job.agent.state!=="active"||same)fail("请核对授权或更换重复的产物",409);
        if(media.warnings(meta,kind,p.quality).length)fail("请按原作品画质和音轨要求交付",422);
      }
      if (same) return { type: "same-artifact", assetId: same.id };
      if (!job || job.kind !== kind || job.slot !== slot) fail("素材与任务不匹配");
      if (input.workerId && job.status === "completed")
        fail("任务已有产物；新制作版本需原审核/返工流程", 409);
      const rel = "assets/" + kind + "-" + slot + "/" + meta.sha256 + meta.extension,
        target = path.join(path.dirname(this.file(id)), rel);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      if (!fs.existsSync(target)) fs.copyFileSync(file, target, fs.constants.COPYFILE_EXCL);
      if (fs.lstatSync(target).isSymbolicLink() || media.sha(fs.readFileSync(target)) !== meta.sha256) fail("同名素材摘要冲突", 409);
      const asset = {
        id: uid(),
        kind,
        slot,
        file: rel,
        ...meta,
        createdAt: now(),
        source: text(input.source, 800) || "local-import",
        providerJobId: text(input.generationId || job.generation?.id, 150),
        warnings: media.warnings(meta, kind, p.quality),
        review: { state: "pending", note: "等待逐张/逐段检查" },
        masterAssetId: text(input.masterAssetId, 100) || null,
      };
      if(input[authorized]){
        delete job.agent.feedback;
        job.agent.state="delivered";
        job.agent.assetId=asset.id;
        job.agent.deliveredAt=asset.createdAt;
        asset.agent={workerId:job.agent.workerId,grant:job.agent.id,name:job.agent.name};
      }
      p.assets.push(asset);
      job.assetId = asset.id;
      job.status = "completed";
      return { type: "artifact-attached", jobId: job.id, assetId: asset.id, sha256: asset.sha256, ...(asset.agent?{grant:asset.agent.grant,worker:asset.agent.name,workerId:asset.agent.workerId}:{}) };
    });
  }
  review(id, input) {
    return this.change(id, input.revision, (p) => {
      const a = p.assets.find((a) => a.id === input.assetId);
      if (!a) fail("素材不存在", 404);
      if (!["approved", "rejected"].includes(input.state)) fail("审核结果无效");
      const note = text(input.note, 1000);
      if (!note) fail("请填写审核说明");
      if (input.state === "approved" && a.warnings.length)
        fail("清晰度或音轨未达到标准，不能直接通过；请上传合格版本", 409);
      if (
        input.state === "approved" &&
        ["image", "video"].includes(a.kind) &&
        (!input.identityConfirmed || !input.qualityConfirmed)
      )
        fail("请确认身份一致和原尺寸画质");
      // A later local review must not resurrect an old authorization.
      if(input.state==="rejected" && p.published?.assetIds.includes(a.id))
        for(const j of p.jobs)if(j.agent)delete j.agent.receipt;
      a.review = {
        state: input.state,
        note,
        at: now(),
        reviewer: text(input.reviewer, 80) || "local-operator",
      };
      return { type: "reviewed", assetId: a.id, state: input.state, note };
    });
  }
  publish(id, input) {
    return this.change(id, input.revision, (p) => {
      if (input.mediaMode && !["complete", "image-first"].includes(input.mediaMode))
        fail("上架模式无效");
      const imageFirst = input.mediaMode === "image-first";
      if (imageFirst && p.target === "classroom") fail("Class 必须审核双套装全部 20 张图");
      const slots = required(p);
      const selected = [
        ...slots.images.map(slot => this.current(p, "image", slot)),
        ...slots.videos.map(slot => this.current(p, "video", slot))
          .filter(a => !imageFirst || a?.review?.state === "approved"),
      ];
      if (selected.some((a) => !a || a.review?.state !== "approved"))
        fail("目标产品所需素材须全部通过审核，不能把缺项预览上架", 409);
      if (new Set(selected.filter((a) => a.kind === "image").map((a) => a.sha256)).size !== required(p).images.length)
        fail("成长和套装不能使用同一张图充数", 409);
      if(p.target === "classroom" && selected.some(a=>a.bytes>524288 || a.width>1024 || a.height>1024 || !a.alpha)) fail("本站套装须有透明通道、尺寸不超过1024px且每图不超过512KiB",409);
      for (const a of selected)
        if (media.sha(fs.readFileSync(this.assetFile(p, a))) !== a.sha256)
          fail("已审素材发生变动，请重新审核", 409);
      for(const j of p.jobs)if(j.agent)delete j.agent.receipt;
      p.status = "published";
      p.published = {
        id: uid(),
        at: now(),
        version: (p.published?.version || 0) + 1,
        assetIds: selected.map((a) => a.id),
        scope: "local-production-catalogue",
        ...(imageFirst ? { mediaMode:"image-first", videoPending:slots.videos.filter(slot =>
          !selected.some(a => a.kind === "video" && a.slot === slot)) } : {}),
      };
      p.publications ||= [];
      p.publications.push(p.published);
      return { type: "published-local", publicationId: p.published.id };
    });
  }
  unpublish(id, input) {
    return this.change(id, input.revision, (p) => {
      for(const j of p.jobs)if(j.agent)delete j.agent.receipt;
      p.status = "draft";
      return { type: "unpublished-local", note: text(input.note, 500) };
    });
  }
  publishedAssets(p) {
    return p.published.assetIds.map(id => {
      const a = p.assets.find(item => item.id === id);
      if (!a) fail("本机版本引用的素材缺失，请核对原作品", 409);
      return {...a};
    });
  }
  export(id, out) {
    const p = this.read(id);
    if (p.status !== "published" || !p.published) fail("请先完成审核并上架到本地作品库", 409);
    const target = path.resolve(out);
    if (fs.existsSync(target) && fs.readdirSync(target).length)
      fail("导出目录须为空，避免覆盖已有产物", 409);
    fs.mkdirSync(target, { recursive: true });
    const assets = this.publishedAssets(p);
    for (const a of assets) {
      const src = this.assetFile(p, a);
      if (media.sha(fs.readFileSync(src)) !== a.sha256) fail("已审素材摘要变化", 409);
      if(p.target === 'classroom'){
        const [set,n]=a.slot.split('-');a.file=set+'/'+n+a.extension;
      }
      const dst = path.join(target, a.file);
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.copyFileSync(src, dst, fs.constants.COPYFILE_EXCL);
    }
    if(p.target === "classroom") {
      const images={},academy={};
      for(const a of assets) {const [set,n]=a.slot.split("-");(set==="base"?images:academy)[n]=a.file;}
      fs.writeFileSync(path.join(target,"project.json"),JSON.stringify({version:1,name:p.name,summary:p.summary||p.identity.slice(0,180),author_name:p.author_name||"原创宠物制作",source_note:p.source_note||"huansip本地制作台；工具来源与提示词见publication.json；待站点逐作品许可与审核",images,outfits:{academy}},null,2)+"\n",{flag:"wx"});
    }
    const {manifest, bytes} = this.publicationRecord(p, assets);
    fs.writeFileSync(path.join(target, "publication.json"), bytes, {flag:"wx"});
    return { path: target, manifest, files: assets.length + (p.target === 'classroom' ? 2 : 1) };
  }
  // The preflight and the exported publication must hash exactly the same bytes.
  publicationRecord(p, assets) {
    const manifest = {
      kind: p.target === "classroom" ? "classroom-pet-publication" : "hsxy-pet-publication",
      target: p.target || "academy",
      protocol: 1,
      publication: p.published,
      pet: {
        id: editionPetId(p.id, p.published.version),
        familyId: p.id,
        name: p.name,
        edition: p.edition + " · R" + p.published.version,
        series: p.series,
        originKind: "original",
        availableSkinSlots: [],
        mediaPresentationVersion: 2,
        ...(p.published.mediaMode === "image-first" ? { mediaMode:"image-first" } : {}),
      },
      levelCount: p.levelCount,
      formLevelStarts: p.formLevelStarts,
      quality: p.quality,
      identity: p.identity,
      assets: assets.map(({agent,...asset})=>asset),
      jobLedger: p.jobs.map(({ lease,agent,...j }) => agent?{...j,worker:"local-agent"}:j),
    };
    return {manifest, bytes:Buffer.from(JSON.stringify(manifest, null, 2) + "\n")};
  }
}
module.exports = { Studio, fail, idOK, editionPetId };
