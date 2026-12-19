window.classDraftPanel = function ({ api, el, message, projects, openProject }) {
  const root = document.querySelector("#draft-panel");
  const $ = (selector) => root.querySelector(selector);
  const call = (action, data = {}) => api("/api/classroom/" + action, data);
  root.innerHTML = `
    <div class="section-heading"><div><h1>发布中心</h1><p>选择本机作品，核对素材和投稿账号。</p></div>
      <label>目标平台<select id="publish-platform"><option value="classroom">Class · 班级宠物园</option><option value="academy">幻兽学院</option></select></label></div>
    <section id="academy-area" hidden>
      <article class="surface">
        <div class="class-line"><h2>幻兽学院 · 五个形态与四段动作</h2>
          <button id="academy-create" class="primary">新建学院作品</button></div>
        <p>五个形态通过审核可先存图片版，补齐四段动作后发布完整版本。</p>
        <div class="muted">站点投稿沿用学院 PetAgent 授权和独立审核。远程作品号以学院回执为准，当前页面只显示本机档案。</div>
      </article>
      <div id="academy-projects"></div>
    </section>
    <div id="class-area">
      <article class="surface class-line">
        <div><strong id="class-identity">尚未连接 Class</strong>
          <div class="muted" id="session-info">用本人主账号在独立 Edge 窗口登录，返回后点击连接。</div></div>
        <button id="class-login">打开 Class 登录</button><button id="class-connect">连接账号</button>
        <button id="class-logout" hidden>断开</button>
      </article>
      <article class="surface">
        <div class="class-line">
          <label>本地宠物<select id="class-pet" aria-label="选择本地宠物"></select></label>
          <button id="class-dir">选目录</button><button id="class-zip">选 ZIP</button><button id="class-reload">刷新目录</button><button id="class-check" class="primary">校验并预览</button>
        </div>
        <details id="loose-files"><summary>直接选择 20 张图片</summary>
          <p>基础图和学院装各选 10 张。文件名用 1 到 10（可带前导零），支持透明 PNG、WebP，每张最多 512 KiB。</p>
          <div class="class-line">
            <label>作品名<input id="loose-name" maxlength="60"></label>
            <label>基础图<input id="loose-base" type="file" multiple accept=".png,.webp"></label>
            <label>学院装<input id="loose-academy" type="file" multiple accept=".png,.webp"></label>
            <button id="loose-check">保存本机副本并预览</button>
          </div>
        </details>
        <div id="source-info" class="muted" role="status"></div>
        <div id="class-preview" hidden>
          <div class="class-line"><h2 id="class-title"></h2><span class="badge good" id="check-result"></span>
            <button id="dark-preview">深色背景</button></div>
          <div id="class-art"></div>
          <form id="class-meta">
            <div class="two-col"><label>作品名称<input name="name" required maxlength="60"></label>
              <label>公开署名<input name="author_name" required maxlength="40"></label></div>
            <label>简介<textarea name="summary" required maxlength="600" rows="2"></textarea></label>
            <label>图片来源<textarea name="source_note" maxlength="2000" rows="2"></textarea></label>
            <div class="class-line"><div>只保存私有草稿，不代签、不送审、不上架。</div>
            <button type="button" id="class-grant" disabled>允许 CLI 上传此稿</button>
            <button type="submit" class="primary" id="class-upload" disabled>上传并保存草稿</button></div>
          </form>
          <p id="class-hint" role="status"></p>
        </div>
      </article>
      <div class="section-heading"><h2>上传任务</h2><button id="class-jobs">刷新任务</button></div>
      <div id="class-tasks" aria-live="polite"></div>
    </div>
    <dialog id="class-zoom"><header><h2></h2><button aria-label="关闭预览">×</button></header><img alt="原图预览"></dialog>`;
  const form = $("#class-meta"), select = $("#class-pet");
  let pack, account, initialized = false, working = false, polling, granted = false;
  const stateLabels = { checking:"核对原稿", creating:"创建草稿", uploading:"上传图片", saving:"保存映射",
    verifying:"回读作品", saved:"已核对", failed:"未完成", interrupted:"等待恢复" };
  const review = { draft:"草稿", rejected:"已退回", pending:"待审核", preview:"预约预览",
    published:"已发布", withdrawn:"已下架" };

  function buttons() {
    $("#class-upload").disabled = $("#class-grant").disabled = !pack || !account?.canCreate || working;
    $("#class-grant").textContent = granted ? "撤销此稿 CLI 授权" : "允许 CLI 上传此稿";
    $("#class-logout").hidden = !account && !loginTimer;
    select.disabled = working;
  }
  async function run(work, node) {
    if (working) return;
    working = true;
    buttons();
    if (node) node.disabled = true;
    $("#publish-platform").disabled = true;
    message("");
    try { await work(); }
    catch (e) {
      if (/HTTP 401|身份已改变|请先在工作台连接/.test(e.message)) forget(e.message);
      message(e.message, true);
      $("#class-hint").textContent = e.message;
    } finally {
      working = false;
      if (node) node.disabled = false;
      $("#publish-platform").disabled = false;
      buttons();
    }
  }
  function click(selector, work) {
    const node = $(selector);
    node.onclick = () => run(work, node);
  }
  function clear() {
    pack = null;
    granted = false;
    $("#class-art").replaceChildren();
    $("#class-preview").hidden = true;
    $("#class-hint").textContent = "";
    buttons();
  }
  async function list() {
    const previous = select.value;
    clear();
    const { items, warnings } = await call("list");
    select.replaceChildren();
    for (const item of items)
      select.append(el("option", item.label + " · " + item.group, { value: item.id }));
    if (items.some(x => x.id === previous)) select.value = previous;
    $("#source-info").textContent = (items.length
      ? items.length + " 个本机条目 · 只读取选中的一只 · 基础与学院装各 10 张"
      : "暂无作品。请配置 class-sources.local.json 或在制作台创建 Class 作品。") + warnings.join(" / ");
  }
  select.onchange = clear;
  click("#class-reload", list);
  for (const [selector, kind] of [["#class-dir", "directory"], ["#class-zip", "zip"]]) {
    click(selector, async () => {
      const choice = await call("choose", { kind });
      if (choice.canceled) return;
      await list();
      select.value = choice.id;
    });
  }
  let loginTimer, loginAttempt = 0;
  function forget(text) {
    clearTimeout(loginTimer);
    loginTimer = null;
    loginAttempt++;
    account = null;
    granted = false;
    $("#class-identity").textContent = "尚未连接 Class";
    $("#session-info").textContent = text;
    buttons();
  }
  async function connect(attempt, retries = 0) {
    try {
      const next = await call("connect");
      if (attempt !== loginAttempt) return;
      account = { ...next, since: Date.now() };
      $("#class-identity").textContent = "Class · " + account.account;
      $("#session-info").textContent = account.canCreate
        ? "已连接 · 请保留登录窗口" + (Number.isInteger(account.projects) ? " · 已有 " + account.projects + " 份作品" : "")
        : "已登录，需在 Class 使用已开通开发协作的主账号。";
      $("#class-hint").textContent = "";
      buttons();
    } catch (e) {
      if (attempt !== loginAttempt) return;
      if (retries && /账号未登录或登录已过期|窗口已切换/.test(e.message)) {
        loginTimer = setTimeout(() => connect(attempt, retries - 1), 4000);
        return;
      }
      forget(e.message);
    }
  }
  click("#class-login", async () => {
    forget("请在即将打开的 Class 窗口登录。");
    await call("login");
    $("#session-info").textContent = "请在 Class 窗口完成登录并保持开启。两分钟内自动连接，也可以手动连接。";
    const attempt = loginAttempt;
    loginTimer = setTimeout(() => connect(attempt, 29), 4000);
  });
  click("#class-connect", async () => {
    forget("正在核对 Class 身份和创作权限…");
    await connect(loginAttempt);
  });
  click("#class-logout", async () => {
    await call("disconnect");
    forget("已断开。重新登录后可继续原账号的任务。");
  });
  $("#class-zoom button").onclick = () => $("#class-zoom").close();
  click("#dark-preview", () => {
    $("#dark-preview").textContent = $("#class-art").classList.toggle("dark") ? "浅色背景" : "深色背景";
  });
  async function preview() {
    clear();
    if (!select.value) throw Error("请先选择宠物");
    $("#source-info").textContent = "正在解码原图，检查尺寸、透明度和重复图片…";
    try { pack = await call("validate", { id: select.value }); }
    catch (e) { $("#source-info").textContent = e.message; throw e; }
    granted = pack.granted;
    $("#class-title").textContent = pack.fields.name;
    $("#source-info").textContent = "点选任一等级可放大预览";
    $("#check-result").textContent = "20 / 20 通过 · " +
      (pack.rows.reduce((n, r) => n + r.bytes, 0) / 1024).toFixed(1) + " KiB";
    for (const [key, value] of Object.entries(pack.fields)) form.elements[key].value = value;
    for (const [group, label] of [["base", "基础成长"], ["academy", "学院装扮"]]) {
      const grid = el("div", null, { class: "class-grid" });
      $("#class-art").append(el("h3", label), grid);
      for (const r of pack.rows.filter(r => r.slot.startsWith(group + "-"))) {
        const title = label + " Lv." + r.slot.split("-")[1] + " · " + r.width + " × " + r.height +
          " · " + (r.bytes / 1024).toFixed(1) + " KiB";
        const img = el("img", null, { alt: title, src: "data:image/" + r.format + ";base64," + r.base64 });
        const card = el("button", null, { title });
        card.append(img, el("span", "Lv." + r.slot.split("-")[1]));
        card.onclick = () => {
          $("#class-zoom h2").textContent = title;
          $("#class-zoom img").src = img.src;
          $("#class-zoom").showModal();
        };
        grid.append(card);
      }
    }
    $("#class-preview").hidden = false;
    $("#class-hint").textContent = account?.canCreate ? "" : "登录并连接 Class 后即可上传。";
  }
  click("#class-check", preview);
  click("#loose-check", async () => {
    const rows = [], name = $("#loose-name").value.trim();
    if (!name) throw Error("请填写作品名");
    for (const group of ["base","academy"]) {
      const files = [...$("#loose-"+group).files];
      if (files.length !== 10) throw Error("每组都需要选择十张图");
      for (const file of files) {
        const parts = /^0*(10|[1-9])\.(png|webp)$/i.exec(file.name);
        if (!parts || file.size > 524288) throw Error(file.name+" 请检查文件名和大小");
        const slot = group+"-"+parts[1];
        if (rows.some(r=>r.slot===slot)) throw Error(slot+" 等级重复");
        const base64 = await new Promise((resolve,reject)=>{
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result.split(",")[1]);
          reader.onerror = () => reject(Error("无法读取 "+file.name));
          reader.readAsDataURL(file);
        });
        rows.push({slot, format:parts[2].toLowerCase(), base64});
      }
    }
    const result = await call("images", {rows, name});
    await list();
    select.value = result.id;
    await preview();
    form.elements.name.value = name;
    $("#loose-files").open = false;
  });
  const body = () => ({ id: pack.id, digest: pack.digest, fields: Object.fromEntries(new FormData(form)) });
  form.onsubmit = (e) => {
    e.preventDefault();
    run(async () => {
      if (!account?.canCreate || !pack) return;
      await call("start", body());
      $("#class-hint").textContent = "请在下方查看任务进度与 Class 回执。";
      await tasks();
      $("#class-tasks").scrollIntoView({ block: "nearest" });
    });
  };
  click("#class-grant", async () => {
    if (!form.reportValidity()) return;
    const result = await call("grant", { ...body(), revoke: granted });
    granted = result.granted;
    $("#class-hint").textContent = granted ? "已允许 CLI 用当前资料上传这一份草稿，1 小时内有效。断开连接可撤销。" : "已撤销此稿的 CLI 授权。";
  });
  function academy() {
    const panel = $("#academy-projects");
    panel.replaceChildren();
    for (const p of projects().filter(p => !p.target || p.target === "academy")) {
      const card = el("article", null, { class: "surface" });
      const row = el("div", null, { class: "class-line" });
      const open = el("button", "查看制作与审核");
      open.onclick = () => openProject(p.id);
      row.append(el("strong", p.name + " · 已审核 " + p.progress.completedSlots + "/9" + (p.published?.mediaMode === "image-first" ? " · 本机图片版" : "")), open);
      if (p.status === "published") {
        const download = el("button", "导出学院素材包", { class: "primary" });
        download.onclick = () => run(async () => {
          const result = await api("/api/projects/" + p.id + "/export", {});
          message("学院素材包已导出到 " + result.path);
        }, download);
        row.append(download);
      }
      card.append(row, el("p", "本机项目 " + p.id + (p.published ? " · 本机版本 " + p.published.version : " · 制作中")));
      panel.append(card);
    }
    if (!panel.childElementCount) panel.append(el("p", "当前工作区还没有学院作品。", { class: "empty" }));
  }
  $("#academy-create").onclick = () => document.querySelector("#create").click();
  $("#publish-platform").onchange = () => run(show);
  async function tasks() {
    clearTimeout(polling);
    const rows = await call("status");
    const panel = $("#class-tasks");
    if (account && rows.some(t => t.error?.includes("HTTP 401") && Date.parse(t.updatedAt) >= account.since)) forget("会话失效，重新登录后从断点继续。");
    panel.replaceChildren();
    if (!rows.length) panel.append(el("p", "尚无上传任务", { class: "muted" }));
    for (const t of rows) {
      const card = el("article", null, { class: "surface" });
      const line = el("div", null, { class: "class-line" });
      line.append(el("strong", t.name + " · " + (t.via === "cli" ? "CLI" : "人工")),
        el("span", stateLabels[t.state] + " · " + t.confirmed + "/20" + (t.current ? " · " + t.current : "")));
      card.append(line, el("progress", null, { max: 20, value: t.confirmed }));
      if (t.projectId) card.append(el("div", "Class 作品 ID  " + t.projectId));
      if (t.remote) card.append(el("div", "最近回读 · " + (review[t.remote.status] || t.remote.status) +
        " · 修订 " + t.remote.revision + (t.remote.mapped ? " · 20 张映射一致" : " · 尚未核齐") +
        " · " + new Date(t.remote.checkedAt).toLocaleString()));
      if (t.error) card.append(el("p", t.error, { class: "draft-error" }));
      function action(text, method) {
        const btn = el("button", text);
        btn.onclick = () => run(async () => {
          await call(method, { task: t.task });
          await tasks();
        }, btn);
        line.append(btn);
      }
      if (["failed", "interrupted"].includes(t.state)) action("从断点继续", "resume");
      if (t.projectId && ["failed", "interrupted", "saved"].includes(t.state)) action("回读状态", "refresh");
      panel.append(card);
    }
    if (!root.hidden && !$("#class-area").hidden) polling = setTimeout(() => {
      if (!root.hidden && !$("#class-area").hidden) tasks().catch(e => message(e.message, true));
    }, rows.some(t => !["saved", "failed", "interrupted"].includes(t.state)) ? 900 : 6000);
  }
  click("#class-jobs", tasks);
  async function show() {
    const isClass = $("#publish-platform").value === "classroom";
    $("#class-area").hidden = !isClass;
    $("#academy-area").hidden = isClass;
    clearTimeout(polling);
    if (!isClass) return academy();
    if (!initialized || !pack) { await list(); initialized = true; }
    await tasks();
  }
  return { show };
};
