# S3 · P3-02、03、04 · 本机皮肤 v1

**S5 · P3-07 · academy-delivery-v1**　连接前核对 academyMerit 的协议 1、1 分、5 图及 4 视频。hsreadlogin 仅在本人列表显式管理贡献时领取短期操作凭据。hsprojects 刷新后旧凭据失效。hsmerit 仅接受本次会话同作品的登记或申诉，需再次确认，5 分钟内单次有效。服务端复核版本、九件、权属、安装清单与去重。仅显示可校验的流水，回执未知时刷新核对，禁止盲重发。无助手写入口。

**S5 · P3-05/07 · academyActivity v1**　生产台同源 POST `/api/agents/v1/activity`，需要本地防伪凭据。只接受作者的已核对版本 projectId、revision、publication、一次性五分钟 ticket、intent（submit 或 withdraw）和 confirm=true。工作位、Harness、CLI 无此权限。目标作品、参与环节与账号从服务端核对结果提取，拒绝超期版本和暂停后的新提交。结果含动态编号及状态，错误用 AGENT_ 加 HTTP 状态。结果未知时先重新读取，禁止自动重试。

学院沿用本人主账号连接，关闭核对窗口时断开。原作列表可选 activity.protocol=1。新写入只走创作者接口 activity-submit 或 activity-withdraw，单独处理动态修订、作者声明和审核。公开视图只关联对应作品、环节和时间。资格由站点按安装版本、权属和可见性控制。缺少能力时仍可核对原稿、复制本机动态和分享限时状态。

**S5 · P3-07**　POST /api/agents/v1/contributions 仅同源本人查看，参数 projectId 和 revision。local-delivery-v1 按任务授权、交付人、槽和素材号关联，一项只算一次。版本号引用展示历史，当前采用沿用原版本授权核对。回读不触发素材扫描、计分或外站请求。动态草稿只含名称、本机版本和采用数，复制前复查版本。受限助手不能读取贡献明细。

**S5 · P3-02/05 批次**　同源本人 POST /api/agents/v1/assign-batch，projectId、revision、confirm=true、minutes 和 tasks 数组（2–20 个不同任务，各有 jobId、workerId）。复用原项目锁和单次原子保存。每项单独校验能力、依赖与在途占用，失败不留部分授权。POST /api/agents/v1/revoke-batch 绑定 projectId、batch 和 confirm=true，只释放未交还项。agent-next 或 pet_agent_next 只接受指定项目和批号，按绑定身份在原写锁内优先接续，再按项目顺序领下一项。原 grant 和 agent-upload 交付。无付款和投稿权限。

**S5 · P3-05 学院本人操作**　本机同源 UI 走 POST `/api/academy/v1/{progress,prepare,save,review}`，沿用会话防伪校验。progress 只读本机断点。prepare 核对 projectId、publication、revision 和 digest，绑定本版及协议，签发十分钟单次确认。save 验密、核对同名、目录和原号，复用 owner、DPAPI 和原上传器。review 仅接受已回读原号 workId 并再次校验原稿修订与摘要。两次操作分别要求 accepted 和 confirmed。响应仅提供结果与进度，不返回登录会话或投稿授权。错误码 ACADEMY_ 加 HTTP 状态，附 request_id。Agent 和普通 CLI 不能代按此入口。原 owner 命令保留。

**S5 · /api/agents/v1。** prepare 定位当前本机入库版。result 只读账号下 20 图转码映射或学院 9 项同版摘要。五分钟内 share 引用同源预览及交付授权列表，unshare 可撤回。平台号与审核意见不进入 agent-inbox。暂停、改版、过期会停止分享。无外站写权限。

**S5 汇总授权。** 同源主理人 POST /api/agents/v1/references 只给当前项目列出同站、已关联且当前发布可见的读数。assign 可选 reference 绑定本次读取和指标，服务端重查快照。没有原始文本和用户字段。选中则在授权任务有效期内可由对应身份领取，收回或交回即移除授权所带的摘要，既有数据中心记录按原规则留存。

