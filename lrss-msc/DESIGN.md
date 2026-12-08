# lrss-msc Model 与关系设计草案

状态：DRAFT v0.2，供讨论。

日期：2026-12-08（Asia/Shanghai）。

本轮先确定有哪些 Model、它们各自表达什么、归谁持有，以及彼此的关系。暂不设计方法签名、Builder 参数、事件订阅形式、错误码或发布协议。上一版接口草案保留在 Git 历史中，不作为本轮已经确定的前提。

本轮围绕以下目标展开：最外层 Handler 接收上下左右和 action 输入；Handler 管理当前 Map 和 Avatar；Map 上有 MobSlot，结合 MobTemplate 生成具有独立状态的 Mob；Avatar 管理装备、运动属性和已注册的 Skill。

## 1. 总体模型

建议保留用户提出的主线：**Handler 管理一次运行，Map 管理地图内的对象，Avatar 表示玩家，MobSlot 与 MobTemplate 共同确定一只 Mob 的出生。**

需要同时区分三类概念：

| 类别 | 回答的问题 | 例子 |
| --- | --- | --- |
| 定义 | 这是什么类型，默认具有什么能力？ | MapDefinition、MobTemplate、EquipmentDefinition、SkillDefinition |
| 运行实例 | 这次运行中的哪一个对象？ | Handler、Map、Avatar、Mob、SkillCast |
| 配置、状态与关系值 | 这个对象现在是什么情况，与其他对象如何关联？ | MobState、MovementState、EquipmentSet、AvatarSkill、InputIntent |

同一内容版本的定义视为稳定数据，可以被多个实例共享；每个实例有自己的状态。Model 是业务概念，不意味着每一项都必须立即实现为独立 class 或外部对象。

```mermaid
flowchart TD
  H["Handler"] -->|"拥有 1 个角色"| A["Avatar"]
  H -->|"管理当前地图"| M["Map 运行实例"]
  D["MapDefinition"] -->|"提供地图定义"| M
  M -->|"拥有生成位"| S["MobSlot"]
  M -->|"管理怪物实例"| B["Mob"]
  S -->|"提供出生位置与约束"| B
  T["MobTemplate"] -->|"提供怪物定义"| B
  A -.->|"当前位于"| M
```

图中“管理/拥有”表示生命周期与归属，“提供定义/当前位于”表示引用关系。

## 2. Handler：一次运行的根对象

Handler 代表模块的一次运行，主要关联：

- 一个 Avatar。
- 零或一个当前活动 Map。
- 当前方向意图和 action 输入的解释/绑定关系。
- 对外可观察的游戏结果事件。
- 按策略保存的非活动地图快照。
- 本次运行引用的地图、怪物、装备、技能等定义。

Handler 负责协调 Avatar 与当前 Map，避免两者各自保存一份不同的角色位置或战斗结果。具体运动与战斗状态仍归各模型，并由同一运行过程推进。

PokeMan 可借鉴的是“外层 Handler 组织一次地图运行，产品负责输入与业务组合”的边界。其地图 Handler 内部持有运行状态，产品层组织输入及子流程；本轮不照搬具体方法，也不假定 PokeMan 已提供这里讨论的完整 Avatar 装备模型。[S1][s1] [S2][s2]

### 输入与输出是两个方向

Handler 接收的上下左右/action 是用户意图。Avatar 移动、技能开始、Mob 受击、地图切换等才是模型推进后的结果。

因此，“收到 action”不等于“技能已经施放”，“技能施放”也不等于“已经命中”。输入请求和结果事件应在概念上分开，具体事件接口以后再定。

## 3. MapDefinition 与 Map

### 3.1 MapDefinition：地图是什么

MapDefinition 是可共享的地图定义，主要包含：

- 地图标识、边界与环境。
- 地形、平台、绳梯与碰撞结构。
- 背景、场景物件和表现所需的定义。
- Portal 与目标连接。
- 预置 MobSlot 的静态定义。
- 该地图默认的怪物生成配置。

