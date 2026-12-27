"use strict";

// A sign-in response is a hint for a user-requested read, never proof of access.
// Keep an opaque generation per tab. Do not copy response bodies, headers or cookies.
const windows = new WeakMap();
function watchLogin(page, origin) {
  windows.set(page, { phase: "waiting" });
  page.on("response", response => {
    if (!URL.canParse(response.url())) return;
    const url = new URL(response.url());
    if (url.origin !== origin || !url.pathname.startsWith("/api/auth/")) return;
    let frame;
    try { frame = response.request().frame(); } catch { return; }
    if (frame !== page.mainFrame()) return;
    if (url.pathname === "/api/auth/logout" ||
        (["/api/auth/me","/api/auth/verify"].includes(url.pathname) && response.status() === 401)) {
      if (url.pathname === "/api/auth/logout" || windows.get(page).phase !== "waiting")
        windows.set(page, { phase: "expired" });
    } else if (url.pathname === "/api/auth/login" && response.request().method() === "POST" &&
               response.ok()) {
      windows.set(page, { phase: "detected" });
    }
  });
  page.on("framenavigated", frame => {
    if (frame === page.mainFrame() && (!URL.canParse(frame.url()) || new URL(frame.url()).origin !== origin))
      windows.set(page, { phase: "expired" });
  });
}
function loginWindow(page) {
  return windows.get(page);
}

// A first-party login window per adapter. No persistent user profile or shared cookies.
async function openWindow(session, origin, site, entry = origin) {
  if (session.ready()) {
    await session.page.bringToFront();
    return { opened: true };
  }
  await session.disconnect();
  let browser;
  try {
    const { chromium } = require("playwright-core");
    browser = await chromium.launch({ channel: "msedge", headless: false });
    const page = await browser.newPage({ serviceWorkers: "block" });
    watchLogin(page, origin);
    const landing = await page.goto(entry, { waitUntil: "domcontentloaded", timeout: 30000 });
    if (new URL(page.url()).origin !== origin) throw Error();
    if (!landing?.ok()) throw Object.assign(Error(), { status: landing?.status() });
    page.once("close", () => browser.close().catch(() => {}));
    session.browser = browser;
    session.page = page;
    return { opened: true };
  } catch (err) {
    await browser?.close().catch(() => {});
    const status = [403, 429].includes(err.status) ? err.status : 502;
    const reason = status === 403 ? " 登录页访问受限，请联系平台核实" :
      status === 429 ? " 登录页访问频繁，请稍后再试" : " 登录页未打开，请检查网络和 Edge";
    throw Object.assign(Error(site + reason), { status, loginPage: true });
  }
}
module.exports = { openWindow, loginWindow, watchLogin };
