# 原 127.0.0.1 会话启动空白修复

日期：2026-12-12。状态：已修复并完成本地验收。右侧恢复 `http://127.0.0.1:4174/pwa/adventure-island/`，沿用原浏览器站点数据，没有换来源或清缓存作为修复。

## 原因与测量

原地址复现为白屏，尚无 `data-loomrealm-product` 状态。用当时正式 `window.js` 的临时诊断副本记录同一来源的阶段；副本只增加观察，安装仍调用原函数，未伪造安装记录或替换数据。正式文件未改，临时入口随后由正常构建清除。

该来源没有当前 bundle 可复用的已完成安装指针。launch identity 正常返回，随后执行完整安装：包解码约 1.4 秒，staging 登记约 2.2 秒；第 500/2,000/4,000/6,000 个对象分别在约 7.5/24.3/44.8/68.0 秒持续推进。约 **70.9 秒**安装发布完成，约 **76.0 秒**完成遗留 staging 清理与选取，随后自由市场与 11 个 NPC 正常就绪。[阶段记录](evidence/pwa-startup-20261212/diagnosis.json)。

本次未发现 IndexedDB、OPFS 或 Service Worker 锁死。问题是原产品 HTML 只有 module script，安装等待期间没有可见界面；未发布的安装被刷新/导航中断后，下次仍需完成安装。先前在等待不足时换到 localhost 没有查清原因，本轮测量纠正了这一判断。

## 修复边界

`install-shell.mjs` 加入静态启动说明和 `startup-status.mjs` 的只读状态观察。HTML 到达即显示准备提示，说明更新后安装可能需要等待、应保持页面打开，不伪造百分比。进入 starting 后更新文字；product、presentation、renderer 都就绪时移除提示并注销观察，后续资源失败仍交由原游戏 Retry 界面处理。

运行模块下载/执行失败，或原 product/presentation/renderer 报 failed 时，显示启动失败与 Retry。Retry 只刷新同一 URL，不清 localStorage、IndexedDB 或 OPFS，不注销 Service Worker，不改变安装提交/回滚顺序。

正式游戏包 SHA-256 仍为 `5f2fe44e017e8d6c8c1bf7d27d1fe8b9eb553b8cace301fa94a35c0df505223e`。四份 window/session-worker/worker-runner/service-worker 脚本与前次未改 staging 字节一致，框架子模块源码未改；worker 仍为 1,054,385 字节。原内容、数值、时序、原快照和 +16,384 字节增长预算均未改。[字节一致性](evidence/pwa-startup-20261212/integrity.json)。

## 验收结果

- **启动壳 9 项检查通过，零跳过**：原安装壳、模块未到达时已有反馈、三个就绪信号齐备后移除、就绪后不干扰原资源失败界面、模块下载/执行失败及三个阶段失败、同地址 Retry 保留存储。[日志](evidence/pwa-startup-20261212/shell-tests.log)。
- **真实 Chromium 同源四步通过**：先安装冻结原版，再升级当前版；确认加载提示，在真实 staging 已写至少三个对象但未发布时刷新；新安装完成、原完整安装保留、中断 staging 按原流程清理。再连续刷新两次，installationId 不变，整包请求数保持 3→3。[完整记录](evidence/pwa-startup-20261212/startup-browser/run.json)、[安装画面](evidence/pwa-startup-20261212/startup-browser/upgrade-loading.png)、[刷新后画面](evidence/pwa-startup-20261212/startup-browser/warm-refresh-ready.png)。中断后完整恢复约 64.7 秒，两次热刷新合计约 13 秒，仅为本机测量。
- **系统 544 项已覆盖**：默认入口 543 通过、DR-07 因未设置包环境变量跳过；随后使用前次已校验的原 M8.6 包单独补跑 DR-07，1/1 通过、零跳过。原断言及跳过条件未改。[系统日志](evidence/pwa-startup-20261212/runtime-tests.log)、[补跑日志](evidence/pwa-startup-20261212/handoff-test.log)。
- **构建、正式包核验、原新真实浏览器对照通过**：原版与当前版各 7 个流程，6,249 条非表现内容一致。对照脚本未改；两侧按原脚本装配相同修复后的产品壳，对照结论针对游戏行为，启动壳自身由专项检查覆盖。[对照结果](evidence/pwa-startup-20261212/comparison.json)。
- **真实旧会话通过**：原 in-app browser 的 `127.0.0.1:4174` 连续两次刷新均正常，先显示启动提示，再进入原资源 Loading，随后显示自由市场；product/presentation ready、11/11 NPC ready。最终仍打开原地址。[现场记录](evidence/pwa-startup-20261212/right-pane.json)。

机器摘要及文件哈希：[verification.json](evidence/pwa-startup-20261212/verification.json)、[manifest.json](evidence/pwa-startup-20261212/manifest.json)。

## 复现与未覆盖范围

在现有隔离工作区执行：

```powershell
node --test projects/world-travel/test/pwa-install-shell.test.mjs projects/world-travel/test/pwa-startup-status.test.mjs
npm run build
npm run pwa:verify
$env:M86_HANDOFF_BUNDLE = Join-Path (Get-Location) '.work/delivery-handoff/staging/installation-bundle.json'
npm run test:runtime
npm run test:comparison
node projects/world-travel/scripts/test-hub/validate-startup.mjs
```

最后一条使用对照命令生成的冻结原版 staging 和当前正式 staging，在临时同一 127.0.0.1 origin 测试升级/中断/恢复，不触碰 4173 或用户会话存储。M8.6 原输入要求沿用 [完整交付报告](DELIVERY-ACCEPTANCE.md)。

本轮没有重复约 54 分钟的全部历史 game suite、全 MSC 或全内容转换：游戏包及运行脚本字节不变，重跑了启动专项、完整系统、构建核验及原新浏览器。前次六项既有素材/Windows 平台缺口仍不计为通过；远程 CI、真机、长期 soak、全图/全技能像素认证未执行。没有为网络永久不返回或浏览器 I/O 永久悬挂新增强制超时/取消政策，本修复不承诺这些环境必然恢复。

仅修改既有隔离工作区，分支与固定 HEAD 不变。原工作区及 4173 服务未改；未提交、未推送、未远程部署。
