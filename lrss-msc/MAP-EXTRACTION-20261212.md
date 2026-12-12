# 地图候选与驱动提取

日期：2026-12-12。工作区为 `C:/Users/lithd/.codex/worktrees/isolated-20261211/adventure-island`，分支 `design/lrss-msc`，开始基线 `84d6b873cb6504afe65f15163bbeb595d68fb889`。本批不启用封存试验，不改变产品内容、玩法、数值或预算。

## 核对结论与批次

按 HANDOFF、REPAIR、AUDIT、DESIGN §30.5/30.6/33、ADR-006/007 和原实现划分：MapSession 同时管理逻辑候选、原缓存、NPC sidecar、表现身份和发布；MapCombatRuntime 同时管理批量推进、修订检查及具体战斗阶段。将整个文件搬进 LRSS 会把产品 policy、Plan schema 和 Renderer 合同一起搬入，不构成泛化。

本批验收范围是逻辑地图候选的隔离/提交、战斗 Tick 批次协调，以及现有固定人口的 Slot 查询。各项已接入原运行链，不引入新的运行入口。

## 已实施边界

- 根 `lrss/map-runtime.mjs` 持有每份逻辑 runtime 的唯一协调实例与执行所有权标记。准备时复制草稿和所有权，工作成功后校验、预分配安装值、冻结候选；提交前检查来源状态和所有权；外部发布失败不安装或消耗候选。
- 游戏 `lrss-map-runtime.mjs` 提供原状态 schema、验证、复制、冻结、指纹、安装字段与 Slot 解释。Mob 运动、AI、技能随机数、原快照格式和完整 admitted population 校验保持原实现。原 `map-attack-runtime` 兼容入口委托此协调实例，嵌套攻击的所有权也跟随私有草稿。
- `MapSession.active.map` 接入 LRSS 候选准备。原 `active.runtime` 指向同一份状态；渲染场景、NPC、缓存、场景 epoch 和最终发布顺序继续由游戏会话管理。
- 根 `lrss/tick-driver.mjs` 持有修订号、关闭状态，协调批量私有 Tick、提前结束、输入指纹、失效检查与单次发布。游戏仍提供最大追帧数、20ms 步长、阶段 reducer 和状态安装。玩家出伤 → 怪物普通攻击/技能 → 入伤的原顺序未调整。
- `Handler.currentMap` 跟随已发布的 `active.map`，准备失败不切换；原 `Handler.map` 兼容访问器保持不变。同图保留逻辑状态协调实例；跨图返回使用原缓存恢复的 runtime，保留原 generation 与生命身份，不伪造同一 JavaScript 对象身份。
- `slots` 为按原 placement 派生的不可变查询数组。占用使用 Mob instanceId；dying 不提前释放，提交 retired 才显示空位。原 retired 记录仍在快照中；原召唤物保持自己的归属，不纳入预置 Slot。没有新增复用、手动生成或自动再生。

这些是受信任产品适配器使用的接口，尚不是冻结的公共 ABI。`executionOwner` 是原攻击所有权标记，Map 协调器没有复制玩家技能/入伤/控制状态的另一份权威。

## 提交与失败语义

沿用原提交范围：Map 候选中的 Mob、时钟、RNG、攻击所有权先保持私有；MapSession 的 NPC、绑定及绘制候选在原发布边界协调；TickDriver 最后安装战斗会话结果。Resolver/校验/预检失败丢弃候选，外部发布抛错则保留原状态，输入改变或来源修订变化拒绝过期提交。准备期间已经独立提交的 Avatar 运动不回滚。

本批没有增加外部存储事务、异步 Resolver 或发布回调重入支持。发布回调和适配器安装仍需遵守原同步、不重入、安装阶段不抛错的合同；不能将任意外部副作用宣称为可回滚。

## 验证

- `npm run test:runtime`：530 通过、0 失败、1 跳过；跳过仍为独立历史 M8.6 handoff 夹具。新增固定基线差分及 Handler/Map/Slot 回归计入其中。
- `npm run test:migration`：8 通过。包括不依赖 Adventure schema/20ms 的核心协调测试、原 122 图 × 640 步 = 78,080 步运动对照，以及未放宽的原 worker +16 KiB 增长门禁。
- 固定基线差分：200010000、200030000、222010401、230030100 四张原 v4 地图各 320 Tick，共 1,280 Tick / 1,292 次状态比较。使用相同随机数与输入，比较 runtime、入伤、玩家攻击、普通攻击反馈、控制状态、序列、绑定、排序与诊断；覆盖原 V、八 Tick 批次拒绝、末 Tick 抛错、同图传送、目标发布失败及跨图缓存返回。
- `npm run build`、`npm run check:msc`、`npm run pwa:verify` 通过。123 图 / 7,626 个资源交接组合通过原成本校验；MSC 生成产物没有变更。框架 pin 仍为 `069ae58ec8ce11bbbc15a10ad9919d8c0d395d59`。
- `npm run test:comparison`：冻结原 worker/组件与当前版本在真实 Chromium `153.0.8010.12` 中各通过 7 项流程：初始安装与 11 NPC、三条城市往返、Retry、旧出口、C/X/V 后持续方向键。6,249 条非 Presentation Content 一致；没有定位钩子或模拟时钟替换。
- 原控制状态 reducer 和 combat Tick reducer 与固定基线文本一致；`tests/fixtures/` 原快照未变更。没有改伤害、CR-01、1500ms 保护、技能节点、缓存 TTL 或安装预算。

证据：[本批目录](evidence/map-extraction-20261212/)、[状态对照](evidence/map-extraction-20261212/state-comparison.json)、[浏览器对照](evidence/map-extraction-20261212/comparison.json)、[验证清单](evidence/map-extraction-20261212/verification.json)。完整本地日志为 `.work/lrss-map-batch-*`。

差分参考始终从固定基线 Git 对象读取全部依赖，临时 bundle 和输入摘要写入 `.work/lrss-map-extraction/`，不刷新 `tests/fixtures/` 原快照。CI 继续使用 `fetch-depth: 0`，增加收集本批差分 JSON；远程执行尚未发生。

本批没有重跑 MSC 全部 246 项或完整历史 `npm test`；MSC 的 3 项历史素材跳过仍待补齐，加上系统的 1 项，共 4 项历史未验收。四张 v4 地图的逐 Tick 差分不覆盖所有 v5 技能轨迹；本轮原系统回归涵盖已有 v5 用例，但不等于全部技能像素或浏览器战斗等价。

## 后续批次

1. 从 MapSession 分离逻辑地图选择、缓存交接与可选表现 sidecar 协调；缓存 TTL/容量、内容兼容及 NPC 采用仍由产品提供。继续覆盖同图身份、目标拒绝、准备期间的新 Avatar 配置及缓存失效。
2. 分离 MapCombatRuntime 的已提交状态容器与玩家/怪物阶段能力。当前 slow/stun/seal、技能家族、伤害和 CR-01 仍是原游戏策略，不能以改名方式移进核心。
3. 进一步收敛 Avatar residency、Map 生命周期和只读外部查询；当前适配器仍可直接操作兼容 runtime，不宣称完全封装。
4. Slot 显式移除/再次出生属于尚未实现的设计能力；需要独立身份与快照迁移方案，不能用本批空位查询推导已支持再生，也不能自动启用到原游戏。

完整历史套件、四项历史夹具跳过、123 图逐图浏览器、全部技能像素、长期 soak、Android 真机与远程 CI 都不能由本批有限差分替代。未推送或部署。
