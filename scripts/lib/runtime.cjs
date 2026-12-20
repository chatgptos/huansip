const fs=require("node:fs"),path=require("node:path"),cp=require("node:child_process");
const root=path.resolve(__dirname,"../..");
const local=path.join(root,"workbench.local.json");
const settings=fs.existsSync(local)?JSON.parse(fs.readFileSync(local,"utf8").replace(/^\uFEFF/,"")):{};
const release=path.join(root,"release.json");
const build=fs.existsSync(release)?JSON.parse(fs.readFileSync(release,"utf8")):
  {version:require("../../package.json").version,commit:null,channel:"development"};

function homeOf(explicit) {
  if(!explicit && !process.env.PET_STUDIO_HOME && settings.workspace &&
     (!path.isAbsolute(settings.workspace) || !fs.existsSync(path.join(settings.workspace,"studio.json"))))
    throw Error("请在 workbench.local.json 中指定原工作区完整路径，保留 studio.json");
  const repo=path.resolve(root,"../..");
  return path.resolve(explicit || process.env.PET_STUDIO_HOME || settings.workspace ||
    (fs.existsSync(path.join(repo,"learn-fun-local/package.json")) ?
     path.join(repo,"learn-fun-local/.private/pet-production-studio") : path.join(process.cwd(),".pet-production")));
}

function python() {
  if(process.env.PET_STUDIO_PYTHON)return process.env.PET_STUDIO_PYTHON;
  const win=process.platform==="win32";
  const choices=win?["py",path.join(process.env.USERPROFILE||"", ".cache/codex-runtimes/codex-primary-runtime/dependencies/python/python.exe"),"python"]:["python3","python"];
  for(const exe of choices) {
    const probe=cp.spawnSync(exe,["-I","-X","utf8","-c","from PIL import Image;import sys;print(sys.executable)"],
       {windowsHide:true,encoding:"utf8",timeout:5000});
    if(probe.status===0 && probe.stdout.trim())return probe.stdout.trim();
  }
  return win?"python":"python3";
}
module.exports={homeOf,python,build};
