# DeepSeek Harness 本地制作扩展

**S5 受限协作模式。** 在原配置中增加 `agentProfile`，指向主理人用 [配对命令](../../references/agent-desk.md) 创建的私有 .agent.json 绝对路径。该模式只注册 pet_agent_inbox、pet_agent_work、pet_agent_next、pet_agent_deliver，原通用工具停用。每次只配置一个身份，产物路径相对于 artifactRoot。受限宿主不开放 shell 和任意文件读取。省略该字段则保留原有可信操作模式。

S1 · pet_academy_check 接收本机 projectId，复用工作台的 academy-check 核对五形态、四动作和本机版本。无需密钥。Class 的 class-refresh 复用工作台已连接的本人身份。缺作品号时先读 preflight，不能根据结果自动建稿、续传或送审。

扩展0.1.0，适配官方 `@deepseek-ai/dsh@0.2.2-rc.5`，Node24.9以上。主应用继续使用自己的Node版本，不将智能体框架装进运营服务器。

在Harness的模型设置中填写自己的模型地址和密钥；使用它原生的凭据保存，不把密钥写进宠物档案、提示词、Git或下面的配置。插件不包含模型、不自动申请账号、不调用收费接口。图片/视频需要宿主另有真实可用工具，DeepSeek文字模型本身不会产出图片文件。

把这个目录安装到Harness运行环境，使其可解析已安装的`@deepseek-ai/dsh-tools`。按官方插件方式添加，或用官方`--patch`加载本地覆盖文件：

```yaml
- insert:
  - id: pet-workbench
    name: /absolute/path/to/plugin.mjs
    config:
      studioEntry: /absolute/path/to/hsxy-pet-production/scripts/studio.cjs
      workspace: /absolute/path/to/authoring-projects
      artifactRoot: /absolute/path/to/generated-artifacts
```

覆盖文件与工作区是本机私有配置，发布包不带真实路径。Windows路径可使用正斜线。用`dsh --profile web --patch PRIVATE_OVERLAY --host 127.0.0.1 --no-open`启动；全局`--patch`必须放在Web参数前。不要向公网开放此开发预览框架。另开原工作台并指定相同`--workspace`，即可观察AI状态、任务日志和真实产物。

工具包括制作状态、创建档案、查看项目、自动领任务、回执/心跳/结束、产物直传。用户给出制作任务后，AI先领任务，使用已有图像工具生成，保留真实平台回执，再上传并通知用户检查。已有在途任务恢复原lease，新的付费任务必须另获本次报价确认。

扩展不暴露本地审核/生产发布、任意命令、任意文件读取或业务管理员凭据。产物路径限制在指定目录，媒体本身仍由工作台探测验证；本地目录限制不等于整个智能体框架的操作系统隔离。建议独立系统用户或容器/虚拟机承载不可信任务，原项目及客户数据不作为工作目录。

幻兽学院仍要求五形态和四动作，远程提交复用单用户限时授权SDK；审核通过不等于生产已发布。班级宠物园要求两套各十张独立图片、无需视频，目前只报告素材差异，不冒充已连接它的审核接口。其他产品只允许本地交接。MD5/SHA链接不是鉴权，不能替代用户授权和服务端审核。

官方接口参考：[工具开发](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/user/develop/basic/tool.md)、[安全说明](https://github.com/deepseek-ai/deepseek-harness/blob/master/SAFETY.md)。开源包不包含任何用户密钥、制作数据或模型账户。

## Class 草稿

pet_class_draft 仅连接相同 workspace 下运行的 huansip。action 为 list、validate、start、status、refresh、retry、resume。data 为 JSON 字符串，只接收 id、digest、task。先由本人在发布中心连接并人工完成第一份草稿，再勾选单只作品的 CLI 上传授权。不要传账号、Cookie、许可、文件路径或 URL。start 立即返回任务，status 查询本地进度，refresh 按原作品号回读 Class。宿主中断不会停止已提交给本机服务的任务，恢复前先查 status。

明确收到作者的批次邀请时，向 `pet_agent_next` 提供 projectId 与 batch。用返回的原 grant 交回这一项，再领下一项。resume 时接回原任务，不重复生成。不要将批次号当作上传凭证。收到 done、stopped、错误或遇到费用与能力问题时停止。