**S5 · huansip.agent.v1。** 原工作台提供本机 GET /api/agents/v1/guide 和 /progress，主理人同源 CSRF POST /api/agents/v1/{assign,revoke,pause,resume}。客户端 [CLI 和受限工具](../../references/agent-desk.md) 仅操作匹配身份、项目、授权、角色与参考版本的一项原任务。[机器契约](../../references/agent-v1.json)。本机配对文件在作品和安装目录外，停用时递增工作区授权版本。重放同一产物不重复入库。只授一项本地交付，无公开写权限。

**S4 学院查询。** 仅工作台同源使用 POST /api/skins/v1/hsreadpolicy、hsreadlogin、hsprojects、hsclose。先核验学院 academyCreators=1 和登录协议，凭主账号会话 POST /api/pet-production/creator/projects，最多 20 个本人原作和各两套当前装扮。只返回摘要，状态未知时不推定上架。查询与装扮投稿会话不可互用，15 分钟闲置失效，不保存密码或远端令牌。

**S4 · Class 作者心愿。** 原工作台 POST /api/skins/v1/outfitwishes、outfitpick 仅经本人工作台会话读取。前者使用原官方窗口 GET /api/developer/community/wishes 的 author 范围，分页 10 条，筛选 active、reviewing、all。后者凭所属工作区、发布授权版本、心愿及修订、项目和主题回读本人原作，只接续 visible 且 making 的请求。关联期间保存私稿、续传、送审复用旧接口，再查当前页和原作，数据改变时要求刷新。关闭工作区后重选。不开工、不接受协议、不自动送审。

**S4 学院 · P3-01/03/06/07。** HSS_ACADEMY_CREATORS 默认关闭。主账号 POST /api/pet-production/creator/{home,mark,wish,cancel,projects}，管理员另有 queue 和 handle。心愿按 requestId 防重，处理带 revision，确认交付另核对已安装的原作、槽位和 edition。收藏、关注和心愿均不授权发布，不签发 AI 凭据。个人投稿与装扮版本仅按服务端账号索引回读，暂缺发表证据时不显示已上线。详细约束见学院 ops/P3-S4-ACADEMY-HANDOFF.md。

**S4 · 预约 v1。** Class 原 wishes 接口复用 revision，预约同时绑定协议版本、作品版本及主题。授权仅限当前装扮在 Class 的心愿关联。作者、读者和审核者按角色投影，公开统计仅展示通过复核且仍能使用的成果。

**S4 · 互动 v1。** 使用现有主账号会话与社区写开关。区分作品收藏和工作区内同署名关注。读者留言待管理员审核，举报独立处理，屏蔽仅本人可见。预约沿用心愿 revision、原作版本与投稿回执，无新增上传通道。

**S4 名片贡献** · profile.contributions 按同工作区、同署名和已安装版本计算。完成心愿需复核提交回执、装扮版本与每级图片。爱心用已有操作回执同步显示，模糊或过期版本不计。

**S4 · 名片 v1。** 依附当前 Class 工作区与作品署名。原作者才可编辑和提交，审核人显式批准、退回或隐藏，客户端提供 revision。普通用户按已上架作品读取，绝不返回账号、草稿或审核备注。作品动态只用当前已交付内容的可核实发布回执。

**S4 · 支持** · 复用 community-support 的 POST 与 DELETE。状态按平台主账号和作品读取，仅返回本人是否支持及全站记录总数，绝不公开支持人清单。

**S4 · 请求列表** · mine 只读当前登录人的心愿。作者、管理员按只读范围分页，关闭使用逐条版本并核验管理员角色。

**S4 · Class** · 通过原社区身份读取可见的作品和作者，普通用户只能管理自己的请求，作者只能接自己作品的任务。需求记录关联原作品、基础版本、服装主题、投稿回执和审核结果，使用版本号防止过期操作。保留原十图校验和审核。客户端不得自行确认完成。

**Class 展示。** 公开 feed 返回已发布、已启用且十个摘要全部对应当前公开版本的额外 outfit_labels；原作者与管理端独立。沿用原图接口及设置的 pet-skins 列表，source=community 的可选 skin 参数只在当前可见范围精确筛选。不会触发详情、下载或认领。旧版制造机无需重新上传。

**S3 · 穿戴。** 制造机健康与发行清单 skinRestore=1 仅表示本地领养预演能在原装和已选套装之间切换。Class 不写入平台。学院独立候选沿用原学生换装接口，显式槽位 0 配合请求号、当前宠物和零预期费用，保留原购买；未指定槽位不解释为恢复。审核、授权交付和实际开放互相独立。维护方只向未占用的同版本位置准备增量，禁用跨站回执。

