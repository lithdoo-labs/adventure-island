# LoomRealm beta.4 安装与离线启动

框架 `85bf67f3`。两款产品均在构建末尾调用[公共封版逻辑](../tools/pwa/offline-release.mjs)。World Travel 保留通用 CLI 的构建回执，Boss Battle 直接使用构建器返回值。写完产品外壳后，框架核对回执并原子更新 `installation-launch.json`。首页、窗口脚本、两级 Worker 加上 bootstrap、manifest 和带查询串的两个图标共 8 项。全包按摘要验证并安装，外壳缓存不再保存一份全包。

## 发布与恢复

- World Travel 的 appId 为 `adventure-island`，scope 为 `/pwa/world-travel/`。Boss Battle 使用 `boss-battle` 和 `/pwa/boss-battle/`。两者共享站点，各自确认安装和版本。
- CI 通过 `PWA_RELEASE_SEQUENCE` 传入同一次 `pwa-ci.yml` 的 run_number，APK versionCode 加 1000000000。保留该工作流的计数历史。若迁移工作流，先确保新计数超过已部署序号。独立本地预览默认使用毫秒时间，复用同一测试源时两产品应显式传入递增的相同正整数。不要在生产源上试跑本地序号。
- [装配](../tools/pages/assemble.mjs) 复核 scope、appId、generation、bundleId、外壳路径、长度和 SHA-256，并记录两个启动文件摘要。[发布器](pages-site/publish.py) 核对 main 推送的成功记录、双产品序号、APK 版本与线上部署标记。缺失标记时停止发布。首次迁移仅认可已知的最后一个普通版本。
- 直接部署历史归档会触发降级保护。用新提交恢复目标内容，保留封版能力，再由新的 main 推送重新构建两产品。相同序号只可重发同一 SHA 的同一归档。旧安装仍在、代际及内容身份相符时可以复用。已被回收的版本需要重新下载。
- 首次从 beta.3 更新，先联网打开。遇到旧控制器时关闭该游戏所有窗口并联网重开，等待新安装确认。下载中断时可选择“使用已验证版本”。HTTP 错误、摘要不符或旧发布会明确失败，网络不可达时可自动离线启动。

## 本地验收

按[构建说明](README.md)完成两产品构建后运行 `node --max-old-space-size=4096 --test tests/delivery/offline-products.test.mjs`。测试在同一回环源使用独立的 Chromium 持久化配置。每次断网前清 HTTP 缓存、退出浏览器并停止服务器，重新启动后检查 `local`、安装身份、新会话、地图 910000000、角色、11 个 NPC 及图标。包含在线首装与再开、仅外壳更新、截断升级、原版本离线恢复、内容升级、拒绝旧版本及同号冲突、更高序号恢复原内容。测试变体写入临时目录。

`tests/delivery/pages-coexistence.test.mjs` 另测两产品同时安装、写入中断、垃圾回收和 HTTP 503。站点 `live-check.mjs` 用 `?lr-local=1` 显式验证本地版本。Android TWA 飞行模式、设备重启及空间不足需要另做真机验收。

## 优化优先级

**先解决慢网。** [下载逻辑](../frameworks/loom-realm/apps/pwa/src/bundle-window-entry.ts) 有 30 秒无进展和 900 秒总时限。若实际全包下载接近 15 分钟，即使一直有流量也可能超时。分别记录传输字节、最后一个数据块时间、解包、安装和首场景耗时。优先在框架评估按包大小和有效进度设置总预算、可取消重试与断点续传，保留完整摘要验证。SW 在返回受控首页前探测 launch，预算为 3 秒，首次准备外壳时串行下载并有 15 秒预算。弱网白屏应先测导航时间，再评估限并发取外壳。不要在产品额外预取全包或并行请求第二份 launch。

**再优化安装写入。** World Travel 从首次观测写入到进入启动阶段约 19 秒。11,904 项内容中有 10,317 种不同的 base64 字符串，重复体约 19.35 MB。Boss Battle 为 2,095 项、1,812 种，重复体约 4.71 MB。建议 [框架安装器](../frameworks/loom-realm/apps/pwa/src/installer.ts) 在同一安装内按内容摘要复用已写入并回读校验的对象，保留每一项逻辑索引和 MIME，再比较小规模受限并发的耗时与内存。首次升级 B 会变化，普通安装没有封版来源绑定，不能假设会直接复用或自动清理旧安装。预留新旧共存空间并测量配额，避免删除其他产品的数据。

**单独优化再次启动。** World Travel 在线再开约 0.4 秒时已收到框架 ready，场景与角色全部就绪约 5.9 秒。应分段测量首图资源读取、解码、首帧呈现和 NPC 就绪。先统计 [Content 路由](../frameworks/loom-realm/apps/pwa/src/service-worker-content.ts) 读取大安装索引的次数与耗时，再决定是否按安装代际建立索引。产品侧优先加载首图当前可见资源，推迟无关地图和音效的预热，保留 271 张地图的离线完整性。

**保持进度可信。** beta.4 的 starting 包括选择安装、下载和写入。启动页观察到 presentation ready 或产品 ready 后才停止安装进度。框架 confirmed 代表已通过首投影确认，游戏可操作仍需场景信号。失败覆盖层保留框架提供的使用已验证版本入口，并对需切换控制器的用户提示关闭窗口后重开。
