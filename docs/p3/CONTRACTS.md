# S1 · 现行接口

P3-02/05 · POST /api/projects/{id}/academycheck 仅在本机接收 revision 和原工作台 CSRF。CLI academy-check 和 Harness pet_academy_check 复用 checkEdition。按已入库的素材 ID 读文件，无版本时只检查制作进度。响应含本机版本、图片和视频计数、逐项状态、大小及摘要。ready 仅指完整本机版本。已发布到本机的清单按原导出序列化规则计算 SHA-256。本人 verified 文件新增 manifestSha256，旧文件只比较九项。回执文件在窗口内解析，不存入工作区，不采信客户端文件为真实上架证据。

P3-05/06 · 工作台返回 classPreflight=1 时，无作品号的 Class 任务也可用 refresh（CLI 与 Harness 沿用 class-refresh）。该分支仅查询当前作者及最多十页本人的项目，按原标记、名称、详情、修订和可见性核对，不读原图、不改任务、不向 Class 写入。返回临时 preflight，含 checkedAt、quota、canCreate、message 与 next（hold / resume / create）。唯一匹配时才返回原作品号与修订。已知 ID 仍按原接口回读并更新本地状态。

续传与核对是独立动作。无号旧任务续传时重新核对原标记。缺额度、同名冲突、分页不全、原稿已改或建稿结果不确定时禁止新建。已匹配原稿不消耗新建名额。网页续传另带 expected（next、projectId、revision），结果变化即停。站点始终独立裁决权限。

Class 连接与每只作品启动前，复用 GET /api/developer/community/self。仅当 project_limit、contribution.projects 均为非负安全整数时才返回 quota（used、limit、remaining、checkedAt、source）。无上限数据则 quota=null，不推算。平台仍裁决所有请求。零余额拦截新建，原作品号及建稿应答丢失时仍可回读。丢失建稿回执时分页查唯一原标记，缺页、超过十页、重名冲突或已公开版本均停止写入。

P3-05 · 学院本人投稿。固定 ai.guogunag.com，GET /api/health 的 registrationLegal 和 GET /api/pet-production/agreement 均须有效。主账号明确同意后 POST /api/auth/login、Bearer 下 POST owner/list、owner/grant。新授权 24 小时，限 draft、upload、submit、status。owner 与 draft 仅存私人草稿。独立 owner-review 在 owner/detail、owner/list 和九份 asset 回读后要求本人按原号再次确认，须匹配修订和当期协议。遇到同名、未知归属、凭据失效或协议变动停在原稿。独立平台权限仍由服务端控制，不将 UI 包装视作服务器策略。

P3-02、05、06 · 两个适配器执行 scripts/lib/publish-task.cjs 的 runDraft。沿用 Class 的 id、digest、received 和学院 requestId、manifestSha256、confirmed。私有回执内 transfer v1 存平台、任务、项目标识、源摘要、逐槽回执、阶段、远端状态和时间。学院按原件摘要，Class 按转码回执、尺寸和目标槽映射。共同顺序为先查原稿、核对已存槽、串行补缺、平台保存、重读、原子保存断点。入队失败不自动重建。Class 无可靠建稿幂等键时只认原标记，学院只在能核实本人专属授权、素材及作品归属时恢复丢失的本地号。没有授权续期接口时保留断点。
P3-05/06 的 `node scripts/studio.cjs class-pilot --source DIR [--out NEW.json]` 仅使用原二十图校验器、对应工作区的本地任务摘要和 Class 公开 GET /api/community-public/projects?page=N。请求不带本机作品或身份。输出 schema_version 1，包含候选、同名、重复来源、已存回执与待续传项。公开同名只能提示，不能作为本人投稿回执。无网络、分页不完整或冲突时不推荐新稿。仅写指定的新文件，无上传、授权、刷新私稿或审核动作。

list 的每一项含 id、label、group。另有可选的 kind（directory、zip、images）和 chosen（本次所选来源中的内容）。仅用于显示与定位，不代表作者授权。Class 作品选择不会自动触发上传。
工作台 HTTP 契约 v1，保留旧路由。127.0.0.1 的 GET /api/health 查看 capabilities，GET /api/state 返回本机工作区与临时 CSRF。写操作只允许本站，要求 X-Studio-CSRF，CLI 另传 X-Studio-Client 为 cli。操作路径如下，未注明均 POST /api/classroom/{操作}。JSON 成功 200，错误为 error 与 request_id，400 参数、401 未登录、403 无权限、409 版本、413 大小、422 规格、429 限速。不得把凭据写入参数或日志。

| 操作 | 请求及返回 | 权限及边界 |
|---|---|---|
| login / connect / disconnect | 空对象，打开本人窗口、返回账号与 canCreate、撤销内存授权 | 仅本机人工。保持 Class 官网窗口打开 |
| choose / images | kind 为 directory 或 zip，或 name 与 20 个 slot、format、base64 组成的 rows | 人工选择。目录、ZIP 不复制。散图按内容摘要保存本机独立副本 |
| list / validate | 空对象取本机条目，或 id 取 digest、fields、rows | CLI 不返回图片正文。Class v1 仅 base、academy 各 1–10，静态透明 PNG/WebP，每张 ≤512 KiB，每边 128–1024px，四角透明且像素不重复 |
| grant / start | id、digest、fields，撤销带 revoke。CLI 启动只传 id 和 digest | 先人工核齐一稿，作者按单稿授权，限一小时，绑定来源、文案与内容 |
| status / refresh / resume | task 为本机任务摘要，status 空对象列本机任务 | 回读原作品，按作者与内容去重。断线不无条件重建 |
| batchcheck | ids 为 1–100 个本机条目，defaults 只补空字段。续检传 task | 人工预检，无站点写。顺序读取，进度保存在 class-batches，schema_version 1 |
| batchstatus / batchpause | 空对象列本机批次，task 取行、状态、已读字节、digest。暂停等待当前一只 | 状态可读，暂停仅人工。单批有界，本机历史按更新时间排列 |
| batchgrant / batchstart | task 和预检 digest，撤销带 revoke | 先有 3 个不同已回读草稿，其中 1 个人工。授权绑定作者与批次摘要，一小时单次。重启须重授权，暂停续传仍重验原图 |

示例见 references/class-drafts.md。ClassSession 使用固定 Class 官网 /api 前缀，GET /auth/me、/developer/community/self 确认真实身份和创作权限。相对 /developer/community/projects，POST 建稿；GET ?page=N 按页核对丢失建稿标记；GET /{id} 读状态；POST /{id}/assets 返回转码摘要；PUT /{id} 携 revision 且 license_accepted=false。保存后回读 draft、20 张映射、文案与版本。正式提交、协议、审核在 Class 现有入口由本人及管理员进行。submission_id、review_status、live、节点和普通用户证据各自核验。节点状态无现成可核接口，禁止推定就绪。

学院继续用 /api/projects 本机档案、scripts/lib/store.cjs、protocol 1 与 scripts/academy-agent.cjs。五图可本机 image-first，完整投稿要另行授权及四段动作。授权和 Class 不互通。原脚本与真实回执优先，未定义统一站点发布接口。