**S3 · 学院装扮 v1。** 本机 /api/skins/v1/hs{policy,login,list,progress,draft,submit,close} 限原界面同源及 CSRF。学院 /api/pet-production/capabilities 需 academyOutfits=1；未开通不收密码。沿用学院协议、登录和退出。owner/outfit-list 绑定本人、审核通过原作、五图摘要；owner/outfit-draft 再验密后发限本套的短期上传授权。skin2 / skin3 各五张不同方图，1024–4096 px，PNG / WebP 单图 ≤ 6 MiB。复用 runDraft、uploadSlot 和学院素材队列，图片逐张对账。owner/outfit-submit 独立确认并回读原件。admin/outfit-list 及 admin/outfit-review 单独审核，通过不公开。会话和密码不写文件。skins-v1/academy-receipts 只写本机断点与状态，不共享跨机。禁止将试穿包、同名历史形象视为已授权原作。

## S3 · Class 附加装扮 v1

复用当前 Class 登录窗口和 ClassDrafts.lock、runDraft 及原作素材回执。仅本人已授权主账号且 self 返回 outfit_protocol=1、许可 community-gift-v1 和匹配工作区，才允许操作。原装必须已交付，选定同名原作的真实 ID、原版本和修订，限定五个可追加主题。只认本机原稿，交接包不获得发布权。默认不向平台写数据。

本机 POST /api/skins/v1/ 下 outfitlist 只读，outfitdraft 仅私稿，outfitprogress 只读内存，outfitsubmit 独立成年与许可确认，outfitdiscard 仅本人确认撤回可编辑草稿。需要原同源防护、当前账号、作品、装扮与版次；回读的 seal 绑定授权版本与素材清单，不能替代站点鉴权。账号和原稿变化必须重新核对。原作不匹配或目标站关闭时禁止降级为整宠。客户端只存摘要和进度，不保存凭据。站点 /outfit 固定十图，/assets 每级回读，/submit 和 /review 沿用既有权限。审核中、交付中与目录生效各自显示。目录生效不代表公网分发通过。

reference 和 calibrate 沿用同源 POST /api/skins/v1 与项目、皮肤、修订号。reference 输入 Class schema 1 的本地 catalog，最多 1 MiB 和 200 条，按六个位置逐项核对字节数与摘要，仅返回唯一匹配的 hip 与 rodTips，不访问 URL。calibrate 提交 anchors，坐标为 0–1 有限数。仅完整 Class 钓鱼皮肤可保存。新位置新建版本，位置未变或同请求重试返回已有版本。换图需重新标记。六图 ZIP 可选带七个坐标，绝不携带价格与通过状态。测试对照脚本使用 PHP 8.2。

list 的 spec.fitting 仅提供已领养本宠、原装起点的本机情景，含 profiles、levelMap。学院常规槽位依照当前伙伴每两级一形态，班级开关与按阶段或整套解锁分开。Class 按目标支持、套装启用与已拥有条件判断。数据不能用作授权凭据。本地可选对照命令为 node tests/wardrobe-station.cjs 学院本地源目录 Class本地源目录 PHP程序路径。无网络与数据库依赖。

## 单套交接 · 本机 v1

POST /api/skins/v1/pack 使用 projectId、id、revision 和主动确认 confirmLocal=true。只导出已齐全版本的署名、皮肤元数据、按等级和原装图摘要计算的标识、单套 PNG/WebP 原字节和 SHA-256。原图片可能带有嵌入信息，限本人设备，单独核对授权后才可对外分享。无原宠、视频、工作路径、来源备注、审核、密钥和账户。签名或站点审核不能用 SHA-256 代替。

inspect 使用 projectId 和 archive（base64），检查原装、平台、图片位置、格式、完整性及重复。返回 digest、本机当前 revision、可重复使用的 existing 版号与 preview。receive 使用同一文件、projectId、confirmDigest=digest、revision，重新校验并在已有锁内新增本机试穿版。存在同图时定位旧版。分站保存，不能自动跨平台关联。只接受制造机生成的无压缩 31 MiB 以内 ZIP，skin.json 与 5、6 或 10 份图片。不解压到用户路径。仅验证完整性和适配，不授予权利。

