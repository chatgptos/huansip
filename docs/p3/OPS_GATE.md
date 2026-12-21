# S1.b · 给 Class 与 IMG 授权运维

2026-12-21 · MySQL 统一已完成。学院只改投稿与审核 API。独立 IMG 仍为 **HOLD**，由 196 CLI 在原[运维交接](https://github.com/chatgptos/server-cluster-operations/blob/2b5ca70b5995e5cf19c2b10f17f0687cfa5f35f1/operations/P3-S1-CLASS-IMG.md)回填。青竹狸既有游戏清单 46 路、24 个不同内容，原站核对 5 图 4 视频。清单只读，不是上传任务。owner 和 agent 的私稿及受保护 asset 不进入 IMG。未触发同步，未验收生产增量。禁止用稿件 ID 或旧游戏 ID 当作新的生产同步回执。

## 维护前记录

**HOLD · [等 196 回复草稿 #1](https://github.com/chatgptos/server-cluster-operations/pull/1)**。以 1482369 为基础，当前[运维交接](https://github.com/chatgptos/server-cluster-operations/blob/2f3064d7ce21b8dce0c2506a6da17c44ed04d41a/operations/P3-S1-CLASS-IMG.md)及[实测日志](https://github.com/chatgptos/server-cluster-operations/blob/2f3064d7ce21b8dce0c2506a6da17c44ed04d41a/verification/P3-S1-CHANGELOG.md)已提交。生产未切换。MySQL 维护结束与运维单独同意缺一不可。先核实 47 入口、140 外层 ETag、单向触发链、挂载与单节点回退。确认前保持现有运行版本，禁止反向回灌、旧全量脚本和清理。Class 的私稿、审核、节点和普通用户验收各自留证。

此前 [集群交接 f50e975](https://github.com/chatgptos/server-cluster-operations/blob/f50e97522af24ae3c54c6c552e1f72b09eec7c13/operations/P3-S1-CLASS-IMG.md) 记录了 196 只读核对，140、163 IMG 脚本同摘要，47 HTTPS 可读但 SSH 超时。rev 74 两次取样一致，存量哈希 60/60 通过。现行 304 后仍读覆盖层元数据，140 外层条件请求重复传清单。下方为早期记录。

2026-12-20 后续记录见集群文档分支 codex/p3-s1-img-handoff 的 a0e8442。已确认历史追加脚本限定 777 个新增文件、会遍历完整清单。尚无证据说明现网运行了同一版本。内存模型断点只补缺项和重放零写入，不能代替现网程序实测。
当前状态 **BLOCKED**。2026-12-20 核对集群 GitHub 默认分支 bf008fac999f5af7cef2387ba5b410812bf07635，入口为 12 月 12 日 R35，不能据此更改当前拓扑。本机未读取生产配置，196 重复同步根因待确认。请返回脱敏的版本、结论与证据位置，不发密钥或真实用户数据。

1. 标注本次 Class 发布器版本、逻辑写源、IMG 必达节点、触发方式和周期。对同一资源版本核对事件、入队、实际变更数、传输字节与落盘时间，排查回流、按图全扫和定时任务重叠。
2. 只在隔离环境验证单入口、单向增量、内容哈希去重、单任务锁、限速与退避上限。相同清单重放应零新增零传输。并发重复、断网和漏一个节点分别要可恢复，只补缺项，旧引用保持，记录请求号与计数。
3. 提供空闲基线、停止阈值、单批时长、覆盖至少一个实际同步周期的监测窗口和旧引用回退操作。记录 CPU、内存、磁盘余量与等待、网络、积压、错误率、复制延迟。由负责人确认阈值与切换方案后才执行。
4. 作者亲自授权、管理员审核。每批先暂存和核验新增资源，全部必达节点就绪才切引用，或按既有已演练补偿方案执行。先 1、再 2、最后 7。异常暂停后续，保留旧版本，禁止自动重启、覆盖旧图、迁库或跳过审核。
5. 每只回传作品号、审核号、素材版本、必达节点 URL/摘要、投放状态、普通用户可见/领养/成长/换装结果。首末两只补交互与旧宠回归。证据脱敏后登记台账。无节点回执保持待核。