MapDefinition 不保存某只怪物当前被打了几次、正在追击谁，或角色现在站在哪里。

当前 FieldPlan 与 MapSimulationPlan 已包含地图环境、碰撞、模板、placements 等定义，是这一层的基础；现有 FieldPlan 还包含渲染树，不能把它说成已经完成了纯业务地图模型分离。[S3][s3] [S4][s4]

### 3.2 Map：这张地图在当前运行中的状态

用户看到的 Map 建议表示 **Map 运行实例（MapInstance）**，引用一份 MapDefinition，管理：

- 当前地图的 MobSlot 运行状态。
- Mob 实例及其状态。
- 当前 Avatar 的地图关联。
- 地图内的投射物、临时效果和其他运行对象。
- 当前地图业务时间和需要保留的场景状态。

同一个 MapDefinition 可以在不同运行中产生不同 Map 实例。地图定义身份与运行实例身份应分别理解。

### 3.3 非活动地图是快照

Handler 当前只推进一个活动 Map。离开的地图可以保存 MapSnapshot，返回时按策略恢复。

MapSnapshot 是状态值，不是另一个仍在后台推进的地图对象。当前代码也是一个 active runtime 加非活动业务快照；缓存恢复保留实例代次和怪物状态，不代表重新生成一批怪物。[S5][s5] [S6][s6]

按本模型扩展后，快照还需要保持 Slot 占用与 Mob 归属的一致性；若允许再次生成，出生代次和生成进度也属于地图状态，不能只恢复怪物而遗漏生成位状态。恢复旧生命与分配新生命应保持身份不冲突。

“返回同一地图”“恢复旧实例状态”“创建新的地图实例”是三个需要区分的事实。

## 4. MobSlot、MobTemplate 与 Mob

### 4.1 MobSlot：地图上的生成位

MobSlot 回答：**怪物可以在哪里出现，以及这个位置允许怎样的活动。**

Map 可以有一个 MobSlots 集合，集合中包含多个单独的 MobSlot。用户所说的“Mob Slot 入口”可以管理这组生成位；模型上应分清集合和单个位置。

建议它包含或关联：

- 稳定的生成位标识。
- 所属 Map。
- 出生位置和初始朝向。
- 地面支撑、巡逻路线，或自由活动范围。
- 地图层次和深度锚点。
- 同时容纳的怪物数量。
- 当前占用与是否允许生成等运行状态。

Slot 不能只有二维坐标。地面怪需要合法地面与路线，飞行/水中怪需要活动范围，怪物模板的运动类型也要与生成位的空间条件兼容。当前 placements 已经包含这些信息，并与 templates 的运动类型交叉验证。[S3][s3]

这里的 MobSlot 是使用者看到的生成位模型。它的静态部分可称 SlotDefinition，预置生成位的定义属于 MapDefinition；当前占用等 SlotState 跟随 Map 运行实例。现阶段不要求它们分别成为外部对象。

模型也可以容纳运行时创建的临时生成位：它的定义与状态都由当前 Map 管理，不因此改写共享 MapDefinition。预置 Slot 与临时 Slot 的来源不同，但都可以与兼容模板结合生成 Mob；运行时创建属于需要新增的能力。

### 4.2 Slot 与模板通过生成配置关联

建议 Slot 不永久等同于某一种怪物。用一个轻量的 **SpawnRule / 生成配置** 关联 Slot 与 MobTemplate，表达：

- 默认生成哪个模板，或本次生成选择哪个模板。
- 地图初始化时是否生成。
- 是否允许再次生成。
- 如果将来需要重生，等待条件和时间是什么。

生成配置可以只是 Map 的一段数据，不必先建立独立管理器。

首轮保持简单即可：一个 Slot 有一个默认模板，同时最多容纳一只尚未退场的 Mob。之后可以在同一个 Slot 选择其他兼容模板，也可以扩展模板池；这些扩展不应改变“Slot 表达空间，Template 表达种类”的关系。

