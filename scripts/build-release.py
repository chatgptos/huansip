"""Offline workbench builder. Read only the nominated commit and a lock-verified npm tarball."""
from __future__ import annotations
import argparse
import base64
import gzip
import hashlib
import io
import json
import os
from pathlib import Path, PurePosixPath
import re
import subprocess
import tarfile
import time
import zipfile

ROOT = Path(__file__).resolve().parents[1]
BRANCH = "codex/huansip-p3-workbench"
ENTRY = "启动生产台.cmd"
ALLOWED = {
    "LICENSE", "README.md", "SKILL.md", ENTRY, "S1-Class.cmd", "package.json", "package-lock.json",
    "docs/p3/CONTRACTS.md", "references/agent-desk.md", "references/agent-v1.json",
    "assets/skins.js", "assets/skins.css", "assets/agents.js", "assets/agents.css",
    "assets/studio.js", "assets/studio.css", "assets/studio.html", "assets/drafts.js",
    "assets/drafts.css", "assets/logo.svg", "assets/insights.js", "assets/insights.css",
    "integrations/deepseek-harness/README.md", "integrations/deepseek-harness/bridge.cjs",
    "integrations/deepseek-harness/plugin.mjs", "integrations/deepseek-harness/package.json",
    "integrations/deepseek-harness/verify.cjs",
}
def check(ok, reason):
    if not ok:
        raise SystemExit(reason)

def git(*args):
    return subprocess.check_output(["git", "-C", str(ROOT), "-c", "core.autocrlf=false", "-c", "core.eol=lf", *args])

def sha(data):
    return hashlib.sha256(data).hexdigest()

def dump(obj):
    return (json.dumps(obj, ensure_ascii=False, indent=2, sort_keys=True)+"\n").encode()

def safe_name(name):
    p=PurePosixPath(name)
    check(name and "\\" not in name and ":" not in name and not p.is_absolute()
          and ".." not in p.parts and str(p)==name, "Unsafe path in archive")
    return name

