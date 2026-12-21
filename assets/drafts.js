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
        <p>五个形态可先保存在本机。补齐四段动作后，可导出完整作品并用本人授权投稿。</p>
        <div class="muted">这里显示本机作品。学院投稿先保存私人草稿，送审需本人另行确认。作品号以学院回执为准。</div>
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
          <button id="class-dir">选目录</button><button id="class-zip">选 ZIP（可多选）</button><button id="class-reload">刷新目录</button><button id="class-check" class="primary">校验并预览</button>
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
      <p id="single-service" class="muted" role="status" hidden>当前服务支持单只上传。请先完成本次上传，退出旧服务后双击新版启动批量导入。</p>
      <details class="surface" id="batch-area" hidden>
        <summary>批量导入与上传 · 每批最多 100 只</summary>
        <p class="muted">先选择目录或多个 ZIP，勾选作品并预检。原包有资料时优先使用，以下仅补空字段。上传前请逐项核对。</p>
        <div class="class-line"><button id="batch-select">选前 100 只</button><button id="batch-none">清空选择</button>
          <span id="batch-count"></span></div>
        <div id="batch-items"></div>
        <div class="two-col"><label>缺省署名<input id="batch-author" maxlength="40"></label>
          <label>缺省简介<input id="batch-summary" maxlength="600" placeholder="可用 {name} 代表作品名"></label></div>
        <label>图片来源（仅补空项）<input id="batch-source" maxlength="2000"></label>
        <div class="class-line"><button id="batch-check" class="primary">新建批次并预检</button>
          <label>继续本机批次<select id="batch-history"></select></label></div>
        <p id="batch-info" role="status"></p>
        <progress id="batch-bar" max="100" value="0"></progress>
        <div class="class-line">
          <button id="batch-rescan" hidden>继续预检</button>
          <button id="batch-upload" class="primary" hidden>上传剩余草稿</button>
          <button id="batch-grant" hidden>允许 CLI 上传此批</button>
          <button id="batch-pause" hidden>本只完成后暂停</button>
        </div>
        <p class="muted">同账号先完成 3 只草稿回读，至少 1 只人工上传。每次只上传一只，不会自动送审。点作品名查看原图。</p>
        <div id="batch-rows"></div>
      </details>
      <div class="section-heading"><h2>上传任务</h2><button id="class-jobs">刷新任务</button></div>
      <div id="class-tasks" aria-live="polite"></div>
    </div>
    <dialog id="class-zoom"><header><h2></h2><button aria-label="关闭预览">×</button></header><img alt="原图预览"></dialog>`;
  const form = $("#class-meta"), select = $("#class-pet");
  let pack, account, initialized = false, working = false, polling, granted = false;
  let supportsPreflight = false;
  const checks = new Map();
  const stateLabels = { checking:"核对原稿", creating:"创建草稿", uploading:"上传图片", saving:"保存映射",
    verifying:"回读作品", saved:"已核对", failed:"未完成", interrupted:"等待恢复" };
  const review = { draft:"草稿", rejected:"已退回", pending:"待审核", preview:"预约预览",
    published:"已发布", withdrawn:"已下架" };

  function buttons() {
    $("#class-upload").disabled = $("#class-grant").disabled = !pack || !account?.canCreate || working;
    for (const key of ["upload","grant"]) $("#batch-"+key).disabled = !account?.canCreate || working;
    $("#class-grant").textContent = granted ? "撤销此稿 CLI 授权" : "允许 CLI 上传此稿";
    $("#class-logout").hidden = !account && !loginTimer;
    $("#batch-check").disabled=working || $("#batch-check").dataset.active==="true";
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
  async function list(afterPick = false) {
    const previous = select.value;
    clear();
    const { items, warnings } = await call("list");
    select.replaceChildren();
    const title = item => [item.label, {zip:"ZIP",directory:"目录"}[item.kind], item.group].filter(Boolean).join(" · ");
    for (const item of items)
      select.append(el("option", title(item), { value: item.id }));
    if (afterPick && items.some(x => typeof x.chosen === "boolean")) {
      select.value = items.find(x => x.chosen)?.id || "";
    } else if (!afterPick && items.some(x => x.id === previous)) select.value = previous;
    const entries=$("#batch-items");
    entries.replaceChildren();
    for (const item of items) {
      const label=el("label"), box=el("input",null,{type:"checkbox",value:item.id});
      label.append(box,document.createTextNode(title(item)));
      entries.append(label);
    }
    countSelected();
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
      await list(true);
      if (choice.id) select.value = choice.id;
    });
  }
  let loginTimer, loginAttempt = 0;
  function forget(text) {
    clearTimeout(loginTimer);
    loginTimer = null;
    loginAttempt++;
    account = null;
    checks.clear();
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
      showAllowance();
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
  function showAllowance() {
    $("#session-info").textContent = account.canCreate
      ? "已连接 · 请保留登录窗口" + (account.quota
        ? " · 作品 " + account.quota.used + " / " + account.quota.limit + " · 可新建 " + account.quota.remaining + " 份"
        : (Number.isInteger(account.projects) ? " · 已有 " + account.projects + " 份作品" : "") + " · 额度未返回，请核对 Class 创作中心")
      : "已登录，需在 Class 使用已开通开发协作的主账号。";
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
  const selectedIds=()=>[...$("#batch-items").querySelectorAll("input:checked")].map(n=>n.value);
  function countSelected() { $("#batch-count").textContent=selectedIds().length+" / 100 已选"; }
  $("#batch-items").onchange=countSelected;
  for(const [action,limit] of [["select",100],["none",0]]) {
    $("#batch-"+action).onclick=()=>{
      $("#batch-items").querySelectorAll("input").forEach((box,i)=>box.checked=i<limit);
      countSelected();
    };
  }
  let batch, batchTimer, requestNumber=0;
  const batchLabels={pending:"待检查",checking:"检查中",ready:"预检通过",invalid:"不合格",duplicate:"重复",
    paused:"暂停",complete:"全部已核对",partial:"部分完成",...stateLabels};
  const history=$("#batch-history");
  async function batchStatus(id=history.value) {
    clearTimeout(batchTimer);
    const seq=++requestNumber;
    if(!id)return;
    const result=await call("batchstatus",{task:id});
    if(seq!==requestNumber)return;
    batch=result;
    const {rows,saved,active,digest}=batch, total=rows.length;
    const rejected=rows.filter(r=>r.state==="invalid" || r.state==="duplicate").length;
    const failed=rows.filter(r=>r.state==="failed").length;
    const inspected=rows.filter(r=>!["pending","checking","interrupted"].includes(r.state)).length;
    const ready=rows.some(r=>["ready","failed","interrupted"].includes(r.state));
    const current=rows.find(r=>["checking","uploading"].includes(r.state));
    $("#batch-info").textContent=(batch.stopping?"即将暂停":batchLabels[batch.state])+
      " · 已检 "+inspected+"/"+total+" · 已读图片 "+(batch.bytes/1048576).toFixed(2)+" MiB · 已保存 "+saved+" · 跳过 "+rejected+" · 待重试 "+failed+
      (current?" · "+current.name+(current.confirmed!==undefined?" "+current.confirmed+"/20":""):"")+
      (batch.error?" · "+batch.error:"");
    $("#batch-bar").max=total;
    $("#batch-bar").value=digest?saved:inspected;
    $("#batch-check").disabled=active;
    $("#batch-check").dataset.active=String(active);
    $("#batch-rescan").hidden=active || !!digest && !rows.some(r=>r.state==="invalid") || rows.some(r=>r.task);
    $("#batch-pause").hidden=!active || batch.stopping;
    $("#batch-upload").hidden=$("#batch-grant").hidden=active || !digest || !ready;
    if(batch.error?.includes("401") && account && batch.updated>=account.since) forget("会话失效，请重新连接后继续批次");
    $("#batch-grant").textContent=batch.granted?"撤销 CLI 批次授权":"允许 CLI 上传此批";
    const container=$("#batch-rows");
    const before=container.scrollTop;
    container.replaceChildren();
    rows.forEach((r,i)=>{
      const line=el("div",null,{class:"batch-row"});
      const btn=el("button",(i+1)+" · "+r.name);
      btn.disabled=!r.digest;
      btn.onclick=()=>run(async()=>{
        select.value=r.id;
        if(!select.value) throw Error("请重新选择本批次的原始目录或 ZIP");
        await preview();
        if(pack.digest!==r.digest){clear();throw Error("图片已变更，请重新预检");}
        for (const [k,v] of Object.entries(r.fields)) form.elements[k].value=v;
        $("#class-preview").scrollIntoView({block:"start"});
      },btn);
      line.append(btn,el("span",[batchLabels[r.state],r.fields?.author_name,r.fields?.summary,r.fields?.source_note,
        r.projectId,r.error].filter(Boolean).join(" · ")));
      container.append(line);
    });
    container.scrollTop=before;
    if(active && $("#batch-area").open && !root.hidden)
      batchTimer=setTimeout(()=>batchStatus(id).catch(e=>message(e.message,true)),1400);
  }
  async function batches(preferred) {
    const {items}=await call("batchstatus");
    history.replaceChildren(...items.map(b=>el("option",new Date(b.updated).toLocaleString()+" · "+b.id.slice(0,8),{value:b.id})));
    if(preferred)history.value=preferred;
    await batchStatus();
  }
  $("#batch-area").ontoggle=()=>{
    if($("#batch-area").open) batches().catch(e=>message(e.message,true));
    else clearTimeout(batchTimer);
  };
  history.onchange=()=>run(()=>batchStatus());
  click("#batch-check",async()=>{
    const b=await call("batchcheck",{ids:selectedIds(),defaults:{author_name:$("#batch-author").value,
      summary:$("#batch-summary").value,source_note:$("#batch-source").value}});
    await batches(b.id);
  });
  for(const [name,action] of [["pause","batchpause"],["rescan","batchcheck"],["grant","batchgrant"],["upload","batchstart"]]){
    click("#batch-"+name,async()=>{
      const {id,digest,granted,rows}=batch;
      const count=rows.filter(r=>["ready","failed","interrupted"].includes(r.state)).length;
      if((name==="upload" || (name==="grant" && !granted)) &&
        !confirm(account.account+" · "+(name==="grant"?"允许 CLI 在 1 小时内启动一次":"开始上传")+
          "，最多 "+count+" 只，按已核对的作者和图片保存 Class 私有草稿？"))return;
      await call(action,{task:id,digest,revoke:granted});
      await batchStatus(id);
    });
  }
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
    if ($("#batch-area").open && batch && !batch.active && batch.granted) await batchStatus();
    if (account && rows.some(t => t.error?.includes("HTTP 401") && Date.parse(t.updatedAt) >= account.since)) forget("会话失效，重新登录后从断点继续。");
    panel.replaceChildren();
    if (!rows.length) panel.append(el("p", "尚无上传任务", { class: "muted" }));
    for (const t of rows) {
      const card = el("article", null, { class: "surface" });
      const line = el("div", null, { class: "class-line" });
      line.append(el("strong", t.name + " · " + ({cli:"CLI","batch-ui":"人工批次","batch-cli":"CLI 批次"}[t.via] || "人工")),
        el("span", stateLabels[t.state] + " · " + t.confirmed + "/20" + (t.current ? " · " + t.current : "")));
      card.append(line, el("progress", null, { max: 20, value: t.confirmed }));
      if (t.projectId) card.append(el("div", "Class 作品 ID  " + t.projectId));
      if (t.remote) card.append(el("div", "最近回读 · " + (review[t.remote.status] || t.remote.status) +
        " · 修订 " + t.remote.revision + (t.remote.mapped ? " · 20 张映射一致" : " · 尚未核齐") +
        " · " + new Date(t.remote.checkedAt).toLocaleString()));
      if (t.remote) card.append(el("div", "送审 " + (t.remote.submissionId || "未取得回执") +
        " · 上线 " + (t.remote.live === true ? "站点已标记" : t.remote.live === false ? "未上线" : "待确认") +
        " · 节点待运维核验 · 普通用户试用待核验"));
      if (t.error) card.append(el("p", t.error, { class: "draft-error" }));
      const noId = !t.projectId && supportsPreflight;
      const check = noId && checks.get(t.task)?.updatedAt === t.updatedAt ? checks.get(t.task).preflight : null;
      if (check) {
        const when = new Date(check.checkedAt).toLocaleTimeString();
        const note = el("div", null, { class: "draft-check" + (check.next === "hold" ? " hold" : "") });
        note.append(el("strong", check.message), el("div", when + " · 只读核对，未上传" +
          (check.quota ? " · 剩余 " + check.quota.remaining + " 份" : " · 额度未知")));
        if (check.projectId) note.append(el("div", "核对到的草稿 ID  " + check.projectId));
        card.append(note);
      }
      function action(text, method) {
        const btn = el("button", text);
        btn.onclick = () => run(async () => {
          if (noId && !account) throw Error("请先在工作台连接 Class 账号");
          const input = { task: t.task };
          if (noId && method === "resume") {
            if (checks.get(t.task)?.preflight !== check) throw Error("请重新核对原任务");
            if (!confirm(t.name + " · " + check.message + "。将重新核对并上传素材，仅保存私稿，不送审。继续吗？")) return;
            input.expected = { next: check.next, projectId: check.projectId, revision: check.revision };
          }
          checks.delete(t.task);
          const result = await call(method, input);
          if (result.preflight && account) {
            checks.set(t.task, result);
            account.quota = result.preflight.quota;
            account.projects = account.quota?.used;
            account.canCreate = result.preflight.canCreate;
            showAllowance();
          }
          await tasks();
        }, btn);
        line.append(btn);
      }
      if (["failed", "interrupted"].includes(t.state)) {
        if (noId) action("核对额度与原稿", "refresh");
        if (!noId || (check && check.next !== "hold"))
          action(check?.next === "create" ? "新建并保存私稿" : "从断点继续", "resume");
      }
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
    if (!initialized) {
      // A running single-draft server may still serve the updated assets from disk.
      const health = await api("/api/health");
      supportsPreflight = health.capabilities?.classPreflight === 1;
      const batchesAvailable = health.capabilities?.classBatches === 1;
      $("#batch-area").hidden = !batchesAvailable;
      $("#single-service").hidden = batchesAvailable;
      $("#class-zip").textContent = batchesAvailable ? "选 ZIP（可多选）" : "选 ZIP";
      await list();
      initialized = true;
    }
    if ($("#batch-area").open) await batches(history.value);
    await tasks();
  }
  return { show };
};
