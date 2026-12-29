const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const classCommands = ['list','validate','start','status','refresh','retry','resume','batchstart','batchstatus'].map(a=>'class-'+a);
const operations=new Set([...classCommands,'academy-check','list','activity','show','create','work','heartbeat','record','finish','upload']);
function object(value){
  if(typeof value!=='string'||value.length>24000)throw Error('参数须为不超过24000字符的JSON对象');
  const result=JSON.parse(value);
  if(!result||Array.isArray(result)||typeof result!=='object')throw Error('参数须为JSON对象');
  return result;
}
function inside(root,file){
  const rel=path.relative(root,file);
  return rel!==''&&!path.isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+path.sep);
}
function createBridge(config){
  if(!config||!['studioEntry','workspace','artifactRoot'].every(k=>typeof config[k]==='string'&&path.isAbsolute(config[k])))
    throw Error('管理员需指定工作台、制作目录和产物目录的绝对路径');
  const entry=fs.realpathSync(config.studioEntry);
  if(path.basename(entry)!=='studio.cjs'||!fs.statSync(entry).isFile())throw Error('工作台入口无效');
  for(const name of ['workspace','artifactRoot'])fs.mkdirSync(config[name],{recursive:true});
  const workspace=fs.realpathSync(config.workspace),artifactRoot=fs.realpathSync(config.artifactRoot);
  const scoped=config.agentProfile!==undefined;
  if(scoped && (typeof config.agentProfile!=='string'||!path.isAbsolute(config.agentProfile)||!config.agentProfile.endsWith('.agent.json')))
    throw Error('请指定本机已配对的 Agent 配置');
  const allowed=scoped?new Set(['agent-inbox','agent-next','agent-work','agent-upload']):operations;
  const env={};
  // Provider keys and business credentials belong to the host, not ffprobe or
  // the authoring subprocess. Never inherit arbitrary process environment.
  for(const k of ['SystemRoot','WINDIR','COMSPEC','PATH','PATHEXT','TEMP','TMP','HOME','USERPROFILE','LANG'])
    if(process.env[k])env[k]=process.env[k];
  async function run(operation,{projectId,data='{}',file}={},signal){
    if(!allowed.has(operation))throw Error('此扩展不提供审批、生产发布或任意命令');
    const args=[entry,operation,'--workspace',workspace];
    if(projectId){if(!/^[a-z][a-z0-9-]{2,55}$/.test(projectId))throw Error('项目ID无效');args.push('--id',projectId);}
    const input=object(data);
    if(scoped){
      const inbox=operation==='agent-inbox', key=operation==='agent-next'?'batch':'grant';
      if((inbox && (projectId||file||Object.keys(input).length)) ||
        (!inbox && (!projectId||typeof input[key]!=='string'||!/^[a-f0-9-]{36}$/.test(input[key])||
          Object.keys(input).length!==1||(operation!=='agent-upload'&&file))))throw Error('请核对授权编号');
      args.push('--profile',config.agentProfile);
      if(!inbox)args.push('--'+key,input[key]);
    }
    if(classCommands.includes(operation)){
      if(projectId || file || Object.keys(input).some(k=>!['id','digest','task'].includes(k)))
        throw Error('Class 只接收本机条目 ID、摘要和任务号');
      for(const [key, value] of Object.entries(input)){
        if(typeof value!=='string'||!(key==='id'?/^[a-f0-9]{24}$/:/^[a-f0-9]{64}$/).test(value))
          throw Error('无效 Class 参数');
        args.push('--'+key,value);
      }
    }
    if(operation==='upload'||operation==='agent-upload'){
      if(typeof file!=='string'||!file||path.isAbsolute(file)||file.split(/[\\/]/).some(p=>p==='..'||p===''))throw Error('产物须使用制作目录内的相对文件名');
      const target=fs.realpathSync(path.resolve(artifactRoot,file));
      if(!inside(artifactRoot,target)||!fs.statSync(target).isFile())throw Error('产物超出已授权目录');
      const max=scoped?32*1024*1024:input.kind==='video'?64*1024*1024:8*1024*1024;
      if(fs.statSync(target).size>max)throw Error('产物超过上传大小限制');
      args.push('--file',target);
    }
    args.push('--json',JSON.stringify(input));
    return new Promise((resolve,reject)=>{
      cp.execFile(process.execPath,args,{cwd:workspace,env,windowsHide:true,signal,timeout:operation.startsWith('class-')?70000:30000,maxBuffer:4*1024*1024},(error,stdout,stderr)=>{
        if(error)return reject(Error(signal?.aborted?'制作操作已取消':String(stderr||error.message).slice(0,1200)));
        try{resolve(JSON.parse(stdout));}catch{reject(Error('工作台返回了无效结果'));}
      });
    });
  }
  async function status(signal){
    if(scoped)return run('agent-inbox',{},signal);
    return {projects:await run('list',{},signal),activity:await run('activity',{},signal),
      generation:'使用宿主已授权的图片/视频工具；此扩展不自动扣费或生成假素材',
      publication:'上传到本地待审区；平台审核和实际开放领养是独立步骤',
      targets:{academy:{images:5,videos:4,submission:'existing-authorized-agent-sdk'},
        classroom:{images:20,videos:0,localAuthoring:'twenty-reviewed-image-slots',export:'classroom-project-v1',submission:'authorized-private-drafts-only'},
        other:{submission:'local-export-only'}}};
  }
  return {run,status};
}
module.exports={createBridge,object,inside};
