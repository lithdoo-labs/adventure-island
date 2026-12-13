# LRSS 逻辑运行接口

> 目录迁移说明：自 M3.7 起，唯一实现和正式 v1 入口位于 `src/simulation/`。本目录 `lrss/` 仅保留公开入口 `index.mjs` 和 `index.d.ts` 的兼容转导出、`PUBLIC-CONTRACT.md` 与本说明文档；不要在这里新增第二份运行时代码。根包 `lrss-msc` 与子路径 `lrss-msc/simulation` 均解析到 `src/simulation/index.mjs`，类型均解析到 `src/simulation/index.d.ts`。

公共合同、版本和宿主运行说明见 [PUBLIC-CONTRACT.md](PUBLIC-CONTRACT.md)，类型入口为 `index.d.ts`，完整交付验收见 [DELIVERY-ACCEPTANCE.md](../lrss-msc/DELIVERY-ACCEPTANCE.md)。统一验收命令为 `npm run test:delivery`。

`index.mjs` 与根包导出的对象相同。`Handler` 持有 Avatar 的权威移动状态、原 MapSession 驱动和战斗驱动；候选只在原宿主提交成功的边界安装。`src/simulation/movement/` 从原游戏搬迁地面、水域、绳梯、输入与固定步调度算法，没有新写移动规则。

`projects/world-travel/systems/adventure-map/subsystem.mjs` 使用本 Handler。原地图内容准入、随机伤害、CR-01、技能、NPC、地图缓存和绘制发布继续由游戏适配代码执行；不在 LRSS 内定义 HP、固定伤害、三秒复活或替代怪物。

`map-runtime.mjs` 提供地图状态注册表及私有候选协调：隔离草稿及执行所有权、预先准备安装值、拒绝过期候选，并在宿主发布成功后安装。`tick-driver.mjs` 持有驱动修订号与关闭状态，协调一个调度批次中的私有 Tick、输入一致性和单次提交。状态 schema、Tick 步长、阶段顺序、随机数与技能规则由游戏适配器提供。

原 MapSession 的 `active.map` 是这个逻辑状态所有者，`active.runtime` 仍引用同一份兼容状态。Handler 的 `currentMap` 只跟随已发布的 MapSession；原 `map` 访问器继续返回兼容 runtime。`currentMap.slots` 是不可变查询值，由原 placement 和已提交人口派生：dying 仍占位，retired 显示空位但保留原人口记录；召唤物不冒充预置 Slot。通用 `Population` 另提供显式生成、退场和动态 Slot 合同；产品没有启用自动再生。

`map-lifecycle.mjs` 进一步持有活动逻辑地图、缓存交接候选、修订/关闭与最终安装。表现是可选的不透明 companion；产品的 `map-lifecycle-policy.mjs` 和 `map-session-presentation.mjs` 分别提供原地图/缓存政策与场景/NPC sidecar 协调。逻辑层不依赖 Renderer 或 NPC，实际游戏仍按原顺序共同提交逻辑与表现。

`committed-state.mjs` 持有由适配器预先构造的已提交状态记录，保留嵌套状态身份；`phase-driver.mjs` 在每 Tick 的私有 frame 上同步执行固定阶段序列。`TickDriver` 在外部发布前完成状态投影，发布成功后只安装准备好的记录。游戏 `map-combat-state.mjs` 明确持久字段，`map-combat-phases.mjs` 保留原运动、出伤、来袭、控制和反馈顺序，以及全部数值、随机和技能策略。

`preparation-lifetime.mjs` 由 Handler 的 `transfers` 持有，负责异步准备代次、当前取消信号与父 signal 监听释放。产品 `portal-preparation.mjs` 保留目标读取、资源/NPC 准备、源状态核验和最终提交策略；应用通过公共 Host 的 `prepareTransfer` 与 `cancel` 使用该生命周期。

`avatar-residency.mjs` 由 Handler 持有当前 Map 参与关系，Map 只取得可失效的 Avatar 移动查询；离图/关闭后旧访问不能读取玩家新位置。`prepareArrival` 预先准备到达记录，`handoff.mjs` 按产品提供的发布与安装步骤完成同步交接。产品 `portal-handoff.mjs` 保留兼容性、身体/控制/资源/表现计划和顺序。

`actor-queries.mjs` 提供一次同步阶段内有效的查询授权，Handler 将其绑定到当前 Avatar residency。正式 Combat 通过产品 `avatar-combat-queries.mjs` 查询私有 Tick 的出伤标量、接触几何和身体种类；完整表现/资源状态留在适配器。发布前仍检查 residency 与原输入 fingerprint。

