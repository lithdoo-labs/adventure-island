# ADR-006：Map 内部对象体系与所有权

状态：PROPOSED — Map 领域设计基线，待最小内容与运行场景验证  
适用范围：Handler、MapDefinition、MapInstance、Actor World、Gameplay World、MapPresentation、MapInteraction、MapSnapshot  
依据：DESIGN.md 第 17、32、33 节；ADR-001 至 ADR-005；Adventure Island main 的 M8.6/M8.7、map-session、map-state-cache 与 NPC sidecar 实现

## 背景

main 的 M8.6/M8.7 补充了两类重要证据：MobSkill 已有 Adventure 项目正例；NPC 已有独立纯显示运行状态。它们要求 Map 模型既能管理不同类别的地图内运行状态，又不能将所有可见/可交互对象合并为 Actor 或万能 MapObject。

同时，Handler 持有 Avatar、Map 管理 Mob、MobSlot 关联 MobTemplate、Portal 跨图事务和非活动地图快照等关系，需要形成一致的所有权模型。

本 ADR 只冻结领域分类、身份、所有权与生命周期约束，不冻结 class 结构、方法签名、Builder、事件 API、序列化 schema 或具体实现 package。

## 决策

**MapInstance 是地图范围的运行容器与协调边界，不是所有地图对象的统一父类，也不是所有相关状态的唯一所有者。**

Map 内部划分五个语义领域：

1. **Spatial World**：Foothold、Rope/Ladder、Seat、WorldBounds、MapEnvironment 和静态空间约束。
2. **Actor World**：本地图 Mob、SummonedActor，以及当前 Avatar 的受控引用/参与关系。
3. **Gameplay World**：Trap、AreaEffect、Turret/机关等具有游戏逻辑但不必具有 Actor 全套能力的对象。
4. **MapPresentation**：NPCDisplay、Static Obj、背景/前景装饰、VisualFlow 等纯地图显示对象及其显示状态。
5. **MapInteraction**：Portal、EntryPoint、触发条件及地图内连接状态。

Simulation、Combat、WorldDepth、Snapshot/Restore 是跨领域协调能力，不是第六类对象集合，也不因此拥有参与对象。

## 所有权规则

### Handler 与 Avatar

- Handler 是 Avatar 身份和生命周期的唯一所有者。
- Handler 创建/管理当前 MapInstance，并协调 Avatar 在当前地图的 residency。
- Map 只取得受限 Avatar Runtime Access，可在绑定期间查询位置、空间接触并通过 Avatar 受控能力参与模拟。
- Map 不创建、销毁、复制 Avatar，不保存第二份 Avatar MovementState/Body/Action 权威状态。
- Avatar 的位置、速度、身体选择、MovementProfile、玩家技能登记及玩家会话执行状态不进入 MapSnapshot。

### Map 与本地图实体

MapInstance 拥有并管理：
- 本地图 Mob 与符合 Actor 能力条件的 SummonedActor；
- MobSlotState 及 SpawnRule 的运行进度/占用；
- Gameplay MapObject 实例和其局部状态；
- PortalState；
- MapPresentation 的运行状态与显示身份；
- 明确声明属于本地图且可恢复的其他状态。

MapInstance 不拥有：
- MapDefinition、MobTemplate、BodyDefinition、SkillDefinition 等共享定义；
- Handler 或 Avatar；
- Skill Runtime / Combat Runtime 的跨对象执行权威；
- Renderer、DOM 或物理资源传输状态。

### 定义、Slot 与 Mob

- MapDefinition 使用稳定 mapId；bootstrap key 只是启动/兼容别名。
- MapInstance 具有独立 mapInstanceId 或等价 generation identity。
- MobTemplate 是共享、不可变定义，不保存 Mob 实例状态。
- MobSlotDefinition 描述出生位置和空间约束；MobSlotState 保存当前占用与出生代次。
- SpawnRule 将 Slot 与可准入 Template 关联。
- 首批一个 Slot 默认一个 Template，同时最多容纳一只 Mob。
- Spawn 由 Map 协调并验证 Slot、Template、空间和资源条件。
- Mob 退役释放 Slot；再次出生必须分配新的 Mob Identity。SlotId、TemplateId、placementId 和位置都不能代替 Mob Identity。
- 首批不要求动态创建 Slot；未来动态 Slot 由当前 Map 管理，不修改共享 MapDefinition。

### Actor、Gameplay Object 与 Presentation

- Actor 是 ADR-001 的共同能力契约，不要求继承父类。
- Mob 和符合独立身份/身体/运动/动作能力要求的 SummonedActor 属于 Actor。
- Trap、AreaEffect 等默认属于 Gameplay World，不因有攻击或区域效果而自动成为 Actor。
- M8.7 NPCDisplay 属于 MapPresentation，不进入 Actor Registry、Mob population、MobSlot、碰撞、选敌、仇恨、受击、死亡、召唤、任务或交互。
- MapPresentation 可以有位置、显示相位、名称/标记、媒体与资源生命周期；这些不构成 MovementState、BodyDefinition、ActionState 或交互许可。
- Projectile 不在本 ADR 中冻结为 Actor 或 Gameplay MapObject；按真实身份、独立运动/碰撞能力和生命周期重新评估。

### WorldDepth

