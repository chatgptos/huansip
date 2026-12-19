# CLASS-PUBLISH-01 · 本机接续

## 1 · 2026-12-20 基线

- 上游 https://github.com/chatgptos/huansip.git 的 main 交接基线为 8da8e719ce283f86cb54b735dca149e99b361dc7。学院侧 H-AUDIT-02-GIT-DIFF 只记录该公开基线，未交付 Class 扩展。当前 GitHub 查询连接重置，未确认今天的线上 HEAD。
- Class 交接见 D:/code/banjichongwuyuan-release/docs/developer/制造台接入与五套新宠物-20261206.md 第 27–31 行及本仓 references/classroom.md。D:/code/huansip 的 codex/classroom-packs 从上述父提交扩展，完整提交 ad54344b0a62312203cdae8f35817732395e783f，树 f066dd98c6b2e31ac2af96e228527fd45d82511d。package.json 0.1.0，原健康接口自报 0.2.0，按 Git 对象识别版本。
- git clone --no-local --single-branch -b codex/classroom-packs 后核对提交和树，独立目录 D:/code/huansip-class-publish-01，分支 codex/class-publish-01。handoff 指本地原仓，origin 指 GitHub。未带入原库工作数据。git fsck --full 成功。Node 24.11.1、Python 3.14.3、Pillow 13、ffprobe 可用。npm test 7 项、verify-classroom.cjs 以 peach_panda 测试 10 项通过，外部请求 0。
- 任务范围限现有工作台、Class 客户端、Harness、测试和文档。参考 server-cluster-operations/docs/audit/CLASS-PUBLISH-01 现有接口与界面。沿用双十级预览和草稿流程，平台、作者与版本隔离，断点按服务器摘要续接。仅在本人登录后写选中草稿，禁止代签、送审及上架。先人工一只，回读作品 ID、20 个映射和状态，再试 CLI，未满 3–5 只不批量。学院制作保持原流程。回退可切回基线代码，保留独立工作区和服务器草稿。

## 2 · 人工上传

- 复用现有工作台与 Class community-client 的创建、assets、PUT、GET 契约。仅保存草稿。需要可选 playwright-core 和本机 Edge 完成本人登录。浏览器窗口关闭后需重新连接。Class 目录、独立 ZIP、内嵌 ZIP、原制造台已入库项目按需读取，目录配置不进 Git。
- 琴弦鹿 20 张 512px，608594 字节。Edge 1366px 与 390px 均解码显示 20 张，能放大，未横向溢出。node --test tests/class-drafts.test.cjs 5 项离线测试通过，覆盖第 7 张失败、跨账号、丢失建稿与保存回执、转码重复、版本冲突。
- 初次建稿把随机标记暂存在简介，最终保存时替换。若 Class 未返回作品号且本人列表查不到标记，停止自动建稿，保留本地回执并人工核实。单图回执丢失仅重传未确认槽，Class 按项目和服务器摘要去重。真实草稿待本人登录与点击。

## 3 · CLI 与 Harness

- scripts/studio.cjs 下的 class-list、class-validate、class-start、class-status、class-refresh、class-retry、class-resume 与 pet_class_draft 均调用同一回环服务。客户端不传站点、账号、票据或文件路径。首只需同账号人工成功且草稿回读 20 张。CLI 每次授权绑定作者、图片摘要、目录和文案，成功或断开即失效，最长 1 小时。
- 本机 CLI 校验低音鲸，Harness bridge 校验鼓槌猴，各 20 张，未返回图片正文。6 项服务测试、原 7 项 npm test 通过。Harness 插件未在真实宿主加载。正式账号 CLI 传图待人工首只通过。

## 4 · 双平台

- 发布中心可切换幻兽学院和 Class。学院入口打开原工作流，沿用五形态四动作、审核、入库、导出及 academy-agent.cjs 的独立凭据和站点回执。没有给学院增加新站点调用，不把本地版本标作站点 ID。
- node tests/class-browser.cjs 在隔离工作区用 Edge 创建学院九项档案，确认 Class 列表不混入学院项目。用本机回声礼堂包中琴弦鹿、低音鲸、鼓槌猴共 60 张图片，联通 UI、CLI 断点和 Harness bridge。测试子进程替换了 Class HTTP 应答，站点写入 0。测试不计入真实 3–5 只门槛。
