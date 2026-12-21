# 用户授权与上传审核

## 本机只读核对

在「发布中心 → 幻兽学院」点「核对投稿素材」。已有本机版本优先核对该版本引用的素材，显示最新制作稿与入库版本的差别。图片版先保留，补齐四视频并在本机审核、保存新版本。完整版本可对照本地任务断点 JSON 或本人命令生成的 .verified-时间.json，文件仅在本机界面解析。不要选授权配置或 .dpapi。旧回执无版本摘要时只核素材。回执显示的是当时记录，当前审核、公开和可领养状态按站点另验。

本机命令 `node scripts/studio.cjs academy-check --id <本机项目号> --workspace <原工作区>` 与 Harness 的 pet_academy_check 共用检查逻辑。ready 只表示已入库的九件原文件符合本地检查，不包含登录、协议、平台额度、授权或公开状态。

## Windows 本人私人草稿

先在原生产台本机审核五形态与四动作，导出包含 publication.json 和 assets 的目录。图片先行版本留在本机，补齐视频后才能走九项投稿。已有游戏 ID 与新私稿号分开；来源说明只登记本地关系，不会自动关联线上版本。首次建稿会占用平台额度。使用新版本，不要从旧 ZIP 运行命令。

```powershell
node scripts/academy-agent.cjs probe
node scripts/academy-agent.cjs owner --bundle "本机导出目录" --receipt "私有目录\owner.json" --source "素材来源、制作工具及许可"
```

只在本机录入本人学院主账号。核对来源与登录协议后输入 YES，账号密码仅交正式域名验密。owner 仅存私稿或回读原稿。保留同一 Windows 用户、原授权、工作目录、导出、来源和回执。确认回执包含 origin、任务号、作品 ID、修订、已确认槽和审核状态。verified 文件记录作者列表、详情及逐文件下载比对结果。受限授权仅在本机 .dpapi 文件中加密保留，最长 24 小时。过期或撤销不可换授权重建同一项目。

## 本人单独送审

先本地预览，核实所有者和私人草稿号。只有作者明确决定送审时才执行下面的独立命令。不能使用此命令建稿、上传或公开发布。

```powershell
node scripts/academy-agent.cjs owner-review --bundle "本机导出目录" --receipt "私有目录\owner.json" --source "与上次完全相同的来源"
```

首次 YES 仅登录核对。回读九份原件成功后，另行核对作品号、修订和协议。输入 REVIEW 加空格及完整作品号才送审；其余输入保留原稿。pending 仅为待审，approved 仅为审核通过。正式发布需要平台另行验收。若原稿已经待审，不重发。

## Agent 与 CLI

Agent 只取得作者授予的受限凭证，无需取得账号密码。发布前确认 URL、协议和权限。已授权的 Agent 采用同一个任务引擎保存私人草稿。旧 submit 命令已停用，不能用预填摘要代替人工确认。仅上传、续传和校验时不调用模型。

```text
node scripts/academy-agent.cjs draft --config <私有配置.json> --bundle <导出目录> --receipt <私有回执.json>
node scripts/academy-agent.cjs status --config <私有配置.json> --receipt <私有回执.json>
```

由 Agent 导入的稿件须保留原凭证与回执。本人核对时在 owner 或 owner-review 后增加 --config 原私有配置路径。配置中的 origin 应为 https://ai.guogunag.com，token 为该稿专属授权。禁止复制给无权账号，禁止提交到 Git。旧域重定向、缺失接口、来源冲突、授权失效或未知项目归属均停止，不自动改用另一个站点或账号。
HTTP固定HTTPS origin，不跟随301/其他重定向发送token。token不放URL、日志、图片或第三方模型请求。私有回执只存origin、项目ID、请求ID及导出摘要，不含token。不同导出/站点不可复用同一回执。

服务器当前用MySQL原子模块记录排队，最多64等待项/2路有效上传；每文件32MB，最慢3秒查询一次状态，使用流式传输。全局上传许可与本进程限额共同生效，超时120秒；存储预留1GiB及并行临时文件余量。没有已实现的Redis/WebSocket，不把短轮询叫实时推送。

管理员在接收站预览原素材和操作记录，按站点流程审核。approved仍是待验证发布，不代表已经可领养。先查询实际capabilities，不把本地协议或导出成功当成目标站生产发布成功。
