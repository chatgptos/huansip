"""Offline S1 compatibility check. Only synthetic workspaces are writable.

python tests/s1-legacy-compat.py PATH_TO_ORIGINAL_0.2.0_ZIP [--release UNPACKED_RELEASE]
Use --archive ORIGINAL_HOME to additionally check the owner's Academy archive.
No account, model, platform endpoint, 13121 process or publication command is used.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import subprocess
import tempfile
import zipfile

ORIGINAL = "a17d3e63c193510eadc9e99a2be1f612a29f9240f6d82b8f8346a81e632822ab"
ROOT = Path(__file__).resolve().parents[1]


def check(ok, message):
    if not ok:
        raise RuntimeError(message)


def read(file):
    return json.loads(file.read_bytes())


def digest(file):
    return hashlib.sha256(file.read_bytes()).hexdigest()


def run(app, home, command, *args, data=None, refused=None):
    # No lease on argv or in the report. Each call is a real process restart.
    argv = ["node", str(app / "scripts/studio.cjs"), command, "--workspace", str(home), *args]
    payload = home.parent / "worker-input.json"
    if data is not None:
        with payload.open("x", encoding="utf-8") as fp:
            json.dump(data, fp)
        argv.extend(["--input", str(payload)])
    try:
        result = subprocess.run(argv, cwd=home.parent, capture_output=True, timeout=45,
                                env={k:v for k,v in os.environ.items()
                                     if k not in ("PET_STUDIO_HOME", "NODE_OPTIONS")})
    finally:
        if data is not None:
            payload.unlink()
    if refused:
        check(result.returncode and refused.encode() in result.stderr, "expected rejection: " + command)
        return
    check(result.returncode == 0, "local command failed: " + command)
    return json.loads(result.stdout)


def unpack_old(archive, temp):
    check(digest(archive) == ORIGINAL, "unrecognized 0.2.0 binary, refusing execution")
    with zipfile.ZipFile(archive) as z:
        z.extractall(temp)
    old = temp / "hsxy-pet-production"
    manifest = read(old / "package-manifest.json")
    check(manifest["version"] == "0.2.0", "wrong baseline")
    for row in manifest["files"]:
        check(digest(old / row["path"]) == row["sha256"], "legacy integrity")
    return old


def snapshots(directory):
    return {file.relative_to(directory):digest(file) for file in directory.rglob("*") if file.is_file()}


def cross_version(old, new, temp):
    work = temp / "continuity"
    examples = run(old, work, "demo")
    check(len(examples) == 2 and sum(x["assets"] for x in examples) == 19, "old media")
    name = "s1-local-check"
    run(old, work, "create", data={"id":name, "name":"S1",
        "identity":"Local queue compatibility check using an original offline fixture."})
    claimed = run(old, work, "work", "--id", name, "--worker", "s1-isolated")
    check(claimed["state"] == "claimed" and claimed["job"]["slot"] == "adult", "claim")
    auth = {"workerId":claimed["workerId"], "lease":claimed["lease"]}
    run(old, work, "heartbeat", data={**auth, "message":"S1 offline checkpoint"})
    before = snapshots(work)
    legacy = run(old, work, "list")
    current = run(new, work, "list")
    check({p["id"]:p for p in current} == {p["id"]:p for p in legacy}, "project or job difference")
    check(run(new, work, "activity")["logs"] == run(old, work, "activity")["logs"], "worker log")
    run(new, work, "work", data={**auth, "lease":"wrong"}, refused="lease")
    check(before == snapshots(work), "reader changed previous files")
    resumed = run(new, work, "work", data=auth)
    check(resumed["state"] == "resume" and resumed["job"]["id"] == claimed["job"]["id"]
          and resumed["lease"] == auth["lease"] and resumed["projectId"] == name, "task continuity")
    fox = next(p for p in legacy if p["id"] == "snow-fox-studio")
    adult = next(a for a in fox["assets"] if a["slot"] == "adult")
    image = work / "projects" / fox["id"] / adult["file"]
    meta = {**auth, "jobId":claimed["job"]["id"], "kind":"image",
            "slot":"adult", "source":"0.2.0 offline test sample"}
    for _ in range(2):
        project = run(new, work, "upload", "--id", name, "--file", str(image), data=meta)
        check(len(project["assets"]) == 1 and project["assets"][0]["sha256"] == digest(image),
              "local import duplicated or changed original")
    run(new, work, "finish", data={**auth,"message":"S1 offline end"})
    check(not run(new, work, "activity")["workers"][0]["connected"], "finish")
    check(all(digest(work / f) == h for f,h in before.items()
              if f.parts[0] == "projects" and f.parts[1] != name), "old projects changed")
    return {"legacyExamples":len(examples), "legacyAssets":19, "resume":True,
            "idempotentLocalImport":True, "offlineOnly":True}


def archive_check(src, old, new, temp):
    # Copy only Academy metadata, in a private temporary directory. Ignore
    # server settings, browser state and submission credentials. Hash originals
    # without following redirects; never point a CLI or server at the source.
    def local(file):
        check(file.resolve().is_relative_to(src) and not file.is_symlink(), "external file")
        return file
    dest = temp / "archive"
    items = [src / "studio.json", *sorted((src / "projects").glob("*/project.json"))]
    if (src / "workers.json").is_file():
        items.append(src / "workers.json")
    hashes = {}
    for file in items:
        raw = local(file).read_bytes()
        target = dest / file.relative_to(src)
        target.parent.mkdir(parents=True, exist_ok=True)
        with target.open("xb") as fp:
            fp.write(raw)
        hashes[file] = hashlib.sha256(raw).hexdigest()
        if file.name == "project.json":
            for asset in json.loads(raw)["assets"]:
                f = local(file.parent / asset["file"])
                check(f.resolve().is_relative_to(file.parent.resolve()) and f.stat().st_size == asset["bytes"]
                      and digest(f) == asset["sha256"], "missing or changed original")
                hashes[f] = asset["sha256"]
    before = snapshots(dest)
    prior = run(old, dest, "list")
    current = run(new, dest, "list")
    check(len(current) == len(list((dest / "projects").glob("*/project.json"))) > 0, "archive count")
    check({p["id"]:p for p in prior} == {p["id"]:p for p in current}, "archive status mismatch")
    activity = run(new, dest, "activity")
    check(run(old, dest, "activity")["logs"] == activity["logs"], "log mismatch")
    workers = read(dest / "workers.json")["workers"] if (dest / "workers.json").exists() else []
    check(len(activity["workers"]) == len(workers), "missing workers")
    check(snapshots(dest) == before and all(digest(f) == h for f,h in hashes.items()), "changed archive")
    return dict(projects=len(current), workers=len(workers), workerLogs=sum(len(w["logs"]) for w in workers),
                visibleLogs=len(activity["logs"]), originalsUnchanged=True,
                **{k:sum(len(p.get(k, [])) for p in current) for k in ["assets","events","jobs","publications"]})


def worker_limit(old, new, temp):
    # Fill an empty test ledger through the old CLI. Never claim a real worker.
    dest = temp / "workers"
    ids = []
    for i in range(32):
        worker = run(old, dest, "work", "--worker", "offline-" + str(i))
        check(worker["state"] == "idle", "unexpected assignment")
        ids.append(worker["workerId"])
    handle = {"workerId":ids[0]}
    run(old, dest, "finish", data=handle)
    run(old, dest, "work", "--worker", "extra", refused="工作位已满")
    run(new, dest, "work", "--worker", "extra", refused="工作位已满")
    run(new, dest, "create", data={"id":"s1-slot", "name":"S1",
        "identity":"Isolated test for an idle local workstation."})
    reused = run(new, dest, "work", "--id", "s1-slot", data=handle)
    check(reused["state"] == "claimed" and reused["workerId"] == ids[0], "reuse idle worker")
    check([item["id"] for item in read(dest / "workers.json")["workers"]] == ids, "worker changed")
    return {"oldAndNewLimit":len(ids), "idleReused":True}


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("original", type=Path)
    parser.add_argument("--release", type=Path, default=ROOT)
    parser.add_argument("--archive", type=Path)
    opts = parser.parse_args()
    with tempfile.TemporaryDirectory(prefix="s1-legacy-") as tmp:
        old = unpack_old(opts.original, Path(tmp))
        app = opts.release.resolve()
        result = cross_version(old, app, Path(tmp))
        result["capacity"] = worker_limit(old, app, Path(tmp))
        if opts.archive:
            result["archive"] = archive_check(opts.archive.resolve(), old, app, Path(tmp))
        print(json.dumps(result))
