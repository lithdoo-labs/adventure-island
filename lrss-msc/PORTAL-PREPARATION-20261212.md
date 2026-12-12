# 跨图异步准备生命周期分离

日期：2026-12-12。继续在 `C:/Users/lithd/.codex/worktrees/isolated-20261211/adventure-island`、分支 `design/lrss-msc` 实施；原实现参考仍固定为 `84d6b873cb6504afe65f15163bbeb595d68fb889`。没有刷新原快照。

## 可验收范围

依据 ADR-006 的 Handler/Avatar 所有权和设计第 28 节的传送/迟到结果约束，本批先提取原宿主跨图准备的异步生命周期。没有将未完成的 Avatar residency 或 Portal 公共 API 标为完成，也没有增加传送、移动、战斗或再生规则。

- 根 `PreparationLifetime` 持有单调准备代次及当前 AbortController。开始新操作取消旧操作，并将宿主 abort 事件关联到该操作；结束时解除它自己的监听，只有仍为当前 controller 才清除活动记录。
- `Handler.transfers` 持有这一生命周期；关闭 Handler 会取消尚在准备的操作。正式宿主仍在原关闭顺序的原位置先取消准备，未将取消推迟到地图或战斗关闭之后。
- 产品 `portal-preparation.mjs` 从 Subsystem 提取原异步工作流。内容读取、技能种子、资源握手、NPC 准备、源 map/instance/context/token 校验、失败码、travel 状态和最终提交策略仍属于 world-travel。
- Subsystem 以 getter 提供当前权威状态，异步恢复后读取最新地图/玩家状态；不是开始准备时复制一份旧状态。最终 `onWallClock`、到达计划、绘制发布、地图/战斗/玩家安装继续走原函数和顺序。
- 跨图到达、同图传送、渲染发布、缓存、控制持续和失败回滚算法均未改写。根模块不认识 Portal、NPC、技能内容、资源域、地图 ID 或玩家位置。

## 保留的语义细节

开始准备仍先 abort 旧请求，再安装产品的 preparing fieldState。取消和完成不自行推进准备代次；旧操作完成不能清除新操作的 controller。父 signal 在订阅前已经 aborted 时，不补发事件，仍由原产品 continuation 检查退出。

原流程各个 await 后的校验并不完全相同，本批逐项保留。例如旧 NPC 准备迟到的分支仍执行原 travel 清理；资源阶段和最终提交阶段仍分别检查 context。没有将这些分支“统一修正”，以免改动已有行为。技能种子准备仍发生在它原有的校验位置，场景 epoch 分配/失败消耗也保持不变。

临时 NPC 与未转移的技能资源仍按原 finally 顺序 close，最后解除父 abort 监听。成功转移的资源由目标宿主持有。本批不为抛错的 close 回调、任意外部存储或异步业务副作用新增自动回滚承诺。

## 验收方法

新增中性用例覆盖准备替换、完成/取消不改代次、旧完成隔离、父 abort、已 aborted 父信号、完成后取消以及 Handler 关闭。

新增固定 Git 对照直接读取原 Subsystem 的取消/异步准备函数正文，并在受控 I/O 与 publication 端口下执行；与当前完整产品工作流逐场景比较状态、代次、资源事件、监听数、abort 状态及最终计划输入。它不是新的原实现快照，也不伪装成真实资源或自然玩法测试。

15 个场景：完整成功、无技能/NPC 资源路径、内容 miss、资源准备期间替换、旧 NPC 迟到、context 变化、源实例变化、token 变化、资源拒绝、NPC 拒绝、绘制拒绝、内容取消、内容失败、父 frame abort、关闭。成功场景在最终提交前推进 movement，验证使用原样的最新状态而非旧快照。

本批完整验证结果：

- `npm run test:runtime`：533 通过、0 失败、1 历史夹具跳过；包含正式宿主 Portal 等待 NPC/失败/往返、同图 Portal、Banishment 和已提交状态回归。
- `npm run test:migration`：13 通过；新增上述生命周期/15 场景对照，原 122 图 78,080 步运动、生产依赖及 worker +16 KiB 门禁通过。
- 既有固定基线四图 1,280 战斗 Tick、v5 三图 1,920 控制技能 Tick、生命周期三图 14 检查点重新通过。
- `npm run build`、`npm run check:msc`、`npm run pwa:verify` 通过，123 图 / 7,626 资源交接组合及原预算、框架 pin 不变。
- `npm run test:comparison`：原版与当前版在 Chromium 153.0.8010.12 各通过 7 项流程，覆盖安装/11 NPC、三个城市往返、Retry、旧出口和 C/X/V 后方向保持。6,249 条非 Presentation Content 一致，使用真实键盘、时钟及资源。
- 右侧本地 PWA 已重载，实际显示自由市场；DOM 的 product/presentation 为 ready、renderer 为 installed。
- 原同图提交与最终跨图提交函数文本一致；原快照、内容、MSC、传送到达算法、预算门禁未改写；`git diff --check` 通过。

证据：[本批目录](evidence/portal-preparation-20261212/)、[15 场景对照](evidence/portal-preparation-20261212/preparation-comparison.json)、[浏览器对照](evidence/portal-preparation-20261212/comparison.json)、[验证清单与摘要](evidence/portal-preparation-20261212/verification.json)。CI 配置增加本批差分 JSON 收集，未运行远程 CI。

## 剩余范围

Avatar 仍由 Handler 持有，但受限 Map residency 接口尚未完成；准备生命周期不等于已提交的地图成员关系。最终跨图发布协调仍在产品 Subsystem。独立 Handler/Map/Slot API、Actor/SkillExecution 细粒度能力、显式 Slot 再次出生仍待后续提取或实施。

四项历史夹具缺口保留；完整历史 npm test、MSC 全套、远程 CI、123 图逐图浏览器、全技能像素、长期 soak 和 Android 真机不由本批有限验收替代。

本地预览继续使用 `http://127.0.0.1:4174/`。四批改动仍未提交，没有推送或远程部署；原工作区和 4173 服务未修改。
