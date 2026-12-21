# CLASS-PUBLISH-01 · 交接给幻兽学院 Codex

## 继续阶段 · S1 IN_PROGRESS · P3-02、P3-05、P3-06

### 学院 · 2026-12-21 公网投稿已接通，等本人真实回执

已从素材机同步 e61f888，统一分支 1d7bb2d 含本人投稿命令。操作电脑上使用 S1-Academy.cmd（原学院验收文件夹内），启动原上传程序，复用原文件和固定回执。13121 保持原会话，没有重启或替换正在运行的安装。旧 rc.2 原包不包含此后的命令，另一台机器应取同一 Git 分支。只有所有者本人可以登录确认。

运维分支已推送 2b5ca70，[核对清单和 IMG 界限](docs/p3/OPS_GATE.md)。当前只确认学院原站资源、投稿能力和协议，尚无新稿号、管理员审核结果及 196 的 IMG 灰度回执。原件与授权只在操作电脑上读取。若已有待审号即停止送审，保留原条目。不得进入 S2。

沿用 13121、原作品和同一条上传链。公网正式域名的 capabilities、agreement 均已实测 200，旧域仍是 301，不能向它交付凭据。新命令见[本人投稿](references/agent-submission.md)。学院旧导出原样保留，勿发新游戏条目。私有凭据、作者回执和原件均在操作电脑。续接只查本机原回执的 projectId / lastState / confirmed 及 verified 证据，未取得不得报告送审成功。不得拿巡检账号代签。

本次 23 项测试、Harness 7 项、Windows 凭据保护往返和公网发布后登录 20 项（含 13 菜单）通过。学院后台仅投稿与审核，发布执行保持关闭。既有目录只有历史上架，当前无新作者作品号。Class 保持 e61f888 提额与原任务交接，由素材机处理。IMG 由 196 CLI 负责，未使用旧同步。仅 S1，其他阶段待负责人验收。

### Class · 2026-12-21 14:21 北京时间 · 额度已生效，待续首稿

- 原始 HTTP 422 由工作台记录。生产同参数只读复现，按路由返回 `{"message":"本期每个创作者最多20份作品，请先完善已有作品","detail":"本期每个创作者最多20份作品，请先完善已有作品"}`，无其他业务码。建稿按作者统计所有作品，12 件上架、8 份草稿均计入。
- Class 既有提额入口仅适用轻量资源。已在 Class 后端复用配置表与运维 CLI，为原作者单独提额 20 → 30。生产版本 `7199188c8ad195ee8fd97edb1344d9fc2d24252e`，运维仓本机提交 `cca1cc6b6d384af1f03c9cc606f38321a1246cb4`。审计号 `81a7ae0b882b1d9e269f19ef16eb61cd`。独立读取 project_limit=30，已用 20，其余作者覆盖 0。历史作品状态、版本和更新时间未变化。管理员仍 100。未改制造机、素材、权限、审核或 IMG。
- 素材电脑恢复 rc.2 工作台 13122。原进程结束后临时登录不会沿用。用原主账号连接，在四叶珐琅旅鼠原任务选择「从断点继续」。此检查点新增草稿 0/10，图片 0/20。成功后核对 ID、草稿及 20 图，继续已排重的 2 只和原 7 只批次。禁止从头建批和重复建稿。以下原 422 停点是历史记录。

### 历史 · 21968bf 后接续（接口上线前）

原命令增加无凭据 `probe` 和独立 `draft`，共用原上传、进度和断点。见[投稿说明](references/agent-submission.md)。正式域名 ai.guogunag.com。原域 301 为站点规则，196 的 052/rc.134 运行快照缺少 pet-production 处理器，通用 GET 返回 405。普通账号登录或 Class 连接不能代替学院 PetAgent。当前只在隔离 052 候选上通过九项上传、丢回执恢复、显式协议确认、送审、管理员预览及撤权。20 项自动化及 Harness 7 组通过，未生成素材。

青竹狸的历史游戏 ID 为 `jade-tanuki-r1-studio`。本机源文件与 265 批次九项一致，九项在线派生文件也已逐一比对。不得重复开放第二个领养入口。保留原稿、待查真实投稿 ID。Class 进度仍以 21968bf 的原任务为准。MySQL 统一已完成，IMG 生产由 196 CLI 单独执行，本机不触发同步。