WorldDepth 是跨领域的 Presentation 排序投影。Actor、Gameplay Object 和 MapPresentationItem 可以提供排序输入，但排序结果：
- 不改变世界位置或运动历史；
- 不改变碰撞、命中或交互资格；
- 不改变对象类别、所有权和生命周期；
- 不成为逻辑状态的反向输入。

Obj flow 等视觉复制/流动属于 Presentation，不是 Movement 或地图物理。

### Portal 与跨图事务

- PortalDefinition、EntryPointDefinition 属于 MapDefinition。
- PortalState 属于对应 MapInstance。
- Portal 负责触发/连接事实，不自行切换 Handler.CurrentMap。
- Handler 协调目标地图准备、源地图快照捕获、Avatar 到达准备和最终切换提交。
- 准备失败时保留源 Map 与 Avatar 的有效绑定；准备期间更新的 Avatar 配置不得被旧候选覆盖。
- 离散传送必须重置连续运动/接触历史。
- MapTransition 首批是 Handler 管理的一次事务，不要求成为长期 Map 子对象。

### Snapshot 与 Sidecar

- MapSnapshot 是非活动地图局部状态的不可变值，不是后台运行的 MapInstance。
- MapSnapshot 可包含 Mob/Behavior/Combat/MobSkill 状态、MobSlot 占用与出生代次、Gameplay MapObject 状态及明确声明可恢复的 Map 局部状态。
- Avatar 会话状态和 Renderer/DOM 状态不进入 MapSnapshot。
- MapPresentation 可恢复状态使用独立 Presentation Sidecar；可以与 MapSnapshot 由同一 MapCacheEntry 协调，但必须有独立 schema、兼容戳、校验和恢复结果。
- Presentation sidecar miss 不得丢弃有效 Map/Mob Snapshot，不得改变 Mob Snapshot schema 或占用 Mob 名额。
- 只恢复定义兼容且身份有效的状态；不兼容时按 Handler 策略创建新 MapInstance，不静默拼接旧状态。
- 有效恢复应保留需要延续的 Mob/Slot 身份关系；新建地图则分配新的实例身份。

### Skill 与 Map-owned 产物

- PlayerSkill 与 MobSkill 定义领域保持独立，遵循 ADR-005。
- Skill Runtime 协调 SkillExecution；MobSkillBinding 属于 MobTemplate，选择/冷却等实例状态属于对应 Mob。
- SkillExecution 不拥有其生成对象的后续生命周期。
- 召唤 Actor、AreaEffect 或其他 Gameplay Object 创建成功后取得独立身份，由 MapInstance 管理后续推进和退役。
- AttackExecution/Combat Runtime 保留各自执行权威；Map 提供地图空间、Actor 与目标上下文，不复制执行状态。

## 明确不做

- 不建立强制继承的 MapObject / WorldObject 万能基类。
- 不让 Map 拥有 Handler 的 Avatar。
- 不把 NPCDisplay 升格为 Actor。
- 不把 WorldDepth 排序当作碰撞、交互或身份系统。
- 不把 MobTemplate、MobSlotDefinition 或 Definition Catalog 当作运行实例。
- 不将 Avatar 会话状态复制进每张 MapSnapshot。
- 不把 Adventure M8.6/M8.7 的 Plan、Snapshot 版本、缓存预算、时钟或 Renderer ABI 直接定义为 LRSS 公共契约。
- 不在本 ADR 中冻结 Projectile 的最终类别或所有 Gameplay Object 的统一快照策略。

## 首批范围与验收条件

首批范围：
1. 一个 Handler、一个 Avatar、一个活动 MapInstance；
2. MapDefinition 与 MapInstance 分离；
3. Spatial Definition 提供运动/碰撞环境；
4. 一个预置 MobSlot、一个默认 MobTemplate、一个 Mob；
5. Mob 退役释放 Slot，再生时获得新 Mob Identity；
6. 一个普通攻击与外部 Resolution 的最小闭环；
7. 两张地图与一个 Portal 往返，保留同一个 Avatar；
8. MapSnapshot 恢复 Mob/Slot，Avatar 状态不被复制；
9. Presentation 可关闭；启用时其 sidecar 独立恢复；
10. WorldDepth 变化不改变逻辑位置、碰撞或对象身份。

验收至少包含负例：
- Slot 已占用时拒绝重复生成；
- Template/空间/资源不兼容时不提交 Mob；
- 旧 Mob 退役后迟到执行不能作用于新 Mob 身份；
- Presentation sidecar 无效时保留有效 Mob Snapshot；
- Portal 目标准备失败时源地图和 Avatar 绑定保持；
- 旧 Avatar 配置候选不能覆盖准备期间的新配置；
- Renderer 重建/失败不能改写 Map 或 Actor 状态。

## 后续待定

- Projectile 是否需要完整 Actor 能力；
- Gameplay MapObject 的具体能力组合及逐类快照策略；
- 动态 Slot、多个并发占用及重生策略；
- 多活动 Map 并行推进；
- NPC 未来新增自主移动或交互时的独立能力模型；
- 各类 MapPresentation sidecar 的统一兼容/淘汰策略；
- MapInstance 与 Handler 的具体运行接口及事务提交协议。

这些问题在真实内容和首批运行样例出现前保持开放，不通过万能基类或提前冻结 API 来解决。
