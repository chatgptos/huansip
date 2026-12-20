# huansip · 幻兽制作台

让 AI 在本地领取制作任务、保存提示词、上传真实图片和视频，让人能查看进度、原图和审核结果。

S1 双平台候选版。Windows 解压到一个新目录，双击 **启动生产台.cmd**。服务只监听 [127.0.0.1:13121](http://127.0.0.1:13121/)。本机需 Node.js 22+、Python 3.10+ 与 Pillow、Tk、Edge。候选包内附锁定版本的 playwright-core。学院视频需要 FFmpeg 和 FFprobe。导入、预检、上传、重试均不调用模型。

## CLASS-PUBLISH-01 · 在当前分支使用发布中心

打开 [发布中心](http://127.0.0.1:13121/#view=drafts)，选择 Class，在弹出的官方窗口登录。可选原目录、多个 ZIP 或直接选图。先校验，再存私有草稿。上传完成应有作品号和 20 张映射回读。真实送审、上线和节点验收分别进行。见 [Class 草稿及 AI 指南](references/class-drafts.md)。

### 更新与回退

1. 等当前上传完成或暂停，保留旧版与目录，备份工作区元数据、class-drafts、class-batches 和本机配置。不要把 100 只素材复制进程序包。退出旧服务后再启动新版。
2. 新安装默认使用当前目录的 .pet-production。要沿用旧目录，在新程序目录创建 workbench.local.json，内容如 `{"workspace":"D:/code/huansip-class-publish-01/.pet-production"}`。改成这台机器上有 studio.json 的原目录。也可设置 PET_STUDIO_HOME。旧目录旁的 class-sources.local.json 仍可用。两台机器各自保存，勿互传。
3. 核对 release.json 的完整提交号和外部 SHA256SUMS。启动后核对左栏提交、原作品、任务和图片。回退时先退出新服务，再启动保留的旧版。不要覆盖工作区、恢复过期回执或二次建稿。Class 登录不持久化。

## 快速运行

准备 Node.js 22 以上；检查图片和视频还需要 FFmpeg/ffprobe。

```sh
git clone --single-branch -b codex/huansip-p3-workbench https://github.com/chatgptos/huansip.git
cd huansip
npm ci --ignore-scripts --include=optional
npm run doctor
npm run start:class
```

源码运行使用 <http://127.0.0.1:13121>。保留兼容入口 npm start（13120），同一工作区只起一个服务。

不使用 npm 也可直接运行：

```sh
node scripts/studio.cjs doctor
node scripts/studio.cjs serve --workspace .pet-production --port 13121
```

端口被占用时改用 `--port 0`，程序会返回实际地址；不要为启动本工具停止其他服务。界面只监听本机，不是可以直接开放公网的多用户服务。

## 从一个角色开始

在页面点击“新建幻兽”，填写名称和不少于15字的独特外貌说明。系统自动准备五种形态和四段动作的提示词及依赖。先完成成年定稿，再使用已审核的成年原图制作其他形态。

| 制作内容 | 工位 |
| --- | --- |
| 五种形态 | 蛋、幼年、少年、成年、终极 |
| 四段动作 | 喂养、抚摸、洗澡、进化 |

将以下说明交给有本地文件和图像工具的 AI：

> 请读取此仓库 SKILL.md，在我指定的制作目录工作。自动领取一个可执行任务，使用真实可用的生成工具，保留原任务和费用回执，上传产物并更新工作日志。缺工具、额度或授权时说明阻碍，不伪造图片或成功状态。新收费任务先给我具体报价；没有我的确认不要扣费。

完整步骤见 [SKILL.md](SKILL.md)、[命令与审核流程](references/workflow.md)、[自动领任务和直传](references/workers.md)。

## AI 会做什么

- `work` 自动领取一项有参考图、满足依赖的任务；保存 workerId、jobId 和 lease。
- `heartbeat` 更新工作状态，`record` 登记真实平台任务ID及费用。
- `upload` 上传真实文件，保留母片、摘要、尺寸、来源和待审状态。
- 中断后继续同一任务和回执，不重新支付成功或仍在生成的任务。
- 人或有明确审核授权的操作者检查身份、清晰度和动作后，再决定通过或返工。

本地 `publish` 只把合格作品加入本机作品库。导出的素材包不等于任何网站已经上线；网站仍需用户授权、管理员审核和单独发布验收。

## DeepSeek Harness 扩展

可选扩展提供6项工具：查看进度、创建项目、查看项目、领取任务、更新日志/回执、上传产物。

扩展适配 `@deepseek-ai/dsh@0.2.2-rc.5`，单独需要 Node.js 24.9 以上。模型密钥使用 Harness 原生设置；不要放进作品、提示词或 Git。配置方法见 [扩展说明](integrations/deepseek-harness/README.md)。

该版本已做本地工具注册、任务恢复、PNG上传和原生密钥输入界面检查；未使用真实收费模型完成整只宠物生产。文字模型本身不能直接产出图片文件，需要宿主提供图像/视频工具。

## 支持不同产品

[分目标素材要求](references/targets.md)说明幻兽学院的5图4视频与班级宠物园的两套十级图片之间的差别。不要复制几张图片凑十级，也不要为不需要视频的产品额外生成视频。

提供幻兽学院限时制作授权后，可使用 `scripts/academy-agent.cjs` 提交自己的完整九素材包；目标站点须实际开放对应接口。班级宠物园已补本机20图工位、样包导入和标准导出，见[本站接入](references/classroom.md)；远程沿用本站既有开发者许可与管理员审核流程，不把本地导出当作已上线。

## 验证与维护

```sh
npm test
```

检查会在临时目录创建独立任务，核对真实任务、原lease续接、日志、媒体拒绝、越界/链接拒绝和取消操作；不调用模型、不访问运营数据库、不发布作品。

使用电脑只更新已核对的发行包。开发者在统一分支维护源码，上传仍在工作时不要删除目录或切换代码。工作区、原图、平台回执和本机配置保留在本机，勿放入发行包。

## 许可与范围

代码采用 [MIT License](LICENSE)。用户生成或导入的图片、音乐、视频适用各自来源的权利和服务条款，不随代码授权。仓库不附客户信息、数据库、平台密钥、历史付费素材或服务器发布器。

本地界面和路径校验不能代替整个智能体框架的操作系统隔离。请只给AI需要的制作目录和权限；平台访问必须使用本人限时授权，隐藏URL或MD5/SHA摘要都不是权限控制。