当前 placement 同时带有空间数据和 templateId，等价于已经把生成位与固定默认模板写在一条记录中。概念上分开即可，不要求第一步就拆成许多文件。[S3][s3]

### 4.3 MobTemplate：一种怪物的定义

MobTemplate 可被多个 Slot 和多个 Mob 共享，主要描述：

- 怪物类型标识。
- 身体、动作、动画和碰撞相关定义。
- 运动类型与基础运动参数。
- 普通攻击定义。
- 默认行为参数，例如巡逻、追击和攻击条件。
- 相关表现资源。

“在哪里巡逻”属于地图和 Slot；“这类怪物可以怎样移动和攻击”属于模板。当前目标、剩余冷却和受击状态不放进共享模板。

当前代码的 templates 已含 motionKind、speedPercent、actions、contact、attack 与普通攻击定义，能够直接支撑这个区分。[S3][s3]

### 4.4 Mob：某一次出生的怪物

Mob 是运行实例。在这个 Slot 生成模型中，每个 Mob 关联：

- 一个 MobTemplate。
- 一个出生来源 MobSlot。
- 一个所属 Map 运行实例。
- 一份自己的 MobState。

不同 Mob 可以引用相同模板，也可以先后出生于同一个 Slot，但不是同一个生命。

MobState 建议按以下信息组理解：

| 状态组 | 例子 |
| --- | --- |
| 身份与来源 | 本次实例、模板、Slot、Map |
| 生命阶段 | 活着、死亡过程中、已退场 |
| 运动 | 位置、朝向、实际速度、路线进度或自由移动目标 |
| 动作 | 当前身体动作、动作进度、受击反应 |
| 行为 | 巡逻/追击/攻击状态、目标、相关计时 |
| 战斗 | 当前模型的命中累计、冷却、攻击过程、击退等 |

读取 MobState 是观察这一只怪物的状态；它不是另一份可独立修改的怪物真相。Map 的运行过程统一维护这些状态之间的一致性。

当前 Mob 状态已有 instanceId、placementId、templateId、motion、action、combat 和 AI/普通攻击状态。当前生命结算使用有效技能命中计数，尚不是通用 HP 系统，因此模型表不能把真实 HP 当成现有已实现字段。[S7][s7]

### 4.5 死亡、退场与再次生成

建议首轮把“死亡过程中”与“已退场”分开：Mob 处于 dying 业务阶段时仍占用 Slot；业务状态进入 retired 后 Slot 才可空闲。画面是否已绘制完成不单独决定占用。是否再次生成，由 SpawnRule 决定。

但需准确区分现状与新增能力：当前每个 admitted placement 保留一条 Mob 运行记录，即使变为 retired 也仍在状态/快照中；当前没有自动重生。动态复用 Slot、改变模板或再次生成，需要扩展现有固定人口模型。[S7][s7]

若允许再次生成，至少区分三种身份：

| 身份 | 意义 |
| --- | --- |
| SlotId | 地图中的稳定生成位，可反复使用 |
| MobId | 某一次出生的怪物身份，下一只必须不同 |
| 表现身份 | 这次场景中的渲染对象身份，可随场景重建变化 |

旧攻击、目标引用或延迟效果不能因为 Slot 相同，就自动作用到新生的 Mob。

缓存恢复原来的 Mob 状态与在 Slot 中生成新 Mob 也必须分开。当前恢复会保留业务实例身份，而重新建立表现绑定。[S5][s5] [S7][s7]

## 5. Avatar：Handler 持有的玩家实例

Avatar 作为独立角色模型，建议由 Handler 持有。Map 只关联它当前的地图内状态，不再创建第二份玩家对象。

Avatar 主要包含：

- 角色身份和初始定义。
- 装备集合。
- 基础与有效属性。
- 注册的技能及角色自己的技能状态。
- 当前地图位置与运动状态。
- 当前身体形态、动作和持续状态。