同一套底层命令。WORK 为作品所在目录的上级工作区，含 studio.json。该工作区需已有相同原装，Class 临时预检使用当前工作台界面。

```text
node scripts/studio.cjs skin-pack --workspace WORK --id PET --skin UUID --revision R --confirm-local --out FILE.skin.zip
node scripts/studio.cjs skin-inspect --workspace WORK --id PET --source FILE.skin.zip
node scripts/studio.cjs skin-receive --workspace WORK --id PET --source FILE.skin.zip --digest DIGEST --revision LOCAL_N
```

版本 1 的本机规格注册表在 scripts/lib/skin-specs.cjs。仅接受注册的静态字段。来源用既有维护树的本地快照，统计代表目录记录，不能推断上线或授权。

|配置|核对来源|处理方式|
|---|---|---|
|学院五图 / 四原片|学院 7d94ade 的 domain/cosmetics.cjs、content/pet-production/265、public/pet-reward-catalog.json|按项目等级分界。阶段 egg、baby、juvenile、adult、ultimate。原装、场景、二三套与限定分开。24 项限定主题只核对目录，未复制资源或开放授权。|
|Class 十级装扮|Class c8c961b 的 app/PetSkinLibrary.php、reference/original-skin-library.json|694 份历史条目、7 个造型键。每套十张，PNG/WebP 128–1024 正方形、透明四角、每张不超过 512 KiB。普通投稿只认原二十图契约。|
|Class 旧五图适配|app/HsschoolSkins.php、reference/hsschool-skins.json|257 条五阶段记录。十级映射到第 1、2、2、3、3、4、4、4、5、5 张，仅对照。|
|Class 钓鱼|app/BridgeAssets.php、reference/chinchilla-fishing-catalog.json|type=fishing，六张独立的 idle、windup、cast、wait、bite、reel。工作台接受 128–2048 方图 PNG/WebP、四角近透明、每张 ≤ 2 MiB。只预览动作，实际平台另需 hip 与六个 rodTips、审核许可及资源凭证。|
|学院抽卡|学院 frontend/draw-motion.cjs 的三卡交错与翻面顺序|原生样式展示选中皮肤，没有发奖、付费、概率、库存请求。|

历史来源和本机导入规格分开，尤其是旧的授权范围、实际安装标记及站点开放槽必须另核。

沿用原工作台同源与 CSRF。POST /api/skins/v1/{list,save,wear,reserve,claim,cancel,finish} 只在本机执行，传 projectId。Class 发布中心临时标识为 pack: 加已验证的 20 图清单摘要，重启后需先在原入口重选该份作品。GET /skin-media/摘要.扩展名 仅返回已入档并校验的图片。错误返回 SKIN_状态码、request_id 和原因。409 先读取当前版本，423 等待校验完成。

- list 返回 spec、variants、selected、本地使用记录 uses、requests、可关联的另一站皮肤 linkable。学院五形态沿用原作分级，Class 为十个真实等级。类型按平台配置，未列类型不接受。不同站仅本人指定 linkId 时共用皮肤 ID，素材与版本各自保存。
- save 传 target、type、name、author、category、note、rights=local-preview、revision=0、rows（slot、format、base64）。已有皮肤传 id 和当前 revision，只补选定槽。图片先解码校验、拒绝重复像素，按 SHA-256 复用字节，原版本不可覆盖。缺图可存档，不得设为默认试穿。
- wear 传 id 与 revision 只记录本机默认试穿，id=null 恢复原装。reserve 用 id、revision、detail、due（年月日），claim 用 requestId、worker，cancel / finish 用 requestId。只登记本机协作，不代表平台授权。一次只允许一个未完预约，认领后需补缺并另存新版才能完成。

原 CLI 使用 skin-list、skin-save 等同名动作及 --id。skin-save 的 --input 文件以 files 代替 rows。示例只存一张蛋形态，后续在原档补图。

```json
{"target":"academy","name":"新衣","author":"创作者","category":"日常","type":"skin2","note":"自有原图","rights":"local-preview","revision":0,"files":[{"slot":"egg","file":"1_egg.webp"}]}
```

# S2 · P3-07 数据中心 v1

