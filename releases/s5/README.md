# 幻兽生产台 · 0.9.0-rc.1

[下载 Windows 候选包](huansip-0.9.0-rc.1-c770ebf11940.zip) · [SHA-256](SHA256SUMS) · [AI 规则](https://raw.githubusercontent.com/chatgptos/huansip/c770ebf11940f21b6a8e280f8b9debe211a4e811/references/agent-desk.md) · [机器契约](https://raw.githubusercontent.com/chatgptos/huansip/c770ebf11940f21b6a8e280f8b9debe211a4e811/references/agent-v1.json)

程序 `c770ebf11940f21b6a8e280f8b9debe211a4e811`，3,621,029 字节。原 13121 和作品库继续使用。两台电脑分别安装，工作区和配对身份分别保管。

## 安装与回退

1. 沿用 Node.js 22+、Python 3.10+ 和 Pillow，视频沿用 FFmpeg 和 FFprobe，原浏览器功能沿用 Edge。DeepSeek Harness 为可选接入。
2. 核对 ZIP 摘要，解压至新的短目录，例如 `D:\HS\S5`。在「启动生产台.cmd」旁设置 `workbench.local.json`，示例 `{"workspace":"D:/MyWorkshop/.pet-production"}`，替换为本机原有 studio.json 所在目录。保留旧版本。
3. 待原任务结束再退出旧服务，双击「启动生产台.cmd」。不要让多个版本同时写同一目录。在[本机状态](http://127.0.0.1:13121/api/health)核对 0.9.0-rc.1、程序提交和 agentDesk=1。
4. 需要回退时，先收回全部待交回的单项任务，待其他任务保存后退出新版，再启动旧版。保留两边工作记录和未审核文件。暂停不会停止外部制作工具，需由使用者自行停止外部任务。

## 第一次分配

- 在「AI接入」复制图片或视频配对命令，从安装目录的 PowerShell 执行。每个角色使用自己的配置文件，妥善保存在受信电脑。比对命令返回的配对号前八位。
- 选择原作「AI任务」，在已就绪任务上点「分配给 AI」。核对工作位，选择 15 分钟、1 小时或 4 小时。如需分享已关联的已公开作品读数，在数据中心先更新，再明确选取一件作品。默认不附带数据。
- 复制单项指令给本机已配对的助手。通过受限 Harness 或受信 CLI 交回素材。点交回卡片核图或播放视频后人工审核。作品公开沿用原授权、送审和站点发布流程。
- 「收回任务」仅停止这一项。「暂停协作」使整个工作区的单项授权失效，恢复后需收回旧项并另行分配。原有人工操作和可信通用工作位独立运行。

配对工具不会付费调用生成模型。普通远程聊天窗口单靠规则链接无法读取本机作品。授信 CLI 和操作系统文件权限应由主理人掌握。未做真实模型及生产发布验收。
