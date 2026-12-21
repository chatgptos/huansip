// Preload only in the isolated test child. No official site, login, model or backend access.
const path = require("node:path");
const root = path.resolve(process.env.S1_RELEASE_DIR || path.join(__dirname,".."));
const { ClassSession } = require(path.join(root,"scripts/lib/class-session.cjs"));
const { sha } = require(path.join(root,"scripts/lib/class-source.cjs"));
const assert = require("node:assert/strict");
const projects = new Map();
const base = "/developer/community/projects";
let stopped = false;
let rejected = false;
ClassSession.prototype.open = async () => { throw Error("offline test"); };
ClassSession.prototype.request = async function (route, method = "GET", body) {
  if (route === "/auth/me") return { user: { id: "test", username: "offline" } };
  if (route === "/developer/community/self") return { can_create: true, contribution: { projects: projects.size },
    ...(rejected ? {project_limit: 10} : {}) };
  if (route === base+"?page=1" && method === "GET") return {page:1,pages:1,total:projects.size,
    items:Array.from(projects.values(),p=>({id:p.id,revision:p.revision,review_status:p.review_status,...p.draft}))};
  if (route === base && method === "POST") {
    if (!rejected && process.env.S1_TEST_422 === "1") {
      rejected = true;
      throw Object.assign(Error("离线演练 · Class HTTP 422"), {status:422});
    }
    const id = sha("local-test-" + projects.size).slice(0, 32);
    const p = { id, draft: { ...body, images: {}, outfits: { academy: {} } }, review_status: "draft",
      visibility: "hidden", revision: 1, uploads: 0 };
    projects.set(id, p);
    return p;
  }
  const [, id, suffix] = route.slice(base.length).split("/");
  const p = projects.get(id);
  assert.ok(p);
  if (suffix === "assets" && method === "POST") {
    if (!stopped && projects.size === 2 && p.uploads === 6) {
      stopped = true;
      throw Error("offline disconnect");
    }
    ++p.uploads;
    assert.ok(Buffer.from(body.image_base64, "base64").length > 32);
    return { sha256: sha("converted-" + body.image_base64), width: 512, height: 512 };
  }
  assert.equal(suffix, undefined);
  if (method === "PUT") {
    assert.equal(body.revision, p.revision);
    assert.equal(body.license_accepted, false);
    assert.equal(p.uploads, 20);
    p.draft = body;
    ++p.revision;
  } else assert.equal(method, "GET");
  return p;
};