`actor-capabilities.mjs` 统一同步查询/写入授权的生命周期，`actor-writes.mjs` 提供按名称授予的受控操作。Handler 将写入绑定到 residency；无逻辑 Map 的历史入口受 Handler 生命周期约束。产品 `avatar-skill-admission.mjs` 保留技能准入与身体变化取消规则及原有序写入，不引入整体回滚或第二份 cast 状态。详见 [准入与受控写入](../lrss-msc/ACTOR-WRITES-20261212.md)。

`Handler.withAvatarWrites` 同步消费当前 Map 的授权；产品 `avatar-execution-writes.mjs` 处理本 Tick 身体推进/到期/驱散，Combat 的能力只捕获自己的私有攻击 owner 和草稿。`portal-execution-writes.mjs` 准备原传送取消候选，最终 handoff 发布前复查源授权。驱散不取消已经接受的攻击，写能力也不改变原提交顺序。详见 [执行写入与整体估算](../lrss-msc/EXECUTION-WRITES-20261212.md)。

以上是适配器级接口，`runtime`、`executionOwner` 与 `prepare` 供原宿主协调使用，并不是面向不可信调用方的封装 API。应用使用 `createHost` 的数据与候选接口；`Actor` 持有唯一逻辑 Body/Action 载体，`Population` 提供显式库生命周期，兼容字段不成为应用调用参数。具体边界和验收见 [地图候选与驱动提取](../lrss-msc/MAP-EXTRACTION-20261212.md)、[生命周期分离](../lrss-msc/MAP-LIFECYCLE-20261212.md)、[战斗状态与阶段分离](../lrss-msc/COMBAT-STATE-20261212.md)、[跨图准备生命周期](../lrss-msc/PORTAL-PREPARATION-20261212.md)、[Avatar residency 与最终交接](../lrss-msc/AVATAR-RESIDENCY-20261212.md)及[Avatar 受控查询](../lrss-msc/AVATAR-QUERIES-20261212.md)。

执行 `npm run test:migration` 比较冻结的原运动实现与新实现的逐步状态并检查无产品依赖的协调能力；执行 `npm run test:runtime` 运行原游戏回归，包含固定提交 `84d6b873cb6504afe65f15163bbeb595d68fb889` 的地图/战斗差分，需要该提交的 Git 历史（CI 已使用完整历史）。原实现快照不更新。被否决的替代实现只保留在 `archive/rejected-lrss-pilot/`。


根 `action-state.mjs` 与 `skill-execution.mjs` 供原产品和独立无渲染宿主共同推进动作、节点与结果准备。World Travel 保留 Body/Action 规则及 DR-02 resolver；表现通过兼容适配接回同一逻辑，不增加第二份时钟。`npm run simulation:host` 运行独立最小宿主，`npm run test:host` 对照固定原实现。主链范围见 [主链验收](../lrss-msc/MAINCHAIN-20261212.md)。

独立宿主进一步复用现有 MapLifecycle 与产品缓存策略，使用 Handler residency/准备代次和原 Portal planner 协调异步加载、取消及同步交接。`npm run simulation:host:roundtrip` 运行原地图往返；源结算、目标控制携带、缓存恢复和旧授权失效均有固定原实现对照，见 [跨图宿主验收](../lrss-msc/TRANSFER-HOST-20261212.md)。

原逻辑到达与 Camera/Render 投影分离，用产品 `logicalMapInput` 提供不含 Render 树的宿主地图输入。`preparePortalTicks` 发布后开放原自动触发决策，`portalOnUp` 使用原 Up 准入，`preparePortal` 保留同图同步/跨图异步准备与显式同步发布。`npm run simulation:host:portals` 演示原 anchor 场景自动离图及 Up 返回。产品规则仍在 World Travel；公开定义与双 Registry 经产品准入适配，NPC/资源由 MapLifecycle companion 与原产品发布端口协调。历史 Portal 范围及证据见 [逻辑 Portal 验收](../lrss-msc/PORTAL-LOGIC-20261212.md)。

`definitions.mjs` 提供独立 Map/MobTemplate/Body/Action/用途几何数据；两个 Skill Registry 分别验证各自领域。MobTemplate 绑定记录精确技能 revision 和 Action，运行中的定义不受后续登记影响。`business-result.mjs` 提供事实、结果与私有业务候选；不引入 HP 账本或外部补偿事务。