def gather(commit, dependency):
    files={}
    archive=git("archive","--format=tar",commit,"--",*sorted(ALLOWED),"scripts","references")
    with tarfile.open(fileobj=io.BytesIO(archive),mode="r:") as tar:
        for item in tar:
            if item.isdir():
                continue
            name=safe_name(item.name)
            if name=="scripts/build-release.py":
                continue
            if name not in ALLOWED and not re.fullmatch(
                r"scripts/(?:lib/)?[a-z][a-z0-9-]*\.(?:py|cjs)|references/[a-z][a-z0-9-]*\.md",name):
                continue
            check(item.isfile(), "Source symlink refused")
            content=tar.extractfile(item).read()
            if name.endswith(".cmd"):
                content=content.replace(b"\r\n",b"\n").replace(b"\n",b"\r\n")
            files[name]=content
    check(ALLOWED.issubset(files) and {"scripts/studio.cjs","scripts/launch.cjs","scripts/lib/runtime.cjs",
          "scripts/lib/class-batch.cjs","scripts/class-pack.py","scripts/lib/publish-task.cjs",
          "scripts/lib/class-drafts.cjs","scripts/lib/class-outfit.cjs","scripts/lib/academy-outfit.cjs","scripts/academy-agent.cjs","scripts/lib/academy-owner.cjs",
          "scripts/lib/insight-sources.cjs","scripts/lib/pet-insights.cjs","scripts/lib/wardrobe.cjs","scripts/lib/skin-specs.cjs","scripts/skin-check.py","scripts/lib/skin-transfer.cjs","scripts/skin-transfer.py","scripts/lib/official-window.cjs",
          "references/agent-submission.md"}.issubset(files), "Missing source files")
    package=json.loads(files["package.json"])
    lock=json.loads(files["package-lock.json"])
    dep=lock["packages"]["node_modules/playwright-core"]
    check(package["version"]==lock["version"] and package["optionalDependencies"]["playwright-core"]==dep["version"],"Lock mismatch")
    algorithm,value=dep["integrity"].split("-",1)
    check(algorithm=="sha512","Unexpected lock algorithm")
    digest=base64.b64decode(value,validate=True).hex()
    if not dependency:
        cache=os.environ.get("npm_config_cache") or os.environ.get("NPM_CONFIG_CACHE")
        if not cache:
            cache=Path(os.environ["LOCALAPPDATA"])/"npm-cache" if os.name=="nt" else Path.home()/".npm"
        dependency=Path(cache)/"_cacache/content-v2/sha512"/digest[:2]/digest[2:4]/digest[4:]
    check(dependency.is_file(),"Missing locked npm archive. Use npm ci or --playwright-tgz to provide it.")
    raw=dependency.read_bytes()
    check(hashlib.sha512(raw).hexdigest()==digest, "playwright-core hash mismatch")
    module="node_modules/playwright-core/"
    with tarfile.open(fileobj=io.BytesIO(raw),mode="r:gz") as tar:
        for item in tar:
            if item.isdir():
                continue
            check(item.isfile() and item.name.startswith("package/"), "Unexpected dependency entry")
            name=module+safe_name(item.name[len("package/"):])
            check(name not in files, "Duplicate dependency entry")
            files[name]=tar.extractfile(item).read()
    check(json.loads(files[module+"package.json"])["version"]==dep["version"] and module+"LICENSE" in files,"Bad dependency")
    manifest={"channel":"S5-candidate" if b"agentDesk:1" in files["scripts/studio.cjs"] else "S4-candidate" if b"classWishes:1" in files["scripts/studio.cjs"] else "S3-candidate","skins":1,"skinTransfer":1,"skinFitting":1,"skinAnchors":1,"classOutfits":1,"academyOutfits":1,"skinRestore":1,"petInsights":1,"version":package["version"],"commit":commit,
              "source":package["repository"]["url"],"branch":BRANCH, "launcher":ENTRY, "port":13121,
              "lockSha256":sha(files["package-lock.json"]),"playwrightCore":dep["version"],
              "node":package["engines"]["node"],"classDrafts":1,"academyPackage":1,
              "productionRelease":False,"workspaceIncluded":False}
    if b"classWishes:1" in files["scripts/studio.cjs"]:
        check(b"outfitwishes" in files["scripts/lib/class-outfit.cjs"] and b"outfitpick" in files["assets/skins.js"],"Missing Class wishes bridge")
        manifest["classWishes"]=1
    if b"agentDesk:1" in files["scripts/studio.cjs"]:
        check("scripts/lib/agent-desk.cjs" in files and b"pet_agent_work" in files["integrations/deepseek-harness/plugin.mjs"], "Missing local Agent handoff")
        manifest["agentDesk"]=1
    if b"academyMerit:1" in files["scripts/studio.cjs"]:
        check(b"academy-delivery-v1" in files["scripts/lib/academy-merit.cjs"] and b'hsmerit' in files["assets/skins.js"],"Missing Academy contribution ledger")
        manifest["academyMerit"]=1
    if b"academyActivity:1" in files["scripts/studio.cjs"]:
        check(b"creator/activity-" in files["scripts/lib/academy-outfit.cjs"] and b'owner("activity"' in files["assets/agents.js"], "Missing Academy credit submission")
        manifest["academyActivity"]=1
    if b"agentContributions:1" in files["scripts/studio.cjs"]:
        check(b"local-delivery-v1" in files["scripts/lib/agent-results.cjs"] and b'owner("contributions"' in files["assets/agents.js"], "Missing contribution view")
        manifest["agentContributions"]=1
    if b"agentBatches:1" in files["scripts/studio.cjs"]:
        check(b"assign-batch" in files["assets/agents.js"] and b"pet_agent_next" in files["integrations/deepseek-harness/plugin.mjs"], "Missing batch handoff")
        manifest["agentBatches"]=1
    if b"academySubmission:1" in files["scripts/studio.cjs"]:
        check("scripts/lib/academy-submit.cjs" in files and b"/api/academy/v1/" in files["assets/drafts.js"],"Missing original Academy owner flow")
        manifest["academySubmission"]=1
    if b"agentResults:1" in files["scripts/studio.cjs"]:
        check("scripts/lib/agent-results.cjs" in files and b"platformResult" in files["scripts/lib/agent-desk.cjs"],"Missing Agent result projection")
        manifest["agentResults"]=1
    if b"academyProgress:1" in files["scripts/studio.cjs"]:
        check(b"hsprojects" in files["scripts/lib/academy-outfit.cjs"] and b"academy-progress" in files["assets/drafts.js"] and b"hsprojects" in files["assets/skins.js"], "Missing Academy submissions view")
        manifest["academyProgress"]=1
    if b"academyCheck:1" in files["scripts/studio.cjs"]:
        check("scripts/lib/academy-check.cjs" in files, "Missing local Academy preflight")
        manifest["academyCheck"]=1
    if b"classPreflight:1" in files["scripts/studio.cjs"]:
        manifest["classPreflight"]=1
    files["release.json"]=dump(manifest)
    files["FILES.sha256"]="".join(f"{sha(b)}  {f}\n" for f,b in sorted(files.items())).encode()
    return manifest, files

