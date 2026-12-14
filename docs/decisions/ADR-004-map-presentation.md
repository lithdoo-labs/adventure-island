# ADR-004：Map Presentation 与非 Actor 世界显示对象

状态：PROPOSED — 根据 main 的 M8.7 实际实现补充  
适用范围：MapDefinition、MapInstance、WorldDepth 与表现适配  
依据：main 的 M8.7 DR-01–08、NPC plan/runtime/projection、ms-npc、ms-field、WorldDepthPlan v2、Free Market Test Hub

## 决策

**地图中的可见对象不必都是 Actor，也不必都是具有游戏逻辑的 MapObject。** 首批将世界内容分成三个语义域：

1. **Actor**：有独立生命身份及角色式运动/身体/动作/碰撞能力的运行实体，如 Avatar、Mob，以及符合能力条件的 SummonedActor。
2. **Gameplay MapObject**：固定或区域性的世界逻辑对象，如 Trap、AreaEffect、Turret/机关；其是否能攻击、阻挡、触发或查询，必须由对应能力明示。
3. **MapPresentationItem**：只参与地图世界呈现与深度排序的对象，如 NPC 显示、普通 Obj、背景/前景装饰及视觉流动对象。它们可以有位置、动作相位、名称/标记和资源生命周期，但不因此获得 Actor 或 Gameplay MapObject 能力。

Map 可拥有/协调这些不同集合；它们可以共享地图坐标、内容引用、资源服务和 WorldDepth 排序，不共享同一套生命、碰撞或交互语义。

## NPC 显示模型

M8.7 的 NPC 范围是纯显示：

- 地图放置身份以 mapId + 原始 sourceIndex 稳定识别；sourceOrder 保留混合 life 列表中的原顺序。
- 多个放置可以引用同一 NPC 模板；模板身体/名称/资源定义共享，位置、相位、标记覆盖和视觉身份按放置独立。
- 位置按已采用的 Foothold 规则派生；flip、origin、身体帧、名称/称号、QuestIcon 显示语义、MapleTV 媒体/横幅属于显示计划。
- NPC 不进入 Mob population、MobSlot、Actor Registry、碰撞、选敌、仇恨、受击、死亡、召唤、任务资格、脚本或交互。
- 显示状态由当前 Map/Frame 的显示 owner 管理；Renderer 只消费已提交状态与资源租约。
- sceneEpoch/visualSerial 产生的 Render key 是视觉身份，不替代 placementId 或模板身份。
- NPC 的地图快照可以作为 Map cache entry 的独立 sidecar，与 MobSnapshot 共用地图缓存调度，但不修改 MobSnapshot schema，也不另获缓存名额。

未来若某类 NPC 增加自主移动、碰撞、受击或交互，不得直接把 M8.7 的 NPC display plan 升格为 Actor。必须为新增能力建立独立定义、状态、身份和生命周期，再决定是否实现 Actor 能力。

## 普通地图 Obj 与视觉流动

main 的 Obj flow 实现将源 flow/rx/ry 解释为可重复绘制的视觉运动，使用地图边界计算复制范围并有复制数量预算。它是显式产品采用，**不是 Actor Movement、Foothold 运动或碰撞力**。渲染时钟/相机采样不能改变 Map 的逻辑位置或接触状态。

因此，地图静态内容、可视流动、地形碰撞、Portal 逻辑应保持不同定义与消费者；共享源记录不意味着共享运行状态。

## 深度与顺序

Actor、Mob、NPC 和其他 MapPresentationItem 可以使用统一的 WorldDepth 排序关系，但排序键只决定绘制顺序，不产生碰撞、所有权或交互权限。

M8.7 的 WorldDepthPlan v2 为 NPC 加入 compatibility stamp 与逐放置 order key，并要求 NPC capability、NPC plan v1、depth v2 成套校验；旧 Field 读取器不能忽略未知能力后继续宣称内容有效。此为 Adventure 兼容计划合同，不直接成为 lrss-msc 公共 schema。

## 现有实现依据与边界

- systems/adventure-map/npc-plan.mjs：NPC map plan、placement identity、资源闭包、帧时序与 world order key。
- npc-runtime-state.mjs、npc-projection.mjs、npc-map-session.mjs：纯显示状态、投影、视觉身份与 Map session 集成。
- components/ms-npc：独立身体/名称/标记/TV 资源准备与绘制。
- components/ms-field/src/validate.mjs：允许 ms-npc 作为 world item body，使用 origin anchor；这只是表现树准入。
- components/ms-map-adapter/src/obj-flow-geometry.mjs：Obj flow 的显式视觉采用和有界复制几何。
- design/architecture/M8.7-FINAL-ACCEPTANCE.md：M8.7 DR-01–08 本地关闭；未部署、未 promotion 正式 FSDB，NPC 交互明确排除。

## 首批验收条件

1. 同模板多个 NPC 放置拥有不同业务 placement identity、显示相位和视觉 key，但共享模板/资源定义。
2. NPC 不出现在 Actor/Mob/Slot/Combat 查询中，不因名字、标记或画面可见而获得交互能力。
3. NPC、Actor、Mob 和静态 MapPresentationItem 可按稳定 WorldDepth 顺序绘制；排序不会改变逻辑位置或碰撞。
4. NPC 状态/资源准备失败只影响对应显示消费者，不改变 Map、Actor 或战斗事实。
5. NPC sidecar miss 不丢弃有效 Mob snapshot；返图建立新视觉身份，不复活旧 Render key。
6. Obj flow 的视觉复制不会改变 Foothold、Actor MovementState 或接触事实。

## 后续待定

- lrss-msc 是否首版支持 NPC 纯显示；不影响 Actor/Movement 首批核心切片。
- Gameplay MapObject 与 MapPresentationItem 是否采用统一静态内容容器，仍需由 FSDB/profile 实际消费需求决定。
- NPC 交互若未来加入，应由独立业务/交互层设计，不沿用 M8.7 显示合同作为权限系统。