```mermaid
flowchart TD
  A["Avatar"] -->|"穿戴配置"| E["EquipmentSet"]
  E -->|"引用装备"| D["EquipmentDefinition"]
  A -->|"拥有"| V["Attributes"]
  E -->|"提供属性修正"| V
  A -->|"注册技能"| S["AvatarSkill"]
  S -->|"引用定义"| T["SkillDefinition"]
  A -->|"发起一次施放"| C["SkillCast"]
  C -->|"来源技能"| S
  C -->|"本次采用的定义"| T
```

### 5.1 角色定义与角色实例

如果需要多种可创建角色，可以增加 AvatarDefinition：基础外观、身体结构、可用装备槽位、基础属性和默认技能等。它与 Avatar 的关系类似 MobTemplate 与 Mob。

如果第一阶段只有一个玩家类型，AvatarDefinition 可以先体现为初始化配置，不必增加一个有独立生命周期的管理对象。

### 5.2 Avatar 与当前 Map 的关系

建议 Avatar 身份、装备、基础能力和技能注册跨图持续。当前地图关联则包含：

- 所在 Map 实例。
- 世界位置、朝向与实际运动。
- 地面、绳梯、水域等接触关系。
- 当前地图内的目标、施放关联和临时对象关联。

这些状态只有一份权威数据。Map 使用它推进物理与战斗，Avatar 展示同一份结果，不能各自维护一份玩家坐标。

角色身份持续不意味着所有状态都保留。变身、冷却、施放中的技能、投射物和保护状态如何跨图处理，需要分别制定规则。当前跨图路径会重新建立 presentation；完整的独立 Avatar 聚合仍是本次设计目标。[S8][s8]

## 6. 装备、属性与运动状态

### 6.1 EquipmentDefinition 与 EquipmentSet

EquipmentDefinition 描述一种装备：装备类别、可占用槽位、外观部件、使用条件，以及将来明确支持的属性修正。

EquipmentSet 是 Avatar 当前穿戴关系，例如帽子槽位、衣服槽位、武器槽位分别引用哪个装备定义。更换装备应改变这份配置，再派生外观与有效属性。

装备槽位是角色穿戴关系，MobSlot 是地图生成位，二者不需要强行使用同一个 Slot 模型。

当前若没有耐久、强化、随机词条或唯一物品流转需求，不必引入 EquipmentInstance、Inventory、交易等模型。将来确实需要区分“两把同种武器的独立状态”时，再增加装备实例。

当前 AvatarPlan/内部 paint plan 已具备图层、锚点、遮挡与动作帧等外观合成基础，但不等于已经有了完整的装备栏或装备数值系统。[S9][s9] [S10][s10]

### 6.2 Attributes 与 MovementState

用户希望设置“移动速度”，模型上至少需要区分：

| 概念 | 意义 |
| --- | --- |
| 基础属性/运动能力 | 角色本身的行走、攀爬、游泳、跳跃等能力配置 |
| 装备修正 | 当前穿戴装备提供的修改 |
| 状态/形态修正 | 变身或其他持续状态提供的修改 |
| 有效属性 | 按明确规则综合后的当前能力；计算次序以后再定 |
| 实际运动状态 | 这一时刻的位置与速度，受到输入、加速度、阻力、地形、水域、击退等影响 |

装备和角色配置改变的是能力及其来源。实际速度是模拟结果，两者不能共用一个含义不明的 speed 字段。

Attributes 和 MovementState 可以先作为 Avatar 持有的状态模型，不需要独立生命周期。Mob 也可以使用相同概念的状态结构，而无需现在决定统一继承某个 Actor 基类。

当前变身状态保存 morphSpeedBonus，但实际代码明确保持基础行走速度，只应用变身的跳跃修正。因此“数据里存在某个属性”不代表该属性已经影响当前运动。[S11][s11]

### 6.3 外观与身体形态

建议区分：

