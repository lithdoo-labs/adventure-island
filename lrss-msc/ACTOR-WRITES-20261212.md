# Actor / SkillExecution 准入与受控写入

日期：2026-12-12。工作区 `C:/Users/lithd/.codex/worktrees/isolated-20261211/adventure-island`，分支 `design/lrss-msc`，固定原实现 `84d6b873cb6504afe65f15163bbeb595d68fb889`。

## 本批边界

按设计第 7 节及 ADR-001，Actor 能力不拥有玩家技能规则。本批收敛控制事件发起的技能准入与身体变化取消，保留原 `presentation.activeCast`、攻击 cast 及 Combat 状态权威，不另建第二份执行状态或定时器。

- 根 `actor-capabilities.mjs` 统一查询和写入授权的同步生命周期；`createActorQueries` 保留 read 接口，`createActorWrites` 提供按名称授予的 write 接口。能力集合在创建时固定，授权只消费一次，外图、未知操作、退出作用域后的调用均拒绝。异常退出同样关闭能力视图。
- Handler 将写能力绑定到创建时的 Avatar residency，每次调用前检查仍有效；离图、返回、关闭使旧授权失效。无 MobPlan 的历史地图没有逻辑 Map，该兼容入口只允许当前确实没有 Map/residency 的 Handler 使用；首次建立 Map 或关闭后失效。正式地图不能利用 null 目标绕过绑定。
- 产品 `avatar-skill-admission.mjs` 保留按键解析、时钟结算、stun/seal、readiness、travel、身体/地图限制及原 admitSkill 策略。四个受控操作为应用身体/动作准入、接入攻击、身体变化取消、发布表现；它们仍调用原产品实现。
- Subsystem 用最新宿主 getter 注册能力。时钟必须先结算；随后原顺序为产品准入、applyAdmission、Combat/旧攻击准入、身体变化取消、publishPresentation。拒绝时的控制事件消耗或 Portal fallthrough 与原代码一致。
- 授权不是业务技能批准，也不是整体事务。原入口在表现发布前已更新动作/攻击；如果后续步骤失败，先前已完成的写入必须保留。原 Map/Combat 候选、Portal 拒绝发布及重试/回滚边界没有重新定义。

查询和写入都面向受信任同步适配器，不能跨 await 保留可调用能力；异步函数返回后能力即关闭。本批不提供恶意代码安全沙箱、任意字段 setter 或通用技能脚本。

## 验证方法与修复

新增对照从固定 Git 提交逐字提取原 Subsystem 技能事件块，与当前产品模块和实际 Subsystem 能力绑定运行同一组受控端口。32 个场景比较完整调用顺序、输入、最终状态与错误：正常攻击/变身、正式和旧攻击 owner、无 Map 变身、未知/重复/释放事件、控制/资源/travel 拒绝、时钟后最新输入、产品拒绝，以及各个操作失败后的已完成写入。它验证协调语义；真实技能算法由原系统/浏览器回归覆盖，不能把端口场景当作全技能实战验证。

中性边界用例验证外图、未知操作、固定能力集合、单次消费、异常关闭、离图后返回、调用内离图、跨 await、Handler 关闭及无 Map 兼容失效。已有查询用例同时覆盖共享生命周期实现。

本批回归曾发现两项问题，均通过实现修复处理：初版 worker 超出原 +16 KiB 门禁；合并重复能力生命周期和重复产品准入参数后，最终增长 16,326 字节，预算仍为 16,384 字节。初版错误要求无 MobPlan 旧地图也有 residency；增加受 Handler 生命周期约束的兼容入口后，原“C changes the scene body”断言通过。没有修改该断言、原内容快照或预算。

## 最终验证

- `npm run test:runtime`：534 通过、0 失败、1 历史夹具跳过。包括原宿主真实技能/控制/取消断言和无 MobPlan 变身回归。
- `npm run test:migration`：21 通过；包含本批 32 场景固定基线对照及授权边界用例。122 图 78,080 步原运动对照通过。
- 已有四图 1,280 战斗 Tick、v5 三图 1,920 控制 Tick、生命周期三图 14 检查点、异步准备 15 场景及最终交接 17 场景重新通过。战斗当前侧仍使用上一批真实 residency 查询授权。
- `npm run build`、`npm run check:msc`、`npm run pwa:verify` 通过；123 图 / 7,626 资源组合与原框架 pin 保持，worker 增长 16,326 字节，未放宽任何预算。
- `npm run test:comparison`：Chromium 153.0.8010.12 原新各 7 项通过，覆盖安装/11 NPC、三条城市往返、Retry、旧出口及 C/X/V 后方向保持；6,249 条非表现内容一致。使用真实键盘、时钟和资源，没有运行时定位钩子。
- 右侧 4174 预览已刷新并可见自由市场人物、电视和传送门；product/presentation 为 ready、renderer 为 installed。最终 bundle 为 `loomrealm-pwa-sha256-b8cc953a7bcce8dde6c88eb05880cba174b44338bf9f9854c665b98b0d278abc`。
- 原冻结夹具、Content、MSC、skill-presentation、player-attack-state/runtime 与预算检查脚本未改变，`git diff --check` 通过。CI 只追加证据路径，没有执行远程 CI。

证据：[本批目录](evidence/actor-writes-20261212/)、[准入协调对照](evidence/actor-writes-20261212/admission-comparison.json)、[浏览器对照](evidence/actor-writes-20261212/comparison.json)、[验证清单与文件摘要](evidence/actor-writes-20261212/verification.json)。

## 剩余及未覆盖

本批只接入控制事件准入及其身体变化取消。Tick 中的到期/驱散、传送准备取消、MapCombatRuntime 的低层兼容入口仍由原产品候选协调，尚未统一为全部必须经过受控写入的公共 API。Mob SkillExecution、持续执行的跨阶段能力、完整 Actor/Handler/Map/Slot API、表现状态归属及显式再次出生仍待后续批次。

四项历史夹具缺口保留。完整历史 npm test、MSC 全套、远程 CI、123 图逐图浏览器、全技能像素、长期 soak、Android 真机未由本批验收覆盖。

七批修改未提交，无推送、无远程部署。原工作区及原 4173 服务未修改；本地 PWA 沿用 4174。
