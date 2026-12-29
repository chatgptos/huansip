import {defineTool} from '@deepseek-ai/dsh-tools';
import Schema from '@deepseek-ai/schemastery';
import bridge from './bridge.cjs';
export const name='pet-workbench';
export const inject=['tools'];
export const Config=Schema.object({studioEntry:Schema.string().required(),workspace:Schema.string().required(),artifactRoot:Schema.string().required(),agentProfile:Schema.string()});
export function apply(ctx,config){
  const workbench=bridge.createBridge(config);
  const field=(description,required=true)=>({type:'string',...(required?{required:true}:{}),description});
  const add=(name,description,parameters,execute)=>ctx.tools.register(defineTool({name,description,parameters,
    output:{schema:{type:'string'},render:(_args,value)=>[{type:'text',text:value}]},
    async execute(args,exec){return JSON.stringify(await execute(args,exec.signal));}}));
  if(config.agentProfile!==undefined){
    const job={projectId:field('本机项目编号'),grant:field('授权任务编号')};
    const call=(operation,a,s)=>workbench.run(operation,{projectId:a.projectId,file:a.file,data:JSON.stringify({grant:a.grant})},s);
    add('pet_agent_inbox','读取当前 Agent 的授权任务与本机审核结果。',{},(_a,s)=>workbench.status(s));
    add('pet_agent_next','领取指定批次中本机助手的下一份素材任务。中断先恢复原项，done 或 stopped 时停止。',
      {projectId:field('本机项目编号'),batch:field('本人明确指定的批次号')},
      (a,s)=>workbench.run('agent-next',{projectId:a.projectId,data:JSON.stringify({batch:a.batch})},s));
    add('pet_agent_work','领取或恢复指定任务。只在本机使用授权参考素材，无付费、审批或发布权限。',job,
      (a,s)=>call('agent-work',a,s));
    add('pet_agent_deliver','交回一份文件，等待本机审核。相同文件重复交回只读回执。',
      {...job,file:field('指定产物目录内的相对路径')},(a,s)=>call('agent-upload',a,s));
    return;
  }
  add('pet_workspace_status','查看本地宠物制作进度、AI工作状态及各平台素材要求；不会调用模型或发布。',{},(_a,s)=>workbench.status(s));
  add('pet_project_create','建立本地五形态/四动作制作任务。只创建提示词，不能假报出图或批准扣费。',
    {brief:field('JSON对象，含id、name、identity，可含style/palette/quality。')},(a,s)=>workbench.run('create',{data:a.brief},s));
  add('pet_project_inspect','读取项目提示词、产物、原平台任务与待审状态。',
    {projectId:field('本地项目ID')},(a,s)=>workbench.run('show',a,s));
  add('pet_academy_check','只核对学院本机五形态、四视频和导出清单摘要。无授权、上传或送审。',
    {projectId:field('本地项目ID')},(a,s)=>workbench.run('academy-check',a,s));
  add('pet_task_claim','自动领取一个可执行任务。断点继续须提供原workerId和lease；不得重新付费生成在途或成功任务。',
    {data:field('JSON对象：worker，以及可选projectId、kind、workerId、lease。')},(a,s)=>workbench.run('work',a,s));
  add('pet_task_update','更新AI状态/原平台任务回执。operation只支持heartbeat、record、finish，不提供审核或生产部署。',
    {operation:field('heartbeat、record或finish'),projectId:field('record需要项目ID，其余可空',false),data:field('JSON对象，含原workerId/lease；record还需jobId和真实任务状态。')},(a,s)=>{
      if(!['heartbeat','record','finish'].includes(a.operation))throw Error('不支持此操作');
      return workbench.run(a.operation,a,s);
    });
  add('pet_class_draft','查询本地 Class 宠物、校验图片和上传本人已授权的单份或批量私有草稿。不会生成图片、代签或送审。',
    {action:field('list、validate、start、status、refresh、retry、resume、batchstart 或 batchstatus'),
      data:field('JSON 对象。validate 传 id，start 传 id 和校验返回的 digest，查询或恢复传 task。批量启动传 task 和 digest，批次状态传 task。禁止输入凭据。',false)},
    (a,s)=>workbench.run('class-'+a.action,{data:a.data||'{}'},s));
  add('pet_artifact_upload','上传真实生成的本地产物，保留任务归属和待审状态。仅允许管理员指定产物目录内的文件，不能审批或自动上线。',
    {projectId:field('项目ID'),file:field('授权产物目录内的相对文件名'),data:field('JSON对象，含kind、slot、jobId、workerId、lease及真实来源。')},(a,s)=>workbench.run('upload',a,s));
}
