// Isolated, non-persistent official Class login. No passwords, stored cookies or generic proxy.
const { sha } = require("./class-source.cjs");
const origin = "https://class.bjcwyuan.com";
const projects = "/developer/community/projects";
const messages = {
  401: "请在 Class 窗口登录后重新连接", 403: "请核对 Class 主账号及开发协作权限",
  404: "找不到原草稿，请核对作者", 409: "草稿版本已变化，请回读状态",
  413: "图片请求过大", 422: "请核对作品数量、素材配额与图片规格",
  429: "上传限速，请稍后续传", 503: "Class 服务暂不可用，请稍后续传",
};

class ClassSession {
  async open() {
    if (this.page && !this.page.isClosed()) {
      await this.page.bringToFront();
      return { opened: true };
    }
    let browser;
    try {
      const { chromium } = require("playwright-core");
      browser = await chromium.launch({ channel: "msedge", headless: false });
      const page = await browser.newPage();
      await page.goto(origin, { waitUntil: "domcontentloaded", timeout: 30000 });
      if (new URL(page.url()).origin !== origin) throw Error();
      page.once("close", () => browser.close().catch(() => {}));
      this.browser = browser;
      this.page = page;
      return { opened: true };
    } catch {
      await browser?.close().catch(() => {});
      throw Error("无法打开 Class 登录页，请检查网络、Edge 与 npm install 安装的 playwright-core");
    }
  }

  async disconnect() {
    await this.browser?.close().catch(() => {});
    this.page = null;
    return { connected: false };
  }

  async request(route, method = "GET", body) {
    if (!this.page || this.page.isClosed()) throw Error("请先打开 Class 登录窗口，登录后保持窗口开启");
    let res, data;
    try {
      res = await this.page.request.fetch(origin + "/api" + route, {
        method, data: body, headers: { Origin: origin, Accept: "application/json" },
        maxRedirects: 0, timeout: 45000,
      });
      data = await res.json().catch(() => null);
    } catch {
      throw Error("Class 网络中断或响应超时，请保留原任务并核对");
    } finally { await res?.dispose().catch(() => {}); }
    const status = res.status();
    if (!res.ok() || !data)
      throw Object.assign(Error("Class HTTP " + status + " · " + (messages[status] || "回执无效")), { status });
    return data;
  }

  async identify() {
    const { user } = await this.request("/auth/me");
    const account = user?.login_username || user?.username;
    if (!account || user.id == null) throw Error("无法确认 Class 登录身份");
    const self = await this.request("/developer/community/self");
    return { owner: sha(JSON.stringify([origin, user.license?.workspace_id, user.id, account])),
      account, canCreate: self.can_create === true, projects: self.contribution?.projects };
  }
  create(fields) { return this.request(projects, "POST", fields); }
  list(page) { return this.request(projects + "?page=" + page); }
  detail(id) { return this.request(projects + "/" + id); }
  upload(id, row) { return this.request(projects + "/" + id + "/assets", "POST", { image_base64: row.base64 }); }
  save(id, fields) { return this.request(projects + "/" + id, "PUT", fields); }
}
module.exports = { ClassSession };
