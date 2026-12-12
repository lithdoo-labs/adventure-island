# 独立宿主跨图、缓存与控制携带验收

日期：2026-12-12。仅使用隔离工作区 `C:/Users/lithd/.codex/worktrees/isolated-20261211/adventure-island`，分支 `design/lrss-msc`。原实现对照固定为 `84d6b873cb6504afe65f15163bbeb595d68fb889`。本批承接 [主链批次](MAINCHAIN-20261212.md)，没有修改内容、冻结快照或预算，没有启用封存双图试验。

## 本批验收项

1. **无表现的逻辑地图生命周期。** `logical-map-lifecycle.mjs` 接入现有根 `MapLifecycle` 和产品 `map-lifecycle-policy.mjs`，接管独立宿主的活动地图、业务修订、缓存、清理及关闭。初始 runtime 直接登记，不再分配地图。跨图必须传入创建初始 runtime 的原 allocator，失败预留产生的 generation 空洞不回收。缓存里不存 Avatar、Body 或控制状态，不引入 NPC/视觉 sidecar。
2. **同一 Avatar 的同步交接。** 独立宿主复用根 Handler residency、写能力、`prepareHandoff` 和原战斗取消。目标地图、战斗与到达记录先私有准备；外部发布成功后，依次安装地图/缓存、源取消状态、目标 Combat 和 Avatar 到达状态。发布失败前不改变源权威，发布后的安装没有虚构补偿回滚。原 MapLifecycle 拒绝后会丢弃候选，重试须重新准备；不会误用可重试 Tick 的语义。
3. **异步内容准备边界。** `loadTransfer` 使用 `Handler.transfers` 的代次/取消作用域；宿主注入原内容准备函数。加载期间可继续源 Tick，加载后使用最新移动与 facing 调用原 `planCrossMapPortalCommit`。父取消、旧结果、新请求、关闭、同图传送导致的 contextRevision 变化和发布拒绝都有确定边界；旧请求的取消不影响新请求。它不自选 Portal、资源或放逐目的地，也不提供墙钟/自动循环。
4. **产品控制携带共用。** 原生产 `portal-handoff` 与独立宿主共用 `portal-control-carry.mjs`，沿用原减速、眩晕、封印、放逐 arrival effect 与 applicationSequence 规则。放逐时长使用既有动作累计函数；原 affected 帧、持续时间、取消与源结算顺序不变。所有规则仍在 `projects/world-travel`。
5. **独立可运行入口。** `npm run lrss:host:roundtrip` 从现有原 FSDB 构建输入，运行 160 Tick，在第 30 / 90 Tick 通过显式原 Portal 命令往返 `200010000 → 200000000 → 200010000`。第二次交接恢复 generation 1，Avatar 身份保持。输出 `.work/lrss-transfer/host-roundtrip.json`。这是命令行逻辑宿主，不是新浏览器玩法；默认 `npm run lrss:host` 单图入口仍保留。

## 差分与故障覆盖

- 三图真实 Portal 关系 `200010000 / 200000000 / 200000100`，分别在保留、容量淘汰、TTL 过期配置下运行，逐 Tick 对照固定 Git 原实现。共 1,245 Tick、1,272 个状态检查点；比较逻辑身体、移动、完整地图、持续攻击、来袭、普通攻击、控制、共享事件序列和缓存。
- 覆盖已提交正命中后的跨图结算、dying 在返回后按原 900ms 时间退休、源 Tick 使已准备交接过期、拒绝发布、重新准备、重复提交、旧 residency 访问、缓存清理及关闭。过期配置下已清理的条目返回 `absent`，未被清理但过期的条目返回 `expired`，与原策略一致。
- 10 种异步/故障场景：加载失败、父 signal 取消、已取消父 signal、后请求覆盖、加载期间继续 Tick、准备后取消、旧票据取消、新场景关闭、源同图传送、发布拒绝。受控 Promise 用于可重复故障注入，不冒称浏览器自然触发这些情况。
- v5 四种控制携带对照：减速 `222010100 → 222010000`，眩晕 `200020000 → 200010000`，封印 `200030000 → 200020000`，原 129/4 放逐 `211010000 → 211000000`。验证缺种子拒绝、携带剩余时长、目标 runtime、来袭状态及到达后 Tick。前三种为明确的已生效控制夹具；不宣称自然获控。放逐使用原绑定目标与 affected clip。
- 上批六类 900 Tick 主链与生产的固定基线交接/取消/异步顺序测试一并重跑。`npm run test:host` 现在选择全部四个独立宿主测试，而不只旧单图测试。