- Avatar 的身份与装备。
- AvatarAppearance：基础外观与装备组合得到的外观描述。
- BodyForm：当前采用的身体形态，例如普通身体或变身身体。

BodyForm 可能改变动作选择、身体几何和碰撞；它仍然属于同一个 Avatar。变身隐藏装备外观，并不自动意味着装备被卸下或数值被删除。

当变身由持续状态产生时，变身 StatusEffect 描述来源、持续条件与期限，当前有效 BodyForm 根据该状态与基础身体选择。二者不能各自保存一份可独立修改的“是否变身”。

当前 activeBody 已经区分 avatar/morph，动作选择和接触几何也使用这一上下文，这是形态模型的基础。[S11][s11]

## 7. SkillDefinition、AvatarSkill 与 SkillCast

“Avatar 注册 Skill”建议拆成三个概念。

| Model | 表达什么 | 状态归属 |
| --- | --- | --- |
| SkillDefinition | 这项技能是什么：准入条件、动作要求、业务时间线、目标与效果描述 | 可共享定义，不存某个角色的冷却 |
| AvatarSkill / RegisteredSkill | 这个 Avatar 登记了哪项技能，采用什么等级/变体，是否可用 | 属于 Avatar，保存角色自己的技能状态 |
| SkillCast | 这一次实际施放：施放者、本次采用的定义/等级/变体、方向、时刻、阶段和已经结算的目标等 | 临时执行实例 |

注册关系可以由 SkillSet/SkillBook 集中保存，它首先是一个集合，不必增加一个独立运行管理器。

### 7.1 注册、输入绑定与施放互相独立

- 注册表示角色拥有或获准使用某个技能。
- ActionBinding 表示某个逻辑 action 当前对应哪个已注册技能或其他行为。
- 施放表示一次实际被执行的过程。

一个技能可以已经注册但没有快捷 action；换按键布局也不应改变 SkillDefinition。冷却属于 Avatar 自己的技能状态，不能放在共享定义中。

当前 reuseDeadlineBySkill、activeCast 与技能计划已经分开，能作为这一关系的基础；当前技能集合与按钮映射仍固定，通用注册模型需要新增。[S11][s11]

### 7.2 SkillCast 与效果的寿命分开

一次施放可以驱动身体动作、产生一次或多次命中、生成投射物或附加持续状态。

SkillCast 保留本次实际采用的技能定义与等级/变体，不能一直反向读取可变的 AvatarSkill。之后调整技能注册或 action 绑定，不会悄悄把正在执行的技能换成另一项；是否中断另按规则处理。方向等值可在开始时捕获，位置和有效属性是否动态读取则按技能语义确定，不一概冻结所有数据。

需要区别：

- 施放者当前身体动作结束。
- 本次技能业务结算完成。
- 投射物、命中特效或数字显示结束。

SkillCast 结束后，某些效果可以继续存在。是否允许、何时取消，由对应模型的规则决定，不能用“动画播完”统一代替这些时刻。

变身、解除变身等能力可能立即改变状态，不需要一段持续存在的攻击施放过程。因此一次技能使用可以对应零或一个持续 SkillCast；当前角色至多一个活动攻击施放的限制可以先保留为规则。[S11][s11]

怪物普通攻击目前可作为 MobTemplate 的攻击定义与 Mob 自己的执行状态。以后怪物技能确实具有共同的施放语义时，再复用 SkillDefinition/SkillCast 概念，不必本轮强行把全部攻击迁入同一实现。

## 8. Action、状态效果与画面效果

### 8.1 action 需要分清几个含义

| 概念 | 例子 | 性质 |
| --- | --- | --- |
| InputIntent | 当前希望向左、向上、跳跃 | 输入状态值 |
| InputAction | 用户触发主动作、技能或交互 | 输入请求 |
| ActionBinding | 主动作关联已注册技能，或关联地图交互 | 配置关系 |
| ActionState | 角色正在运动、施法或受到反应 | 运行状态 |
| AnimationClip | walk、walk1、ladder 等具体身体表现 | 表现定义 |
| GameEvent | 技能开始、命中、死亡、地图改变 | 已发生事实的通知 |

