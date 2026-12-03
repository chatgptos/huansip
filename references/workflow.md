# 本地工作台、CLI和交接数据

要求Node22+；实际媒体检查/编码使用PATH的ffprobe/ffmpeg，Windows缺少原生版本时尝试已有WSL Ubuntu-22.04，可用PET_STUDIO_WSL选其他已安装发行版。不自动安装大型模型或数据库；doctor会指出工具是否可用。网页和任务档案不依赖npm安装，也不需要MySQL/Redis；这是可移交的素材制作记录，未改变业务系统的MySQL。

启动：`node scripts/studio.cjs serve --workspace <目录> --port 13120`。端口被占用改为0，不停止其他进程。当前工作区默认在本仓learn-fun-local/.private/pet-production-studio，移到其他机器可明确指定目录。用本技能目录内的启动脚本可打开本地页面。界面仅127.0.0.1，Host/Origin/CSRF检查保护写操作，不能直接当公网多人后台。

`create --input brief.json` 输入：

```json
{"id":"aurora-fox","name":"极光狐","edition":"霜铃","series":"dreamy","identity":"乳白与薄荷色毛发，靛蓝眼罩，桃色叶片耳，金色种子铃与三条卷尾；所有形态保留这组身份特征。","palette":["薄荷白","浅紫","金色"],"quality":{"minImageWidth":1024,"minVideoWidth":720}}
```

`list`、`show --id ID` 读取；AI开始时用`work --worker NAME [--id ID] [--kind image]`自动领取，返回提示词、已审参考原件路径及归属凭据，不用用户逐项点。详[自动工作与直传](workers.md)。`next`/`claim`保留手动兼容。图片次序为成年锚点→蛋/幼年/少年/究极；三种互动依赖成年，进化还依赖究极审核通过。

`record` 登记quoted/running/blocked/failed及真实平台ID。`attach --id ID --file FILE --input attachment.json` 导入；附件字段kind=image/video、slot、jobId可选、source和masterAssetId可选。源文件只读，工作区按SHA独占存档；同SHA同工位重复导入不复制文件。图为真实PNG/WebP，视频为1–30秒真实H.264 MP4，单件≤32MB。视频成品要有自有/许可音轨，保留母片用于对比。

`review --id ID --input review.json`：assetId、state=approved/rejected、note、identityConfirmed、qualityConfirmed。审批通过必须有说明和两项确认；尺寸/画幅/音轨失败不能直接通过。退回后用`retry --id ID --input {jobId}`创建返工任务，旧文件、旧平台ID、费用和回复保留。在途任务须先查原平台ID，不能以“返工”重复确认扣费。

`publish --id ID` 把9工位已审最新版加入本地作品库；5张形态不能同SHA充数。`unpublish`只撤本地展示，保留文件。`export --id ID --out EMPTY_DIR` 导出publication.json与9个真实素材，不覆盖非空目录；文件摘要在发布/导出时复核。每次本地发布记录publication版本，导出产生独立版本ID `family-rN-studio`，旧版保持。

production项目记录字段：id/name/edition/identity/style/palette、质量阈值、10级/5形态映射、revision、jobs、assets、events、publications。job保存提示词、依赖、领取者、真实平台任务及费用；asset保存母片关联、尺寸、格式、SHA、警告、逐条审核。write锁是短时文件锁，不把远程生成操作持锁等待。乐观版本冲突409保留原记录。

HTTP接口与CLI同一逻辑：GET /api/state、/api/next、/api/health，POST /api/projects、/api/projects/{id}/{claim,record,review,retry,publish,unpublish,export}，PUT /api/projects/{id}/upload。浏览器从同源state取得CSRF；AI直接用CLI不必搬Cookie或密钥。媒体由/id/assetId白名单读取并支持Range，不能遍历磁盘任意路径。

新增GET /api/activity及POST /api/workers/{claim-next,heartbeat,finish}，写请求仍有本机Host/Origin/CSRF限制；直传请求带workerId/jobId/lease核归属。工作日志只更新独立workers.json，不推进宠物档案revision。网页每3秒只刷新状态和日志，不重建作品表单；新上传提示刷新作品。workers.json是本地制作进度，不是业务用户数据库；projects/assets和原图不能当缓存清理。

公开发行版不附历史图片、视频或费用回执。测试图样只用于验证任务和导出协议，不作为宠物作品交付。
