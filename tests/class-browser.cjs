const { chromium } = require("playwright-core");
const { fork, execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const { createBridge } = require("../integrations/deepseek-harness/bridge.cjs");

async function test() {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "huansip-edge-test-"));
  const entry = path.resolve(__dirname, "../scripts/studio.cjs");
  const cli = (...args) => JSON.parse(execFileSync(process.execPath, [entry, ...args, "--workspace", home],
    { windowsHide: true, encoding: "utf8" }));
  const child = fork(entry, ["serve", "--port", "0", "--workspace", home],
    { execArgv: ["--require", require.resolve("./class-offline.cjs")], windowsHide: true, silent: true });
  let browser;
  try {
    const [{ url }] = await once(child, "message", { signal: AbortSignal.timeout(30000) });
    browser = await chromium.launch({ channel: "msedge" });
    const p = await browser.newPage({ viewport: { width: 1366, height: 960 } });
    const errors = [];
    p.on("pageerror", e => errors.push(e.message));
    await p.route("**/*", r => r.request().url().startsWith(url + "/") ? r.continue() : r.abort());
    await p.goto(url + "/#view=drafts");
    await p.waitForSelector("#class-pet option", { state: "attached" });
    await p.selectOption("#publish-platform", "academy");
    assert(await p.locator("#class-area").isHidden());
    await p.click("#academy-create");
    assert.equal(await p.locator("#create-form [name=target]").inputValue(), "academy");
    await p.fill("#create-form [name=id]", "academy-test");
    await p.fill("#create-form [name=name]", "学院兼容测试");
    await p.fill("#create-form [name=identity]", "验证原有工作台创建五个形态和四个动作的九项制作档案");
    await p.click("#create-form button[type=submit]");
    await p.waitForSelector("#detail:not([hidden])");
    assert.equal(cli("show", "--id", "academy-test").progress.required, 9);
    await p.click("#draft-center");
    await p.waitForSelector("#academy-projects strong");
    await p.selectOption("#publish-platform", "classroom");
    await p.waitForSelector("#class-pet option", { state: "attached" });
    const pets = cli("class-list").items;
    assert(!pets.some(i => i.label === "学院兼容测试"));
    const pick = async label => {
      const item = pets.find(i => i.label.includes(label));
      assert(item, "Configure the existing 回声礼堂 ZIP in class-sources.local.json");
      await p.selectOption("#class-pet", item.id);
      await p.click("#class-check");
      await p.waitForFunction(() => {
        const imgs = [...document.querySelectorAll("#class-art img")];
        return imgs.length === 20 && imgs.every(i => i.naturalWidth);
      });
      assert.equal(await p.locator("#class-title").innerText(), label);
      return item;
    };
    await pick("琴弦鹿");
    assert(await p.locator("#class-upload").isDisabled());
    await p.click("#class-connect");
    await p.click("#class-upload");
    await p.getByText(/20 张映射一致/).first().waitFor();
    const first = cli("class-status")[0];
    assert.equal(first.state, "saved");
    assert.equal(first.remote.status, "draft");
    const next = await pick("低音鲸");
    await p.click("#class-grant");
    await p.getByText(/已允许 CLI/).waitFor();
    const check = cli("class-validate", "--id", next.id);
    assert(!check.rows.some(row => row.base64));
    const job = cli("class-start", "--id", next.id, "--digest", check.digest);
    const stopped = cli("class-status", "--task", job.task);
    assert.equal(stopped.state, "failed");
    assert.equal(stopped.confirmed, 6);
    const resumed = cli("class-retry", "--task", job.task, "--wait");
    assert.equal(resumed.state, "saved");
    assert.equal(resumed.projectId, stopped.projectId);
    await p.setViewportSize({ width: 390, height: 844 });
    const third = await pick("鼓槌猴");
    assert.equal(await p.evaluate(() => document.body.scrollWidth), 390);
    await p.click("#class-grant");
    await p.getByText(/已允许 CLI/).waitFor();
    const bridge = createBridge({ studioEntry: entry, workspace: home, artifactRoot: path.join(home, "artifacts") });
    const run = (action, input) => bridge.run("class-" + action, { data: JSON.stringify(input) });
    const validated = await run("validate", { id: third.id });
    const started = await run("start", { id: third.id, digest: validated.digest });
    const done = await run("refresh", { task: started.task });
    assert.equal(done.remote.mapped, true);
    assert.equal(done.remote.status, "draft");
    assert.equal(cli("class-status").filter(t => t.state === "saved").length, 3);
    assert.deepEqual(errors, []);
    console.log("OFFLINE ONLY · real images 3 × 20 · UI + CLI resume + Harness bridge · academy 9 · zero site writes");
  } finally {
    await browser?.close();
    child.kill();
    await once(child, "exit").catch(() => {});
    fs.rmSync(home, { recursive: true, force: true });
  }
}
test().catch(e => { console.error(e); process.exitCode = 1; });