方向意图也与 Facing 不同：角色停止移动时仍有朝向。普通身体的 walk1 和变身身体的 walk 可以表现同一种业务运动。[S11][s11]

ActionState 在这里是状态集合的概念，不要求把行走、下落、施法和受击压成一个互斥枚举。运动状态、施放状态和反应可以分别表达，再由规则选择最终身体表现。例如施法期间仍可能受重力影响。

### 8.2 StatusEffect 与 VisualEffect

StatusEffect 表示持续影响能力或准入的状态，例如保护期、变身状态，以及未来明确支持的加速/减速。它关联目标 Avatar 或 Mob。

VisualEffect 表示画面效果，例如变身烟雾、命中特效和数字显示。它可附着对象或世界位置，通常与当前 Map 的表现生命周期关联。

一次技能可以同时产生两者，但它们不必同时开始或结束。画面效果消失不能作为伤害是否结算的依据。

当前已存在变身、保护、受击等状态，但统一可扩展的 StatusEffect 集合仍是拟议模型，不表示现有代码已实现任意 buff 系统。

## 9. 需要纳入关系图的配套模型

这些概念有助于保持主模型完整，优先作为组成部分或值对象，不必全部成为顶层公开对象。

| Model | 主要归属 | 与主模型的关系 |
| --- | --- | --- |
| Terrain / CollisionGeometry | MapDefinition | 约束 Avatar 与 Mob 的运动和合法出生位置 |
| MapEnvironment | MapDefinition | 水域、边界、地图限制等影响当前模拟 |
| Portal / EntryPoint | MapDefinition | 连接目标地图与出生位置，触发 Avatar 地图关联变化 |
| SpawnRule | Map 的生成配置 | 关联 Slot、Template 与生成条件 |
| BehaviorDefinition / BehaviorState | 前者在 MobTemplate，后者在 Mob | 分开行为规则与当前追击/巡逻/攻击状态 |
| Projectile | Map | 有来源、位置、轨迹和寿命，可继续独立飞行；当前普通攻击已有对应状态 |
| StatusEffect | 被作用的 Avatar/Mob | 修改能力、准入或状态 |
| VisualEffect | 当前场景，关联实体或世界位置 | 画面表现，不持有伤害真相 |
| CameraState | Handler 当前场景的表现上下文 | 跟随 Avatar，受 Map 边界约束 |
| MapSnapshot | Handler 的缓存 | 保存非活动地图状态，不自行推进时间 |
| DefinitionCatalog | 共享定义集合 | 索引地图、模板、装备、技能，方便引用与复用 |
| HitResult / GameEvent | 临时结果值 | 关联来源与目标，表达已经发生的业务事实 |

普通攻击投射物和行为状态已存在于当前运行模型中，但完整的上述统一命名与对象组织属于本次设计方向。[S7][s7]

## 10. 所有权、基数与跨图关系

| 关系 | 建议基数与含义 |
| --- | --- |
| Handler — Avatar | 1 个玩家实例 |
| Handler — 当前 Map | 0..1 个活动实例 |
| Handler — MapSnapshot | 0..N 份缓存状态 |
| Map — MapDefinition | 引用 1 份定义 |
| MapDefinition — SlotDefinition | 0..N 个生成位定义 |
| Map — MobSlot | 管理本次运行的预置/临时生成位及占用状态 |
| MobSlot — 在场 Mob | 首轮最多 0..1，只计算未退场的占用 |
| MobTemplate — Mob | 1 个定义可产生多只实例 |
| Mob — MobState | 每只 Mob 一份权威状态 |
| Avatar — EquipmentSet | 一组穿戴配置 |
| Avatar — AvatarSkill | 0..N 项已注册技能 |
| AvatarSkill — SkillDefinition | 每项引用 1 个定义 |
| Avatar — 活动 SkillCast | 首轮按当前单次攻击模型限制为 0..1 |
| SkillCast — 效果/结果 | 可产生多个结果，部分效果可比施放存活更久 |

