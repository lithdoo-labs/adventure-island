# LoomRealm beta.4 安装与启动适配评估

2026-12-17，框架 `85bf67f3`。本次升级保留产品普通构建。离线封版已在临时目录验证，尚未接入生产发布。建议把框架升级和首次封版放在同一次正式发布里，避免用户连续安装两次。

## 实测

复用本机两款产品的打包输入，用新版通用构建器和产品外壳重新构建。Chromium 153 使用本地回环服务，两个产品共用一个浏览器上下文，各自独立注册。首装和在线再开均等待框架确认、地图 `910000000`、角色和 11 个 NPC 就绪。随后关闭页面、清 HTTP 缓存、停止源站并设置浏览器断网，重新打开相同 URL。两款产品都保留各自的 installationId，创建新 sessionEpoch，离线未请求源站或全包。

| 产品 | 封版全包 | 8 个外壳文件合计 | 首装至场景就绪 | 在线再开 | 离线再开 |
| --- | ---: | ---: | ---: | ---: | ---: |
| World Travel | 439,326,763 B | 1,008,908 B | 30.5 s | 5.9 s | 7.1 s |
| Boss Battle | 95,075,502 B | 1,028,852 B | 6.5 s | 1.3 s | 1.6 s |

每列为一次观察。大小为未压缩文件字节。普通构建也通过在线首次启动和再次打开。两种模式各自首次只取一次全包，再次打开均为零次。未重跑 WZ 转换、生产 CI、Android 真机及弱网测试。该实验仅重建页面，浏览器进程重启由框架自己的通用 E2E 覆盖。

## 发布前的接入顺序

1. **先定义发布序号和回滚方式。** 每个产品 scope 使用独立的单调正整数 `release`。可以由同一条发布流水线给两个产品分配同一个递增值，保存至发布记录，发布前检查高水位。相同序号只能重发字节完全相同的 launch。当前 [Pages 发布器](pages-site/publish.py) 支持直接重放历史归档，客户端会拒绝低序号、同序号不同摘要或已封版后降级为普通目录。回滚应在源码仓库用目标内容重新构建、以更高序号封版并重新验证，沿用已签发产物的摘要校验，避免站点侧临时改 JSON。首次封版前要准备可由新版框架构建的回退基线。
2. **在最终外壳完成后封版。** 在 [World Travel](../projects/world-travel/scripts/pwa/build-staging.mjs) 保留通用 CLI 输出末行的完整 JSON，包括 receipt。若使用注入的测试构建器，应提供对应回执或显式走普通构建。在 [Boss Battle](../projects/boss-battle/scripts/build.mjs) 直接使用已有 product。写完各自的 HTML、bootstrap、manifest、图标后，原目录内调用 [finalizeOfflineRelease](../frameworks/loom-realm/apps/pwa/scripts/finalize-offline-release.mjs)。从最终 manifest 读取图标 URL，保留查询串。框架自动覆盖首页、Window 和两级 Worker，原子替换启动 JSON。无需给站点白名单加文件，无需再缓存全包。

   ```js
   await finalizeOfflineRelease({
     product,
     release,
     assets: ['bootstrap.js', 'manifest.json', ...manifest.icons.map(icon => icon.src)],
   });
   ```

3. **验证最终产物。** [站点装配](../tools/pages/assemble.mjs) 检查两个 launch 的 offlineRelease、scope、appId、generation、release、bundleId、文件长度及 SHA-256。禁止重新序列化 launch 和全包。World Travel 的 appId 是 `adventure-island`，scope 是 `/pwa/world-travel/`。两产品可拥有相同框架代际，不能按 generation 合并安装。检查 HTTPS 静态响应无跳转、MIME 正确，launch 和外壳无 private 或 no-store，Vary 只允许 Accept-Encoding。
4. **同步验收。** [hub 测试](../projects/world-travel/test/pwa-hub.e2e.test.mjs) 和 [原版对照](../projects/world-travel/scripts/test-hub/validate-pwa.mjs) 目前检查普通安装的 localStorage 键。封版后应检查 `data-loomrealm-offline="confirmed"`、再次启动的安装身份、新会话与实际场景。离线再开检查 `local`。更新 [双产品测试](../tests/delivery/pages-coexistence.test.mjs) 的候选版本生成逻辑，覆盖同代仅外壳更新、内容更新中断、重复安装、缓存缺失、503、旧根注册、两款产品互不影响。保留明确 HTTP 错误和断网的区别。用真实发布的旧 SW 验证首次迁移；换代更新需等待新控制器生效，不能强制接管。Android 另测 Chrome 与 TWA，含飞行模式、关进程、设备重启、空间不足与重试。

## 优化优先级

**先解决慢网。** [下载逻辑](../frameworks/loom-realm/apps/pwa/src/bundle-window-entry.ts) 有 30 秒无进展和 900 秒总时限。若实际全包下载接近 15 分钟，即使一直有流量也可能超时。分别记录传输字节、最后一个数据块时间、解包、安装和首场景耗时。优先在框架评估按包大小和有效进度设置总预算、可取消重试与断点续传，保留完整摘要验证。SW 在返回受控首页前探测 launch，预算为 3 秒，首次准备外壳时串行下载并有 15 秒预算。弱网白屏应先测导航时间，再评估限并发取外壳。不要在产品额外预取全包或并行请求第二份 launch。

**再优化安装写入。** World Travel 从首次观测写入到进入启动阶段约 19 秒。11,904 项内容中有 10,317 种不同的 base64 字符串，重复体约 19.35 MB。Boss Battle 为 2,095 项、1,812 种，重复体约 4.71 MB。建议 [框架安装器](../frameworks/loom-realm/apps/pwa/src/installer.ts) 在同一安装内按内容摘要复用已写入并回读校验的对象，保留每一项逻辑索引和 MIME，再比较小规模受限并发的耗时与内存。首次升级 B 会变化，普通安装没有封版来源绑定，不能假设会直接复用或自动清理旧安装。预留新旧共存空间并测量配额，避免删除其他产品的数据。

**单独优化再次启动。** World Travel 在线再开约 0.4 秒时已收到框架 ready，场景与角色全部就绪约 5.9 秒。应分段测量首图资源读取、解码、首帧呈现和 NPC 就绪。先统计 [Content 路由](../frameworks/loom-realm/apps/pwa/src/service-worker-content.ts) 读取大安装索引的次数与耗时，再决定是否按安装代际建立索引。产品侧优先加载首图当前可见资源，推迟无关地图和音效的预热，保留 271 张地图的离线完整性。

**保持进度可信。** beta.4 的 starting 包括选择安装、下载和写入。启动页观察到 presentation ready 或产品 ready 后才停止安装进度。框架 confirmed 代表已通过首投影确认，游戏可操作仍需场景信号。建议将可离线、正在使用本地版本、需要关闭旧窗口及联网修复分别提示。失败覆盖层应保留框架提供的使用已验证版本入口。
