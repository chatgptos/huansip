// Double-click the existing loopback workbench. Never terminate an older instance.
const cp=require("node:child_process"),path=require("node:path");
const {homeOf,build}=require("./lib/runtime.cjs");
const url="http://127.0.0.1:13121";
async function launch() {
  if(+process.versions.node.split(".")[0]<22) throw Error("需要 Node.js 22 或更高版本。");
  const workspace=homeOf();
  function open() {
    console.log("幻兽生产台",build.version,build.commit||"开发版",url,workspace);
    if(process.argv.includes("--no-browser"))return;
    cp.execFile("powershell.exe",["-NoProfile","-Command","Start-Process 'http://127.0.0.1:13121/'"],
      {windowsHide:true},err=>{if(err)console.warn("请打开 "+url);});
  }
  let existing;
  try {
    const r=await fetch(url+"/api/health",{redirect:"error",signal:AbortSignal.timeout(3000)});
    existing=await r.json();
  } catch(e) {
    if(e.cause?.code!=="ECONNREFUSED")throw Error("13121 正被使用或无响应，请保留原服务并核对。");
  }
  if(existing) {
    if(existing.kind!=="local-pet-production" || !existing.capabilities?.classBatches ||
       existing.build?.version!==build.version || existing.build?.commit!==build.commit)
      throw Error("已有其他版本使用 13121。请先完成上传，在原服务窗口按 Ctrl+C 后再双击新版。不会自动关闭旧会话。");
    const response=await fetch(url+"/api/state",{redirect:"error",signal:AbortSignal.timeout(6000)});
    if(path.resolve((await response.json()).doctor.workspace)!==workspace)throw Error("13121 的工作区不同，请保留原任务并核对工作区。");
    return open();
  }
  const child=cp.fork(path.join(__dirname,"studio.cjs"),["serve","--workspace",workspace,"--port","13121"],{windowsHide:true});
  child.once("message",state=>{if(state.url===url && state.workspace===workspace)open();});
  child.once("exit",code=>{process.exitCode=code||0;});
}
launch().catch(e=>{console.error(e.message);process.exitCode=1;});
