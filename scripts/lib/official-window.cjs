"use strict";

// A first-party login window per adapter. No persistent user profile or shared cookies.
async function openWindow(session, origin, site) {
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
    await page.goto(origin, { waitUntil: "domcontentloaded", timeout: 30000 });
    if (new URL(page.url()).origin !== origin) throw Error();
    page.once("close", () => browser.close().catch(() => {}));
    session.browser = browser;
    session.page = page;
    return { opened: true };
  } catch {
    await browser?.close().catch(() => {});
    throw Error("无法打开 " + site + " 登录页，请检查网络、Edge 与 playwright-core");
  }
}
module.exports = { openWindow };