**单宠与问题。** 原工作台用来源、作品 ID、localId 与当前授权读数做内存关联。只显示当前已核验的 Class 本人作品与学院可见条目，保留同站多个作品的独立条目。POST /api/insights/v1/feedback 接受 platform=academy、run，需当前窗口、未过期管理员读取资格，并在官方窗口重新核验身份后由学院接口判权。返回独立的 at 与最多 20 条结构化摘要，不重读目录、不续期、不写统计。五秒内重复请求返回 429，换号或管理权限失效时移除资格。待跟进仅含最近一次读取内该宠物的 open、reviewing。未读取或无权限时不显示。兼容旧版 collect 的 withFeedback 参数。

**学院账号隔离。** 只在官方窗口用既有登录态核验身份，按站点和账号计算稳定摘要，再由原数据层生成本机文件键。前端不接收标识与摘要。读取中账号改变、会话失效时不写入。管理员反馈被拒绝时不返回其摘要。rc.6 及之前的 visible-catalog 不能判明归属，保留文件，禁止将其历史和手工关联自动归给任何人。新账号首次读取从新基准开始，已知版本按原精确规则自动匹配，其他关联由本人重新确认。

**本机公开记录。** POST /api/insights/v1/history 沿用工作台本机同源和 CSRF。仅接受 platform=classroom、audience=public 和可选 until（已保存的 ISO UTC 终点）。只读对应的公开索引，不触发采集、登录或续期。返回 metrics、readings（at、count、totals）、选中的 at 与 comparisons。不接受工作区、账号或文件路径参数。无历史返回空列表，旧记录缺少完整分项时 totals 为 null，每个缺值指标也保留 null。无效范围返回 400，记录不匹配或不完整的终点返回 409。CSV 由本机从 readings 生成，只含 UTC 时间和各次总数，缺值留空。不返回作品 ID、名称、署名、缩略图或授权数据。

公开署名排行仅在本机使用当前公开榜的展示署名分组。无署名不入组，同一署名可能来自不同用户。总数缺值显示未提供。净变化按所选起点和本次均有值的作品汇总，列出可比份数。沿用原有数据，不新增接口和采集。

**区间对照。** v1 兼容原 `sample` 和 `change`。新增 `comparisons` 按起点倒序，`rows[].trace` 同序给出每份当前作品的起点值及净变化。每个起点都与本次完整结果按 ID 对照，不累加中间变化。跨次未见的作品不推断删除。仍只有汇总的旧记录保留在采集记录，不作为起点。原日末快照不变，`intraday` 仅补记同一个 UTC 日内会被覆盖的分项数值。每个来源保留 90 天内最近 20 次完整读数（含本次），日末历史独立保留。私有读取和公开榜继续隔离，未返回的数值不补零。

仅在原工作台的回环地址，用原 CSRF 和同源验证，POST /api/insights/v1/{open,collect,progress,link,clear,history,feedback}。只接受平台枚举 classroom / academy，无用户指定请求目标。open 打开相应官方登录窗口。collect 由本机用户发起，不轮询平台，progress 查本机状态。响应 version=1、platform、run、at、source、rows，贡献统计和反馈分别保留来源。link 限本次结果中的 workId、run 及已有本机 projectId，null 取消关联。clear 移除本次查看资格，学院关闭独立会话，Class 发布窗口由原发布中心管理。失败返回 PET_DATA_状态码 和 request_id，不回显站点响应或凭据。

**S2 登录读取。** `progress` 在私有视图返回 `connection`（closed、waiting、detected、verified、expired）。`ready` 仅兼容原窗口状态。传入上次的 `run` 时，`current` 表示该次结果是否仍有效。窗口关闭、登录切换、退出或查看期满后，原关联失效。仅把官方主页面登录请求成功用作提示，读取受保护接口成功后才显示已验证。不会把页面响应体、账号、凭据写入窗口状态。打开窗口不算读数。点击「登录并读取」后等待最多两分钟，只查本机进度。收到登录提示后尝试一次，手动读取、停止等待、切换平台或离开页面都取消剩余等待。失败后由用户重试。

