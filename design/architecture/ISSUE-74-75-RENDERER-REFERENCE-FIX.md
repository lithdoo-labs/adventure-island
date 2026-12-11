# #74 / #75：LoomRealm 引用收敛修复集成与验收

日期：2026-12-11。机器记录：[ISSUE-74-75-RENDERER-VALIDATION.json](../references/ISSUE-74-75-RENDERER-VALIDATION.json)。

## 结论

LoomRealm 的持续深比较根因已修复，当前项目已完成集成、重新打包和桌面 Chromium 验证。维护者随后明确要求推送并关闭原问题、将未完成事项单独跟踪：框架 [#158](https://github.com/lithdoo/loom-realm/issues/158) 及 Adventure Island [#74](https://github.com/lithdoo-labs/adventure-island/issues/74) / [#75](https://github.com/lithdoo-labs/adventure-island/issues/75) 已写入验证结果，并以 completed 关闭。原报告指定的 AYANEO 掌机验收仍未执行，已移交新的 [#77](https://github.com/lithdoo-labs/adventure-island/issues/77)，没有将桌面结果当成实机通过。子仓库与主项目代码均已推送，没有部署线上。

[#76](https://github.com/lithdoo-labs/adventure-island/issues/76) 的 GPU 背压入图超时不属于本次完成范围。

## 集成版本与兼容处理

- 本轮获取的最新 `origin/main`：`5cc4f899`，包含渲染器修复 `9213a8e1`（`fix(renderer): converge equal data references after structural patches`）。
- 原项目固定的 `2967d434` 有本项目依赖的 PWA 共享安装额度模块，但不在最新 main 历史中。直接切换 main 会丢失 `apps/pwa/src/installation-limits.mjs`，同时把 Content 上限从 8192 恢复到 4096；当前产品有 6245 条，不能这样升级。
- 在本地子仓库分支 `codex/adventure-renderer-158-integration` 中，将最新 main 合入原固定版本，无冲突。集成 SHA 为 `069ae58ec8ce11bbbc15a10ad9919d8c0d395d59`，同时包含两边历史。
- 根项目显式 Controls 依赖更新为 `0.1.0-beta.1`，同步 lockfile；依赖安装成功，审计 0 漏洞。
- 根项目集成提交 `14f2bcba` 记录该 gitlink 与依赖，以满足正式构建器“HEAD gitlink 必须等于实际 checkout”的要求。
- 已先推送子仓库 `codex/adventure-renderer-158-integration` 的 `069ae58e`，再推送主项目 `codex/free-market-test-hub` 的集成与验证提交，确保其他 checkout 能取得 gitlink。共享安装额度正式纳入上游 main 的事项已开 [LoomRealm #159](https://github.com/lithdoo/loom-realm/issues/159)，本项目继续固定可运行的集成版本。

## 框架与产品回归

执行 `npm --prefix loom-realm/apps/pwa run build:qualification` 成功，真实 PWA window/session-worker 等运行产物重新构建。

- Renderer 全部顶层测试文件：67 通过，0 失败、0 跳过。
- PWA 安装额度测试：2 通过，覆盖条目边界与超限发布保留原目录。
- Game Entry、Adventure Runtime、world-depth browser：59 通过，0 失败，39 个既有条件用例因未配置各阶段历史 fixture 跳过。这不是完整 CI 通过声明。
- 指定 `.work/m87-dr02/candidate.json` 后，额外运行 `^M8.7 formal`：5 通过，0 失败、0 跳过，覆盖 NPC 时间、发布失败、Portal、缓存返回及 banishment。

复跑真实 Store + Projector 的 201 节点大 payload 对照，30 次属性更新的 reconcile 中位数：

- 基线 0.2128ms；插入并删除后 0.1319ms；真实 data 变化后 0.1751ms。
- 三阶段非引用相等比较计数均为 0，缓存跟随当前引用。
- 未变内容不重复下发；真实 data 变化仍恰好下发一次。
- 修复前同类结构变更后的中位数为 24.2175ms，后续属性更新累计 12030 次非引用相等比较。

上述 Node 计时只测 `reevaluate`，不包含 Store patch，不是掌机 FPS，也不表示结构补丁当次的全树克隆已消除。

## 正式 PWA 构建与 #74 技能验证

`npm run pwa:staging` 与 `npm run pwa:verify` 均成功。仍为自由市场初始地图、123 图、6245 条 Content、两个 executable。全部 7626 个地图组合预算审计通过。

- bundleId：`loomrealm-pwa-sha256-41648c7ca898897fd76480d80ac6c7dd5e0d9cf0b771c3f9ad74439f841cf045`。
- generation：`pwa-v1-e9c24de9b54136dba1b11e4e7327f09d`。
- 安装 JSON SHA-256：`e88c8afc2a3dc24b9b97ba803f80e3b4c85072fbdb12b62723ceb0a1d4ad0d46`。
- decoded 安装预算为 201374158 bytes；JSON 文件为 269078660 bytes。两者口径不同。
- staging `window.js` 已确认包含引用收敛分支，没有通过手改生成产物来验证。

本地真实 Service Worker PWA 的 `test/skill-pwa-browser.e2e.test.mjs` 通过。C 变身、V/X 技能、取消及重用后仍 ready；变身准备耗时约 38.0ms / 29.9ms，各动作 p95 帧间隔约 16.8ms。技能缓存 reads / decodes / entries 均维持 223，没有因切换身体重新读、解码。

本轮修正该测试的玩家选择器：从第一个 `ms-world-item` 改为当前身体所属的 `ms-world-item`。NPC 加入后，旧选择器读到固定 x=168 的 NPC，导致移动恢复断言误报。仅修改测试，没有改变技能或移动运行逻辑。

## #75：原地图真实受击 150 秒桌面验证

新增可复用测试 `test/renderer-reference-pwa.e2e.test.mjs`，复用现有 `mob-pwa-shared` harness。

- 使用当前完整发布包的 executable、Presentation、地形、资源、18 只怪物及其真实移动/碰撞逻辑。
- 测试包仅将 bootstrap 改为 `200082300`、出生点设为原报告 `(200,-1875)`（真实 foothold 197），并设置初始 mapStateCache。fixture bundleId 与正式包不同，完整指纹写入机器记录。
- 保留地图原 Portal。没有改怪物、战斗结算、受击保护、伤害数字、告警动作或闪烁参数。
- 桌面 Chromium，CSS 640×347，DPR 1；每 30 秒执行一次 350ms 的可信左右方向键脉冲。不是掌机 DPR 1.5，也不是连续游动 150 秒的实机复测。
- 从场景 ready 后观察 150383ms，43 次真实 incoming 伤害数字，首次至末次受击跨越约 146097ms。
- 30 个采样窗口的 p50 帧间隔均约 16.7ms，最高 p95 约 16.8ms；求值往返最高 4.62ms，主线程 busy 约 30.5%–34.3%。
- 所有窗口的 preparation / product 均为 ready，没有卡死、持续 8fps 退化或秒级应答积压。测试自身也检查了真实移动、足够受击次数和持续时间，不能以没有触发受击的空跑通过。

## 后续关闭条件

框架 #158 的修复代码、确定性回归、消费项目集成和桌面 PWA 均有证据，已按框架级完成关闭。维护者选择关闭 #74/#75 的已修复缺陷，将下列未完成设备验收保留在新 #77 中。

#74 / #75 仍需要原类设备的最终确认：

1. 前台 AYANEO/同类设备，记录构建 SHA、bundle/generation、DPR 与视口。执行变身、取消、C/V/X，比较前后帧率、主线程 busy，并确认场景仍 ready。
2. 在 `200082300` 先检查首次受击，然后分别记录静止受击与受击加游动的 150 秒窗口。按原 issue 口径确认静止受击不低于 45fps、取消/停止后恢复基线、无卡死或持续积压，RTT 目标小于 100ms。
3. 记录实际结果后决定关闭 #77；没有实机时标为 DEVICE UNVERIFIED，不用本轮桌面数据替代。如发现修复后的新故障，以实际构建、步骤与根因新开缺陷 issue；只有证明同一根因仍在时才考虑重开 #74/#75。

## 关闭原问题后的遗留项分析

本项目保留 #70、#76、#77、#78；上游另有新 #159。#66已完成下述复验，原版绝对视差/画面对齐的余下验收移交#78。

### #66：具体截断已复验解决，余下验收移交#78

旧 issue 描述的是临时 `backDepthIndex` 湖面补偿。当前源码已没有该函数，`2ce3191b1` 已采用 WZ 子节点名对应的深度索引并调整导出顺序：童话村湖面现在在草地、近树之前，不再是旧记录中的最后一项。因此，此前“当前仍只有局部湖面补偿”的判断不适用于现在的版本。

后续已新增童话村湖面必须先于草地/近树的回归，本文件3/3通过；真实PWA的三个800×600视角和一个1078×720视角均通过。旧排序正对照能够重现水带覆盖，48190个有效背景采样中当前均与隐藏湖面的参考一致，正常全景保留了前景大树、地形、人物和NPC。

原水带截断已解决，#66据此收尾。原生绝对视差或像素等价尚未验证，已单独开[#78](https://github.com/lithdoo-labs/adventure-island/issues/78)，详见[复验与证据](./ISSUE-66-BACKGROUND-OCCLUSION-VERIFICATION.md)。这不表示发现了修复后的新截断故障。

### #70：明确的视觉能力缺口，采用合同需要先更新

当前 `obj-flow.mjs` 仍只接受 flow=1，flow=2/3 明确 unsupported。现有 FSDB 仍恰有两图五条 flow=2（230010001 两条、230010200 三条），未发现 flow=3，是有界的独立功能任务。

旧 issue 按垂直/双轴平铺提出需求，但当前 flow=1 的产品实现是 authored anchor 上的单个动画 sprite，`layout=null`，不按 rx/cx 滚动铺满视口。不能直接把旧需求当成当前已确认合同，也不能只把白名单改成 [1,2,3]。

建议先确认这五个对象的源参数和产品采用规则，决定如何处理 cx/cy=0、origin、裁剪、动画、预算及相机更新；随后实现并补两图真实 PWA 与合成 flow=3 回归，最后更新 publishability 降级清单。工作量中等，不依赖 NPC 交互。

### #76：影响入图的高优先专项，不能靠 #158 的结果关闭

原设备 trace 证明 GPU 背压阻塞主线程、拖住资源准备；当前 `ms-mob` 仍使用各自默认 2D Canvas，机制仍值得关注，但本轮没有在原设备上复现当前构建，不能声称当前版本仍必现或已解决。

建议先用已经修复 reconcile 的新包复测 230030200，分开记录准备期与稳态的 GPU 同步等待、任务延迟、租约周转和帧率。若仍复现，可试验准备阶段的首帧优先、视觉绘制节流/分批提交与公平调度；必须保留业务时钟推进、正确的 ready 合同和就绪后的最新视觉状态，再评估是否需要减少独立画布/共享绘制结构。

原报告已排除简单保留 backing store；全量切软件 Canvas 虽能入图，却让稳态 CPU 接近满载、帧率约 27–33，不应直接采用。提高超时也不能替代修复。这项影响地图可用性，优先级高，但需要实机与渲染专项验证。

### #77 与上游 #159：把未完成验收、已知兼容阻塞分开

- [#77](https://github.com/lithdoo-labs/adventure-island/issues/77)：没有声称发现修复后的新 bug，只保留上述原设备验收。当前无需继续改代码，先取得设备证据。
- [LoomRealm #159](https://github.com/lithdoo/loom-realm/issues/159)：官方 main 仍有 4096 条 Content 上限，当前 6245 条产品依赖集成分支。已有 `2967d434` 和两项安装额度测试可复用，建议优先在上游正式采用，同时维持 64MiB 单对象和 256MiB 总字节预算。完成后再切回官方 main，不能现在丢弃兼容补丁。

推荐安排：处理上游 #159 的现成补丁采用；把 #76 作为地图可用性的高优先专项；#70 是独立的中等范围功能补齐；#77按设备可用性验收，#78按固定参考画面收敛背景采用规则。

## 复验命令

在根目录完成依赖安装和框架构建、记录匹配 gitlink 后：

```powershell
npm --prefix loom-realm/apps/pwa run build:qualification
$rendererTestPaths = @(Get-ChildItem loom-realm/packages/renderer/test -Filter '*.test.mjs' | ForEach-Object { $_.FullName })
& node --test --test-reporter=spec @rendererTestPaths
node --test loom-realm/apps/pwa/test/installation-limits.test.mjs
npm run pwa:staging
npm run pwa:verify
```

另开本地预览进程 `npm run pwa:serve` 后运行技能测试；受击测试自行启动隔离服务器：

```powershell
node --test test/skill-pwa-browser.e2e.test.mjs
node --test test/renderer-reference-pwa.e2e.test.mjs
```
