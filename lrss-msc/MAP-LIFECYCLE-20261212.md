# 逻辑地图生命周期与表现 sidecar 分离

日期：2026-12-12。沿用隔离工作区 `C:/Users/lithd/.codex/worktrees/isolated-20261211/adventure-island`、分支 `design/lrss-msc`，承接上一批未提交改动。差分参考继续固定为 `84d6b873cb6504afe65f15163bbeb595d68fb889`，不刷新原实现快照。

## 本批范围

按 ADR-006 的逻辑快照/表现 sidecar 分离和原 MapSession 行为提取生命周期协调。产品继续运行原 PWA、原地图和 NPC，没有增加新地图、再生或玩法。

- 根 `lrss/map-lifecycle.mjs` 持有唯一活动记录、非活动缓存、修订号、关闭状态及待发布候选。记录明确分为 `runtime`、逻辑 `map` 和不透明 `presentation`；不解析 Renderer、NPC 或 Adventure Plan。没有表现适配器时也能执行逻辑选择、恢复、交接和关闭。
- 游戏 `map-lifecycle-policy.mjs` 提供原 Plan 兼容性、runtime 创建/恢复、种子准入、源快照捕获与缓存策略。原 3 图容量、300000ms TTL 默认值及 1000ms 清理节奏没有改动；仍不创建额外时钟。
- 游戏 `map-session-presentation.mjs` 管理目标场景/绑定/排序/NPC 准备、sidecar 捕获、待处理显示批次及释放。NPC 显示状态依然独立恢复，不进入 Mob population、Slot 或战斗。
- 原 MapSession 保留宿主接口和 Tick/业务/绘制发布适配；`active` 返回已提交记录的兼容表现视图。Handler 的 `map`/`currentMap` 行为、原 runtime 与 Slot 查询保持上一批合同。
- 原缓存接入惰性 `captureSidecars` 回调；同图或禁用缓存不捕获 sidecar，逻辑快照校验后才捕获。原 `sourceNpc` 参数保留兼容，缓存 schema 和已有测试不改写。

## 保留的提交顺序

地图准备继续依次执行：验证目标 → 查缓存并尝试逻辑恢复 → 判断同图或创建新 runtime → 捕获源最终状态并规划 nextCache → 准备目标表现 → 注册候选。源 runtime、缓存与 NPC pending batch 此时不变。原场景 epoch 与实例分配序号的失败消耗规则也保留，不回收失败准备已分配的序号。

发布前核对会话修订和关闭状态。外部发布抛错时，仅退休该目标表现并作废该目标候选，源逻辑地图、源表现、缓存和待处理显示批次保留。成功后依次退休旧表现、安装活动记录与缓存、清除旧 pending batch、推进修订并作废候选。没有在发布后加入解析、验证或 await。

业务 Tick 仍按原顺序预计算 NPC 状态、准备逻辑/绘制候选，在原发布成功边界安装。零 Tick 候选不消费 pending batch；失败不提前推进 NPC 相位或显示修订。缓存恢复不按离图墙钟补演；TTL 仍在最终准备时检查，不增加“准备成功后按新墙钟重新拒绝”的行为。

这些接口仍面向受信任的同步、不重入适配器。任意外部存储副作用、异步准备事务及安装回调抛错后的自动回滚不在本批承诺范围；原业务候选与地图切换候选的失败可重试规则各自保留。

## 验收范围

本批验证结果：

- `npm run test:runtime`：532 通过、0 失败、1 历史夹具跳过；包含正式宿主 NPC/Portal/Banishment 回归、上一批战斗差分及新增生命周期差分。
- `npm run test:migration`：10 通过；包含新增无表现生命周期/释放顺序测试、122 图共 78,080 步运动对照、生产依赖边界及原 worker +16 KiB 门禁。未放宽预算。
- 固定基线 M8.7 差分：222000000、200000000、230000000 三图，14 个检查点的状态与适用 RenderNode 对照通过。旧四图 1,280 战斗 Tick 差分也重新通过。
- `npm run build`、`npm run check:msc`、`npm run pwa:verify` 通过；123 图 / 7,626 资源交接组合保持原成本合同，框架 pin 不变。
- `npm run test:comparison`：原版与当前版在 Chromium `153.0.8010.12` 各通过 7 项真实流程：安装/11 NPC、三个城市往返、Retry、旧出口、C/X/V 后保留方向键。6,249 条非 Presentation Content 一致；未使用定位钩子或替换时钟。
- 原 WorldDepth 查询/排序函数文本一致；原快照、MSC 源码与产物、产品 Content 均未改写。`git diff --check` 通过。

证据：[本批目录](evidence/map-lifecycle-20261212/)、[生命周期差分](evidence/map-lifecycle-20261212/lifecycle-comparison.json)、[浏览器对照](evidence/map-lifecycle-20261212/comparison.json)、[验证清单](evidence/map-lifecycle-20261212/verification.json)。本地完整日志为 `.work/lrss-lifecycle-*`。CI 配置收集新增差分 JSON，未执行远程 CI。

上述验收重点覆盖：

- 无表现的 LRSS 生命周期、同图引用保留、跨图快照、拒绝发布、cleanup/close 使候选失效及目标/源释放顺序。
- 原缓存的容量、TTL 边界、读取不续期、源最新快照和惰性 sidecar 捕获。
- 固定基线与当前版本使用原 M8.7 三图、相同种子，比对运行状态、NPC phase/批次、绑定、排序、RenderNode 和缓存诊断。
- 已有正式宿主同图 Portal、NPC 加载/失败/重试及 Banishing 回归；上一批四图战斗差分和 122 图运动差分。
- 当前源码重建后执行原新真实浏览器对照。

新增差分有两项明确的负例边界：未重绑 combat context 就试图重建同图 scene，原实现与当前实现均拒绝；另对复制出的 NPC sidecar 改兼容戳，分别验证 NPC miss 和原逻辑 snapshot 有效。后者是恢复边界探针，不声称通过生产缓存注入损坏数据完成了完整场景渲染。产品内容、定义、原快照均未改写。

## 剩余工作

完整独立公共 Handler/Map/Slot API 尚未冻结。原游戏仍以兼容 runtime 和表现视图参与提交；Avatar residency/Portal 异步准备、战斗会话状态与阶段能力仍需后续分离。缓存算法及 NPC schema 留在产品策略层，本批没有将其包装成所有游戏通用的存储格式。显式 Slot 再次出生仍未实现或启用。

四项历史夹具缺口、完整历史 `npm test`、MSC 全套、123 图逐图浏览器、全技能像素、长期 soak、Android 真机和远程 CI 不由本批有限验收替代。未推送或部署，未修改原工作区。
