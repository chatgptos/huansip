const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const {createBridge}=require('./bridge.cjs');
(async()=>{
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'pet-dsh-')),
    config={studioEntry:path.resolve(__dirname,'../../scripts/studio.cjs'),workspace:path.join(home,'projects'),artifactRoot:path.join(home,'generated')},
    bridge=createBridge(config),checks=[];
  const initial=await bridge.status();assert.deepEqual(initial.projects,[]);assert.equal(initial.targets.classroom.videos,0);checks.push('isolated workspace and honest target capabilities');
  const project=await bridge.run('create',{data:JSON.stringify({id:'harness-test-pet',name:'测试角色',identity:'原创青绿色小鹿，耳尖带星形斑点和圆润白色蹄子。'})});
  assert.equal(project.jobs.length,9);checks.push('real authoring project and nine prompts');
  const checked=await bridge.run('academy-check',{projectId:project.id});
  assert.equal(checked.rows.length,9);assert.equal(checked.ready,false);checks.push('offline Academy preflight');
  const claim=await bridge.run('work',{data:JSON.stringify({worker:'local-test',projectId:project.id})});
  assert.equal(claim.state,'claimed');assert.equal(claim.job.slot,'adult');
  const ownership={workerId:claim.workerId,lease:claim.lease};
  await bridge.run('heartbeat',{data:JSON.stringify({...ownership,message:'核对参考图'})});
  await bridge.run('record',{projectId:project.id,data:JSON.stringify({...ownership,jobId:claim.job.id,state:'blocked',provider:'not-configured',note:'没有调用模型或扣费'})});
  const resumed=await bridge.run('work',{data:JSON.stringify({...ownership,projectId:project.id})});
  assert.equal(resumed.state,'resume');assert.equal(resumed.job.id,claim.job.id);checks.push('claim heartbeat genuine blocked state and resume without regeneration');
  const state=await bridge.status();assert.equal(state.activity.workers.length,1);checks.push('observable worker activity');
  await assert.rejects(bridge.run('publish',{projectId:project.id}));
  await assert.rejects(bridge.run('upload',{projectId:project.id,file:'../outside.png',data:'{"kind":"image"}'}));
  await assert.rejects(bridge.run('upload',{projectId:project.id,file:path.join(home,'outside.png'),data:'{}'}));
  fs.writeFileSync(path.join(home,'outside.png'),'not an image');
  if(process.platform==='win32'){
    const outside=path.join(home,'outside-dir');fs.mkdirSync(outside);fs.writeFileSync(path.join(outside,'outside.png'),'not an image');
    fs.symlinkSync(outside,path.join(config.artifactRoot,'linked-dir'),'junction');
    await assert.rejects(bridge.run('upload',{projectId:project.id,file:'linked-dir/outside.png',data:'{}'}));
  }else{
    fs.symlinkSync(path.join(home,'outside.png'),path.join(config.artifactRoot,'linked.png'));
    await assert.rejects(bridge.run('upload',{projectId:project.id,file:'linked.png',data:'{}'}));
  }checks.push('no production publish absolute traversal or symlink/junction escapes');
  fs.writeFileSync(path.join(config.artifactRoot,'invalid.png'),'this is not valid image data with at least thirty-two bytes');
  await assert.rejects(bridge.run('upload',{projectId:project.id,file:'invalid.png',data:'{"kind":"image","slot":"adult"}'}));checks.push('invalid media rejected by actual workbench');
  await assert.rejects(bridge.run('create',{data:'[]'}));
  const abort=new AbortController();abort.abort();await assert.rejects(bridge.status(abort.signal));checks.push('input validation and subprocess cancellation');
  await bridge.run('finish',{data:JSON.stringify({...ownership,message:'本地验证结束，任务保持待处理'})});
  console.log(JSON.stringify({status:'passed',checks,fixture:home,externalCalls:0}));
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
