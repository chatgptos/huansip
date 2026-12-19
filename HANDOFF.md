# CLASS-PUBLISH-01 · 本机接续

## 1 · 2026-12-20 基线

- 上游 https://github.com/chatgptos/huansip.git 的 main 交接基线为 8da8e719ce283f86cb54b735dca149e99b361dc7。学院侧 H-AUDIT-02-GIT-DIFF 只记录该公开基线，未交付 Class 扩展。当前 GitHub 查询连接重置，未确认今天的线上 HEAD。
- Class 交接见 D:/code/banjichongwuyuan-release/docs/developer/制造台接入与五套新宠物-20261206.md 第 27–31 行及本仓 references/classroom.md。D:/code/huansip 的 codex/classroom-packs 从上述父提交扩展，完整提交 ad54344b0a62312203cdae8f35817732395e783f，树 f066dd98c6b2e31ac2af96e228527fd45d82511d。package.json 0.1.0，原健康接口自报 0.2.0，按 Git 对象识别版本。
- git clone --no-local --single-branch -b codex/classroom-packs 后核对提交和树，独立目录 D:/code/huansip-class-publish-01，分支 codex/class-publish-01。handoff 指本地原仓，origin 指 GitHub。未带入原库工作数据。git fsck --full 成功。Node 24.11.1、Python 3.14.3、Pillow 13、ffprobe 可用。npm test 7 项、verify-classroom.cjs 以 peach_panda 测试 10 项通过，外部请求 0。
- 任务范围限现有工作台、Class 客户端、Harness、测试和文档。参考 server-cluster-operations/docs/audit/CLASS-PUBLISH-01 现有接口与界面。沿用双十级预览和草稿流程，平台、作者与版本隔离，断点按服务器摘要续接。仅在本人登录后写选中草稿，禁止代签、送审及上架。先人工一只，回读作品 ID、20 个映射和状态，再试 CLI，未满 3–5 只不批量。学院制作保持原流程。回退可切回基线代码，保留独立工作区和服务器草稿。