def build(commit,out,dependency=None):
    check(re.fullmatch("[0-9a-f]{40}",commit),"Use a full Git SHA")
    manifest,files=gather(commit,dependency)
    name="huansip-"+manifest["version"]+"-"+commit[:12]
    epoch=int(git("show","-s","--format=%ct",commit))
    archive_files={name+"/"+p:v for p,v in sorted(files.items())}
    out.mkdir(parents=True,exist_ok=True)
    packages=[out/(name+suffix) for suffix in (".zip",".tar.gz")]
    check(not any(p.exists() for p in packages+[out/"SHA256SUMS"]), "Choose a new output directory; refusing to replace files")
    with zipfile.ZipFile(packages[0],"x",zipfile.ZIP_DEFLATED) as z:
        for path,data in archive_files.items():
            entry=zipfile.ZipInfo(path, time.gmtime(epoch)[:6])
            entry.create_system=3
            entry.external_attr=0o100644<<16
            z.writestr(entry,data,compress_type=zipfile.ZIP_DEFLATED,compresslevel=6)
    with packages[1].open("xb") as handle,gzip.GzipFile(filename="",fileobj=handle,mode="wb",mtime=epoch,compresslevel=6) as gz:
        with tarfile.open(fileobj=gz,mode="w",format=tarfile.PAX_FORMAT) as tar:
            for path,data in archive_files.items():
                info=tarfile.TarInfo(path)
                info.mtime=epoch
                info.size=len(data)
                tar.addfile(info,io.BytesIO(data))
    with zipfile.ZipFile(packages[0]) as z,tarfile.open(packages[1]) as tar:
        names=list(archive_files)
        check(z.namelist()==names==tar.getnames(),"Unexpected release contents")
        for p,expected in archive_files.items():
            check(z.read(p)==expected==tar.extractfile(p).read(),"Payload verification failed: "+p)
    sums={p.name:sha(p.read_bytes()) for p in packages}
    with (out/"SHA256SUMS").open("x",encoding="utf8",newline="\n") as fp:
        fp.writelines(f"{digest}  {path}\n" for path,digest in sums.items())
    print(json.dumps(dict(commit=commit,files=len(files),packages=sums,bytes=[p.stat().st_size for p in packages]),ensure_ascii=True))
if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("--out",type=Path,required=True)
    parser.add_argument("--playwright-tgz",type=Path)
    parser.add_argument("--commit",default=git("rev-parse","HEAD").decode().strip())
    opts=parser.parse_args()
    build(opts.commit,opts.out,opts.playwright_tgz)
