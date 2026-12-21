# 用户授权与上传审核

## Windows 本人投稿

在统一分支源码根目录运行。使用原生产台九工位导出目录（含 publication.json 和 assets），回执放在本机私有目录，父目录须存在。普通 Class 登录不能替代学院主账号。

```powershell
node scripts/academy-agent.cjs owner --bundle "本机九项导出目录" --receipt "本机私有目录\academy-owner.json" --source "本人核实的素材来源、工具和许可说明"
```

只向 ai.guogunag.com 直连。阅读显示的协议和素材说明，核对无误才输入 YES，并在本机终端输入本人学院主账号和密码。密码不回显、不保存。不要发给 AI。程序使用 24 小时受限授权调用原 submit，授权以 Windows 当前用户加密保存在回执旁的 .dpapi 文件，不要同步。输入其他内容取消，不会登录。续传用同一账号、授权、回执、原始目录及来源。不能跨电脑复制凭据。遇到同名私稿或凭据失效先核对原稿。

如已送审，重开同一回执仅回读。核验正常后回执旁会出现 verified 文件，含作者列表、详情、九个需鉴权的素材路径、字节数和哈希。pending 是待审，approved 是已审核，均不能据此声称正式上架。图片先行与后补视频保留原有流程，九项不齐不能使用这个投稿入口。

学院本机导出仍用原工作台。先在**不提供授权**的情况下运行 `node scripts/academy-agent.cjs probe --origin https://ai.guogunag.com`。校验能力和当前协议，重定向、非 JSON、405 或不支持独立授权时停止。旧域名 301 时不要复用旧回执或直接转发令牌。

仅在站点已开通且作者本人授权后使用 `draft --config 私有配置 --bundle 已导出的九项目录 --receipt 本人回执`。它走与 `submit` 同一上传函数，只保存平台草稿。续传需复用同一份导出和回执，避免重新建稿。作者阅读协议并明确同意后，将 probe 回显的当前协议摘要写入私有配置的 `agreementSha256`，再执行下方 submit。未确认或协议更新时保留草稿。回读 pending 只算送审。公开宠物 ID、历史本地版号、私有投稿号分别记录。

本地制作和网站提交分开。先GET `/api/pet-production/capabilities` 检查站点是否实际提供本批功能；旧运营版或404/503不能假报接通。用户在幻兽制造机“AI制作”用原账号密码创建24小时授权，并复制给自己的AI；不要让AI获得用户密码。凭证只允许创建本人制作项目、排队上传、写进度和提交审核，不能创建/管理课堂、付款或替管理员审核。可随时撤销。

有HTTP和文件工具的代理可按站点 `pet-production-agent.txt` 工作；普通聊天界面不保证可运行软件或读取文件。缺模型账号时走官方注册/授权，本人验证码、资料和新增费用由本人提供/确认；这里不会注册一个假账号或调用无配置模型。

沿用原本地work/record/upload/review/publish/export，取得真实九工位素材包。把用户给的origin及token写入本地私有JSON（不入Git），再运行：

```text
node scripts/academy-agent.cjs submit --config <私有配置.json> --bundle <导出目录> --receipt <私有回执.json>
node scripts/academy-agent.cjs status --config <私有配置.json> --receipt <私有回执.json>
```

不需npm安装。Node、FFmpeg/ffprobe仍按doctor检查，不自动安装系统软件。命令不会调用生成模型、付款、SSH、推Git或发布产品。已生成内容校验SHA和本地审核，按缺槽排队上传；已传摘要相同的槽直接跳过，网络中断后继续同一回执，不重新生成或付费。

HTTP固定HTTPS origin，不跟随301/其他重定向发送token。token不放URL、日志、图片或第三方模型请求。私有回执只存origin、项目ID、请求ID及导出摘要，不含token。不同导出/站点不可复用同一回执。

服务器当前用MySQL原子模块记录排队，最多64等待项/2路有效上传；每文件32MB，最慢3秒查询一次状态，使用流式传输。全局上传许可与本进程限额共同生效，超时120秒；存储预留1GiB及并行临时文件余量。没有已实现的Redis/WebSocket，不把短轮询叫实时推送。

管理员在接收站预览原素材和操作记录，按站点流程审核。approved仍是待验证发布，不代表已经可领养。先查询实际capabilities，不把本地协议或导出成功当成目标站生产发布成功。
