// Isolated, non-persistent official Class login. No passwords, stored cookies or generic proxy.
const { sha } = require("./class-source.cjs");
const origin = "https://class.bjcwyuan.com";
const projects = "/developer/community/projects";
const messages = {
  403: "请核对 Class 主账号及开发协作权限",
  404: "找不到原草稿，请核对作者", 409: "草稿版本已变化，请回读状态",
  413: "图片请求过大", 422: "请核对作品数量、素材配额与图片规格",
  429: "上传限速，请稍后续传", 503: "Class 服务暂不可用，请稍后续传",
};

class ClassSession {
  ready() {
    return !!this.page && !this.page.isClosed() && new URL(this.page.url()).origin === origin;
  }

  async open() {
    if (this.ready()) {
      await this.page.bringToFront();
      return { opened: true };
    }
    await this.disconnect();
    let browser;
    try {
      const { chromium } = require("playwright-core");
      browser = await chromium.launch({ channel: "msedge", headless: false });
      const page = await browser.newPage({ serviceWorkers: "block" });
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
    this.page = this.browser = null;
    return { connected: false };
  }

  async request(route, method = "GET", body) {
    if (!this.ready()) throw Object.assign(Error("请先在制造机打开 Class 登录，保持登录窗口开启"), {status:401});
    // Keep the site's first-party cookie handling, including rotations. No credential
    // copying, account secrets or arbitrary destinations in the local API.
    let result;
    try {
      result = await this.page.evaluate(async ({ site, route, method, body }) => {
        const url = new URL("/api" + route, site);
        if (location.origin !== site || url.origin !== site || !url.pathname.startsWith("/api/")) throw Error();
        const res = await fetch(url.href, {
          credentials: "same-origin", mode: "same-origin", redirect: "error", cache: "no-store",
          method, headers: { Accept: "application/json", ...(body ? {"Content-Type":"application/json"} : {}) },
          body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(45000),
        });
        if (!res.ok) return { status: res.status };
        const data = await res.json().catch(() => null);
        if (route === "/auth/me" && data?.user) {
          const { user: { id, username, login_username, license } } = data;
          return {status:res.status, data:{user:{id, username, login_username, license:{workspace_id:license?.workspace_id}}}};
        }
        return { status: res.status, data };
      }, { site: origin, route, method, body });
    } catch {
      throw Error("Class 窗口已切换或网络中断，请保留原任务并重新连接");
    }
    const { status, data } = result;
    if (status === 401) {
      const where = route === "/auth/me" ? "账号未登录或登录已过期" :
        route === "/developer/community/self" ? "创作中心未确认登录" : "上传会话已失效，已保留断点";
      throw Object.assign(Error("Class HTTP 401 · " + where + "，请在制造机打开的 Class 窗口完成登录后连接"), {status});
    }
    if (status < 200 || status >= 300 || !data)
      throw Object.assign(Error("Class HTTP " + status + " · " + (messages[status] || "回执无效")), { status });
    return data;
  }

  async identify() {
    const { user } = await this.request("/auth/me");
    const account = user?.login_username || user?.username;
    if (!account || user.id == null) throw Error("无法确认 Class 登录身份");
    const self = await this.request("/developer/community/self");
    const used = self.contribution?.projects, limit = self.project_limit;
    // Only count author-scoped server fields. Other limits may refer to bytes
    // or lightweight resources. Do not assume any particular account quota.
    const quota = [used, limit].every(n => Number.isSafeInteger(n) && n >= 0)
      ? { used, limit, remaining: Math.max(0, limit - used),
          checkedAt: new Date().toISOString(), source: "/api/developer/community/self" }
      : null;
    return { owner: sha(JSON.stringify([origin, user.license?.workspace_id, user.id, account])),
      account, canCreate: self.can_create === true, projects: used, quota };
  }
  create(fields) { return this.request(projects, "POST", fields); }
  list(page) { return this.request(projects + "?page=" + page); }
  detail(id) { return this.request(projects + "/" + id); }
  upload(id, row) { return this.request(projects + "/" + id + "/assets", "POST", { image_base64: row.base64 }); }
  save(id, fields) { return this.request(projects + "/" + id, "PUT", fields); }
}
module.exports = { ClassSession };
