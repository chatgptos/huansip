# S1 · 现行接口

P3-05 · 学院本人投稿。固定 ai.guogunag.com，GET /api/health 的 registrationLegal 和 GET /api/pet-production/agreement 均须有效。主账号明确同意后 POST /api/auth/login、Bearer 下 POST owner/list、owner/grant。新授权 24 小时，限 draft、upload、submit、status。原 PetAgent 程序按回执续传。必须取 owner/detail、owner/list 以及带鉴权的 asset 并逐项校验，发布状态不从本地作品或同名图推断。令牌不出现在命令参数、日志或普通回执。遇到同名、失效、回执不明或协议变动停在原稿。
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