已接收素材机进度 `8e09f6b`。学院端不重复上传。运维分支已从 1482369 前进到 [2f3064d，等待 196 回复](https://github.com/chatgptos/server-cluster-operations/pull/1)。未切生产，旧记录中的版本仅表示当时的现场。两机仍共用 rc.2。

### 2026-12-21 · 素材电脑已连接作者，首只建稿 HTTP 422

**P3-05、P3-06 拦在首稿创建。新增作品号 0，已确认图片 0/20，真实新稿 0/10，待审 0，新增上架 0。** 本节取代此前待登录的停点。两机继续使用 rc.2，未修改软件、Class 或生产配置。

- 已用官方作者接口核实本人具有创作资格，普通作者现有 20 件作品，12 件已上架、8 份私稿。12 个公开 ID 均与公开目录匹配。复用本地 S1 JSON 和 CSV，100 只与 20 条作者记录无同名。10 只试点的基础十级原图及本地 WebP 质量 90 转码摘要，在 67 张公开封面和 7 张历史草稿封面中未命中。另 1 份旧稿没有映射图。封面比对不能代替平台全图去重。原有作品不变。
- 北京时间 03:11:38 在工作台点击“四叶珐琅旅鼠”上传并保存草稿。03:24:50 对同一断点重试一次。两次均在建稿阶段收到 HTTP 422。CLI 回读仍只有原任务，状态 failed、无作品 ID、无图片回执，重连后作者总数仍为 20。已验证失败提示、重试与原断点保留。成功回读、多图中断续传、CLI 实传和批量上传未验。后两批未启动，七只预检仍为 ready。没有送审、发布或生成调用。
- 官方接口显示存储已用约 10.35/128 MiB。对照本机 Class 13cda32 的 app/CommunityMaterials.php 第 102–103 行，普通作者总上限 20 件，包含草稿，满额创建返回 422。该规则与现场一致。rc.2 只提供通用 422 提示，尚无生产错误正文或相同部署版本的证明。
- 请 Class 负责人核实线上作品数限制，保留现有 20 件时完成十只试点需至少 30 件总额度。确认有可用名额后，在同一账号和工作区从首只原任务继续。不要再建一批、覆盖旧稿、改用管理员代投或自动重试。首只核对作品号、20 图及版本后，再按预定 2、7 推进。
- [IMG 运维候选 2f3064d](https://github.com/chatgptos/server-cluster-operations/blob/2f3064d7ce21b8dce0c2506a6da17c44ed04d41a/operations/P3-S1-CLASS-IMG.md) 仍为 HOLD，未取得 196 和节点放行，不触发旧同步。保留学院侧验证结论与 S1 IN_PROGRESS。


### 2026-12-21 · 历史记录 · 素材电脑登录前预检

P3-02、P3-05、P3-06 继续，关联 P2-03、P6-01/02/03。负责人已确认本地扫描通过，授权通过业务接口排重和按 1 → 2 → 7 进行真实试点。仅本地扫描已验收。复用分支 78ef50a / 发行包 c561edb / rc.2 源码 5efd5cfe79d1f1f13acac82c538feb8127446299，未改代码。

- 复用 S1-Class-1797784813921.json 和同批 CSV。九批 100 套、2,000 张图通过，无整套重复。未重扫全部素材。公开查询独立保存，原始离线 JSON 保持原值。
- 12 月 21 日北京时间 01:01，Class 公开目录 6 页、67 个不同 ID，全部 live 且 published。本机 100 套规范化同名命中 0，两工作区按整套摘要核对本地回执命中 0。67 张公开十级基础图的 SHA-256 均与目录缩略图摘要一致。选取原清单序号 1–10，以基础十级原文件和本机 WebP 质量 90 转码作对照，未命中这 67 个摘要。仅作候选依据，其他 90 套未逐图比较。原图与平台转码可能不同，作者私有投稿未读回前不判定为无草稿。
- 原 13121 为 0.2.0，连接时提示未打开登录窗口，无任务，保留原进程。rc.2 用独立工作区在本机 13122 启动，版本、提交和批次功能已回读。文件选择框未能在当前桌面操作，改用发行版支持的本地来源配置，只引用第 01、02 批。不要将本机路径、图片、署名、账号或工作区提交到仓库。
- 首只在发布中心实际显示 20/20，20 张均加载为 512 × 512，放大预览正常。前三只 CLI 校验均通过，第三批 7 只由工作台预检通过，CLI 回读 ready、已检 7、已保存 0。十套摘要与原 S1 报告一致。预检记录不是上传回执，真实上传进度、失败重试、续传待验。
- 运维分支 codex/p3-s1-img-handoff 在素材机核对时为 [1482369](https://github.com/chatgptos/server-cluster-operations/blob/14823698ec07f4c495de6ba4a2a850d0ce107c96/verification/P3-S1-CHANGELOG.md)。只见隔离演练，未见生产部署、47 版本和回退、监测阈值放行证据。未操作服务器或触发 IMG，依照学院交接 b780ef2，196 升级期间维持生产切换冻结。仅在 Class 正常提供作者写入服务时验收私稿。

| 批次 | 作品 | 当前状态 |
| --- | --- | --- |
| 1 | 四叶珐琅旅鼠 | 首稿预览通过，待作者连接 |
| 2 | 银喉小长尾山雀、南瓜星冠三角龙 | CLI 预检通过，待首稿回读 |
| 7 | 白芒灯笼兽、灯笺小纸蛾、芒果糖墨鱼、桃心小儒艮、青梅水蜥、藏红花小袋鼬、薄荷珐琅土豚 | 批次预检 7/7，未上传 |

**本轮新增草稿 0、待审核 0、正式上架 0。** 无新作品号、图片链接或审核号。下一步在 rc.2 独立 Edge 窗口完成本人登录，连接后先核对作者作品和投稿记录。若无重复，先由工作台存第一只，核对作品号、20 个槽位和版本。按现有授权使用 CLI 和同一账号批次，复用本机已预检批次。正式送审须保留作者授权及管理员审核，按运维条件逐批放行。S1 保持 IN_PROGRESS。

### S1 接续 · 学院验证通过至隔离审核，生产仍冻结

**继续阶段时先看[运维草稿 #1](https://github.com/chatgptos/server-cluster-operations/pull/1) 的回填，尚未收到 196 放行。** P3-06 已从 1482369 推进到候选 [2f3064d](https://github.com/chatgptos/server-cluster-operations/commit/2f3064d7ce21b8dce0c2506a6da17c44ed04d41a)。候选与生产分开，勿在数据库升级时切换。缺图不再触发额外清单拉取，原 20 秒轮询保留。140 外层对条件请求仍可能回传完整清单，待核。单节点验证、旧入口回退及停机保护条件见[运维门槛](docs/p3/OPS_GATE.md)。本轮未接触生产同步程序、数据库或服务配置。

制造机 b780ef2 增加本机学院回归入口，未改发行源码。两台继续使用原包，无需重装。rc.2 ZIP 的 SHA-256 为 `a9fb64831b654018ca2d99fb275dc1923d601661457eb6b3cc84184a7f0750e3`。另一台只需从同一分支核对版本和自己的回执，不要同步个人素材、配置或凭据。

- 统一分支 `codex/huansip-p3-workbench`。发行 c561edb，软件 5efd5cfe79d1。素材电脑已反馈 100 只、2,000 图预检全部通过，Class 仅由该机上传和收集回执。学院机不再筛选、搬运或建稿。
- P3-02 / P3-05。学院青竹狸在原制作台按人工入口逐件导入。五图先行本地 R1，补齐喂养、抚摸、洗澡、进化后导出九项 R2，四段在 Edge 实播到尾。原素材、R1 均未变。仅用于复核的本地导出不要作为新宠重复提交。
- [学院复验入口](tests/academy-release-local.cjs) 需要 Node、Edge、已装依赖的发行目录和带原始审阅记录的本机项目。可设置 `S1_RELEASE_DIR` 指向解压后的发行根目录，按原版配置 `PET_STUDIO_PYTHON`，从 Git 工作树执行 `node tests/academy-release-local.cjs "<已审项目目录>" "<全新输出目录>"`。隔离端口，不连接日常 13121，不申请新生成。
- P3-05。rc.2 的 `scripts/academy-agent.cjs` 对学院隔离服务已验证本人验密授权、投稿、续传、回读与撤权。图片先行只适用于本地库，远程投稿须九项已审齐全且作者同意协议。作者授权不提供上架权，后台批准后依然等待独立发布。
- 真实投稿暂停。公开 GET `/api/pet-production/capabilities` 在学院原域返回 301，跳转目标同路径返回 405。未发凭证。下一步由学院入口负责人确认可信源站、部署版本和直返 200 的 JSON 能力，再由作者授权实测。禁止拿重定向目标当投稿地址。IMG 须等 196 运维解除 MySQL 升级冻结并单独放行。见[当前台账](docs/p3/STAGE_STATUS.md)。

### 历史 · 素材电脑筛选准备（已由上述反馈更新）

接续基线 4e30773，沿用 [0.5.0-rc.2 发行包](https://raw.githubusercontent.com/chatgptos/huansip/c561edbf7cd9a8bbb64777d98e8868561561dbe9/releases/s1/huansip-0.5.0-rc.2-5efd5cfe79d1.zip)。学院电脑没有指向素材电脑的远程工作区或映射盘。异机 100 只尚未扫描，第一批未选定，新增上架 0/10。不要重复扫描学院电脑的十套旧作。

1. 在素材电脑将 ZIP 解压到新的可写目录，已有相同包直接使用。核对 [SHA256SUMS](releases/s1/SHA256SUMS) 和 release.json 中的源码提交 5efd5cfe79d1f1f13acac82c538feb8127446299。筛选需要 Node.js 22+、Python 3.10+、Pillow、Tk 与 Class 公开目录网络访问，无需登录、启动服务或配置模型。
2. 如有本机旧回执，按 [工作区说明](README.md#更新与回退) 指向该机含 studio.json 的原工作区，避免把“未读取旧任务”误判为未投稿。双击 **S1-Class.cmd**，选择直接包含每只宠物子目录或 ZIP 的父目录。不要选整盘、图片子目录或另一台机器的路径。双套装按 base 与 academy 各 1–10 级，每级对应一张静态 PNG 或 WebP，每张不超过 512 KiB，宽高分别在 128–1024 px，四角透明，画面非空且不重复。如两种格式并存，先记异常，本轮不改原文件。
3. 在程序目录取新生成的 **S1-Class-时间.json**。核对 uploads 为 0、publicTotal 为数字，按实际子目录与 ZIP 数核对覆盖范围，sources 含重复来源，distinct 仅计通过校验的不同套装。未识别的目录可能不在结果中。若有漏项或 invalid，请一并注明缺失的作品名或序号。公开目录不可用时不选宠。只回传结果文件及必要的异常说明，不传工作区、账号、原图或整库。
4. 收到 JSON 后按内容摘要、历史回执与公开 ID 核实已发布、未发布候选、疑似重复及素材不完整，导出 CSV。candidate 只表示暂未命中，review-name 只表示待排查，saved 须区分私稿和已公开。先核对 proposed 第一组的一只，确认前不上传、不送审、不切 IMG。分批顺序仍为 1 → 2 → 7。

### 2026-12-20 · S1 现场停点

发行提交 [c561edb](https://raw.githubusercontent.com/chatgptos/huansip/c561edbf7cd9a8bbb64777d98e8868561561dbe9/releases/s1/huansip-0.5.0-rc.2-5efd5cfe79d1.zip) 已推送并以完整提交重新下载，3,478,631 B 逐字节一致。本机交付目录为下载目录下的 huansip-S1-5efd5cfe79d1。S1-现场验收-20261220.zip 内含十只旧作号与图片链接、独立新稿表和节点核对记录。另一台先选原图目录做排重，别搬运素材。无需重查登录、Git 历史或重做既有上传程序。

两台电脑统一候选为 [0.5.0-rc.2 ZIP](releases/s1/huansip-0.5.0-rc.2-5efd5cfe79d1.zip)，源码 `5efd5cfe79d1f1f13acac82c538feb8127446299`，ZIP SHA-256 `a9fb64831b654018ca2d99fb275dc1923d601661457eb6b3cc84184a7f0750e3`。本机解压核 173 项摘要，独立 Edge 1366/390 原工作台与 CLI 中断、Harness、批次通过，接口写入只在隔离环境模拟。解压版选宠命令实取公开 67 项，目录与 ZIP 20 项合并为十套，同名 10，原任务与待传新图均 0。另一台启动和真实上传待验。[安装与回退](releases/s1/README.md) · [集群现场记录](https://github.com/chatgptos/server-cluster-operations/blob/14823698ec07f4c495de6ba4a2a850d0ce107c96/verification/P3-S1-CHANGELOG.md)。

**新建草稿 0/10，新增上架 0/10**。原 13121 单稿会话在检查时 Class 返回 200、有创作权限，本机无作者任务。不要终止原进程或用其他账号替它投稿。未取得学院当前有效投稿授权证据。现有十个目录与十个 ZIP 共十套、200 张不同原图。十套皆命中公开历史作品，首尾槽位逐只核对后暂停重复投稿。原学院五形态或十图来源不足二十独立图，不拼套。不要计入本轮。十套记录保存在本机私有验收清单中。

在有未上架素材的电脑解压同一候选包，先双击 **S1-Class.cmd**，选当地作品库。只在本机处理，不复制原图。已有本人作品先在工作台刷新原任务，核对结果文件中 receipts 的作品号、时间及审核状态。没有新任务时选第一批候选，以原工作台人工存首稿，核实 20 图与作品号。再验证 CLI 和第二只补齐前三只，余七只逐个恢复。三期正式放行须各自有审核、节点与普通账号试用证据。导出的旧回执和同名提示均不能当本轮新稿。

0.5.0-rc.2 新增只读核对命令，未改上传权限或 UI。Harness 与 17 项自动测试通过。现场目录和 ZIP 经新命令校验，10 套均提示同名待核，0 次写站。运维最新提交 [f50e975](https://github.com/chatgptos/server-cluster-operations/blob/f50e97522af24ae3c54c6c552e1f72b09eec7c13/operations/P3-S1-CLASS-IMG.md)，三节点存量抽验 60/60，增量保护仅本地演练，47 SSH 和生产放行仍待核。保留 rc.1 的安装、回退与旧会话。S1 未验收，不进入 S2。

### 之前的 rc.1 基线

Git 交付 `79c0e6d146038c7b7ccc4952555616c2cec6370a` 的远端 ZIP 已重下载并核对。运维交接为 server-cluster-operations 的 codex/p3-s1-img-handoff，提交 a0e84429dcfc91bd04d443f7d9c1b023451d4a59，见 operations/P3-S1-CLASS-IMG.md 及 verification/P3-S1-CHANGELOG.md。归档中的固定 777 项守卫不适合直接执行本次试点。不要把内存模拟结果登记为生产验收。

两端统一使用 [0.5.0-rc.1 Windows 包](releases/s1/huansip-0.5.0-rc.1-a16343d244f2.zip) 和 [SHA256SUMS](releases/s1/SHA256SUMS)。源码 `a16343d244f2d6d97c2a21bb7696d00b4e7847c9`。ZIP SHA256 为 `3631c7a8f603f81676926758d2c7a5d78b24d87c1f4bf2845890b0e826759df9`。交付提交附 ZIP 和文档，包内指向源码提交。解压到新目录，参照 [更新与回退](README.md#更新与回退) 指向本机已有作品目录，再双击启动生产台.cmd。不要将一台机器的配置、登录或素材搬到另一台。

本机已校验两种归档和解压版 171 份文件摘要。Edge 1366/390 实测样例人工保存、CLI 中断续传、Harness、预检和批次、ZIP 切换及旧服务提示。登录连接 200，有创作权限。保留旧 13121 的本人会话。第一项待办是核对首份真实人工草稿的作品号、20 张映射及版本。另一台验证 ZIP 哈希与启动后就地预检 100 只。真实 CLI 投稿亦待回读。

上线前须按 [S1.b](docs/p3/OPS_GATE.md) 和 [台账](docs/p3/STAGE_STATUS.md) 放行。现无正式发布或普通用户回执。授权和材料不齐时保留断点。只继续 S1。

## S1 · P3-05、P3-06 切换来源
在 1dbb2b5 发行验证中发现同名 ZIP 与目录难以区分。现已显示来源类型，切换投稿包后优先选中新来源，无法识别时清空预览，同一项目与路径重叠只列一次。一次多选最多 100 个来源共用一个目录探测进程。已通过隔离 Edge 选择切换、20 图散图导入、ZIP 与异常输入以及 12 个自动测试。

## S1 · P3-06 统一发行候选
启动器已推送 aa097ee195fef3921ac116fa987d08847e241618。用 Python 3.10+ 运行 `python scripts/build-release.py --out .private/新的输出目录`。从 Git 提交和 npm 缓存中的锁定依赖离线生成 ZIP、tar.gz 和 SHA256SUMS。也可传 --playwright-tgz 指定相同依赖包。禁止覆盖旧目录。解压后设置 S1_RELEASE_DIR 为含 release.json 的目录，运行 `node tests/s1-browser.cjs 本机示例目录 私有截图目录` 在独立工作区验证 UI、CLI、Harness 和老服务模式。当前 13121 若正在上传请保留原服务，完成后再换版。

## S1 · P3-02 双击启动
承接批次提交 a466c10898ea7c236e0d1980fe95142e4a2e2fa6。双击启动生产台.cmd，仍用 13121。相同构建与工作区才复用；旧进程保留并提示。发行包与历史工作区分开，workbench.local.json 可指向旧 .pet-production，CLI、Harness 和 UI 指向同一工作区。见 [指引](README.md) 与 [两条简短 Prompt](references/class-drafts.md)。运维文档分支 codex/p3-s1-img-handoff 的 a56da707921da2fd61803e670be44556a91d7dd6 已推送，未变更服务。

## S1 · P3-05 / P3-06 批次检查点
继续入口 [STAGE_STATUS](docs/p3/STAGE_STATUS.md)。离线 Edge 四组样例 80 图通过，截图留在本机 .private/s1-check。真实 13121 会话保留，已启动进程仍为单稿版。新版本须在没有进行中上传后重启。 同一发布中心选择目录或多个 ZIP，勾选最多 100 个，先本机预检。批次按人、素材、文案和摘要授权，单路、逐张断点、重启重新授权。人工与 CLI 仅开草稿。账号核验通过，未确认真实作品。禁止据离线结果放行站点或改动 IMG。

## P3-02 · 学院图片版与完整版本

沿用学院既有 image-first 协议。五形态齐备且已审可以本机入库，缺少的动作逐项记入 videoPending。补齐并审核后发布新版本，保留旧版摘要。Class 仍要求 20 张；academy-agent 仍按完整九件套远程投稿。仅移植本机制作与导出能力，不将学院后台部署权限装入个人发行包。

## P3-05 · 人工选图与同一套草稿上传

发布中心可分别选择 1–10 级基础图和学院装，先校验并保留独立本地副本，再点击上传。原 ZIP（含一层作品目录）、目录和本地作品仍按原处读取。CLI、Skill、Harness 共用实际上传及回读，原图和登录凭据不入 Git。运行 node tests/class-images.cjs <一只宠物的ZIP> 验证本地 20 张原图与摘要、重启和重复导入。真实草稿须以 Class 项目 ID、draft、20 图映射为准。

## P3-05 · Class 本人连接

接管基线 8cc5e362，统一开发分支 codex/huansip-p3-workbench。发布中心打开 Class 官网，在该窗口登录并保持开启，等待自动确认或点连接账号。会话内同源请求，分开提示账号与创作中心的 401，失效清除授权，按原任务重连。保留服务端权限检查。离线会话与草稿测试已覆盖。真实账号与单宠回读待验，未代签、送审或上架。

## 2026-12-20 · 最新交接，后文为阶段历史

- 仓库 https://github.com/chatgptos/huansip.git ，分支 codex/class-publish-01。最新功能提交 ed7ae95cf7eb825cae560b2239c1283043692d1b。交接提交以 git rev-parse HEAD 及 bundle 的同名分支为准。保留 main、原制造机与 Class 仓库，后续制造机开发由幻兽学院 Codex 接管。
- 真实站点尚未通过验收。本机发布中心在 13121 正常响应。作者连接最近一次返回 HTTP 401，真实工作区 class-status 返回空数组。琴弦鹿、低音鲸、鼓槌猴均无本次可验证作品号、草稿、提交号或上架回执。请勿把下面的隔离结果写成线上成功。
- 本次仅做实际使用检查和交接。以原 tests/class-browser.cjs 运行实际本地素材，测试进程对 Class 的响应做隔离替换。UI 读琴弦鹿，CLI 读低音鲸并在第 7 张失败后继续，Harness bridge 读鼓槌猴。三只共 60 图通过，学院九工位正常。额外对 Node 测试进程及直接 CLI 启用非回环网络拒绝，记录到 class-start、class-retry、class-status 和本机 /api/classroom 路径，未触发外网拦截。无需模型或生成密钥。没有用真实账号提交测试数据。
- 关联生态总纲 P3-02 制造机与工具适配、P3-05 人工与 AI 草稿投稿、P3-06 人工审核、批量与发行。仅为专项接续，不改变总纲阶段或负责人验收状态。保留旧收据，避免重复建稿。

### 本机启动和导入

1. 在 D:/code/huansip-class-publish-01 执行 node scripts/studio.cjs class-status 查询已有服务和任务。已有服务可直接访问 [发布中心](http://127.0.0.1:13121/#view=drafts)。首次安装或换机用 Node 22+、Python 3 + Pillow + Tk、Edge，执行 npm ci 和 npm run doctor，学院视频需 ffmpeg 与 ffprobe。启动命令为 npm run start:class。不要在同一工作区同时启动多个服务。当前保留了此前的登录窗口，下一次正常启动会加载最新提交。
2. 在发布中心选 Class，点“选 ZIP”，选择下载目录中的 11-回声礼堂-投稿包-101至110.zip，选 101-琴弦鹿后点“校验并预览”。也可用“选目录”选含 base、academy 的单宠文件夹或多个宠物的父目录。每个分组放 1 到 10 级的静态透明 PNG/WebP，详见 [草稿指南](references/class-drafts.md)。
3. 本机 100 只主批次在用户 Downloads 目录下，文件名为“新风格宠物 第01批.zip”至“新风格宠物 第09批.zip”（宠物与第之间有空格）。9 包目录含 100 个不同内层 ZIP 名；不带空格的另一组另有 8 包、88 个内层 ZIP 名。数量为目录条目，跨组未去重。按包切换可逐只导入，不用解压。保留原文件和路径，不复制原图到新仓。
4. 若要同时列出多个批次，可将这 9 个 ZIP 的本机绝对路径作为新字符串逐项追加到仓库根 class-sources.local.json 数组，保留原条目。路径用正斜杠，文件保存为 UTF-8。点“刷新目录”，用 node scripts/studio.cjs class-list 可查看条目。列表读取包名，不会自动上传或完成 100 只预检。本次未开放批量提交。
5. 在制造机打开的 Edge 登录创作主账号，保持窗口开启，回工作台“连接账号”。首只手工点“上传并保存草稿”，回读真实作品 ID、draft、20 张映射。确认单稿后再给后两只单独授权，按 [CLI 操作步骤](references/class-drafts.md) 使用同一服务。Class 站内作者需本人确认许可及成年后送审，管理员操作由负责人确认。正式上架核对原作品号、审核版本、live 和用户端可见内容。公开展示与私有草稿分别核验。

### 幻兽学院电脑接收

在空闲父目录用下列任一来源单独检出，不覆盖原本地库。离线方式将第一条命令的仓库地址换成本机 CLASS-PUBLISH-01.bundle 绝对路径即可。用 git rev-parse HEAD 核对随包交接的 SHA。包内仅 Git 跟踪内容，不包含本机的 class-sources.local.json、.pet-production、登录或素材。离线启动仍需本机具备运行依赖和 npm 缓存，或者能安装依赖。

~~~powershell
git clone --single-branch -b codex/class-publish-01 https://github.com/chatgptos/huansip.git huansip-class-publish-01
Set-Location huansip-class-publish-01
git rev-parse HEAD
npm ci
npm run doctor
npm run start:class
~~~

以下均为历史交接，旧版的“未推送”和临时授权范围以最新交接记录为准。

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

## 5 · 本机验证完成，真实验收待本人操作

2026-12-20。使用 [发布中心](http://127.0.0.1:13121/#view=drafts)，重启命令为 npm run start:class。目录、ZIP 选择器将最近一次来源保存在工作区。此机根目录 class-sources.local.json 指向 Downloads 下的 11-回声礼堂-投稿包-101至110.zip、原制造机项目和 Class examples，只存路径，不入 Git。工作台列出 60 个来源条目，存在同宠不同来源，不能作为待传数量。

|现有样本|校验张数|源文件字节数|按两组 1–10 级源摘要生成的清单 SHA-256|
|---|---|---|---|
|琴弦鹿|20|608594|59d83234cf85d3fee354ae3e5aa0a2022403de1910d1a889c2a2c55c1606295b|
|低音鲸|20|371836|97196e8c55fe92dd8184226dda82b9ba037314bcd7a77c95fc0faa3e3e81db41|
|鼓槌猴|20|639844|1f8087065891fe91388b0fe637333a9d8082994c901548e01195cf9e16a3879a|

- 三只均为 512×512。npm test 原 7 项和服务 6 项通过。npm run test:class-browser 在临时工作区执行，必须先配置上述真实 ZIP。python tests/class-pack-check.py ../banjichongwuyuan-release/public/local/developer-hub/examples/peach_panda 通过两类有效输入与六种错误输入。测试数据未写入正式工作区。Edge 1366、390 宽检查通过。
- 真实工作区 class-status 为 []。尚无真实草稿 ID、已映射图或审核状态。Class 首页 HTTP 200 仅证明入口可访问。请本人在工作台打开独立登录窗口，连接本人主账号，核对琴弦鹿后点“上传并保存草稿”。已有任务先查状态和原稿，禁止为超时重建。
- 保存成功后只为低音鲸开启单稿授权，使用 [CLI 指南](references/class-drafts.md) 创建、查询和回读。第三只可用鼓槌猴。每只以真实作品 ID、draft 状态与 20 张映射一致为准。没有实现批量入口，达到 3–5 只并核实账号限额前不放量。不修改后端、提额或调用发布接口。
- 学院交付 H-AUDIT-02-CLASSROOM-PACKS-EVIDENCE.zip 内公开 main 的 commit 和 tree 分别为 8da8e719ce283f86cb54b735dca149e99b361dc7 和 2a658e34be8af3cf51a279c1c6bf4f6ada6f358f，均与 ad54344 的直接父提交相符。未引入其他内部候选产品线。上游复查超时，未推送。

## 2026-12-20 · P3-02 / P3-05 / P3-06 · 人工首稿回执

- 续接顺序为琴弦鹿本人上传、作品号和 20 槽回读，作者送审，负责人确认管理员审核，用户端核验，另两只单稿测试，短指令与学院回归。全部通过后才进入 100 只预检和批次恢复，正式批量提交另待本人确认。未变更生态基线或验收状态。
- 复现并修复上传阻断。旧版刷新至 pending 或 published 后会丢失原人工草稿通过条件，导致后续 CLI 无法授权。现将已核对的草稿 ID、revision、时间独立于最新审核状态保留，兼容旧版保存且仍有 draft 回执的任务。最新回读还区分 submissionId、versionId、live。作者隔离、单稿许可、20 槽和原稿核验继续有效。
- node --test tests/class-drafts.test.cjs 先复现失败，再通过 7 项，包括旧草稿 → 待审 → 已发布 → 重启后单稿授权。此项为隔离测试。真实窗口首次连接 HTTP 401，class-status 暂无任务。未重启占用 13121 的登录窗口。新版服务在下次启动时加载。若旧进程已存草稿，在站内送审前保留最初的 draft 回执，先用新版回读再更新历史。
