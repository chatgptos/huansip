# Class 私有草稿

无作品号的任务（例如 Class HTTP 422）先在发布中心连接原作者，点「核对额度与原稿」。CLI 与 Harness 仍用 class-refresh 和原任务号。核对只读本人列表和原稿详情，不上传本地图片。核到原号时只能沿用该号。历史额度、同名作品和先前点击都不能作为新的授权。额度缺失、原稿变动或列表不全请保留断点。只有本人决定保存后才继续执行。

## 人工上传

1. 准备 Node 22+、Python 3.10+、Pillow、Edge。选目录和 ZIP 需要 Tk。发行包解压后双击启动生产台.cmd。源码开发者先运行 `npm ci`，再执行 `npm run start:class`。工作台仅监听 127.0.0.1。
2. 在“发布中心”选择 Class。用“选目录”选择单只宠物或包含多个宠物的一级目录，也可以用“选 ZIP”选择单包或包含独立投稿 ZIP 的批次。选择批次只列出条目。每次只校验或上传当前选中项。
3. 点“校验并预览”，核对两排各十级图、署名、简介与来源。点击单图看大图。素材须为静态透明 PNG/WebP，每边 128–1024 像素，每图最多 512 KiB，二十张不能重复。站点仍会检查安全、格式、配额与转码结果。
4. 点“打开 Class 登录”，在独立 Edge 窗口完成本人登录和网站要求的验证。保留窗口，回工作台点“连接账号”。确认账号有创作权限。工作台不接收密码。关闭窗口或结束进程会结束本次连接。
5. 点“上传并保存草稿”。观察每张确认数，再点“回读状态”。首次验收须核对 Class 作品 ID、草稿、20 张映射一致与回读时间。不会确认许可、送审、上架或登录学院。已上架旧例不作为本次验收样本。

## 目录格式

基础图为 base/1.webp 到 base/10.webp，学院装为 academy/1.webp 到 academy/10.webp，也可使用小写 png。可附 Class v1 的 project.json。无配置时需在界面填写文案。支持原制造台已审核入库的 classroom 项目。选目录模式只保存最近一次选择的路径。换回原路径可续传。需要固定多处来源时，在仓库根目录创建 class-sources.local.json，内容是本机目录或 ZIP 绝对路径的 JSON 数组。该文件和 .pet-production 均已忽略，请勿提交工作数据。

## CLI 与 Harness

须先用同一账号人工完成第一只的真实草稿。在发布中心选第二只，校验、确认文案并点“允许 CLI 上传此稿”。授权仅用于该份素材和当时的文案，限 1 小时。关掉登录窗口后请重新登录并授权。没有批量命令。

```powershell
$items = (node scripts/studio.cjs class-list | ConvertFrom-Json).items
$items | Select-Object id,label,group
$pet = $items | Where-Object label -eq '102-低音鲸' | Select-Object -First 1
$check = node scripts/studio.cjs class-validate --id $pet.id | ConvertFrom-Json
$check.fields
$check.rows | Select-Object slot,width,height,bytes
```

确认本机条目和界面授权一致后仅创建一份草稿。

```powershell
$job = node scripts/studio.cjs class-start --id $pet.id --digest $check.digest | ConvertFrom-Json
node scripts/studio.cjs class-status --task $job.task
node scripts/studio.cjs class-refresh --task $job.task
```

class-status 省略任务号列出历史任务。class-refresh 用于任务停止后查询 Class 原稿。class-resume 和 class-retry 都要求传入 --task 原任务号，可加 --wait 等待结束。中途退出 CLI 不会取消本机服务。Harness 的 pet_class_draft 对应相同的 action，见 [Harness 说明](../integrations/deepseek-harness/README.md)。

## 异常恢复

- 记录保存在工作区 class-drafts 下。任务号、图片摘要、本机项目号和 Class 作品 ID 分开。请保留原目录与回执，不要切换工作区重复建稿。
- 每次续传前核对作者、素材摘要和远程 revision，已确认的槽位跳过。Class 的 assets 不提供未映射图片清单，单图响应丢失时该槽需重传，服务端按同项目转码摘要判重。保存响应丢失则先查询已写入的映射。
- 创建时临时简介为随机标记，确认全部槽位才换成实际简介。创建结果不明时从我的作品查找该标记。查不到时拒绝自动重建。若多人在不同机器上同时操作同一批次，本站无跨机器统一幂等键。
- 401/403 先核对账号和权限，409 先核对远端版本，422 检查素材与配额，429 待限速解除。不要用管理员批处理重放。换账号、重启或过期须重新连接。站点更改稿件后，工作台不会覆盖其版本。
- 幻兽学院仍使用原有制作、审核及 [学院投稿接口](agent-submission.md)，需由学院提供独立授权和实际可用的接收端。Class 作品 ID 和登录不能用于学院。

### 人工选择图片
发布中心 → Class → 直接选择 20 张图片。作品名必填。分别选基础、学院装两组，各 1.png 到 10.png 或同名 WebP。保存后本地可复用，原文件不改。ZIP、目录只读原路径。点击「上传并保存草稿」才写入本人 Class 账号。确认作品号、草稿、20 张映射后，可单独给下一只授权 CLI。无需模型、生成账号或密钥。

## S1 · 批次与简短提示词

双击启动生产台.cmd，发布中心 → Class，选 ZIP（可多选）或目录。勾选至多 100 只，补齐缺省资料后预检。首只人工，第二批两只中至少一只用 CLI，第三批七只。每个正式发布批次需单独运维放行。同账号三个已回读作品后可使用批量草稿。暂停等待当前一只结束。重启后选原批次重新授权。图片不可静默替换。

**已有图片时可复制给 AI**

> 请使用 huansip 的 SKILL.md。只处理本人选定的 Class 作品，先 class-list、class-validate，核对 20 个槽与摘要。已有图片不生成、不收费。缺图、授权或网络异常停下并报告。仅经我在发布中心授权后存私有草稿，返回作品号、映射与回读状态，禁止代签、送审及上线。

**制作新作品时可复制给 AI**

> 为指定原创宠物建立制作档案，先确认平台。按 next 的依赖和提示词保持同一形象，学院五图四动作，Class 基础与学院装各十图。优先用已有产物，生成前单独报价并获准。真实原图上传到本机审核，不自行通过审核。

在发行目录运行。Harness 的 pet_class_draft 使用同名动作去掉 class- 前缀，data 传 JSON 字符串，只给 id、task 或 digest。缺权限不得换接口。
~~~text
node scripts/studio.cjs class-list
node scripts/studio.cjs class-validate --id 条目ID
node scripts/studio.cjs class-start --id 条目ID --digest 摘要 --wait
node scripts/studio.cjs class-status
node scripts/studio.cjs class-resume --task 任务ID --wait
node scripts/studio.cjs class-batchstatus
node scripts/studio.cjs class-batchstatus --task 批次ID
node scripts/studio.cjs class-batchstart --task 批次ID --digest 预检摘要 --wait
~~~
