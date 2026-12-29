(() => {
  "use strict";
  const $ = (s) => document.querySelector(s),
    el = (tag, text, attrs = {}) => {
      const n = document.createElement(tag);
      if (text !== undefined && text !== null) n.textContent = text;
      for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
      return n;
    },
    button = (text, work, cls = "secondary") => {
      const n = el("button", text, { type: "button", class: cls });
      n.addEventListener("click", () => run(work, n));
      return n;
    };
  let state,
    selected = null,
    tab = "flow",
    filter = "all",
    asset = null,
    uploadTarget = null,
    query = "";
  const names = {
      queued: "等待AI",
      assigned: "已分配",
      claimed: "已领取",
      quoted: "待确认报价",
      running: "平台生成中",
      blocked: "暂受阻",
      failed: "生成失败",
      completed: "已产出",
    },
    kinds = { image: "形态图", video: "动作视频" },
    reviewNames = { pending: "待审核", approved: "已通过", rejected: "待返工" };
  function message(text, error = false) {
    $("#notice").textContent = text;
    $("#notice").className = error ? "error" : "";
    const d = document.querySelector("dialog[open]");
    if (d) {
      let n = d.querySelector(".modal-notice");
      if (!n) {
        n = el("p", null, { class: "modal-notice", role: "alert" });
        d.insertBefore(n, d.children[1]);
      }
      n.textContent = text;
      n.style.color = error ? "#ab4460" : "#6c5292";
    }
  }
  async function run(work, n) {
    if (n) n.disabled = true;
    try {
      await work();
    } catch (e) {
      message(e.message, true);
    } finally {
      if (n) n.disabled = false;
    }
  }
  async function api(route, body) {
    const r = await fetch(route, {
      method: body ? "POST" : "GET",
      headers: body ? { "Content-Type": "application/json", "X-Studio-CSRF": state.csrf } : {},
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await r.json();
    if (!r.ok) throw Object.assign(Error((data.error || "操作失败") +
      (data.request_id ? " · 请求 " + data.request_id : "")), {code:data.code, status:r.status});
    return data;
  }
  function project() {
    return state.projects.find((p) => p.id === selected);
  }
  function current(p, kind, slot) {
    return [...p.assets].reverse().find((a) => a.kind === kind && a.slot === slot);
  }
  function src(p, a) {
    return "/media/" + p.id + "/" + a.id;
  }
  async function load() {
    const next = await api("/api/state");
    state = next;
    if (selected && !project()) selected = null;
    render();
    $("#refresh").textContent = "刷新进度";
  }
  let lastActivity = "",
    polling = false;
  async function loadActivity() {
    if (polling || document.hidden) return;
    polling = true;
    try {
      const data = await api("/api/activity");
      if(state){
        await agents.refresh().catch(()=>{});
        agents.includeActivity(data);
      }
      const working = data.workers.filter((w) => w.state === "working"),
        waiting = data.workers.filter((w) => w.state === "waiting");
      $("#worker-dot").dataset.working = String(working.length > 0);
      $("#worker-label").textContent = working.length
        ? working.length + "个AI工作位处理中"
        : waiting.length
          ? "任务等待AI继续更新"
          : data.agentSummary || (data.workers.length ? "AI已连接 · 暂无在做任务" : "等待AI接入");
      const key = data.logs[0]?.id || "";
      if (key !== lastActivity) {
        lastActivity = key;
        $("#worker-updated").textContent = data.logs[0]
          ? "最近更新 " + new Date(data.logs[0].at).toLocaleTimeString()
          : "";
        const list = $("#worker-log");
        list.replaceChildren();
        for (const row of data.logs.slice(0, 12)) {
          const li = el("li");
          li.append(
            el("time", new Date(row.at).toLocaleTimeString()),
            el("strong", row.worker),
            el("span", row.message),
          );
          list.append(li);
        }
        if (data.logs[0]?.message.startsWith("已上传") && state)
          $("#refresh").textContent = "新产物 · 刷新作品";
      }
    } catch {
      $("#worker-dot").dataset.working = "false";
      $("#worker-label").textContent = "生产台暂未连接";
    } finally {
      polling = false;
    }
  }
  function badge(text, cls = "") {
    return el("span", text, { class: "badge " + cls });
  }
  function art(p) {
    return current(p, "image", p.target === 'classroom' ? 'base-10' : 'adult') || p.assets.find((a) => a.kind === "image");
  }
  const skins = window.skinPanel({api, el, src, projects:()=>state.projects, openProject});
  const agents=window.agentPanel({api,el,button,copy,load,message,project,openProject,viewAsset,src,
    academyProgress:skins.academyProgress,goToDraft:(p,ready)=>drafts.focus(p,ready),
    getState:()=>state,inQueue:()=>tab==="jobs"&&!!project()&&!$("#panel").closest("[hidden]"),redraw:renderDetail});
  const openSkins = (p, pack=false) => {
    skins.select(p, pack);
    selected=null;
    filter="skins";
    tab="flow";
    location.hash="view=skins"+(pack?"":"&pet="+encodeURIComponent(p.id));
    render();
    scrollTo(0,0);
  };
  const drafts = window.classDraftPanel({ api, el, message, projects: () => state.projects, openProject, openSkins, academyProgress:skins.academyProgress });
  const insights = window.petInsightsPanel({ api, el, badge, art, src, projects: () => state.projects, openProject });
  function render() {
    const p = project();
    if (state.doctor.build) {
      const b=state.doctor.build, badge=$(".local-badge");
      badge.textContent="仅本机 · "+b.version;
      badge.title=b.commit || "开发工作区";
      const footer=$(".side-footer");
      if(footer && b.commit) {
        footer.textContent="候选版 · "+b.commit;
        footer.style.overflowWrap="anywhere";
      }
    }
    const publishing = !p && filter === "drafts";

    const fitting = !p && filter === "skins";
    $("#skin-panel").hidden=!fitting;
    if(!fitting)skins.hide();
    const showingData = !p && filter === "insights";
    $("#insight-panel").hidden = !showingData;
    if (!showingData) insights.hide();
    $("#draft-panel").hidden = !publishing;
    $(".worker-area").hidden = publishing || showingData || fitting;
    $("#overview").hidden = !!p || filter === "accounts" || publishing || showingData || fitting;
    $("#detail").hidden = !p;
    $("#provider-panel").hidden = filter !== "accounts";
    $("#breadcrumb").textContent =
      "制作工作区 / " +
      (p
        ? p.name
        : filter === "accounts"
          ? "生成工具与账号"
          : filter === "published"
            ? "本机作品库"
            : "全部作品");
    for (const [id, key] of [
      ["all-projects", "all"],
      ["published-projects", "published"],
      ["draft-center", "drafts"],
      ["insights", "insights"], ["skins", "skins"],
      ["accounts", "accounts"],
    ])
      $("#" + id).classList.toggle("selected", filter === key);
    if(fitting) {
      $("#breadcrumb").textContent="制作工作区 / 皮肤中心";
      return run(skins.show);
    }
    if (showingData) {
      $("#breadcrumb").textContent = "制作工作区 / 数据中心";
      return insights.show();
    }
    if (publishing) {
      $("#breadcrumb").textContent = "制作工作区 / 发布中心";
      return run(drafts.show);
    }
    if (filter === "accounts") {
      $("#environment").replaceChildren(
        el(
          "p",
          "Node " +
            state.doctor.node +
            " · 视频检查工具 " +
            (state.doctor.ffprobe ? "可用" : "需要安装FFmpeg或选择已有WSL"),
        ),
      );
      return;
    }
    if (p) return renderDetail(p);
    renderList();
  }
  function renderList() {
    const rows = state.projects.filter(
        (p) =>
          (filter !== "published" || p.status === "published") &&
          (!query || (p.name + p.edition + p.id).includes(query)),
      ),
      sum = $("#summary");
    sum.replaceChildren();
    for (const [label, value] of [
      ["制作档案", state.projects.length],
      ["已审核素材", state.projects.reduce((n, p) => n + p.progress.approved, 0)],
      [
        "AI可领取任务",
        state.projects.reduce((n, p) => n + p.jobs.filter((j) => j.ready).length, 0),
      ],
      ["本机入库伙伴", state.projects.filter((p) => p.status === "published").length],
    ]) {
      const box = el("article");
      box.append(el("small", label), el("strong", value));
      sum.append(box);
    }
    $("#list-title").textContent = filter === "published" ? "本机入库的伙伴" : "正在制作的伙伴";
    const grid = $("#projects");
    grid.replaceChildren();
    for (const p of rows) {
      const card = el("article", null, { class: "project-card", "data-project": p.id }),
        a = art(p),
        picture = el("div", null, { class: "project-art" });
      picture.append(
        el("img", null, { src: a ? src(p, a) : "/logo.svg", alt: p.name, loading: "lazy" }),
        badge(p.status === "published" ? "已存入本机" : "制作中"),
      );
      const info = el("div", null, { class: "project-info" }),
        bar = el("div", null, { class: "progress-bar" });
      bar.append(
        el("i", null, {
          style: "width:" + Math.round((p.progress.completedSlots / p.progress.required) * 100) + "%",
        }),
      );
      const actions = el("div", null, { class: "card-actions" });
      actions.append(
        button("查看生产过程", () => openProject(p.id), "primary"),
        button("查看产物", () => openProject(p.id, "assets")),
      );
      info.append(
        el("span", p.edition || "独立创作", { class: "edition" }),
        el("h2", p.name),
        el("p", (p.target === "classroom" ? "十级成长 · 十级套装 / " : "五形态 · 四动作 / ") + p.progress.completedSlots + " / "+p.progress.required+" 项审核通过"),
        bar,
        el("p", p.assets.length + " 份真实素材 · 原图和历史版本保留"),
        actions,
      );
      card.append(picture, info);
      grid.append(card);
    }
    if (!rows.length)
      grid.append(el("div", "还没有符合条件的伙伴，创建一份新的生产任务吧。", { class: "empty" }));
  }
  function openProject(id, next = "flow") {
    selected = id;
    filter = "all";
    tab = next;
    location.hash = "project=" + encodeURIComponent(id) + "&tab=" + next;
    render();
    scrollTo({ top: 0 });
  }
  function renderDetail(p) {
    $("#project-name").textContent = p.name + (p.edition ? " · " + p.edition : "");
    $("#project-description").textContent = p.id + (p.target === "classroom" ? " · Class / 十级成长与十级学院装" : " · 幻兽学院 / 五形态四动作");
    $("#project-status").textContent = p.status === "published" ? "已存入本机" : "制作中";
    const tabs = $("#tabs");
    tabs.replaceChildren();
    for (const [key, label] of [
      ["flow", "生产流程"],
      ["assets", "图片与视频"],
      ["jobs", "AI任务"],
      ["prompts", "提示词参考"],
      ["history", "制作记录"],
    ]) {
      const b = button(label, () => {
        tab = key;
        location.hash = "project=" + encodeURIComponent(p.id) + "&tab=" + key;
        renderDetail(p);
      });
      b.setAttribute("role", "tab");
      b.setAttribute("aria-selected", String(tab === key));
      tabs.append(b);
    }
    tabs.append(button("试穿皮肤",()=>openSkins(p)));
    const panel = $("#panel");
    panel.replaceChildren();
    if (tab === "assets") return assets(p, panel);
    if (tab === "jobs") return jobs(p, panel);
    if (tab === "prompts") return prompts(p, panel);
    if (tab === "history") return history(p, panel);
    flow(p, panel);
  }
  function surface(title) {
    const s = el("article", null, { class: "surface" });
    s.append(el("h2", title));
    return s;
  }
  function flow(p, panel) {
    const s = surface("从定稿到本机入库"),
      row = el("div", null, { class: "flow" });
    for (const [title, note] of [
      ["身份定稿", current(p, "image", p.target==="classroom"?"base-10":"adult") ? "成年图已导入" : "先完成成年图作为参考"],
      [p.target==="classroom"?"成长与套装":"五形态", p.assets.filter((a) => a.kind === "image").length + "份图片，逐张审核"],
      [p.target==="classroom"?"无需视频":"四动作", p.target==='classroom'?'本站仅要求20张成长/套装图片':p.assets.filter((a) => a.kind === "video").length + "份视频，先看原尺寸"],
      ["质量审核", p.progress.completedSlots + " / "+p.progress.required+" 项已通过"],
      ["本机入库", p.status === "published" ? "本机作品库可见" : "素材审核通过后可入库"],
    ]) {
      const x = el("article");
      x.append(el("strong", title), el("small", note));
      row.append(x);
    }
    s.append(row);
    panel.append(s);
    const identity = surface("这位伙伴的身份与质量标准");
    identity.append(
      el("p", p.identity),
      el(
        "p",
        p.target === "classroom" ? "基础与学院装分别需要 10 张透明图，每张不超过 512 KiB。" : "形态图至少 " +
          p.quality.minImageWidth +
          "px；视频原生至少 " +
          p.quality.minVideoWidth +
          "px。低清放大不会变成合格高清。",
        { class: "muted" },
      ),
    );
    panel.append(identity);
    const pub = surface("审核通过，再进入作品库");
    pub.append(
      el("p", "入库和导出只保存在这台电脑，旧版本和原素材都会保留。平台投稿、送审和公开发布需分别确认。", {
        class: "muted",
      }),
    );
    const actions = el("div", null, { class: "card-actions" });
    actions.append(
      button(
        p.status === "published" ? "保存新的本机版本" : "审核完成并本机入库",
        () => mutate(p, "publish", {}),
        "primary",
      ),
      button("撤回本机入库，保留素材", () => mutate(p, "unpublish", { note: "撤回本机入库" })),
      button("导出素材包", async () => {
        const r = await api("/api/projects/" + p.id + "/export", {});
        message("已导出到 " + r.path);
      }),
    );
    if (p.target !== "classroom") {
      actions.append(button("图片先入库 · 视频后补", () => mutate(p, "publish", {mediaMode:"image-first"})));
      const pending = p.published?.videoPending;
      pub.append(el("p", pending?.length ? "本机图片版待补充 · " + pending.map(s => state.labels[s] || s).join("、") +
        "。补齐并审核后可另存本机新版本，原版保留。" : "图片版需要五张形态全部审核通过。学院在线投稿仍需四段动作。", {class:"muted"}));
    }
    pub.append(actions);
    panel.append(pub);
  }
  function assets(p, panel) {
    for (const kind of (p.target === 'classroom' ? ['image'] : ["image", "video"])) {
      const section = surface(
          kind === "image" ? (p.target === 'classroom' ? '十级成长和十级套装 · 逐级对应' : "五个形态 · 保持同一身份") : "四段动作 · 背景、声音与细节一起检查",
        ),
        grid = el("div", null, { class: "asset-grid" });
      for (const slot of kind === "image"
        ? (p.target === "classroom" ? p.jobs.filter(j=>j.kind==="image"&&!j.supersededBy).map(j=>j.slot) : ["adult", "egg", "baby", "juvenile", "ultimate"])
        : ["feeding", "petting", "bathing", "evolution"]) {
        const a = current(p, kind, slot),
          card = el("article", null, { class: "asset-card", "data-slot": kind + "." + slot }),
          visual = el("div", null, { class: "asset-visual" });
        if (a) {
          const node = el(kind === "image" ? "img" : "video", null, {
            src: src(p, a),
            "aria-label": state.labels[slot],
          });
          if (kind === "video") {
            node.controls = true;
            node.preload = "none";
            node.playsInline = true;
            const poster = art(p);
            if (poster) node.poster = src(p, poster);
          } else node.alt = p.name + state.labels[slot];
          visual.append(node);
        } else visual.append(el("span", "＋", { class: "placeholder" }));
        const info = el("div");
        info.append(
          el("h3", state.labels[slot]),
          el(
            "p",
            a
              ? a.width + " × " + a.height + " · " + (a.bytes / 1024).toFixed(0) + "KB"
              : "尚未产出，不使用占位图冒充成品",
          ),
        );
        if (a) {
          info.append(
            badge(
              reviewNames[a.review.state],
              a.review.state === "approved"
                ? "good"
                : a.review.state === "rejected"
                  ? "bad"
                  : "warning",
            ),
          );
          if (!Array.isArray(a.warnings)) info.append(el("p", "旧稿缺少质检记录，请核对原图", { class: "warning-text" }));
          else if (a.warnings.length) info.append(el("p", a.warnings[0], { class: "warning-text" }));
        }
        const actions = el("div", null, { class: "card-actions" });
        if (a) actions.append(button("原尺寸 / 审核", () => viewAsset(p, a)));
        actions.append(
          button(a ? "上传新版本" : "导入产物", () => {
            uploadTarget = { project: p.id, kind, slot };
            $("#upload").accept = kind === "image" ? ".png,.webp" : ".mp4";
            $("#upload").click();
          }),
        );
        info.append(actions);
        card.append(visual, info);
        grid.append(card);
      }
      section.append(grid);
      panel.append(section);
    }
  }
  function jobs(p, panel) {
    const s = surface("AI制作队列");
    agents.summary(s,p);
    s.append(
      el(
        "p",
        "AI领取任务后使用真实生成工具，登记平台任务ID，再导入产物。未调用平台时不会显示“生成中”。",
        { class: "muted" },
      ),
    );
    p.jobs.forEach((j, i) => {
      const row = el("div", null, { class: "job", "data-job": j.id }),
        body = el("div", null, { class: "job-content" });
      body.append(
        el("h3", state.labels[j.slot] + " · " + kinds[j.kind]),
        badge(j.agent?agents.label(j):names[j.status] || j.status, j.ready ? "good" : ""),
        el(
          "p",
          j.agent ? agents.description(j) : j.ready
            ? "参考图已齐，可以领取"
            : j.status === "queued"
              ? "等待审核通过的成年 / 究极参考图"
              : j.generation?.note || "制作记录已保存",
        ),
      );
      body.append(
        el(
          "p",
          j.agent?(j.agent.batch?"批次 "+j.agent.batch.slice(0,8):"单项授权")+" · 不含付费和平台发布权限":j.cost
            ? (j.cost.historical ? "历史 · " : "") +
                (j.cost.charged ? "已扣 " : "报价 ") +
                j.cost.credits +
                " 积分"
            : "未登记统一积分，不按0计算",
        ),
      );
      if(j.agent&&j.agent.state!=="delivered"&&!agents.blocked(j.agent))row.dataset.expiry=j.agent.expiresAt;
      if (j.generation?.id) body.append(el("p", "平台任务 " + j.generation.id));
      const actions = el("div", null, { class: "job-actions" });
      actions.append(
        button("提示词", () => showPrompt(p, j)),
      );
      agents.actions(actions,p,j);
      if(!j.agent)actions.append(
        button("复制给AI", () =>
          copy(
            JSON.stringify(
              {
                skill: "hsxy-pet-production",
                projectId: p.id,
                projectRevision: p.revision,
                jobId:j.id,kind:j.kind,slot:j.slot,label:j.label,prompt:j.prompt,
              },
              null,
              2,
            ),
          ),
        ),
      );
      if (
        j.status === "completed" &&
        !j.supersededBy &&
        current(p, j.kind, j.slot)?.review?.state === "rejected"
      )
        actions.append(button("创建返工任务", () => mutate(p, "retry", { jobId: j.id })));
      if (j.ready)
        actions.append(
          button(
            "领取任务",
            () => mutate(p, "claim", { jobId: j.id, worker: "local-operator" }),
            "primary",
          ),
        );
      row.append(
        el("span", String(i + 1).padStart(2, "0"), { class: "job-number" }),
        body,
        actions,
      );
      s.append(row);
    });
    panel.append(s);
  }
  function prompts(p, panel) {
    const s = surface("完整提示词与参考关系");
    s.append(
      el("p", "非成年形态依赖已审核的成年图；进化再参考究极形态。提示词不会替代真实产物和审核。", {
        class: "muted",
      }),
    );
    for (const j of p.jobs) {
      const row = el("div", null, { class: "prompt-row" }),
        label = el("div");
      label.append(
        el("strong", state.labels[j.slot]),
        el(
          "small",
          " / " +
            kinds[j.kind] +
            " · " +
            (j.dependsOn.length ? j.dependsOn.join("、") : "身份锚点"),
        ),
      );
      row.append(
        label,
        button("查看 / 复制", () => showPrompt(p, j)),
      );
      s.append(row);
    }
    panel.append(s);
  }
  function history(p, panel) {
    const s = surface("制作记录与已保存版本"),
      ul = el("ul", null, { class: "history" });
    for (const e of [...p.events].reverse()) {
      const li = el("li");
      li.append(
        el("time", new Date(e.at).toLocaleString()),
        el(
          "strong",
          {
            created: "建立档案",
            "artifact-attached": "导入真实产物",
            "same-artifact": "复用已有文件",
            reviewed: "素材审核",
            claimed: "AI领取任务",
            "agent-assigned":"授权单项任务",
            "agent-claimed":"AI 接手制作",
            "agent-revoked":"收回协作任务",
            "provider-status": "平台进度",
            "published-local": "已存入本机",
            "unpublished-local": "本地下架",
          }[e.type] || e.type,
        ),
        el("p", (e.worker?e.worker+" · ":"")+(e.note || e.assetId || e.jobId || e.publicationId || "")),
      );
      ul.append(li);
    }
    s.append(ul);
    panel.append(s);
  }
  async function mutate(p, action, body) {
    await api("/api/projects/" + p.id + "/" + action, { ...body, revision: p.revision });
    await load();
    message("已保存，原素材和制作记录保留。");
  }
  async function copy(text) {
    await navigator.clipboard.writeText(text);
    message("已复制。");
  }
  function showPrompt(p, j) {
    $("#prompt-title").textContent = p.name + " · " + state.labels[j.slot];
    $("#prompt-content").textContent = j.prompt;
    $("#prompt-dependencies").textContent = j.references.length
      ? "已准备参考：" +
        j.references.map((a) => state.labels[a.slot] + "（" + a.file + "）").join("；")
      : j.dependsOn.length
        ? "需先审核参考：" + j.dependsOn.join("、")
        : "本图是后续形态与动作的身份参考。";
    $("#prompt-dialog").showModal();
  }
  function viewAsset(p, a) {
    asset = { projectId: p.id, id: a.id };
    $("#asset-title").textContent = p.name + " · " + state.labels[a.slot];
    const view = $("#asset-view");
    for (const v of view.querySelectorAll("video")) v.pause();
    view.replaceChildren();
    const media = el(a.kind === "image" ? "img" : "video", null, { src: src(p, a) });
    if (a.kind === "video") {
      media.controls = true;
      media.preload = "metadata";
      media.playsInline = true;
    } else media.alt = p.name + state.labels[a.slot];
    media.style.width = a.width + "px";
    view.append(media);
    $("#asset-meta").replaceChildren(
      el(
        "p",
        a.width +
          " × " +
          a.height +
          " · " +
          (a.bytes / 1024).toFixed(0) +
          "KB · " +
          (a.duration ? a.duration.toFixed(2) + "秒 · " : "") +
          "SHA " +
          a.sha256.slice(0, 16),
      ),
      el("p", a.agent?"协作交回 · "+a.agent.name:a.source),
      el("p", !Array.isArray(a.warnings) ? "旧稿缺少质检记录，请核对原图。" :
        a.warnings.join("；") || "已通过尺寸与格式检查，还需人工核对画质。", {
        class: !Array.isArray(a.warnings) || a.warnings.length ? "warning-text" : "",
      }),
    );
    const versions = $("#asset-versions");
    versions.replaceChildren();
    for (const v of p.assets.filter((v) => v.kind === a.kind && v.slot === a.slot))
      versions.append(
        button(
          (v.id === a.id ? "当前查看 · " : "") + v.width + "px / " + v.sha256.slice(0, 6),
          () => viewAsset(p, v),
        ),
      );
    $("#review-form").reset();
    $("#review-form [name=note]").value = a.review.note || "";
    if (!$("#asset-dialog").open) $("#asset-dialog").showModal();
  }
  document
    .querySelectorAll("[data-close]")
    .forEach((b) => b.addEventListener("click", () => b.closest("dialog").close()));
  for (const d of document.querySelectorAll("dialog"))
    d.addEventListener("close", () => {
      for (const v of d.querySelectorAll("video")) {
        v.pause();
        v.removeAttribute("src");
        v.load();
      }
    });
  const targetInput=document.querySelector('#create-form [name=target]');
  targetInput.onchange=()=>{
    const image=document.querySelector('#create-form [name=minImageWidth]'),video=document.querySelector('#create-form [name=minVideoWidth]');
    const classroom=targetInput.value==='classroom';
    if(image.value==='1024'||image.value==='512')image.value=classroom?'512':'1024';
    image.min=classroom?'128':'256';video.closest('label').hidden=classroom;
  };
  $("#create").onclick = () => {
    $("#create-form").reset();
    if (filter === "drafts") targetInput.value = $("#publish-platform").value;
    targetInput.onchange();
    $("#new-project").showModal();
  };
  $("#ai-help").onclick = () => {
    if (!state) return;
    $("#ai-work-command").textContent =
      "请使用 $hsxy-pet-production。\n工作区：" +
      state.doctor.workspace +
      "\n先运行 work 自动领取可执行任务；保存返回的workerId、jobId、projectId和lease。\n执行真实生成工具，heartbeat记录进度，再用upload上传并做原尺寸审核。\n继续时提供原workerId/lease，有平台ID先查原任务，不重复付费。";
    agents.intro($("#agent-intro"));
    $("#ai-help-dialog").showModal();
  };
  $("#copy-ai-work").onclick = () => run(() => copy($("#ai-work-command").textContent));
  $("#upload-material").onclick = () => {
    const p = project();
    if (!p) return;
    const select = $("#upload-picker-form [name=target]");
    select.replaceChildren();
    const seen = new Set();
    for (const j of p.jobs) {
      const key = j.kind + "." + j.slot;
      if (seen.has(key)) continue;
      seen.add(key);
      select.append(el("option", kinds[j.kind] + " · " + state.labels[j.slot], { value: key }));
    }
    $("#upload-picker").showModal();
  };
  $("#upload-picker-form").onsubmit = (e) => {
    e.preventDefault();
    const p = project();
    if (!p) return;
    const [kind, slot] = new FormData(e.target).get("target").split(".");
    uploadTarget = { project: p.id, kind, slot };
    $("#upload").accept = kind === "image" ? ".png,.webp" : ".mp4";
    $("#upload-picker").close();
    $("#upload").click();
  };
  $("#create-form").onsubmit = (e) => {
    e.preventDefault();
    run(async () => {
      const f = new FormData(e.target),
        body = Object.fromEntries(f);
      body.quality = {
        minImageWidth: Number(body.minImageWidth),
        minVideoWidth: Number(body.minVideoWidth),
      };
      body.palette = body.palette
        .split(/[，,]/)
        .map((v) => v.trim())
        .filter(Boolean);
      const p = await api("/api/projects", body);
      $("#new-project").close();
      await load();
      openProject(p.id);
      message('已建立'+p.progress.required+'项制作任务；本地完成后仍须目标站点许可确认和管理员审核。');
    }, e.submitter);
  };
  $("#upload").onchange = () =>
    run(async () => {
      const file = $("#upload").files[0];
      if (!file || !uploadTarget) return;
      const p = state.projects.find((p) => p.id === uploadTarget.project);
      const q = new URLSearchParams({
        ...uploadTarget,
        revision: String(p.revision),
        name: file.name,
      });
      const r = await fetch("/api/projects/" + p.id + "/upload?" + q, {
        method: "PUT",
        headers: { "Content-Type": "application/octet-stream", "X-Studio-CSRF": state.csrf },
        body: file,
      });
      const data = await r.json();
      if (!r.ok) throw Error(data.error);
      $("#upload").value = "";
      await load();
      message("产物已导入，请按原尺寸审核。");
    });
  $("#review-form").onsubmit = (e) => {
    e.preventDefault();
    run(async () => {
      const form = new FormData(e.target),
        p = state.projects.find((p) => p.id === asset.projectId);
      await mutate(p, "review", {
        assetId: asset.id,
        state: e.submitter.value,
        note: form.get("note"),
        identityConfirmed: form.has("identityConfirmed"),
        qualityConfirmed: form.has("qualityConfirmed"),
      });
      $("#asset-dialog").close();
    }, e.submitter);
  };
  $("#copy-prompt").onclick = () => run(() => copy($("#prompt-content").textContent));
  $("#copy-skill").onclick = () =>
    run(() =>
      copy(
        "请使用 $hsxy-pet-production，读取 SKILL.md，连接本地宠物生产工作区 " +
          state.doctor.workspace +
          "。先领取可执行任务，沿用已审参考图，真实生成后登记任务ID和费用，导入产物并按原尺寸审核。缺账号走官方注册/授权，需要验证码或报价确认时再请我处理。",
      ),
    );
  $("#refresh").onclick = () => run(load, $("#refresh"));
  $("#back").onclick = () => {
    selected = null;
    location.hash = "";
    render();
  };
  $("#search").oninput = (e) => {
    query = e.target.value;
    renderList();
  };
  for (const [id, key] of [
    ["all-projects", "all"],
    ["published-projects", "published"],
    ["draft-center", "drafts"],
    ["insights", "insights"], ["skins", "skins"],
    ["accounts", "accounts"],
  ])
    $("#" + id).onclick = () => {
      selected = null;
      filter = key;
      location.hash = "view=" + key;
      render();
    };
  function readHash() {
    const hash = new URLSearchParams(location.hash.slice(1)),
      id = hash.get("project"),
      nextTab = hash.get("tab") || "flow",
      view = ["all", "published", "accounts", "drafts", "insights", "skins"].includes(hash.get("view")) ? hash.get("view") : "all";
    if(view==="skins"&&filter===view&&state&&selected===null&&!id){
      const pet=hash.get("pet");
      if(pet&&state.projects.some(p=>p.id===pet)&&document.querySelector("#ward-project")?.value!==pet) {
        skins.select({id:pet});
        return run(skins.show);
      }
    }
    if (selected === id && tab === nextTab && filter === view) return;
    selected = id;
    tab = nextTab;
    filter = view;
    if (state) render();
  }
  addEventListener("hashchange", readHash);
  readHash();
  run(load);
  loadActivity();
  setInterval(loadActivity, 3000);
})();
