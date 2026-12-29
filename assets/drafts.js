window.classDraftPanel = function ({ api, el, message, projects, openProject, openSkins, academyProgress }) {
  const root = document.querySelector("#draft-panel");
  const $ = (selector) => root.querySelector(selector);
  const call = (action, data = {}) => api("/api/classroom/" + action, data);
  root.innerHTML = `
    <div class="section-heading"><div><h1>发布中心</h1><p>选择本机作品，核对素材和投稿账号。</p></div>
      <label>目标平台<select id="publish-platform"><option value="classroom">Class · 班级宠物园</option><option value="academy">幻兽学院</option></select></label></div>
    <section id="academy-area" hidden>
      <article class="surface">
        <div class="class-line"><h2>幻兽学院 · 五个形态与四段动作</h2>
          <button id="academy-progress" type="button" hidden>我的学院投稿</button>
          <button id="academy-create" class="primary">新建学院作品</button></div>
        <p>五个形态可先保存在本机。补齐四段动作入库后，点击「核对投稿素材」保存私人草稿或导出。</p>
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
            <button id="class-wear" type="button">试穿皮肤</button>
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
  let supportsPreflight = false, academyUI=false;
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
  click("#class-reload",async()=>{await list();initialized=true;});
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
  click("#class-wear",()=>{if(pack)openSkins(pack,true);});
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
    if($("#batch-area").open){
      if(!initialized&&!$("#batch-items").childElementCount)
        $("#batch-info").textContent="当前只读入所选作品。如需载入其他本地作品，请先点「刷新目录」。";
      batches().catch(e=>message(e.message,true));
    }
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
  // Parse the owner's chosen file in this window only. Never POST, log, or store
  // a receipt, and never treat an offline comparison as live platform evidence.
  function compareReceipt(report, proof) {
    const reject = () => { throw Error("回执与本机版本不一致或格式不完整，请核对原导出包和本人回执。"); };
    const isProof = proof?.ownerDetail === true && proof.ownerList === true;
    const id = isProof ? proof.id : proof?.projectId;
    if (!report.ready || proof?.origin !== report.origin || proof.token || proof.password ||
        !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id)) reject();
    const unbound = isProof && !Object.hasOwn(proof,"manifestSha256");
    if (!unbound && proof.manifestSha256 !== report.manifestSha256) reject();
    if (!isProof) {
      const t = proof.transfer;
      if (t?.platform !== "academy" || t.version !== 1 || t.total !== 9 || t.taskId !== proof.requestId ||
          !t.taskId || t.digest !== report.manifestSha256 || t.projectId !== id ||
          !t.confirmed || typeof t.confirmed !== "object" || Array.isArray(t.confirmed)) reject();
      const known = Object.entries(t.confirmed);
      if (known.some(([slot, hash])=>!report.rows.some(r=>r.slot === slot && r.sha256 === hash))) reject();
      return ["本地断点 · " + known.length + " / 9 项已记录", "断点作品号 " + id,
        "请使用原授权和原回执续传。断点不能证明审核或上线。"];
    }
    const states = {draft:"私人草稿", pending:"待审核", approved:"审核通过", rejected:"已退回"};
    if (!Array.isArray(proof.assets) || proof.assets.length !== 9 ||
        !Number.isSafeInteger(proof.revision) || proof.revision < 0 ||
        typeof proof.checkedAt !== "string" || !Number.isFinite(Date.parse(proof.checkedAt)) ||
        !Object.hasOwn(states,proof.state)) reject();
    for (const row of report.rows) {
      const a = proof.assets.find(item => item.slot === row.slot);
      if (a?.sha256 !== row.sha256 || a.bytes !== row.bytes) reject();
    }
    return [unbound ? "旧回执 · 九项素材一致，缺少版本摘要" : "本人回执 · 版本与九项素材一致",
      "回执作品号 " + id + " · 修订 " + proof.revision,
      new Date(proof.checkedAt).toLocaleString() + " 文件记录为" + states[proof.state] + "。当前状态、公开和领养仍需到学院核实。"];
  }

  // A user-initiated dialog inside the existing nine-slot preflight. It never
  // infers permission to send for review from a successful private upload.
  function academySubmission(panel,p,report) {
    const fixed={projectId:p.id,publication:p.published.id,revision:p.revision,digest:report.manifestSha256};
    const send=(action,data={})=>api("/api/academy/v1/"+action,{...fixed,...data});
    const area=el("section",null,{class:"academy-submit"}),summary=el("div");
    const heading=el("strong"),detail=el("p"),launch=el("button","本人投稿",{type:"button",class:"primary"});
    summary.append(heading,detail);area.append(summary,launch);panel.append(area);
    const labels={new:"本人私人草稿",interrupted:"继续原任务",draft:"已保存私人草稿",pending:"已送审 · 等待审核",
      approved:"审核通过 · 上架待核对",rejected:"已退回 · 请核对原稿"};
    let busy=false;
    function paint(record){
      busy=record.busy;
      heading.textContent=record.busy?"正在处理原任务":labels[record.state];
      detail.textContent=record.workId?"作品号 "+record.workId+" · "+record.count+"/9"+
        (record.checkedAt?" · 上次核对 "+new Date(record.checkedAt).toLocaleString():" · 请使用原账号续传"):
        "保存后仅本人可见，占用一个投稿名额。已有作品请先查原稿。";
      launch.disabled=record.busy;
      launch.hidden=["pending","approved","rejected"].includes(record.state);
      launch.textContent=record.reviewable?"核对并送审":record.state==="interrupted"?"继续原稿":"准备存稿";
    }
    const showError=e=>e.message==="fetch failed"?"网络中断，请稍后从原稿继续。":e.message;
    launch.disabled=true;
    // A page reload does not cancel the owner's upload. Watch only the local
    // checkpoint until that operation finishes or the panel is removed.
    async function refresh(){
      if(!area.isConnected)return;
      try{
        const record=await send("progress");
        if(!area.isConnected)return;
        paint(record);
        if(record.busy)setTimeout(refresh,1800);
      }catch(e){heading.textContent=showError(e);}
    }
    refresh();
    launch.onclick=async()=>{
      const d=el("dialog",null,{class:"academy-dialog","aria-label":"学院本人投稿"});
      const header=el("header"),title=el("h2","学院本人投稿"),cancel=el("button","×",{type:"button","aria-label":"关闭"});
      const subtitle=el("p",p.name+" · 本机 R"+p.published.version+" · 五形态与四段视频",{class:"academy-caption"});
      const body=el("div"),note=el("p","正在核对原件和学院协议…",{role:"status"}),foot=el("footer");
      const close=()=>d.close();
      header.append(title,cancel);d.append(header,subtitle,body,note,foot);
      launch.disabled=true;document.body.append(d);d.showModal();cancel.onclick=close;
      const dispose=()=>{d.remove();window.removeEventListener("hashchange",close);launch.disabled=busy;};
      window.addEventListener("hashchange",close);
      d.onclose=dispose;
      const error=e=>{note.className="academy-failure";note.textContent=showError(e);};
      let step;
      try{step=await send("prepare");}
      catch(e){if(d.open)error(e);return;}
      if(!d.open)return;
      const {action,status,ticket}=step,review=action==="review";
      if(action==="view"){paint(status);close();return;}
      title.textContent=review?"确认送审原稿":status.workId?"继续私人草稿":"保存学院私人草稿";
      if(status.workId)body.append(el("p","原作品号 "+status.workId+" · 已记录 "+status.count+"/9",{class:"academy-caption"}));
      const policy=el("details",null,{class:"academy-policy",open:""});
      policy.append(el("summary","学院投稿协议 · "+step.agreement.version));
      for(const line of step.agreement.paragraphs)policy.append(el("p",line));
      const links=el("div",null,{class:"academy-links"});
      for(const [title,href] of [["用户协议","/terms.html"],["隐私政策","/privacy.html"]])
        links.append(el("a",title,{href:step.origin+href,target:"_blank",rel:"noopener noreferrer"}));
      body.append(policy,links);
      const field=(title,control)=>{const label=el("label",title);label.append(control);return label;};
      const user=el("input",null,{type:"text",autocomplete:"off",maxlength:128});
      const password=el("input",null,{type:"password",autocomplete:"off",maxlength:1024});
      const source=el("textarea",null,{maxlength:540,rows:2,placeholder:"说明原创素材、协作工具与使用权，请勿填写密码"});
      source.value=step.source||"";source.readOnly=!!step.source;
      const identity=el("div",null,{class:"two-col"});
      identity.append(field("学院主账号",user),field("学院密码",password));
      body.append(identity,field("素材来源和权属",source));
      const confirm=text=>{
        const line=el("label",null,{class:"academy-consent"}),box=el("input",null,{type:"checkbox"});
        line.append(box,document.createTextNode(text));body.append(line);return box;
      };
      const agree=confirm("我已阅读并同意用户协议、隐私政策和本次投稿协议。");
      const approve=confirm(review?"我确认上述作品号及权属，送交平台审核。":"我确认拥有投稿权，同意使用本人授权，仅保存私人草稿。");
      const actionButton=el("button",review?"确认送审":status.workId?"续传并回读":"上传并保存私人草稿",{type:"button",class:"primary"});
      const back=el("button",review?"保留草稿":"取消",{class:"secondary",type:"button"});
      back.onclick=close;
      foot.append(back,actionButton);
      const progress=el("progress",null,{max:9,value:status.count,hidden:"","aria-label":"学院素材回读进度"});
      body.append(progress);
      note.textContent=review?"只送审已核对的原稿。审核通过后仍由平台安排发布。":"学院本人验密，密码不保留。授权由当前 Windows 用户加密保存，最长 24 小时。";
      const enabled=()=>{actionButton.disabled=!(user.value.trim()&&password.value&&source.value.trim().length>=3&&agree.checked&&approve.checked);};
      body.oninput=enabled;enabled();
      actionButton.onclick=async()=>{
        if(actionButton.disabled)return;
        const input={ticket,username:user.value.trim(),password:password.value,source:source.value.trim(),
          accepted:agree.checked,confirmed:approve.checked,...(review?{workId:status.workId}:{})};
        password.value="";body.oninput=null;
        for(const control of d.querySelectorAll("input,textarea,button"))control.disabled=true;
        d.oncancel=e=>e.preventDefault();
        progress.hidden=false;
        note.textContent=review?"正在核对原作品号和九项原件…":"正在核对本人账号、版本和站点已有作品…";
        let active=true,timer;
        const tick=async()=>{
          try{
            const now=await send("progress");
            if(!active||!now.busy)return;
            progress.value=now.count;
            note.textContent=now.count===9?"九项已记录，正在回读本人后台和原件…":"已记录 "+now.count+" / 9 份素材，请保留本机生产台。";
          }catch{/* The owner submission below is authoritative. */}
          if(active&&d.open)timer=setTimeout(tick,1600);
        };
        timer=setTimeout(tick,1200);
        try{
          const task=send(action,input);input.password="";
          const result=await task;
          paint(result);
          title.textContent=labels[result.state];
          body.replaceChildren(el("p",p.name+" · "+result.count+"/9 份素材已回读",{class:"academy-confirmed"}),
            el("p","学院作品号 "+result.workId,{class:"academy-caption"}));
          note.textContent=(result.reviewable?"已保留原稿。需要送审时，请单独点击「核对并送审」。":"可在「我的学院投稿」查看最新状态。")+
            (result.logoutUnknown?" 本次退出未确认，请检查账号会话。":"");
        }catch(e){
          active=false;clearTimeout(timer);
          body.replaceChildren();title.textContent="本次操作未确认";error(e);
          await refresh();
        }finally{
          active=false;clearTimeout(timer);
          d.oncancel=null;cancel.disabled=false;back.disabled=false;back.textContent="完成";foot.replaceChildren(back);
        }
      };
    };
  }
  function renderCheck(panel, project, report) {
    const ready = report.ready;
    const title = report.localVersion ? "本机 R" + report.localVersion : "制作中";
    const summary = el("div", null, {class:"edition-summary"});
    summary.append(el("strong",title + " · 形态 " + report.images + "/5 · 视频 " + report.videos + "/4"),
      el("span", ready ? "九项核对通过" : "待补齐或核实", {class:ready ? "badge good" : "badge"}));
    panel.replaceChildren(summary);
    const states = {ok:"一致", missing:"未收录", pending:"待本地审核", rejected:"需返工",
      size:"大小异常", changed:"摘要变化", unreadable:"文件不可读"};
    for (const kind of ["image","video"]) {
      const grid = el("div", null, {class:"edition-grid "+kind});
      for (const r of report.rows.filter(slot=>slot.kind===kind)) {
        const ok = r.state === "ok";
        const item = el("div",null,{class:ok ? "edition-item" : "edition-item missing"});
        if (kind === "image" && ok)
          item.append(el("img",null,{src:"/media/"+project.id+"/"+r.assetId,alt:r.label}));
        item.append(el("strong",r.label),el("span",ok ? (r.bytes/1048576).toFixed(2)+" MiB" : states[r.state]));
        if (ok) item.append(el("code", r.sha256.slice(0,8), {title:"SHA-256 "+r.sha256}));
        grid.append(item);
      }
      panel.append(grid);
    }
    if (report.newer) panel.append(el("p","有新素材尚未入库。本次核对锁定在已有版本。"));
    if (!ready) {
      panel.append(el("p",report.images===5 && report.videos<4
        ? "图片版可以保留在本机。补齐四段视频并审核，保存新的本机版本后再核对。"
        : "请在制作与审核中核对缺项、重复或异常文件，保存完整的本机版本后再核对。"));
      return;
    }
    if(academyUI)academySubmission(panel,project,report);
    const info = el("details",null,{class:"edition-digest"});
    info.append(el("summary","查看完整 SHA-256"),el("code","清单 "+report.manifestSha256));
    for (const r of report.rows) info.append(el("code",r.label+" "+r.sha256));
    const picker = el("input",null,{type:"file",accept:".json",hidden:"", "aria-label":"学院断点或本人回执文件"});
    const choose = el("button","选择本机回执核对",{type:"button"});
    const notice = el("div",null,{role:"status",class:"muted"});
    panel.append(info,el("p","以下为本机离线核对。原命令行稿件请用原回执续传，勿重复建稿。"),
      choose,picker,el("div","可选原任务断点或 .verified 回执 JSON。仅在本机比对，请勿选择授权文件。",{class:"muted"}),notice);
    choose.onclick = () => picker.click();
    picker.onchange = async () => {
      const file = picker.files[0];
      if (!file) return;
      choose.disabled = true;
      notice.replaceChildren();
      try {
        if (!/\.json$/i.test(file.name) || file.size > 65536) throw Error();
        const proof = JSON.parse(await file.text());
        const result = compareReceipt(report,proof);
        notice.className="draft-check";
        notice.append(el("strong",result[0]),el("div",result[1]),el("div",result[2]));
      } catch {
        notice.className="draft-check hold";
        notice.textContent="无法匹配此回执。请选择同一学院作品版本的原始 JSON，核实站点、文件和摘要。";
      } finally { picker.value=""; choose.disabled=false; }
    };
  }

  async function academy(chosen) {
    const panel = $("#academy-projects");
    panel.replaceChildren();
    const health = await api("/api/health");
    $("#academy-progress").hidden = !academyProgress || health.capabilities?.academyProgress !== 1;
    academyUI=health.capabilities?.academySubmission===1;
    for (const p of projects().filter(p => !p.target || p.target === "academy")) {
      const card = el("article", null, { class: "surface" });
      const row = el("div", null, { class: "class-line" });
      const open = el("button", "查看制作与审核");
      open.onclick = () => openProject(p.id);
      row.append(el("strong", p.name + " · 本机已审 " + p.progress.completedSlots + "/9" + (p.status === "published" && p.published?.mediaMode === "image-first" ? " · 图片版" : "")), open);
      const local = el("section",null,{class:"edition-check",hidden:"","aria-label":p.name+" 本机核对"});
      if (health.capabilities?.academyCheck === 1) {
        const inspect = el("button","核对投稿素材",{type:"button","aria-expanded":"false"});
        inspect.onclick = () => run(async()=>{
          if (!local.hidden) {
            local.hidden=true;
            local.replaceChildren();
            inspect.textContent="核对投稿素材";
            inspect.setAttribute("aria-expanded","false");
            return;
          }
          inspect.textContent="正在核对…";
          try {
            const result=await api("/api/projects/"+p.id+"/academycheck",{revision:p.revision});
            renderCheck(local,p,result);
            local.hidden=false;
            inspect.setAttribute("aria-expanded","true");
          } finally { inspect.textContent=local.hidden ? "核对投稿素材" : "收起核对"; }
        },inspect);
        row.append(inspect);
      }
      if (p.status === "published") {
        const download = el("button", "导出学院素材包", { class: "primary" });
        download.onclick = () => run(async () => {
          const result = await api("/api/projects/" + p.id + "/export", {});
          message("学院素材包已导出到 " + result.path);
        }, download);
        row.append(download);
      }
      card.append(row, el("p", "本机项目 " + p.id + (p.status==="published" && p.published ? " · 本机版本 " + p.published.version : " · 制作中")),local);
      if(chosen?.id===p.id){
        panel.prepend(card);
        const result=await api("/api/projects/"+p.id+"/academycheck",{revision:chosen.revision});
        renderCheck(local,p,result);
        local.hidden=false;
        const toggle=row.querySelector("[aria-expanded]");
        if(toggle){toggle.textContent="收起核对";toggle.setAttribute("aria-expanded","true");}
        continue;
      }
      panel.append(card);
    }
    if (!panel.childElementCount) panel.append(el("p", "当前工作区还没有学院作品。", { class: "empty" }));
  }
  $("#academy-create").onclick = () => document.querySelector("#create").click();
  $("#academy-progress").onclick = () => academyProgress();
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
  let requested;
  function focus(p,ready){
    if(working)throw Error("发布中心正在处理另一项操作，请稍后再试。");
    if(ready.platform==="classroom" && pack && (pack.digest!==ready.digest||pack.id!==ready.source) &&
       Object.entries(pack.fields).some(([k,v])=>form.elements[k].value!==v))
      throw Error("发布中心有正在编辑的资料，请先处理原稿。");
    requested={p,ready};
    $("#publish-platform").value=ready.platform;
    document.querySelector("#draft-center").click();
    window.scrollTo(0,0);
  }
  async function show() {
    const choice=requested;
    requested=null;
    const isClass = $("#publish-platform").value === "classroom";
    $("#class-area").hidden = !isClass;
    $("#academy-area").hidden = isClass;
    clearTimeout(polling);
    if (!isClass) return academy(choice?.p);
    if (!initialized) {
      // A running single-draft server may still serve the updated assets from disk.
      const health = await api("/api/health");
      supportsPreflight = health.capabilities?.classPreflight === 1;
      const batchesAvailable = health.capabilities?.classBatches === 1;
      $("#batch-area").hidden = !batchesAvailable;
      $("#single-service").hidden = batchesAvailable;
      $("#class-zip").textContent = batchesAvailable ? "选 ZIP（可多选）" : "选 ZIP";
      if(!choice&&!pack){await list();initialized=true;}
      else if(choice)$("#source-info").textContent="正从本机入库版读取协作素材…";
    }
    if(choice){
      const {p,ready}=choice;
      return run(async()=>{
        if(!Array.from(select.options).some(o=>o.value===ready.source))
          select.add(el("option",p.name+" · 本机作品库",{value:ready.source}));
        const keepEdits=pack?.digest===ready.digest&&pack.id===ready.source;
        select.value=ready.source;
        if(!keepEdits)await preview();
        if(pack?.digest!==ready.digest){clear();throw Error("入库版本已经变化，请回作品重新核对。");}
        $("#source-info").textContent="本机 R"+p.published.version+" · 已核对本次协作素材。请核对账号和资料后保存私人草稿。";
        await tasks();
      });
    }
    if ($("#batch-area").open) await batches(history.value);
    await tasks();
  }
  return { show, focus };
};
