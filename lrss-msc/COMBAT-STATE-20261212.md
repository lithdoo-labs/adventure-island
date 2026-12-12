# 已提交战斗状态与阶段驱动分离

日期：2026-12-12。继续使用隔离工作区 `C:/Users/lithd/.codex/worktrees/isolated-20261211/adventure-island`、分支 `design/lrss-msc`；原新对照固定为 `84d6b873cb6504afe65f15163bbeb595d68fb889`。原实现与内容快照未刷新。

## 本批边界

承接地图候选和生命周期两批，依据设计第 28.10 节的候选/提交关系，分离 MapCombatRuntime 的已提交会话记录与单 Tick 临时工作数据。没有增加技能、数值、再生或地图规则。

- 根 `CommittedState` 持有已提交的浅冻结记录。`prepare` 预先分配新记录，`install` 只更换指针；嵌套的 Incoming/Attack/RNG 等对象保留原模块身份，不深克隆或重新注册。
- 根 `createPhaseDriver` 每次调用创建独立 frame，按创建时复制的阶段列表同步执行并返回结果，不保留 frame，不解释阶段、时钟或游戏规则。
- 根 `TickDriver` 新增可选 `prepareState` 端口，在地图候选准备完成后、外部发布前投影持久状态；外部发布及地图安装成功后，才安装准备好的战斗状态并推进修订。拒绝发布不安装状态、不消费成功提交次数；原失效检查及重试行为保留。
- 产品 `map-combat-state.mjs` 明确原持久字段：incoming、attack、ordinary、eventSequence、pursuitIntents、slow/stun/seal、applicationSequence、playerEffects。单 Tick source/outcome/error/movement/dispelMorph 等结果仍交给宿主，不能隐式遗留到下一调度批次。
- 产品 `map-combat-phases.mjs` 保留原 body reset/位置采样、运动 → 出伤 → 来袭并提交私有来源 → 控制/雾反馈 → 普通反馈，以及最后驱散/随机状态合成。20ms、技能节点、概率、控制时长与叠加规则均未修改；控制处理函数与固定基线逐字一致。
- `MapCombatRuntime` 继续提供原宿主接口、准入、body change、传送和 close 协调。初始 `playerStep` 仍收到原样的可写私有外层记录；不能将已冻结的提交记录直接交给它。后续 Tick 仍使用前一私有 Tick 的完整结果。

body change 与传送的状态记录在地图提交前准备；地图发布失败时保留旧记录，成功后安装。跨图 ticket 仍携带原 controls，原关闭后的 getters、清理顺序、序号保留行为不变。接口仍要求受信任、同步、不重入的宿主；本批没有承诺任意外部存储或抛错安装回调的自动回滚。

## 新增验收

- 中性 LRSS 用例逐阶段注入失败，验证地图和提交记录均不变；另验证持久投影失败、外部发布拒绝、重试只安装一次、序列固定、临时字段不进入提交记录以及 stale 拒绝。
- 固定基线 v5 对照使用 SHA 校验的原 M8.7 三图及原 M8.6 玩家内容，通过各自实现的原内容准入；最初测试误混用 v4 玩家内容，由原校验拒绝，已修正测试装配，未放宽校验。
- 222010100/200020000/200030000 各 640 Tick，实际触发 slow/stun/seal，共 1,920 Tick、1,929 个状态检查点；逐 Tick 比较完整 runtime、可观察战斗状态及结果。覆盖拒绝 8 Tick 批次、控制期间拒绝后重试同图传送、关闭。
- 此用例显式设置交战上下文和固定玩家初始位置，仅作为确定性状态对照，不冒充自然浏览器战斗；内容、技能和 RNG 规则均使用原实现。

完整验证结果：

- `npm run test:runtime`：533 通过、0 失败、1 历史夹具跳过。包括已有宿主 Portal/NPC/Banish/Dispel 等回归、四图 1,280 Tick 战斗对照及三图 14 检查点生命周期对照。
- `npm run test:migration`：11 通过；122 图 78,080 步运动对照、生产依赖边界和原 worker +16 KiB 门禁通过，预算未放宽。
- `npm run build`、`npm run check:msc`、`npm run pwa:verify` 通过；123 图 / 7,626 资源交接组合、框架 pin 和 MSC 产物保持合同。
- `npm run test:comparison`：原版与当前版在 Chromium 153.0.8010.12 各通过 7 项真实流程：初始安装/11 NPC、三条城市往返、Retry、移除旧出口、C/X/V 后保留方向键。6,249 条非 Presentation Content 一致；未使用定位钩子或替换时钟。
- 右侧本地 PWA 在重建后刷新，已显示实际游戏画面，DOM 的 product/presentation 为 ready、renderer 为 installed。
- 控制处理函数文本一致；原快照、MSC、产品内容和成本门禁均未改写。`git diff --check` 通过。

证据：[本批目录](evidence/combat-state-20261212/)、[控制技能差分](evidence/combat-state-20261212/control-comparison.json)、[浏览器对照](evidence/combat-state-20261212/comparison.json)、[验证清单与摘要](evidence/combat-state-20261212/verification.json)。CI 仅添加本批差分 JSON 收集路径，远程 CI 未执行。

## 剩余范围

MapCombatRuntime 的产品会话接口仍存在；细粒度 Actor 状态、SkillExecution/阶段能力授权、Avatar residency/Portal 异步准备及独立公共 Handler/Map/Slot API 尚未完成。`CommittedState` 是适配器级状态持有原语，不是已冻结的 Combat 领域 API。显式 Slot 再次出生仍未实现或启用。

四项历史夹具缺口仍在；没有以本批通过替代完整历史 npm test、MSC 全套、123 图逐图浏览器、全技能像素、长期 soak、Android 真机或远程 CI。

用户要求的本地 PWA 服务运行于 `http://127.0.0.1:4174/`，已在右侧打开；原 4173 服务未动。三批修改均未提交，没有推送或远程部署，未修改原工作区。