“MobSlot 最多一只在场 Mob”是建议的占用关系，不等于删除所有退场记录。当前固定人口模型仍保留每个 placement 的 Mob 记录；未来重生需定义历史记录与当前占用的关系。

### 跨图时建议分别处理

| 内容 | 建议归属/处理方向 |
| --- | --- |
| Avatar 身份、装备、基础能力、技能注册 | 归 Handler 持有的 Avatar，跨图持续 |
| Avatar 位置与碰撞接触 | 按目标 Map 重新建立 |
| Map 的 Mob 人口和死亡状态 | 按地图缓存策略保留或重建 |
| 当前 SkillCast、目标引用、投射物 | 按地图上下文规则结束或转移，不能默认跟随 |
| 变身、保护状态、冷却 | 逐项决定保留还是清理，不由 Avatar 身份持续自动推导 |
| 渲染对象身份 | 随表现重建，不能替代业务实例身份 |

## 11. 一个贯穿模型的例子

以下是概念示例，不表示仓库已经存在这些具体装备或技能内容。

1. Handler 持有玩家 Avatar，并进入一份村外地图定义对应的 Map。
2. 地图有两个 MobSlot：地面左侧与地面右侧，各自有出生位置、朝向和活动范围。
3. 两个 Slot 的默认生成配置都引用同一个“蜗牛”MobTemplate。
4. Map 生成蜗牛 A 与蜗牛 B。它们共享定义，但位置、目标、动作、受击累计和死亡状态各自独立。
5. Avatar 的 EquipmentSet 选择一把武器，Attributes 按规则反映该装备的修正，Appearance 显示对应外观。
6. Avatar 注册“斩击”SkillDefinition，形成属于自己的 AvatarSkill；action 的绑定指向这项技能。
7. 用户触发 action，角色条件允许时开始一次 SkillCast。技能对蜗牛 A 产生业务结果，A 的 MobState 改变，并产生相应表现与结果事件。
8. 蜗牛 B 不因共享同一个模板而受到状态污染。
9. A 进入死亡、退场阶段。若将来允许该 Slot 再生成，新的蜗牛 C 使用新的 Mob 身份；旧技能目标不会自动变成 C。
10. 玩家切图，Avatar 的身份与装备持续；旧地图保存或丢弃状态，由地图缓存规则决定。返回并恢复旧状态，与生成新的蜗牛，是不同过程。

## 12. 与现有代码的对应

| 现有代码/数据 | 对应 Model | 当前成熟度与设计差距 |
| --- | --- | --- |
| FieldPlan、MapSimulationPlan | MapDefinition | 已有定义基础，仍含产品和表现耦合 |
| map-session.active.runtime | 当前 Map | 已有单活动地图与快照缓存机制 |
| placements | MobSlot 的空间定义 + 默认生成关联 | 当前与 templateId 合写；动态占用/重生未完整建模 |
| templates | MobTemplate | 已有动作、运动、接触和普通攻击定义 |
| runtime.mobs | Mob + MobState | 已有独立实例、运动、AI、战斗与生命阶段 |
| fieldState、movementState、presentation | AvatarState 的不同部分 | 尚未整理成独立完整 Avatar 聚合 |
| AvatarPlan、内部 paint plan | 外观、身体与动画定义 | 不能直接等同完整装备/属性系统 |
| skillPlan、playerAttackContentPlan | SkillDefinition 的基础 | 当前具体技能集合与规则仍固定 |
| reuseDeadlineBySkill | AvatarSkill 的角色级运行状态 | 可以归并为技能注册与运行状态 |
| presentation.activeCast 与 attackOwner.state.cast | SkillCast 的不同部分 | 前者偏身体动作阶段，后者持有业务节点/目标摘要；拟议模型需要整理两者关系，不能只改一个名字 |
| activeBody | BodyForm | 已有普通身体与变身身体区分 |
| effects、攻击反馈、投射物状态 | VisualEffect / Projectile 的基础 | 生命周期需要在模型层分别说明 |
| SKILL_BY_BUTTON、held buttons | ActionBinding / InputIntent | 产品输入配置应与技能定义分开 |