本批开发中只修正新增测试/示例的假设：将退休检查延后到原 900ms 之后、区分已清理的 absent 与尚存的 expired、Portal 数字 ID 与字符串 mapId 比较时转换类型。没有放宽既有断言、刷新原实现快照或调整预算。

## 最终验证

- 系统 539 通过、0 失败、1 历史跳过；迁移 24 通过；独立宿主专项 4 通过；MSC 246 通过、3 历史跳过；内容 20 通过。
- 构建、MSC 产物重建一致性、123 地图 / 7,626 资源组合及原预算门禁通过。
- 原新 Chromium 各 7 流程通过，6,249 条非表现 Content 一致；覆盖初始自由市场/11 NPC/TV、三条城市往返、Retry、旧出口移除和 C/X/V 后持续方向输入。使用真实按键、时钟和资源，不替换时钟或注入定位。
- 右侧本地 PWA 刷新后经历安装空白，随后显示自由市场；product/presentation 为 ready，renderer 为 installed。没有为加载延时修改产品。
- 当前 bundle：`loomrealm-pwa-sha256-87dfc2771be0e95aed9ed7e510355afbed77d8f42fb86e104c3446b982ef532b`。日志、原输入哈希、源码哈希、轨迹与原新截图在 [证据清单](evidence/transfer-host-20261212/verification.json)。CI 仅补充证据路径，远程 CI 未执行。

生产 worker 1,429,122 字节，固定原 worker 1,412,799 字节；增长 **16,323 / 16,384** 字节，余量 **61** 字节。独立宿主不进入生产 worker；本批生产增长来自共用控制携带函数，预算未放宽。后续生产扩展仍需先处理重复与体积。

## 整体进度与未覆盖范围

本批关闭独立宿主的逻辑跨图、缓存恢复、异步准备取消和原控制携带验收项。加上前批，原规则 Body/Action → 持续 SkillExecution → 取消/结果 → 同一 Avatar 跨图/返回已能脱离 AdventureSubsystem 和 MapSession 装配运行。

- MSC 生产源码归属及原游戏入口/内容恢复已验收。
- Handler、Map、residency、能力作用域、动作/执行、业务适配与迁移已有生产和独立宿主证据；公共 API 尚未冻结，旧低层兼容入口仍存在。
- 独立 Map/Body/Appearance 定义、独立 PlayerSkill/MobSkill 双 Registry、完整 MobSkill 受控能力、不同业务结果的通用合同、动态 Slot/显式再次出生及统一 Transfer 公共 API 仍未完成。
- 独立宿主仍不包含 NPC sidecar、资源发布和自动 Portal 碰撞调度；生产游戏继续承担这些职责。当前原 Portal planner 的兼容输出仍含 renderRoot，独立宿主不安装它；不能据此声称迁移定义已完全脱离产品表现 schema。
- 四项历史夹具跳过、完整历史 game suite、远程 CI、123 图逐图浏览器、全技能像素、长期 soak、Android 真机均不计为本批通过。

这是一批有明确范围的验收，不是 LRSS 全部泛化或可发布资格；不以新增模块、测试数量推导完成百分比。十批改动仍未提交，未推送或远程部署；原工作区及原 4173 服务未动，本地预览沿用 4174。
