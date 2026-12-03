# 账号、模型和任务续跑

图片优先当前AI已有的原生图片生成工具：它使用宿主授权，不额外申请Superdesign账号。用真实alpha、1024以上母图，其他形态/动作传实际成年参考，不只传名字。当前AI没有图片或视频工具时，记录blocked并说明缺什么；不要返回假图、模拟任务ID或“免费接口成功”。

Superdesign官方入口：https://superdesign.dev 。`node scripts/studio.cjs account --provider superdesign --open` 可打开官方注册/登录页，本命令返回awaiting-real-provider-authentication，不会替平台判定成功。使用本技能的AI应先读已安装Superdesign说明，检查CLI真实登录状态；复用有效账号，没有账号再在官方流程注册/授权。可以自动填写用户已提供且授权使用的资料；不得拿客服邮箱猜作注册身份、编造手机号或绕过验证码。需要本人确认时保留当前页面和已有任务，完成后再核实状态，认证失败不循环打开页面。

在CLI环境先按它的当前帮助发现命令，不固定过时参数。可用：`npx --yes @superdesign/cli@latest`、`list-models --type video`、`generate-video --help`、`get-generation --help`。先选符合画幅、原生清晰度和时长的模型；便宜480p不能冒充720p。生成报价免费，但确认会扣积分，必须拿当前精确报价与本次用户确认匹配后再confirm-generation。

若确认超时，先get-generation同ID或重放同一确认，不重新报价。一个成功任务只下载并导入一次；同摘要重导入会复用现有素材。额度不足或明确每日上限，保存任务ID、已扣/未扣、错误码，继续提示词/审核/界面工作，不能偷偷换收费账号或升套餐。

下载真实结果时保留工具返回的母片；对照服务域名、任务ID及长度上限，不能把登录页HTML当MP4。平台密钥留在受保护环境/平台CLI，不写project.json、提示词、源码、技能包或发布包。记录里仅放提供方、真实任务ID、报价/实际扣费和状态。

示例进度文件（字段值以本次真实返回替换，不可直接当一次成功生成）：

```json
{"jobId":"本地任务UUID","state":"running","provider":"superdesign","generationId":"平台真实ID","note":"已确认本次报价，等待平台结果","credits":12,"charged":true}
```

原始提示词和新质量模板要区分：导入样例的图片提示词来自历史记录；视频提示词为避免黑底/低清重新组织的生产建议，不伪称当初平台实际使用了新模板。返工是新尝试，先沿用参考图并说明新的费用，不能复用历史扣费确认。
