# 班级宠物园本机接入

基于公开仓库8da8e719，分支codex/classroom-packs。原幻兽5图4视频不变；新建时target=classroom建立base-1..10、academy-1..10二十图工位，无视频任务。基础10级为身份参考；装扮须对应同一级年龄、比例和身份，不能复制五图凑十级。

`npm start` 后打开 http://127.0.0.1:13120 。图片有ffprobe或Python/Pillow即可真实解码，doctor分别报告；视频仍需FFmpeg/ffprobe。没有新增收费模型或后台扣费。

```sh
node scripts/classroom-import.cjs --project ../banjichongwuyuan-release/public/local/developer-hub/examples/peach_panda/project.json --id peach-panda --edition 植物探险装
```

导入只写本机待审区。断点重跑同ID只接受相同SHA；拒绝越界路径、链接逃逸、重复图、缺等级、假媒体、不透明四角、超过尺寸或每图512KiB。逐张核对成长、服装、深浅底透明边缘后走原review；二十项全通过才能本地publish。`export --id ID --out EMPTY_DIR`输出20图、本站project.json、publication.json，不替作者勾选许可、不等于远程上架。

远程沿用本站开发者文件夹上传/投稿客户端：导入base/academy，登录本人已审批协作账号，主动确认逐作品许可，提交管理员审核。既有`banjichongwuyuan-release/scripts/community-client.mjs`默认dry-run；未授权不加upload/submit。幻兽限时token不能代替本站会话。

平台审核、共享素材交付、集群缓存与公网领养验收由本站完成。当前课堂唯一写主47，禁止重开旧140写主或重跑历史140发布器；普通素材提交不执行全库dump、不重启MySQL。本文没有新增生产部署器。

`npm test`保留原九工位和lease安全契约；`node scripts/verify-classroom.cjs <真实样包project.json>`验证二十图导入、待审拦截、断点、重复、标准导出与旧流程兼容，不访问运营库。