|来源|读取口径|限制|
|---|---|---|
|Class GET /api/community-public/projects?page=N|公开作品、10 级缩略图、成长图数、附加套装数、作品爱心和预约|仅用户选择公开榜并点击读取时发起。固定源、无登录凭据、拒绝重定向、逐页限速，50 页封顶。公开预览不合并为上架|
|Class GET /api/developer/community/projects?size=100&page=N|本人作品 id、修订、版本、状态、support_count 爱心、reservation_count 预约|顺序分页，上限 300 份，校验页数、总数、唯一 ID 和前后身份。不可从详情默认值推断爱心|
|Class GET /api/developer/community/self|作者项目数、已发布数、预约、教师与家庭爱心及更多成长或换装意愿|爱心含资源。作者总量不分配给单宠，意愿不是使用次数|
|学院 POST /api/auth/verify|仅在官方窗口使用本次已验证的账号标识分隔本机索引|仅本人发起目录读取或更新管理员反馈时调用。原始返回、账号和凭据不带出窗口，缺少可验证身份则停止。|
|学院 POST /api/pet-library/catalog|协议 3 可见宠物 id、likeCount、版本|目录可见不证明投稿已通过或可领养，缓存值可能有延迟|
|学院 POST /api/pet-library/admin-feedbacks|仅管理员主动读取最近 20 条问题的编号、类别、宠物 ID、时间和处理状态|不取详情、不落盘，无联系人、账号或反馈原文。问题不能当作评论|

公开榜用原 API，传 platform=classroom 和 audience=public，仅支持 collect、progress、clear、history，不开登录窗口，不提供本机关联。60 秒复用同一份完整结果。每页前检查发布队列，遇到忙碌、重复 ID、私有状态、页数或总数变化即停止，失败不覆盖快照。Class 原端 CommunityMaterials::listing 按作品统计 community_support，预约用 reservation_count。只有 visibility=published 且 live=true 标为已上架，表示公开版与当前在用版匹配。revision 可能属于新草稿，不当作公开版本。outfit_count 仅指附加套装，不代表 20 张素材逐一验收。缩略图限 Class 公开同作品路径或指定内容哈希，不能自填外站地址。

作者视图的公开核对只做内存对照，各取一份带读取时间的完整快照。主键为同一 Class 作品 ID。本人 visibility 和公开记录不一致、live 缺失或公开版不在用时提示需核对。两端均为 published 且 live 为真才显示当前版在架。公开版 live 为真且本人当前版 live 为假表示另有公开版。未匹配只表示榜中未见，不能证明已删除。此操作不发起补传，不授予关联、审核或上架权限。核对不延长本人数据的本页显示时间。单宠趋势从读数日期往前取 7、30、90 个 UTC 日，首末有效快照相减。仅按有记录的日期绘图，少于两次有效采样不推算变化。

读取接口保持 v1，扩展 metrics 指标名、sample 当前概览、readings 最近 20 次成功汇总、rows[].change 单宠净变化。用同一来源、同一账号上次完整结果的时间戳和作品 ID 配对，在写入新的每日快照前计算。首次读取的 change 和 sample.from 为 null。新出现与本次未见只表示两次目录的差异，不推断新投稿或删除。每个指标仅比较两次都有有效计数的作品，净值有正负，没可比数据时为 null。重复命中缓存或失败不增加读数。沿用原数据目录，兼容旧版每日记录；汇总不存名字、图片、作者、反馈、撤回作品 ID 或密钥。

指标定义在 insight-sources.cjs 的 indicators，按来源登记字段与标签，统一输出非负整数或 null。上次读取有值而本次缺失时不计入净变化。若新旧资料同 ID，指标按作品累计，不按修订拆分。比较的是两次净差，不能当作新增/取消事件。Class 公开榜的 updatedAt 来自 updated_at 秒值，不把编辑时间当发布日期。公开署名仅在本次显示中精确过滤，未和身份关联，不写入采集记录。

工作区 pet-insights-v1 存放独立 JSON 快照，按平台和账号范围摘要分文件，学院仅保留可见目录。history 按作品号和 UTC 日期取最后一次，每作品最多 90 个采样日，聚合数据没有原始事件号。版本字段存在才记录。手动关联只写 links；学院自动匹配以导出的精确版本 ID 为准。缺失值 null。无线上 DDL，不迁移项目文件，旧客户端忽略此目录。拒绝损坏文件、身份变化、不完整页和并发刷新。读取不改变平台作品、授权或发布进度。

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