对应依据见地图计划、运行状态、地图会话、角色模型、技能表现及攻击业务状态源码。[S3][s3] [S5][s5] [S7][s7] [S9][s9] [S11][s11] [S12][s12]

## 13. 本轮建议先确定的模型决策

1. **Map 的含义**：对外讨论的 Map 表示当前运行实例；MapDefinition 是共享定义。
2. **Slot 的职责**：空间与占用归 Slot；模板选择和生成时机归生成配置。先允许一个默认模板和单只占用。
3. **Mob 的身份**：模板、生成位、某一次出生分别有身份；再次生成不会复用旧生命。
4. **Avatar 的归属**：由 Handler 持有，Map 关联同一个角色的地图状态；不复制角色真相。
5. **装备与速度**：装备配置、基础/有效属性和实际运动状态分层。
6. **Skill 的含义**：定义、角色注册关系、一次施放分别表达；输入绑定独立。
7. **状态与表现**：身体形态、业务动作、持续状态、画面效果分别建模。

进一步需要选择的是：是否支持临时 Slot、Slot 是否支持运行中改变模板、何时允许再生成，以及离图后重生等待是否继续；哪些角色状态跨图保留；装备先做外观还是同时支持属性；输入 action 是否只绑定技能或还包含交互。它们是模型语义问题，可以先讨论，再决定具体接口。

首轮不需要同时加入完整背包、交易、任务、掉落、多人、通用存档或统一 Entity/Component 框架。需要扩展时，基于已明确的定义、实例和状态关系再增加模型。

## 14. 分析基线与源码依据

本文写入前设计分支 HEAD 为 `ec71f7b2ac55f944054d3fb1656deb345278bc32`；运行代码仍基于 Adventure `9841bfea1598db0d93dbadaf43e3fff6c1981246`。PokeMan 参照固定为 `ee7c60ef1fd715e73b2125e425091b9374a195b4`。本文只调整设计文档，没有实现上述新增模型或运行行为。

- [S1：PokeMan 地图运行与 Handler][s1]
- [S2：PokeMan 产品 Map 组合][s2]
- [S3：Adventure 地图模拟计划][s3]
- [S4：Adventure FieldPlan][s4]
- [S5：Adventure 地图会话][s5]
- [S6：Adventure 地图状态缓存][s6]
- [S7：Adventure 地图/Mob 运行状态][s7]
- [S8：Adventure 正式 Subsystem][s8]
- [S9：AvatarPlan 模型与校验][s9]
- [S10：Avatar 内部表现组合][s10]
- [S11：技能、施放、形态与表现状态][s11]
- [S12：玩家攻击业务状态][s12]

[s1]: https://github.com/lithdoo-labs/pokeman/blob/ee7c60ef1fd715e73b2125e425091b9374a195b4/game-libs/map/src/runtime.ts
[s2]: https://github.com/lithdoo-labs/pokeman/blob/ee7c60ef1fd715e73b2125e425091b9374a195b4/subsystems/map.mjs
[s3]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/systems/adventure-map/map-simulation-plan.mjs
[s4]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/systems/adventure-map/field-plan-model.mjs
[s5]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/systems/adventure-map/map-session.mjs
[s6]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/systems/adventure-map/map-state-cache.mjs
[s7]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/systems/adventure-map/map-runtime-state.mjs
[s8]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/systems/adventure-map/subsystem.mjs
[s9]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/components/cms-actor/src/avatar-model.mjs
[s10]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/components/ms-avatar/src/compose-internal-plan.mjs
[s11]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/systems/adventure-map/skill-presentation.mjs
[s12]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/systems/adventure-map/player-attack-state.mjs
