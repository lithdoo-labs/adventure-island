# lrss-msc Model 与关系设计草案

状态：DRAFT v0.9；第 29 节将模型映射到真实玩家内容、怪物普通攻击、MobSkill 缺闭包样例及 OpenMS 扩展样例，明确首批抽取范围。补充模板技能绑定、能力前置条件与来源后续步骤的关系。第 27、28 节的证据等级和模型不变量继续有效；新增内容为设计建议，不追记为用户逐项确认或原版已证行为。暂不设计具体接口，未实现新的 Registry / Runtime 或运行新增场景。

日期：2026-12-08（Asia/Hong_Kong）。

本轮先确定有哪些 Model、它们各自表达什么、归谁持有，以及彼此的关系。暂不设计方法签名、Builder 参数、事件订阅形式、错误码或发布协议。上一版接口草案保留在 Git 历史中，不作为本轮已经确定的前提。

本轮围绕以下目标展开：最外层 Handler 接收上下左右和 action 输入；Handler 管理当前 Map 和 Avatar；Map 上有 MobSlot，结合 MobTemplate 生成具有独立状态的 Mob；Avatar 管理装备外观、移动/跳跃等运行配置和已注册的 Skill。业务方自行定义属性、读取数据并计算装备或技能的影响，只将本模块需要的最终配置交给模块。

## 1. 总体模型

建议保留用户提出的主线：**Handler 管理一次运行，Map 管理地图内的对象，Avatar 表示玩家，MobSlot 与 MobTemplate 共同确定一只 Mob 的出生。**

需要同时区分三类概念：

| 类别 | 回答的问题 | 例子 |
| --- | --- | --- |
| 定义 | 模块需要哪些地图、身体、动作和表现定义？ | MapDefinition、MobTemplate、EquipmentAppearanceDefinition、PlayerSkillDefinition、MobSkillDefinition |
| 运行实例 | 这次运行中的哪一个对象？ | Handler、Map、Avatar、Mob、Portal |
| 配置、状态与关系值 | 模块收到什么运行配置，对象现在是什么情况？ | MovementConfig、MobState、MovementState、EquipmentSet、AvatarSkill、MobSkillState、InputIntent |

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
  M -.->|"访问并通过受控能力推进"| A
```

图中“管理/拥有”表示生命周期与归属，“提供定义/当前位于”表示引用关系。

### 已确认的职责边界：业务属性在模块之外

**属性定义、属性计算和变化来源由业务方负责；模块只维护直接影响自身执行的运行配置与运行状态。**

| 事项 | 归属 |
| --- | --- |
| 属性定义、角色成长、装备/技能的属性效果及叠加规则 | 业务方 |
| 读取业务数据、判断装备或技能如何改变移动/跳跃能力 | 业务方 |
| 将算好的移动速度、跳跃参数等作为当前配置提交 | 业务方 |
| 消费运行配置，推进运动、碰撞、动作与相应动画 | 本模块 |
| 暴露位置、实际速度、动作、命中检测等运行事实，供调用方处理业务 | 本模块 |

本模块不建立通用 Attributes、Modifier 或属性来源关系，也不通过属性计算回调间接承担同一职责。模块只需知道当前怎样移动和跳跃，不记录这些配置来自哪件装备、哪个技能或哪条业务规则。

装备外观配置、技能登记与 MovementConfig 是独立关系。业务方可以因一次换装同时更新外观与运动配置，也可以只改其中之一；模块不根据装备、技能或身体形态再次叠加运动加成。

## 2. Handler：一次运行的根对象

Handler 代表模块的一次运行，主要关联：

- 一个 Avatar。
- 零或一个当前活动 Map。
- 当前方向意图和 action 输入的解释/绑定关系。
- 对外可观察的游戏结果事件。
- 按策略保存的非活动地图快照。
- 本次运行引用的地图、怪物、装备外观等定义，以及彼此独立的 PlayerSkillRegistry 和 MobSkillRegistry。
- 建议由 Handler 持有的一个 Skill Runtime，协调本次运行中的技能执行；它引用当前 Map 的运行上下文，不另建模拟时钟，见第 7 节。

Handler 是 Avatar 的唯一所有者，也是当前 Map 的协调者。Map 可以访问当前 Avatar，但不复制或拥有第二份 Avatar。Map 对 Avatar 的地图内控制（例如推进移动、更新接触状态或切换动作）通过 Avatar 提供的受控能力完成；Avatar 自身仍是角色状态的唯一权威。具体受控能力的边界和调用方式留待接口设计阶段确定。

PokeMan 可借鉴的是“外层 Handler 组织一次地图运行，产品负责输入与业务组合”的边界。其地图 Handler 内部持有运行状态，产品层组织输入及子流程；本轮不照搬具体方法，也不假定 PokeMan 已提供这里讨论的完整 Avatar 装备模型。[S1][s1] [S2][s2]

### Avatar 与 Map 的访问和控制关系

已确认的所有权关系是：**Handler 持有 Avatar；Handler 管理当前 Map；当前 Map 可以访问这个 Avatar，并通过 Avatar 提供的受控能力影响其运行状态。**

这不是 Map 持有 Avatar，也不是 Map 和 Avatar 各自保存一份玩家状态。Map 提供地图环境、地形与碰撞条件；Avatar 持有自身位置、运动和身体状态。Map 的模拟过程需要推动角色时，使用 Avatar 所提供的控制边界完成状态推进。

这种安排允许 Avatar 在 Map 切换时保持同一个角色身份，同时让不同 Map 在自己的环境中驱动该 Avatar。Handler 负责确保 Map 当前访问的是正确的 Avatar，并协调地图切换期间的绑定关系。

### 输入与输出是两个方向

Handler 接收的上下左右/action 是用户意图。Avatar 移动、技能开始、Mob 受击、地图切换等才是模型推进后的结果。

因此，“收到 action”不等于“技能已经施放”，“技能施放”也不等于“已经命中”。输入请求和结果事件应在概念上分开，具体事件接口以后再定。

## 3. MapDefinition 与 Map

### 3.1 MapDefinition：地图是什么

MapDefinition 是可共享的地图定义，主要包含：

- 地图标识、边界与环境。
- 地形、平台、绳梯与碰撞结构。
- 背景、场景物件和表现所需的定义。
- PortalDefinition、EntryPoint 与目标连接；详细模型建议见第 9 节。
- 预置 MobSlot 的静态定义。
- 该地图默认的怪物生成配置。

MapDefinition 不保存某只怪物当前被打了几次、正在追击谁，或角色现在站在哪里。

当前 FieldPlan 与 MapSimulationPlan 已包含地图环境、碰撞、模板、placements 等定义，是这一层的基础；现有 FieldPlan 还包含渲染树，不能把它说成已经完成了纯业务地图模型分离。[S3][s3] [S4][s4]

### 3.2 Map：这张地图在当前运行中的状态

用户看到的 Map 建议表示 **Map 运行实例（MapInstance）**，引用一份 MapDefinition，管理：

- 当前地图的 MobSlot 运行状态。
- Mob 实例、具备独立运动/碰撞/动作能力的召唤 Actor，以及各自的状态。
- 对 Handler 当前 Avatar 的访问关系；Map 不拥有 Avatar，也不保存重复的角色状态。
- Portal、固定区域、陷阱等 MapObject，以及地图内临时表现；召唤物归属见第 7.7 节，Projectile 的完整生命周期仍待收敛。
- 当前地图运行时间和需要保留的场景状态。

同一个 MapDefinition 可以在不同运行中产生不同 Map 实例。地图定义身份与运行实例身份应分别理解。

### 3.3 非活动地图是快照

Handler 当前只推进一个活动 Map。离开的地图可以保存 MapSnapshot，返回时按策略恢复。

MapSnapshot 是状态值，不是另一个仍在后台推进的地图对象。当前代码也是一个 active runtime 加非活动业务快照；缓存恢复保留实例代次和怪物状态，不代表重新生成一批怪物。[S5][s5] [S6][s6]

按本模型扩展后，快照还需要保持 Slot 占用与 Mob 归属的一致性；若允许再次生成，出生代次和生成进度也属于地图状态，不能只恢复怪物而遗漏生成位状态。恢复旧生命与分配新生命应保持身份不冲突。

“返回同一地图”“恢复旧实例状态”“创建新的地图实例”是三个需要区分的事实。

## 4. Actor 基础模型，以及 MobSlot、MobTemplate 与 Mob

### 4.1 Actor：Avatar 与 Mob 的共同基础接口

已确认 **Avatar 和 Mob 具有共同的基础接口**。建议将其概念命名为 `Actor`，用于表达地图中具有空间位置、运动和身体表现的运行实体。这里首先确定的是共同模型/接口边界，不意味着必须建立一个包含所有行为的继承型基类。

共同基础能力候选包括：

- 稳定的运行实例身份。
- 当前世界位置、朝向和实际运动状态。
- 当前身体/形态及其碰撞轮廓。
- 当前动作状态及其表现所需信息。
- 可供 Map 查询或推进的空间与运动状态。

Avatar 与 Mob 在共同基础接口之上保留各自的特有部分：

| 共同基础 Actor | Avatar 特有 | Mob 特有 |
| --- | --- | --- |
| Identity、MovementState、Body/BodyForm、ActionState、Collision Profile | 玩家输入意图、MovementConfig、装备外观、AvatarSkill | MobTemplate、MobSlot 来源、BehaviorState、Mob 专属运行配置 |

Actor 不承载 HP、等级、攻防、经验、背包等业务属性，也不强迫 Avatar 拥有 Mob AI 或 Mob 拥有玩家输入/技能登记。MobTemplate 仍然是 Mob 的类型定义；Avatar 的初始化定义可选用 AvatarDefinition。已确认有独立运动、碰撞、动作的召唤物也实现 Actor；Actor 本身不提供共同 SkillDefinition、统一技能集合或玩家/怪物技能继承关系。

Map 面向 Actor 的共同基础能力处理空间模拟，但需要访问 Avatar 特有能力时，仍通过 Avatar 自己的边界完成；不能因为二者共享 Actor，就把 Avatar 的所有权转交给 Map。

这一抽象应以真正重复且由地图运行模块共同消费的能力为限。若某项能力只是字段名称相似、生命周期或语义不同，则不应为了统一而强行放入 Actor。

“独立运动能力”按实体的状态与控制语义判断，不要求每帧产生位移。具有独立身体、碰撞、动作和实例身份的角色可以采用 stationary 运动模式；固定区域和陷阱仍按已确认决定归 MapObject。

### 4.2 MobSlot：地图上的生成位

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

### 4.3 Slot 与模板通过生成配置关联

建议 Slot 不永久等同于某一种怪物。用一个轻量的 **SpawnRule / 生成配置** 关联 Slot 与 MobTemplate，表达：

- 默认生成哪个模板，或本次生成选择哪个模板。
- 地图初始化时是否生成。
- 是否允许再次生成。
- 如果将来需要重生，等待条件和时间是什么。

生成配置可以只是 Map 的一段数据，不必先建立独立管理器。

首轮保持简单即可：一个 Slot 有一个默认模板，同时最多容纳一只尚未退场的 Mob。之后可以在同一个 Slot 选择其他兼容模板，也可以扩展模板池；这些扩展不应改变“Slot 表达空间，Template 表达种类”的关系。

当前 placement 同时带有空间数据和 templateId，等价于已经把生成位与固定默认模板写在一条记录中。概念上分开即可，不要求第一步就拆成许多文件。[S3][s3]

### 4.4 MobTemplate：一种怪物的定义

MobTemplate 可被多个 Slot 和多个 Mob 共享，主要描述：

- 怪物类型标识。
- 身体、动作、动画和碰撞相关定义。
- 运动类型与默认运动配置，即本模块直接消费的参数。
- 默认行为参数、普通攻击关联，以及只引用 MobSkillDefinition 的 MobSkillSet；行为与技能关系见第 19、20、23 节。
- 相关表现资源。

“在哪里巡逻”属于地图和 Slot；“这类怪物具有哪些运动和动作能力”属于模板。模板的运动参数可由调用方预先选定或计算，不包含装备/技能加成来源或通用属性公式。当前目标、剩余冷却和受击状态不放进共享模板。

当前代码的 templates 已含 motionKind、speedPercent、actions、contact、attack 与普通攻击定义，能够直接支撑这个区分。[S3][s3]

### 4.5 Mob：某一次出生的怪物

Mob 是实现 Actor 共同基础接口的运行实例。在这个 Slot 生成模型中，每个 Mob 关联：

- 一个 MobTemplate。
- 一个出生来源 MobSlot。
- 一个所属 Map 运行实例。
- 一份自己的 MobState。

不同 Mob 可以引用相同模板，也可以先后出生于同一个 Slot，但不是同一个生命。

现有 Mob 运行状态可以按以下信息组理解。涉及攻击、受击、死亡的分组记录现有实现；攻击、命中与受控反应的模型见第 19–25 节，生命阶段、退场及重生的完整协议仍待收敛：

| 状态组 | 例子 |
| --- | --- |
| 身份与来源 | 本次实例、模板、Slot、Map |
| 生命阶段 | 活着、死亡过程中、已退场 |
| 运动 | 位置、朝向、实际速度、路线进度或自由移动目标 |
| 动作 | 当前身体动作、动作进度、受击反应 |
| 行为 | 巡逻/追击/攻击状态、目标、相关计时 |
| 接触与攻击运行 | 命中检测记录、冷却/阶段计时、攻击过程、击退等 |

读取 MobState 是观察这一只怪物的状态；它不是另一份可独立修改的怪物真相。Map 的运行过程统一维护这些状态之间的一致性。调用方可以结合这些状态和自己的数据处理业务；MobState 不因此扩展为 HP、攻防或属性计算系统。

当前 Mob 状态已有 instanceId、placementId、templateId、motion、action、combat 和 AI/普通攻击状态。当前产品用有效技能命中计数处理死亡，尚不是通用 HP 系统。这是现有产品规则，不能据此把属性、伤害或死亡数值公式纳入模块；命中检测、攻击执行和生命阶段的具体公共模型留待战斗专题确定。[S7][s7]

### 4.6 再次生成与身份（生命周期协议待定）

再次生成需要明确 Slot 何时释放、旧实例何时停止参与运行以及历史记录如何保留。上一版提出的 dying/retired 与占用释放时机不作为本轮已确定协议；涉及死亡和战斗的生命周期留待后续专题。

但需准确区分现状与新增能力：当前每个 admitted placement 保留一条 Mob 运行记录，即使变为 retired 也仍在状态/快照中；当前没有自动重生。动态复用 Slot、改变模板或再次生成，需要扩展现有固定人口模型。[S7][s7]

若允许再次生成，至少区分三种身份：

| 身份 | 意义 |
| --- | --- |
| SlotId | 地图中的稳定生成位，可反复使用 |
| MobId | 某一次出生的怪物身份，下一只必须不同 |
| 表现身份 | 这次场景中的渲染对象身份，可随场景重建变化 |

旧攻击、目标引用或延迟效果不能因为 Slot 相同，就自动作用到新生的 Mob。第 28.2、28.4 节将其收敛为目标生命身份约束：每次出生唯一的实例身份已足够时，不强制另外公开 generation；不能通过模板、Slot 或复用对象地址替代生命身份。Slot 释放和重生时机仍不在本轮冻结。

缓存恢复原来的 Mob 状态与在 Slot 中生成新 Mob 也必须分开。当前恢复会保留业务实例身份，而重新建立表现绑定。[S5][s5] [S7][s7]

## 5. Avatar：Handler 持有的玩家实例

Avatar 是实现 Actor 共同基础接口的玩家角色实例，由 Handler 持有。当前 Map 可以访问 Handler 持有的 Avatar，并通过 Avatar 提供的受控能力推动其地图内状态；Map 不拥有 Avatar，也不创建第二份玩家对象。

Avatar 主要包含：

- 模块内角色身份和初始配置。
- 当前装备外观组合。
- 业务方给定的 MovementConfig。
- AvatarSkill 登记及玩家领域确实需要的运行状态；正在执行的 SkillExecution 由 Skill Runtime 管理，Avatar 只关联当前执行和身体占用。
- 当前地图位置与 MovementState。
- 当前身体形态、动作和模块确实需要推进的运行状态。

```mermaid
flowchart TD
  B["外部业务"] -->|"提供装备外观组合"| E["EquipmentSet"]
  B -->|"提供算好的运动配置"| V["MovementConfig"]
  A["Avatar"] -->|"持有"| E
  E -->|"引用外观定义"| D["EquipmentAppearanceDefinition"]
  A -->|"使用"| V
  A -->|"维护模拟结果"| M["MovementState"]
  A -->|"注册执行能力"| S["AvatarSkill"]
  S -->|"引用玩家定义"| T["PlayerSkillDefinition"]
```

EquipmentSet、AvatarSkill、BodyForm 与 MovementConfig 之间不存在属性加成或自动推导关系。业务方知道参数变化的原因，模块消费最终配置。

### 5.1 角色定义与角色实例

如果需要多种可创建角色，可以增加 AvatarDefinition，描述基础外观、身体结构、支持的外观槽位、默认运动配置和默认技能登记等本模块所需内容。默认运动配置是可直接消费的输入，不是待模块计算的基础属性。

如果第一阶段只有一个玩家类型，AvatarDefinition 可以先体现为初始化配置，不必增加一个有独立生命周期的管理对象。

### 5.2 Avatar 与当前 Map 的关系

建议 Avatar 身份、装备外观、当前运动配置和技能注册跨图持续。当前地图关联则包含：

- 所在 Map 实例。
- 世界位置、朝向与实际运动。
- 地面、绳梯、水域等接触关系。
- 当前地图内的目标关联和模块运行所需的临时对象关联；战斗施放关联后续另行设计。

这些状态只有一份权威数据。Map 通过 Avatar 的受控能力推进运动与接触状态，Avatar 保持角色状态的唯一权威；Map 不另存玩家坐标副本。业务方仍可在切图时更新运动配置；模块不会根据装备或技能重新计算它。

角色身份持续不意味着所有状态都保留。身体形态、动作恢复、施放中的技能、召唤物、投射物和保护状态按第 7.8、11、25 节分别处理；外部业务冷却和 Buff 有效期不由模块缓存。当前跨图路径会重新建立 presentation；完整的独立 Avatar 聚合仍是本次设计目标。[S8][s8]

## 6. 装备外观、运动配置与运动状态

### 6.1 EquipmentAppearanceDefinition 与 EquipmentSet

EquipmentAppearanceDefinition 只描述本模块消费的装备外观内容，例如可组合的外观部位、资源、图层、锚点、遮挡与动作适配。这个命名用于区别业务方自己的装备定义；模块无需持有装备属性、穿戴资格或加成公式。

EquipmentSet 是 Avatar 当前的外观穿戴关系，例如帽子部位、衣服部位、武器部位分别引用哪个外观定义。更换它会改变 AvatarAppearance，不自动改变移动速度或跳跃参数。

业务方可以把一件业务装备映射为一组外观部件，并独立计算它对运动的影响。例如换鞋后，业务方分别提供新外观和新的 MovementConfig；模块不解释鞋子为何改变了速度。

装备外观部位与地图的 MobSlot 含义不同，不需要强行使用同一个 Slot 模型。完整物品、背包、耐久、强化、随机词条和所有权继续属于业务方，本轮不据此扩展模块模型。

当前 AvatarPlan/内部 paint plan 已具备图层、锚点、遮挡与动作帧等外观合成基础，可作为外观模型的依据；它们不构成装备属性系统。[S9][s9] [S10][s10]

### 6.2 MovementConfig 与 MovementState

移除上一版的通用 Attributes 模型及“基础属性 + 装备修正 + 状态修正 → 有效属性”关系，保留以下两层：

| Model | 表达什么 | 谁维护 |
| --- | --- | --- |
| MovementConfig | 本模块当前直接消费的移动速度、跳跃参数等最终运动配置 | 业务方选定或计算后提供；Avatar 持有当前值 |
| MovementState | 当前的位置、实际速度、朝向、落地/攀爬等状态 | 本模块根据输入、配置、地形与碰撞推进 |

这里的“最终配置”指进入本模块前，业务侧的属性计算已经完成。它不意味着人物每一帧都必须以指定数值运动：输入、加速度、阻力、地形、水域和击退等仍会影响实际运动状态。

模块使用 MovementConfig 推进运动，并让动作和动画反映当前 MovementState。可配置项只覆盖模块确实消费的参数；攀爬、游泳等若确实需要单独配置，再纳入相应参数，不建立覆盖所有角色属性的容器。

MovementConfig 不记录装备、技能、buff、等级等来源，也不提供叠加、撤销加成或计算优先级的规则。来源变化时，业务方重新给出所需配置；模块不会再叠加一次。第 28.8 节区分外部期望输入、当前生效配置和准备结果，并要求旧准备不能覆盖较新输入；各参数对进行中能力的确切生效节点仍按能力决定。

MobTemplate 同样可以带本模块使用的默认运动配置；Mob 的实际运动状态仍独立保存。这不要求 Avatar 与 Mob 继承同一个通用属性对象。

当前变身代码保存 morphSpeedBonus，但保持基础行走速度，同时应用变身的跳跃修正。这是当前产品把技能效果与运动配置组合起来的行为；按照已确认边界，抽取时这类业务加成计算应由外部完成，模块接收计算后的运动配置。[S11][s11]

### 6.3 外观与身体形态

建议区分：

- Avatar 的模块内身份与当前装备外观组合。
- AvatarAppearance：基础外观与装备部件组合得到的外观描述。
- BodyForm：当前采用的身体形态，例如普通身体或变身身体。

BodyForm 关联当前身体的表现组合、动作映射及相应用途的几何选择，它仍属于同一个 Avatar。变身隐藏装备外观不等于业务上卸下了装备。

身体变化可以是表现替换，也可以是复合表现。OpenMS 的形态路径隐藏原 Avatar 表现，而骑乘组合路径会将 rider、mount、saddle 按锚点和图层合成；因此 BodyForm 不能在实现时被收窄为单个 Morph 资源 ID。是否将组合规则命名为 BodyComposition 可后定，不增加第二个玩家实例；坐骑属性、疲劳和业务有效期仍在外部。[O4][o4] [O14][o14]

表现轮廓、运动脚点/地形接触、受击身体框分别表达，不能因画布大小改变就自动修改全部碰撞。普通身体可以按姿态选择受击框，形态或复合身体可以使用明确的帧/组合几何；具体关系见第 21.2 节。

BodyForm 不自动派生移动或跳跃加成。业务方若希望某个形态移动更快或跳得更高，需要独立提供相应 MovementConfig。

当前身体以 BodyForm 为准；RuntimeStatus 仅记录模块实际推进的形态过渡、动作占用或明确的运行反应计时，不能再保存一份独立矛盾的身体选择。业务方决定形态的业务有效期以及装备/技能如何改变参数；模块不因加载了某个技能等级行就自行启动 Buff 到期、撤销加成或恢复旧配置。身体过渡动画的结束与业务形态的失效是不同事实。

当前 activeBody 已经区分 avatar/morph，动作选择和接触几何也使用这一上下文，这是形态模型的基础。[S11][s11]

身体切换建议在一个明确的模拟提交边界生效，使 BodyForm、动作支持与相关用途几何引用同一有效身体上下文。必要逻辑资源未就绪时，不先清空当前身体或碰撞；仅受影响的地形接触与几何历史需要重新验证。外观变化不自动归零速度或解除脚下支撑，详见第 28.8 节。

## 7. Skill：两个定义领域，一个执行协调层

### 7.1 本轮已确认的四项决策

| 决策 | 模型约束 |
| --- | --- |
| 玩家与怪物技能完全独立，连基础定义也不共享 | 分别使用 PlayerSkillRegistry / PlayerSkillDefinition 与 MobSkillRegistry / MobSkillDefinition；不引入 BaseSkillDefinition、共同 Skill schema 或跨域 Skill ID |
| 被动技能和 Buff 的业务属性完全外置 | 模块接收影响运动、动作、身体和碰撞的最终配置/状态，不保存属性来源、Buff 列表、叠加和撤销规则 |
| 召唤物按实际运行能力分类 | 有独立运动、碰撞、动作的召唤物实现 Actor；固定区域和陷阱属于 MapObject |
| 统一 Skill Runtime，按 Capability 分发 | 技能执行由统一协调层组织，实际工作交给 Combat / Movement / Actor / Map；这些是职责域，不强制四个公开 Manager |

**共用从执行协调和底层能力开始。** 两个领域各自解释自己的定义，Skill Runtime 不要求先将它们转换为一个通用、可注册的 SkillDefinition。本文后续用“技能定义”泛指两类定义，不再将裸名 SkillDefinition 作为公共模型。

### 7.2 定义、登记、运行实例分开

| Model | 含义与关系 | 当前结论 |
| --- | --- | --- |
| PlayerSkillRegistry | 索引并验证玩家领域定义，维护该领域的内容身份、版本和引用 | 已确认与怪物领域独立 |
| PlayerSkillDefinition | 玩家技能的动作、运行能力及表现内容；可由多个 AvatarSkill 引用 | 不继承共同技能基类，也不承担学习/属性系统 |
| AvatarSkill | 某个 Avatar 的技能登记，引用一个 PlayerSkillDefinition | 由 Avatar 持有；外部业务决定登记和业务使用资格 |
| MobSkillRegistry | 索引并验证怪物领域定义，采用自己的标识、内容结构与规则 | 已确认与玩家领域独立 |
| MobSkillDefinition | 怪物技能自身的执行与表现定义；可被多个模板绑定引用 | 不复用 PlayerSkillDefinition 的基础定义、等级结构或校验器 |
| MobSkillSet | MobTemplate 的技能绑定集合及选择配置 | 只进入怪物领域；不保存实例目标或进度 |
| MobSkillBinding（暂名） | 模板怎样使用一项怪物技能：定义/变体引用、身体动作关联及已解释的时序/选择要求 | MobSkillSet 内的关联值，不要求公开 class；不把模板动作压入跨模板共享定义 |
| MobSkillState | 某只 Mob 的技能选择、占用及必要的执行间隔等状态 | 建议作为 MobState 的组成部分，不要求独立公开对象 |
| Skill Runtime | 解析所属领域、组织准入与执行进度，协调 Capability | 统一调度方向已确认；建议由 Handler 持有 |
| SkillExecution | 一次已接受的技能使用，记录来源、上下文、阶段和执行关联 | 共用运行概念；不要求两域的阶段细节或内部结构一致 |
| Capability | 本模块支持的一类执行能力及其所属职责域 | 可组合、可在多个阶段使用，不是互斥的技能分类 |
| Capability 步骤 | 一次执行中要调用的具体能力及依赖关系 | 内部执行值；不另立共同技能内容定义或通用脚本语言 |
| AttackExecution / MovementExecution | 分别表示确实需要持续推进的攻击/受控运动过程 | 由相应职责域维护；不是每个 SkillExecution 都必须产生 |
| ActionState / BodyForm / RuntimeStatus | Actor 当前动作、身体和必要运行限制 | Actor 保留权威状态，SkillExecution 关联它们，不复制一套 |

两个 Registry 可以被同一 Handler 运行配置引用，但索引、定义校验、资源解释和登记关系各自独立。共享动画资源、几何算法或底层执行能力不构成共享技能定义。相同的数值 ID 可以同时存在于两个领域，解析必须保留所属领域；禁止按裸 ID 跨域查找或兜底。

AvatarSkill 和 MobSkillSet 也不统一为 ActorSkillSet。实现了 Actor，不代表拥有玩家技能、怪物技能或技能注册能力。

### 7.3 两条入口如何汇合

```mermaid
flowchart TD
  PI["玩家输入 / 外部业务"] --> AS["AvatarSkill"]
  AS --> PP["玩家领域解析与准入"]
  PR["PlayerSkillRegistry"] --> PP
  MB["Mob Behavior"] --> MS["MobSkillSet 中的模板绑定"]
  MS --> MP["怪物领域解析与准入"]
  MR["MobSkillRegistry"] --> MP
  PP --> SR["Skill Runtime"]
  MP --> SR
  SR --> SE["SkillExecution"]
  SE --> CP["按阶段调度 Capability"]
```

图中的领域解析是内部职责边界，不要求新增公开 Adapter 类。玩家解析不会读取 MobSkillDefinition；怪物解析也不会读取 PlayerSkillDefinition。两者将**本次执行需要做什么**交给 Runtime，而不是先产出第三套统一的技能内容 schema。

ActionBinding 只选择 AvatarSkill 或非技能行为。外部业务判断学习、职业、MP、装备、业务冷却等资格，模块判断当前身体、地图、运动、动作占用和资源是否允许执行。Mob Behavior 从本模板的 MobSkillSet 中选择使用绑定，再解析所引用的怪物技能并经过怪物领域准入；它不模拟玩家按键。

启动请求与持续输入也要分开：按下、保持、释放、取消表达不同意图；是否蓄力、连发或引导，由领域定义和模块支持的执行能力决定，不把所有技能压成一次按钮事件。纯业务被动技能无需登记、无需持续创建 SkillExecution；被动触发若确实产生模块动作，由外部业务判断触发后再请求一次执行。

### 7.4 Capability 与四个职责域

| 分发目标 | 处理的运行内容 | 状态归属与限制 |
| --- | --- | --- |
| Combat | 攻击阶段、有效窗口、目标几何检测与命中事实 | 管理 AttackExecution 等战斗过程；HP/伤害/业务状态结算沿用第 22 节 |
| Movement | 冲量、受控冲刺、当前地图内瞬移、需要推进的特殊运动 | 使用 Map 空间条件，通过 Actor 受控能力更新唯一 MovementState |
| Actor | 身体动作、动作占用、形态过渡、当前身体/碰撞配置的应用 | Actor 持有 ActionState、BodyForm 等权威状态；不建立第二个角色状态仓库 |
| Map | 创建/移除召唤 Actor、固定区域、陷阱或其他受支持的地图对象 | Map 持有生成实例；涉及 Portal 仍沿用 Handler 协调的传送过程 |

一个冲刺攻击可以同时涉及 Movement、Actor 与 Combat。召唤技能可先经 Actor 播放施放动作，再经 Map 创建召唤物。能力之间可以有先后依赖，不能因为某项先准备好，就提前提交依赖它的后一项。

步骤前置条件还要区分逻辑阶段完成、有效几何事实和外部业务最终许可。前置事实可以已经提交，也可以处于同一有效私有候选中并与后续步骤共同提交；不要求同步路径先发布事实再等一拍。若来源后续运动依赖业务结果，Runtime 只消费对已声明能力的许可，不读取伤害/HP。来源后续步骤与目标 Reaction 可关联同一结果，但分别验证自己的 Actor、Map 和阶段作用域；不能把目标退役一概传播成来源步骤失效，见第 29.7 节。这是执行依赖关系，不增加共同技能定义或通用条件脚本。

VisualEffect、动画和音效是这些执行的表现关联，由表现层消费运行进度，不增加第五个技能属性系统。表现完成与否不能决定攻击结算、角色位置或召唤物业务存活。

建议由 Handler 持有 Skill Runtime，Runtime 引用当前 Map 的运行上下文。Combat 属于该地图的实时运行；Movement 使用地图几何并更新 Actor；Actor 能力作用于同一 Avatar/Mob/召唤物；Map 能力管理世界对象。Runtime 组织这些能力，但不拥有它们所操作的 Actor 和 MapObject。

### 7.5 一次执行与四种生命周期

需要分别表达：

1. **SkillExecution 的流程**：从本次准入成功到阶段结束或取消。
2. **Actor 的执行占用**：身体动作、转向限制或临时运动控制何时释放。
3. **领域内过程**：AttackExecution、持续 MovementExecution 等何时结束。
4. **已生成对象/表现**：召唤物、陷阱、区域、投射物及尾随特效何时消失。

这些生命周期可以关联，但不能用同一个“施法中”标志代替。SkillExecution 可以没有 AttackExecution；配置一次最终移速也不必产生 MovementExecution。召唤物已交给 Map 管理后，施放流程可以结束，不能让角色一直忙到召唤物退场。

共用 SkillExecution 表达执行身份、来源 Actor、所属 Map 实例/代次、所属技能领域及版本引用、当前阶段和能力关联。它不持有另一份 Actor 坐标、BodyForm、HP 或 Buff。角色动作占用与执行进度可以相互引用，但不能分别决定一次技能是否已经结束。

所有领域过程使用现有统一模拟时间推进，各自保留进度；不新增独立定时循环。Runtime 根据必要依赖协调准入及同一 Tick 的提交，Combat/Movement 仍校验自身运行条件。准备失败不生成半个执行；后续阶段失败可以停止未执行步骤，但不能倒退先前已经提交的世界事实。

现有代码分别维护 presentation.activeCast、effects[] 和攻击 cast.nextNodeIndex；beginPlayerAttack 接受已经准入的 activeCast，不重新处理按键。这支持将准入、身体占用、攻击节点和表现分开，但当前尚没有统一 Skill Runtime，也不等于已经支持通用多能力编排。[S11][s11] [S12][s12] [K2][k2]

### 7.6 最终状态进入模块，业务来源留在外部

| 外部业务做出的决定 | 模块接收并使用的内容 | 模块推进的事实 |
| --- | --- | --- |
| 装备、被动或 Buff 最终改变速度/跳跃 | MovementConfig | 实际位置、速度、落地/攀爬等 MovementState |
| 业务状态最终限制移动或动作 | 当前允许的运行能力/动作约束 | 根据约束接受或拒绝动作，维护本次执行自己的占用 |
| 业务决定切换身体或骑乘形态 | 已选定的 BodyForm 和所需身体资源 | 身体过渡、动作选择、形状和表现 |
| 业务状态最终影响碰撞 | 模块支持且验证有效的碰撞配置/参与状态 | 使用当前几何进行运动、接触和命中检测 |

这些输入分别落到已有 Actor 配置和状态边界，不增加包含所有属性的总状态容器。业务设置的限制与本次技能临时取得的动作占用应分别识别；释放一次执行占用，不能顺带清除仍有效的外部限制。

Buff 叠加、被动计算、到期撤销、形态的业务持续时间和最终数值重算由外部负责。模块可以推进明确的动作恢复、形态过渡或运行反应时间，但不根据某个 Buff 来源推导或恢复配置。业务上到期时，外部给出新的最终状态；模块不能拿施放时缓存的旧 MovementConfig 覆盖后来换装产生的新配置。

当前 scaledMovementConfig / morphStatsFromLevelRows 会读取变身效果并计算跳跃修正；这部分应移到业务侧。保留在模块的是使用最终运动参数、选择 activeBody、推进身体过渡和对应动画的能力。[S11][s11]

运动能力还需区分：一次冲量、持续受控运动、离散位置迁移和运动模式变化。**技能瞬移属于当前地图内的 Movement 能力**；Portal 表达地图触发点、目标连接及可能的跨图迁移，不能为了实现瞬移临时造一个门。若技能本身创建传送门，创建动作属于 Map 能力，门的使用仍按第 9 节处理。

离散位置迁移必须处理运动连续性：安装新位置时，重置旧位置/接触历史，防止接触或投射物检测把整段传送距离当作实际运动。当前 Adventure 的 resetContactMotion 和 OpenMS 的 relocateSimulation 均有相应机制；同图 sceneEpoch 不变也不能省略。具体目标接触是否立即建立，由该迁移能力的到达规则决定；技能瞬移与 Portal 可以不同。[A7][a7] [O10][o10] [O11][o11]

### 7.7 召唤物、固定区域与陷阱

| 对象 | 类型与归属 | 关系 |
| --- | --- | --- |
| 有独立运动、碰撞、动作的召唤物 | Map 管理的 Actor；暂称 SummonedActor | 有独立实例身份、运动/身体/动作状态；记录创造者与来源执行 |
| 固定区域 | MapObject | 有位置/范围、触发或执行进度；不为共享几何而强制实现 Actor |
| 陷阱 | MapObject | 可有动画、碰撞/触发范围和攻击能力；固定陷阱不因会播放攻击动画就成为 Actor |
| 纯召唤视觉 | VisualEffect | 没有独立世界行为，不创建虚假的 Actor |

创造者是 Avatar 时，Handler 仍拥有 Avatar；Map 拥有召唤出的 Actor。Map 的 Actor Registry 可以查询二者，但查询视图不改变所有权。

召唤物只需引用支持自身身体、运动、碰撞和动作的生成定义；可先作为 Map 创建能力的内容引用，是否独立命名 SummonDefinition 待定。它不必引用 MobTemplate，也不必占用 MobSlot；只有明确生成一只普通 Mob 时才使用 Mob 的生成模型。

“创造者 Actor / 来源 SkillExecution”是来源关系，不是生命周期上的父对象。召唤物不自动继承创造者的 PlayerSkillRegistry、AvatarSkill 或 MobSkillSet。若召唤物需要持续行动，可使用单独的内置行为和底层能力；是否进一步拥有某一领域的技能集合，留到该内容确有需要时确定。

固定区域和陷阱也能触发 Combat 能力。它们不能因此被伪装为 Actor，战斗来源模型需允许 MapObject 发起，并与创造者/业务归属分开，见第 21.1 节。目标若仍仅支持 Actor，不因来源扩展就自动开放所有 MapObject 作为受击目标。

### 7.8 结束、取消与跨图关系

| 关系 | 建议的默认方向 | 仍需明确的范围 |
| --- | --- | --- |
| SkillExecution 正常结束 | 释放自身占用，不自动销毁已生成的 Map 对象 | 不同能力哪些属于必须等待的步骤 |
| SkillExecution 被取消 | 停止未开始步骤，终止仍由本次流程控制的持续动作/运动 | 已发出的攻击、投射物和生成对象的取消传播规则逐类决定 |
| 外部形态/Buff 失效 | 业务重新提供最终状态；模块执行受控切换 | 身体切换与进行中动作冲突时的优先级 |
| Avatar 跨图 | 保留身份、技能登记和外部最终配置；旧 Map 的执行上下文失效 | 跟随召唤物是否迁移及如何在目标地图落位 |
| 固定区域/陷阱 | 归来源 Map，不自动跟随 Avatar | 离图时清理还是按有界地图快照保存 |
| Handler 关闭 / 对象退场 | 终止其自身有效作用域，拒绝迟到操作 | 来源已退场但仍存活的世界对象需要保留历史来源引用 |

同图传送不会自动销毁整个 Map，但可能改变运动接触或目标上下文；是否中断某类技能要显式决定，不能仅用 sceneEpoch 是否变化判断。

已经提交的命中/接触事实，不因 SkillExecution、AttackExecution 或来源 Actor 后来结束而被撤销。Pending 保留所需的最小事实与历史关联，按 Map 有效作用域、目标生命及期限处理，不要求来源执行继续活跃。尚未提交事实的飞行/延迟过程仍须有实际持有者，并按自身依赖接受取消或失效；独立世界对象按自己的生命周期处理。旧执行只能释放自己仍持有的占用，不能清除后来执行新建的状态，详见第 28.4、28.9 节。

### 7.9 内容支持与运行支持分开

一个定义“存在于源数据”不等于模块能执行。需要分别判断：所属领域能否解释定义、所需 Capability 是否支持、资源是否就绪、当前场景和 Actor 是否允许开始。缺失能力不能静默退回普通攻击，缺失 MobSkill 不能借同 ID 的 PlayerSkill 补齐。

WZ/FSDB 的原始字段和目录不是公共技能模型。各领域的内容适配保留来源事实，并只发布已确认的执行含义；字段名 hit、ball、affected 等本身不证明完整行为。当前 Mob 普通攻击策略明确 mobSkillEnabled 为 false；已有 attackN 普通攻击链路不能当作 MobSkillRegistry 已实现。[K3][k3] [K4][k4] [K6][k6]

OpenMS 固定提交可作为“协调器委派执行、运动/身体/生成对象分开推进”的工程参考；其学习、HP/MP、TemporaryStats、Buff 和形态到期业务不移入本模块，也不作为本项目目标版本行为已获证明的依据。[O1][o1] [O2][o2] [O3][o3] [O4][o4]

定义引用与资源准备的生命周期也需要分开。Registry 保存稳定内容引用；运行中的资源绑定/就绪状态属于当前执行或实例上下文，不写回共享定义。一个 SkillExecution 结束后，仍在场的召唤物、陷阱或尾效需要继续持有所需资源关系；地图快照保存逻辑引用和必要状态，不保存已失效的加载任务或表现句柄。可以由资源适配层维护引用与释放，不要求核心增加通用资源管理器。OpenMS SkillResources 的准备、资源持有和显示槽位分离可供参考，不直接复制其技能业务所有权。[O15][o15]

本节确定的是模型关系，不承诺首版同时实现所有 Capability；具体支持集合、阶段编排形式和接口签名另行设计。

### 7.10 执行上下文与阶段授权（本轮审查建议）

一个执行引用稳定定义，并不意味着所有输入都在开始时冻结，也不意味着每个阶段都读取最新数据。建议明确两类关系：

| 输入/事实 | 取值关系 |
| --- | --- |
| 所属技能领域、定义版本、本次已选变体 | 本次执行保持稳定；不得中途按同 ID 自动换定义 |
| 业务提供的动作节奏、位移量等已选执行参数 | 明确在施放开始还是具体阶段开始时固定；不在模块内重新计算属性来源 |
| 释放朝向、攻击原点、目标集合 | 由该能力规定锁定/跟随/重选时点；不是所有技能使用同一策略 |
| Actor 当前位置、接触、Map 环境及对象有效性 | 在需要它们的运行节点查询并验证，不能用施放前的整份 Actor 快照覆盖当前状态 |
| 当前 MovementConfig、BodyForm 与外部限制 | 保持 Actor 单一权威；对进行中过程何时生效由明确执行规则决定 |

这里的 ExecutionContext 是本次执行所采用的输入与引用关系，不是第二份角色状态，也不记录装备/Buff 来源。OpenMS 在持续施放时保留 info/rank，在 impact 时读取当前模拟位置，并在 reserveShot 时保存目标代次与释放方向；当前 Adventure 的首次节点则会固定原点与目标集合。来源表明取值时点必须显式表达，不能笼统约定全部快照或全部实时。[O5][o5] [O6][o6] [S12][s12]

持续、蓄力或分阶段技能还需要**业务阶段授权**。许可的覆盖范围必须包含本次阶段发生；一次许可可以明确覆盖单段、多个阶段/次数或整次执行，但不能隐式重用只针对上一段的许可。外部继续负责 MP、道具、业务冷却及其他成本/资格，模块在提交该阶段运行事实前检查许可与自身准入是否仍有效，不要求逐段外部往返，也不建立扣费协议。

OpenMS 的 commitPulse / commitRelease 在持续段和释放段分别检查并消费业务成本；lrss-msc 借鉴阶段边界，保留属性外置。第 28.6 节建议无有效许可或被拒绝时停止未提交后续段，异步待授权仅作为显式、有界能力；授权的提交形式和首批支持内容仍未冻结，不能先提交攻击再补问该段是否允许。[O5][o5]

## 8. Action、运行状态与画面效果

### 8.1 action 需要分清几个含义

| 概念 | 例子 | 性质 |
| --- | --- | --- |
| InputIntent | 当前希望向左、向上、跳跃 | 输入状态值 |
| InputAction | 用户触发主动作、技能或交互 | 输入请求 |
| ActionBinding | 主动作关联已注册技能，或关联地图交互 | 配置关系 |
| ActionState | 角色正在运动、施法或受到反应 | 运行状态 |
| AnimationClip | walk、walk1、ladder 等具体身体表现 | 表现定义 |
| GameEvent | 动作开始、检测到命中、退场、地图改变 | 模块已发生事实的通知 |

方向意图也与 Facing 不同：角色停止移动时仍有朝向。普通身体的 walk1 和变身身体的 walk 可以表现同一种运行中的运动。[S11][s11]

ActionState 在这里是状态集合的概念，不要求把行走、下落、施法和受击压成一个互斥枚举。运动状态、施放状态和反应可以分别表达，再由执行规则选择最终身体表现。例如施法期间仍可能受重力影响。

### 8.2 RuntimeStatus 与 VisualEffect

撤回上一版拟议的通用 StatusEffect/属性 buff 模型。加速、减速等业务状态由业务方维护；其对移动或跳跃的影响体现为业务方提交的新 MovementConfig。

RuntimeStatus 只表示本模块确实需要执行的短时状态，例如受击恢复、动作锁定、形态切换进度，以及明确保留的保护或执行计时。它关联 Actor，不持有业务 Buff 列表、属性来源、叠加规则或加成撤销逻辑。外部给定的最终动作/碰撞约束与本次执行的临时占用必须能区分，参见第 7.6 节；该名称不要求立即建立统一状态管理框架。

VisualEffect 表示画面效果，例如变身烟雾、命中特效和业务方提供数值的数字显示。它可附着对象或世界位置，通常与当前 Map 的表现生命周期关联。

一次技能可以同时引起运行反应与画面效果，但二者不必同时开始或结束。画面效果消失不能作为业务方是否完成伤害结算的依据。

当前已存在变身、保护、受击等状态；抽取时按是否直接影响模块执行判断其归属，不把现有产品状态统一升级为通用属性效果系统。

## 9. Portal、EntryPoint 与传送过程（本轮建议）

本节以现有实现为依据提出模型建议，不新增接口签名，也不决定战斗中的传送规则。需要区分三个问题：**在什么地方、满足什么条件可以离开；要去哪张地图的哪个落点；怎样让同一个 Avatar 安全地完成迁移。**

### 9.1 现有代码的事实

| 方面 | 当前实现 | 对模型的约束 |
| --- | --- | --- |
| 内容定义 | portalLogicalIndex 保留 sourceOrder、name、type、锚点、targetMap、targetName、enabled、自动范围 | 内容事实与传送过程状态分开 |
| 传送源可用性 | 非 type 0、目标名非空、目标地图不是禁用哨兵且已发布 | 这是内容可用性，不是任务/装备准入，也不保证目标名称一定存在 |
| 目标解析 | 源 tm + tn 对应目标地图中的 pn；空、缺失、重复匹配均拒绝 | 目标必须被准确解析，不静默选择第一项 |
| 落点能力 | 查找目标时不要求目标 enabled | 不能从这里离开，仍可到达这里 |
| 同图传送 | 复用当前地图，更新位置、运动和相机；不增加 sceneEpoch | 传送不必发生地图切换 |
| 跨图传送 | 准备目标，成功发布后才安装当前地图、坐标和缓存 | 准备中的目标不能提前成为当前 Map |
| 到达 | 目标锚点 y 减 10、速度归零、保留源朝向，按目标环境重建运动状态 | EntryPoint 坐标与实际到达处理是不同概念 |
| 首次进入 | 当前使用 FieldPlan 中的玩家 seed，默认值是固定的 222000000 出生坐标 | 并未实现“动态选择第一个 sp”，不能将其视为通用默认入口 |

依据：传送索引、目标解析、事务规划、到达处理、MapSession 和初始状态源码。[P1][p1] [P4][p4] [P5][p5] [P6][p6] [S5][s5] [P11][p11]

### 9.2 建议涉及的 Model

| Model / 概念 | 持有者 | 负责表达 |
| --- | --- | --- |
| PortalDefinition | MapDefinition | 地图内身份、世界锚点、触发方式与范围、目标引用、必要表现定义 |
| Portal | 当前 Map | 这张地图中传送点的运行视图，以及显式启停等需要维护的状态 |
| EntryPoint | MapDefinition；由目标 Map 解释 | 一个可到达的地图锚点及到达配置；允许没有向外传送能力 |
| PortalDestination | Portal 的目标值；也可由业务方单独给出 | 目标地图及目标 EntryPoint 的引用，允许同图 |
| TransferState | Handler | 当前一次传送的来源、目标、准备/提交结果与过期请求识别 |
| 到达处理规则 | 地图进入过程使用的配置/值 | 锚点偏移、朝向、速度和目标环境中的接触初始化 |

这些名称用于明确职责，不要求新增六个独立公开对象。到达处理可以先是一组内部规则；Portal 的运行视图也可以只是 Map 提供的对象视图，按需增加状态。

**Portal 与 EntryPoint 在概念上分开，但可以由同一条地图内容记录组合表达，复用同一个锚点。** 不必为了两个名称保存两份可相互矛盾的坐标；也不要求所有 EntryPoint 都有出口。

Portal 是地图交互/连接对象，不纳入当前建议的运动实体 Actor。共享 Actor 接口也不意味着 Mob 自动获得跨图传送行为；当前触发代码针对玩家，Mob 迁移留待有实际需求时再定义。

```mermaid
flowchart TD
  H["Handler"] -->|"持有"| A["Avatar"]
  H -->|"管理当前实例"| M["Map"]
  H -->|"协调进行中的迁移"| T["TransferState"]
  M -->|"管理"| P["Portal"]
  M -.->|"访问并控制状态"| A
  P -->|"提供目标值"| D["PortalDestination"]
  D -.->|"解析为"| E["目标 EntryPoint"]
  T -.->|"准备目标并提交绑定"| M
  T -.->|"提交到达状态"| A
```

图中的目标引用不会直接持有另一张活动 Map。EntryPoint 的定义属于目标 MapDefinition；同图时由当前 Map 解释，跨图时由准备中的目标 Map 解释。

### 9.3 身份、目标引用与连接关系

**传送点身份不能直接使用名称。** 真实 222000000 数据有多个 sp 和多个 tp。现有自动门禁使用 mapId + sourceOrder 区分记录；sourceOrder 只在同一内容版本内稳定。[P9][p9] [P3][p3]

建议在模型上区分：

- 传送点的地图内身份，用于运行对象引用与门禁记忆。
- 原始名称 pn，用于内容兼容和命名落点解析。
- PortalDestination 中的目标地图和落点引用。

第一步可沿用内容版本内的来源身份；若以后需要跨内容更新保持身份，再增加明确的内容 ID。保留名称寻址时，只要求被引用的目标名称唯一匹配，不应因为重复 sp 就拒绝整张地图。若规范化阶段转换为明确的 EntryPoint ID，必须先完成同样的唯一性校验。

连接是**有方向的引用**。多个出口可以指向同一个落点；同一个点可以兼作入口和出口；反向通路需独立存在。无需 PortalPair、世界图管理器或让所有地图互相持有运行实例。

例如 222000000/in00 指向 222000001/st00，但 st00 没有向外目标；返回使用另一条 out00 → 222000000/in00。真实数据已经体现了“进入地点”和“返回出口”可以不同。[P9][p9] [P10][p10]

### 9.4 触发条件、可用状态与表现分开

PortalDefinition 需要表达触发方式和空间范围，不能只保存坐标与目标。当前可观察到的两条路径如下：

| 路径 | 当前规则 | 设计含义 |
| --- | --- | --- |
| 按键触发 | 非重复 Up 按下；脚点落在 x ± 20、y ± 50；重叠候选按 sourceOrder 升序选取 | 输入是一次触发意图，不是一直按住就每帧传送 |
| 范围自动触发 | type 3；使用 hRange/vRange，缺省整体范围 100 × 100；截断脚点、右下边界不包含；重叠候选按 sourceOrder 降序选取 | 与按键路径分开，不应统一成“按上”或“最近的门” |
| 水中按键准入 | 需要 grounded 且存在地面 contact；陆地图没有同样的强制落地门槛 | 准入会读取 Avatar 运动状态与 Map 环境 |
| 水中自动出口 | 可以在梯顶、没有地面 contact 时触发 | 不能把“水中必须站地”升级为所有 Portal 的共同条件 |

这些是当前内容适配/运行规则。新模型可以表达按键、自动、仅落点等能力，但不直接把原始 pt 数字当作公共行为接口。[P2][p2] [P3][p3] [P7][p7] [P13][p13] [P14][p14]

需保留一项现状差异：Up selector 只排除 type 0，仍可能选中 type 3。现有实现并没有严格保证 type 3 只能自动触发。抽取时需要决定兼容现状还是收紧类型映射，并补充相应行为约束；本节不悄然改变它。

运行中至少分清：

- **内容可用**：目标地图是否属于可用内容，目标引用能否解析。
- **业务启用**：业务方是否允许这条连接被使用；动态启停是建议新增能力。
- **本次可触发**：Avatar 是否在范围内，输入/运动条件是否满足，Handler 是否已有传送。
- **表现状态**：是否显示、是否处于隐藏门显现动画；不决定传送资格。

现有隐藏门显现范围与传送触发范围已经分开，逻辑索引也独立于渲染节点。[P2][p2] [S8][s8] 对外读取“当前可触发”时，它是上述条件的评估结果，不应维护成第二份容易失真的权威布尔状态。

自动门还需要**针对本次运行和 Avatar 的重触发记忆**：当前连续重叠期间只尝试一次，失败也不反复请求；到达时重叠的自动门先抑制，离开后再进入才恢复。它不是固定时长冷却，也不属于共享 PortalDefinition。可作为 Handler 的当前交互上下文实现，离图后是否持久化再按实际需求决定。[P3][p3]

### 9.5 EntryPoint 与 Avatar 的到达状态

EntryPoint 是空间锚点，不生成新的 Avatar，也不承担 MobSlot 的生成/占用职责。目标 Map 根据锚点、地形、环境和到达规则形成待提交的 Avatar 状态；提交后仍由同一个 Avatar 保存唯一的权威状态。

当前工程的到达行为如下，作为兼容方案记录；新增模块的普通 Portal 推荐采用下述首拍接触恢复工作基线：

1. 由目标锚点计算候选脚点；当前兼容规则为 x 不变、y 减 10，最终位置仍经过目标环境和支撑查询处理。
2. 速度归零，保留到达前朝向；若将来需要入口指定朝向，再明确覆盖规则。
3. 解除源地图的地面/绳梯接触，按目标地图的陆地或水域状态重新建立运动关系。
4. 不强制所有落点 grounded。当前代码会避免把角色吸附到明显更高的平台；需要时从到达点自然下落。
5. 相机跟随新的位置，并受目标 Map 边界约束。

10 像素偏移是现有内容兼容规则，不必固化成所有外部地图格式的通用要求。Arrival 的几何合法性、支撑查询和运动初始化由模块处理；外部业务不应为落点伪造地面接触或运动状态。[P5][p5] [P6][p6]

**到达提交与首次运动恢复是两个阶段。** CMS079 的 G38 已 CLOSED-STATIC：C-054/061 的同图路径清接触后写坐标、清速度；C-055/062 的跨图到达参数不执行立即地形绑定；C-088 闭合首次物理推进中的接触重建。当前 buildArrivalMovementState 会预先查询支撑，不能与该链直接等同。第 28.7 节将“位置合法、旧接触已清理，由下一次目标地图运动推进尝试恢复接触”收敛为普通 Portal 的推荐工作基线；现有预查询保留为显式兼容策略。未找到支撑时仍可空中运行，首拍恢复不承诺首次 Tick 必定 grounded。该建议不追记为用户已确认，也不推广到全部技能瞬移。[A2][a2] [A3][a3] [A6][a6] [P5][p5]

迁移提交还需标记运动不连续并重置用于扫掠检测的旧位置历史；否则同图传送可能在两端之间产生虚假接触。空间连续性的变化不自动撤销之前已提交的命中事实；目标锁定、执行取消与 Pending 有效性按各自作用域处理。[A7][a7]

**首次进入与指定传送目标应分开。** 可以建议 MapDefinition 具有一个明确的默认 EntryPoint，供首次进入或调用方明确选择缺省入口时使用；这是新增设计。对于已经指定但缺失/歧义的落点，维持拒绝，不退回 sp、第一条记录或地图默认出生点。[P4][p4] [P11][p11]

严格拒绝是本模块采用的明确策略。OpenMS arrivalPosition 对缺失的命名目标存在回退 portal ID 0 的路径；不能将本文策略写成三源共同要求，也不因该参考就加入静默回退。[O13][o13]

Avatar 身份、装备外观、当前 MovementConfig 与技能登记建议跨图持续；目标 Map 只改变地图环境和需要重建的空间状态。当前跨图路径通过 authorityAfterCrossMapReplace 取目标 FieldPlan 的 movementConfig，并在 Subsystem 中重建玩家表现上下文，抽取时必须调整这些产品耦合，避免覆盖业务方已经提交的角色配置。身体形态、技能执行、保护等状态的跨图规则另行讨论，不在本节确定。[P8][p8] [S8][s8]

### 9.6 Handler、Map、Avatar 如何完成一次传送

建议一次传送按以下职责协作：

1. **来源 Map 评估触发。** 访问当前 Avatar 的脚点、运动状态，结合 Portal、环境和输入得到传送意图。
2. **Handler 接纳一次迁移。** 持有进行中的 TransferState，记录来源 Map 实例和目标引用，避免重叠启动多个迁移。
3. **准备目标与落点。** 同图复用当前 Map；跨图加载并验证目标定义，按缓存策略恢复或创建 Map，计算到达状态。准备值还不改变 Avatar 的当前绑定。
4. **统一提交。** 先完成可能失败的准备与表现发布；发布成功后，Handler 一次安装当前 Map、Avatar 的到达状态和地图访问关系。源 Map 在此之前仍是当前 Map；目标 Map 不能提前驱动同一个 Avatar。
5. **完成或结束本次尝试。** 成功后记录实际到达结果、设置自动门重触发记忆；拒绝或取消不能留下半张地图、半份角色状态。

当前实现已有准备票据、travelToken、prepareGeneration 和来源实例代次检查，可以阻止迟到加载结果覆盖新场景；MapSession 在发布成功后才安装活动实例和缓存。这些都是上述职责的实现基础，不要求把这些内部字段直接公开。[P7][p7] [P8][p8] [S5][s5] [S8][s8]

异步准备完成后，还应根据提交时仍有效的 Map 实例和最新 Avatar 状态形成最终到达结果。当前代码会先推进到最新时间，再规划提交；TransferState 不应保存一份触发时的 Avatar 快照并整份覆盖后来更新的角色配置或状态。[S8][s8]

两条路径要保留不同效果：

| 同图传送 | 跨图传送 |
| --- | --- |
| Map 实例、Mob 人口和地图运行状态继续存在 | 目标 Map 按缓存策略恢复或新建 |
| 更新 Avatar 落点、运动接触与相机 | 同时更新当前 Map 与 Avatar 的地图绑定 |
| 不增加当前 sceneEpoch | 表现上下文使用新的场景代次 |
| 仍可能为同步表现而重新发布渲染树 | 准备并发布目标场景后安装当前权威状态 |

本文当前支持的“同图传送”指复用活动 Map 实例的位置迁移，不能无条件重新进入地图并重置怪物或地图状态。[P6][p6] [S5][s5] [S8][s8]

目标地图定义身份、所选 Map 实例和迁移方式是不同事实。OpenMS 对部分脚本/type 4/5 路线即使目标地图 ID 相同，也走 field/packet 入口。这仅作为模型扩展参考：不能把“mapId 相同”永久定义为所有传送类型必须复用当前实例；当前未支持类型显式保持不支持，无需本轮增加实例地图或网络协议。[O12][o12]

失败语义也要准确：当前跨图准备期间源地图仍继续运动，内容拒绝/取消只结束本次传送；不会把角色倒退到发起请求时的位置。发布失败不会安装目标地图和缓存，但部分异常仍会终止当前运行，因此现有代码并未保证“任何失败都可以继续玩”。新模块后续需要明确可恢复拒绝和运行故障的边界。[P7][p7] [P8][p8] [S5][s5] [S8][s8]

MapSnapshot 只保留地图自己的运行事实。通过 Portal 返回地图时，Avatar 按本次目标入口到达，不把缓存中的某个旧玩家坐标重新当成角色真相。准备中的传送和过期异步结果也不应随地图快照复活。

### 9.7 与 PokeMan 及外部业务的边界

PokeMan 的 MapTransferRecord 将踩格、接触和边缘触发规则，与目标地图、目标坐标、朝向分开；MapEntry 也能表达首次进入或业务主动切图。可以借鉴“触发规则与进入过程分离、Handler 统一协调”的关系，但其当前实现没有命名 Portal/EntryPoint 实体，不能据此要求 Adventure 改为格子坐标直连。[P12][p12] [S1][s1]

因此 PortalDestination 应能脱离来源 Portal 单独表达一次进入目标。业务主动切图可以使用同一进入过程，不必在旧地图临时创建一个门。首轮先覆盖现有命名落点；任意世界坐标、动态目标选择和入口覆盖可作为后续扩展，暂不设计其接口形式。

任务、等级、装备资格、消耗道具和脚本路由由业务方判断。模块只需要最终启用状态或已选定目标，负责空间触发、目标解析、迁移和运动状态。若业务需要成功后结算，可以依据已提交的到达结果；本节不创建属性、任务、脚本或交易系统。

### 9.8 尚需收敛的 Portal 问题

- 原始 pt 与模块触发能力的映射，尤其 type 3 的 Up 兼容行为。
- 是否首轮就支持动态启停/目标变更；变化发生在准备中时如何使旧请求失效。
- 默认 EntryPoint 的内容定义，以及未来是否支持直接指定世界坐标。
- 重叠候选的优先规则是否原样兼容；当前两条路径的排序不同。
- 自动门触发记忆、MapSnapshot 和离图/返回的关系。
- 可恢复传送拒绝与运行故障的区分；是否允许业务配置加载期间的运动限制。
- 身体形态与短时执行状态的跨图规则；技能、战斗对象与生成对象按第 7.8、21、25 节继续收敛。

## 10. 需要纳入关系图的配套模型

这些概念有助于保持主模型完整，优先作为组成部分或值对象，不必全部成为顶层公开对象。

| Model | 主要归属 | 与主模型的关系 |
| --- | --- | --- |
| Terrain / CollisionGeometry | MapDefinition | 约束 Avatar 与 Mob 的运动和合法出生位置 |
| MapEnvironment | MapDefinition | 水域、边界、地图限制等影响当前模拟 |
| PortalDefinition / EntryPoint | MapDefinition | 定义传送源、落点与目标引用，详见第 9 节 |
| Portal | 当前 Map | 访问传送点定义与本次运行的可用状态 |
| TransferState | Handler | 一次传送的准备、提交、拒绝或取消，不拥有另一份 Avatar |
| SpawnRule | Map 的生成配置 | 关联 Slot、Template 与生成条件 |
| BehaviorDefinition / BehaviorState | 前者在 MobTemplate，后者在 Mob | 分开行为规则与当前追击/巡逻/攻击状态 |
| Projectile / 飞行过程 | 所属 Map 的 Combat 或明确委派的运行过程 | 后续判定必须有持有者，见第 28.4 节；具体公共模型与组织方式待能力样例确定 |
| RuntimeStatus | 被作用的 Actor | 记录动作限制、受击恢复等直接执行状态，不计算属性加成 |
| SummonedActor | Map | 具有独立运动、碰撞、动作的召唤实例；来源引用与所有权分开 |
| MapObject | Map | 固定区域、陷阱及其他世界交互对象；可触发运行能力但不强制实现 Actor |
| Skill Runtime | 建议由 Handler 持有 | 管理 SkillExecution，引用当前 Map，协调四个 Capability 职责域 |
| ExecutionContext / 阶段授权关系 | 所属 SkillExecution | 区分已选输入、实时查询和每阶段业务许可，不复制 Actor 或业务属性 |
| TargetSelectionRule / State | 执行定义/所属执行 | 候选数量、顺序与锁定关系；最终业务资格由外部提供 |
| ContactFact | 一次获准接触的结果值 | 无需 AttackExecution，也可进入外部结算与受控 Reaction |
| VisualEffect | 当前场景，关联实体或世界位置 | 画面表现，不持有伤害真相 |
| CameraState | Handler 当前场景的表现上下文 | 跟随 Avatar，受 Map 边界约束 |
| MapSnapshot | Handler 的缓存 | 保存非活动地图状态，不自行推进时间 |
| DefinitionCatalog | 运行配置中的内容索引集合 | 可组合地图/模板/外观等目录及两套独立技能 Registry；不是公共 SkillRegistry |
| GameEvent | 临时结果值 | 表达已发生的地图、运动和交互事实；HitResult / ContactFact 与外部结果分层见第 21、22、28 节 |

普通攻击投射物和行为状态已存在于当前运行模型中，但完整的上述统一命名与对象组织属于本次设计方向。[S7][s7]

## 11. 所有权、基数与跨图关系

| 关系 | 建议基数与含义 |
| --- | --- |
| Handler — Avatar | 1 个玩家实例 |
| Handler — 当前 Map | 0..1 个活动实例 |
| Handler — MapSnapshot | 0..N 份缓存状态 |
| Handler — TransferState | 建议最多 1 个进行中的传送过程 |
| Handler — Skill Runtime | 建议 1 个协调器；与当前 Map 使用同一模拟推进 |
| Handler 运行配置 — PlayerSkillRegistry / MobSkillRegistry | 分别引用两套定义集合；不共享技能基础定义或解析规则 |
| MapDefinition — PortalDefinition / EntryPoint | 0..N 个传送点定义和落点能力，可由同一记录组合 |
| Map — Portal | 管理当前地图中的传送点运行视图 |
| PortalDestination — EntryPoint | 一个已选定目标引用对应一个落点；多个来源可指向同一落点 |
| Map — MapDefinition | 引用 1 份定义 |
| MapDefinition — SlotDefinition | 0..N 个生成位定义 |
| Map — MobSlot | 管理本次运行的预置/临时生成位及占用状态 |
| MobSlot — 在场 Mob | 首轮最多 0..1，只计算未退场的占用 |
| MobTemplate — Mob | 1 个定义可产生多只实例 |
| Mob — MobState | 每只 Mob 一份权威状态 |
| Avatar — EquipmentSet | 一组装备外观组合 |
| Avatar — MovementConfig | 业务方提供的当前运动配置 |
| Avatar — MovementState | 本模块推进的当前运动状态 |
| Avatar — AvatarSkill | 0..N 项已注册技能 |
| AvatarSkill — PlayerSkillDefinition | 每项只引用 1 个玩家领域定义 |
| MobTemplate — MobSkillSet | 0..1 份怪物技能选择配置；集合内可有 0..N 个模板使用绑定 |
| MobSkillBinding — MobSkillDefinition | 每项绑定引用怪物领域的一项定义/已选变体，并关联本模板动作与使用要求；多绑定可引用同一定义 |
| Mob — MobSkillState | 每只 Mob 独立维护必要运行状态，不写入模板 |
| Skill Runtime — SkillExecution | 管理 0..N 个执行实例，各自关联发起者及 Map 上下文 |
| Actor — SkillExecution | 发起/当前占用关系，不是 Actor 再拥有第二份执行状态；按实际占用决定并发，冲突默认拒绝的建议见第 28.6 节 |
| SkillExecution — 领域内过程 | 0..N 个 AttackExecution、持续 MovementExecution 或即时能力步骤 |
| Map — SummonedActor / MapObject | 管理生成实例；创造者与来源执行只作关联，不改变所有权 |

“MobSlot 最多一只在场 Mob”是建议的占用关系，不等于删除所有退场记录。当前固定人口模型仍保留每个 placement 的 Mob 记录；未来重生需定义历史记录与当前占用的关系。

### 跨图时建议分别处理

| 内容 | 建议归属/处理方向 |
| --- | --- |
| Avatar 身份、装备外观、当前运动配置、技能注册 | 归 Handler 持有的 Avatar，建议跨图持续；业务方可独立更新配置 |
| Avatar 位置与碰撞接触 | 按目标 EntryPoint 和目标 Map 环境重新建立；不恢复为该地图缓存中的旧玩家坐标 |
| Map 的 Mob 人口和已有运行状态 | 按地图缓存策略保留或重建；同图传送不重新生成 Mob |
| 当前 SkillExecution、战斗目标、投射物 | 受所属 Map 上下文约束，取消/恢复见第 7.8、21、25 节；不随 MapSnapshot 盲目恢复 |
| 召唤 Actor、固定区域和陷阱 | Map 管理；跟随迁移、离图清理或快照恢复分别决定，不自动跟随创造者 |
| 身体形态、保护和动作恢复 | 逐项决定保留还是清理；业务 Buff、业务冷却和属性来源不由模块缓存 |
| 渲染对象身份 | 随表现重建，不能替代业务实例身份 |

## 12. 一个贯穿模型的例子

以下是概念示例，传送关系使用真实地图数据；装备和怪物描述只用于说明模型关系。

1. Handler 持有一个 Avatar，并管理当前 Map。
2. Map 的两个 MobSlot 可以引用同一个 MobTemplate，生成身份、位置和运动状态各自独立的 Mob。
3. 业务方计算移动/跳跃参数，将 MovementConfig 交给 Avatar；独立选择 EquipmentSet。模块使用这些最终配置，不追踪装备如何造成属性变化。
4. Avatar 持有外部业务登记的 AvatarSkill；玩家主动触发 SkillExecution，Mob 根据 MobSkillSet 与 BehaviorDefinition 自动触发，执行与结算关系见第 19–25 节。
5. Avatar 来到地图 222000000 的 in00。Map 根据脚点、输入和运行状态判断是否满足触发条件。
6. in00 的目标为地图 222000001 的 st00。st00 本身不能触发传送，但可以作为 EntryPoint。
7. Handler 准备目标 Map；目标 Map 根据 st00 的锚点和环境计算待提交的落点与运动状态。准备及发布成功后，统一提交当前地图、Avatar 到达状态和访问关系。
8. 提交后仍是同一个 Avatar，已经位于目标落点；装备外观与业务方给定的运动配置保持。旧地图是否保留快照由地图缓存策略决定。
9. 从 out00 返回时，目标是原地图的 in00；返回路线是独立连接，不由前一条连接自动生成。若恢复旧 Map，恢复的是地图运行状态，Avatar 的位置仍按本次目标入口确定。

## 13. 与现有代码的对应

| 现有代码/数据 | 对应 Model | 当前成熟度与设计差距 |
| --- | --- | --- |
| FieldPlan、MapSimulationPlan | MapDefinition | 已有定义基础，仍含产品和表现耦合 |
| map-session.active.runtime | 当前 Map | 已有单活动地图与快照缓存机制 |
| placements | MobSlot 的空间定义 + 默认生成关联 | 当前与 templateId 合写；动态占用/重生未完整建模 |
| templates | MobTemplate | 已有动作、运动、接触和普通攻击定义 |
| runtime.mobs | Mob + MobState | 已有独立实例、运动、AI、战斗与生命阶段 |
| fieldState、movementState、presentation | AvatarState 的不同部分 | 尚未整理成独立完整 Avatar 聚合 |
| portalLogicalIndex、原始 map.Portal 行 | PortalDefinition + EntryPoint | 现有记录合写出口与落点；name 允许重复，目标引用要求唯一匹配 |
| portal-trigger、portal-automatic | 传送触发条件与门禁 | 已区分按键与自动路径，类型兼容和候选优先级仍需明确 |
| portal-target-resolve、portal-arrival | PortalDestination 与到达处理 | 严格目标名解析；按目标环境重建位置与运动接触 |
| portalTravel、异步准备票据、map-session | TransferState 的实现基础 | 状态散布在 Subsystem/FieldState 中，抽取后建议由 Handler 协调 |
| AvatarPlan、内部 paint plan | 外观、身体与动画定义 | 用于装备外观与身体组合；业务装备属性不纳入模块 |
| movementConfig 与当前变身运动修正 | MovementConfig 的输入基础 | 运动参数可保留，装备/技能造成的加成计算应由业务方完成 |
| skillPlan、playerAttackContentPlan | PlayerSkillDefinition 的内容/执行基础 | 当前技能、等级和产品规则固定；不推广成玩家/怪物共同定义 |
| template.ordinaryAttacks、普通攻击选择 | 普通攻击定义 / Mob Behavior 的基础 | 当前明确关闭 MobSkill；普通攻击不能充当 MobSkillDefinition |
| reuseDeadlineBySkill | 需要拆分的执行占用与产品重用策略 | 身体恢复归执行；业务冷却外置，不能原样升级为公共冷却系统 |
| presentation.activeCast 与 attackOwner.state.cast | SkillExecution、Actor 动作及 Combat 过程的不同部分 | 前者偏身体，后者持有命中节点/目标摘要；统一关联，保留不同进度和职责 |
| activeBody | BodyForm | 已有普通身体与变身身体区分 |
| effects、攻击反馈、投射物状态 | VisualEffect / Projectile 的基础 | 生命周期需要在模型层分别说明 |
| SKILL_BY_BUTTON、held buttons | ActionBinding / InputIntent | 产品输入配置应与技能定义分开 |

对应依据见地图计划、运行状态、地图会话、角色模型、技能表现及攻击业务状态源码。[S3][s3] [S5][s5] [S7][s7] [S9][s9] [S11][s11] [S12][s12]

## 14. 当前模型决策状态

### 用户已确认

1. **Avatar 的所有权**：Handler 持有 Avatar；当前 Map 可访问它，并通过 Avatar 提供的能力控制状态。Avatar 是角色状态的唯一权威。
2. **共同基础接口**：Avatar 和 Mob 具有共同基础接口；Actor 是建议名称，具体能力仍需收敛。
3. **属性边界**：业务方负责属性定义、计算和变化来源。模块只接收直接影响自身运行的配置，维护运行状态。
4. **战斗业务结算边界**：内容外部提供，模块产生执行和命中事实，外部负责伤害/HP/死亡等业务结算，模块落实经验证的反应；此前记录的结算同步性与 Mob Behavior 决策见第 25 节。
5. **技能领域完全隔离**：PlayerSkillRegistry / PlayerSkillDefinition 与 MobSkillRegistry / MobSkillDefinition 完全独立，不共享技能基础定义。
6. **被动与 Buff 边界**：业务属性及其来源全部外置，只向模块提交影响运动、动作、身体和碰撞的最终配置/状态。
7. **召唤物分类**：独立运动、碰撞、动作的召唤物属于 Actor；固定区域、陷阱属于 MapObject。
8. **执行协调**：采用统一 Skill Runtime，根据 Capability 分发给 Combat / Movement / Actor / Map。

### 当前草案建议，尚待后续讨论收敛

- Map 表示运行实例，MapDefinition 表示共享定义。
- MobSlot 表达生成空间和占用，MobTemplate 表达怪物种类，生成配置关联二者；默认模板、单只占用、动态生成等属于建议。
- 模板身份、生成位身份、某次出生身份分开；具体生命周期与重生协议仍需设计。
- Portal 归 Map；EntryPoint 表达到达能力；PortalDestination 以值引用目标；TransferState 归 Handler，详见第 9 节。
- Avatar 身份、装备外观、业务方提交的 MovementConfig 和技能登记跨图持续；目标 Map 重新建立其空间状态。当前产品实现仍需调整，不能视为已经达到该模型。

### 仍需补充的模型问题

- Map 的 Static World、Dynamic Actor、Runtime Effects 如何分组。
- Actor 共同接口的准确范围，以及 Avatar/Mob 特有状态的边界。
- Avatar 由 Map 访问和控制时，受控能力覆盖哪些状态，哪些状态变化仍由 Handler 或外部业务发起。
- MovementConfig 的具体配置维度，以及配置变化与 MovementState 的同步语义。
- BodyForm、Appearance、Animation 与 Collision Profile 的关系。
- NPC、Reactor、可交互物件是否作为 Actor 特化或独立 Map Object。
- Map、Actor、Runtime Effect、召唤物和陷阱的生命周期、跨图与快照规则。
- 两套技能定义的领域内容闭包、Capability 支持范围、执行冲突与取消传播关系。
- MobSlot 是否支持临时创建、动态换模板、重生，以及离图后的生成计时策略。
- Portal 类型与触发能力的归一化、默认 EntryPoint、运行时启停/重定向、传送失败分类，以及自动门离图后的重触发记忆是否需要快照化。

首轮不需要同时加入完整背包、交易、任务、掉落、多人、通用存档或统一 Entity/Component 框架。需要扩展时，基于已明确的定义、实例和状态关系再增加模型。

## 15. 分析基线与源码依据

本轮编辑起点为分支 `design/lrss-msc` 的 v0.8 文档提交 `6ea1fec794cdf8465630e64e419566863b62ac64`；运行代码及 CMS079 仓库研究资料固定于 Adventure `9841bfea1598db0d93dbadaf43e3fff6c1981246`。PokeMan 参照保持 `ee7c60ef1fd715e73b2125e425091b9374a195b4`；GMS062 参考为 `colemancda/MapleStory-v62-Decomp@e7e4ca75337fbb9581127614f7de8b6bfa83e4be`；OpenMS 为 `tensorfish/openms@07994de02756356e3e025e3aca9e79433898d2c8`。第 27 节保留三源审查及证据分级，第 28 节记录场景推演，本轮直接核对正式 FSDB、固定运行源码及已登记内容审计，形成第 29 节。未重新运行/反汇编原始 079 映像、打开原始 WZ 或运行 062 parity。固定参考不证明跨版本行为相同。本文只调整设计文档，没有实现新增模型或更改运行行为。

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

### Portal 专题源码

- [P1：传送点逻辑索引][p1]
- [P2：按键触发与隐藏门显现范围][p2]
- [P3：自动传送与重触发门禁][p3]
- [P4：传送目标严格解析][p4]
- [P5：到达位置与运动状态][p5]
- [P6：同图与跨图传送规划][p6]
- [P7：传送运行桥接与异步准备][p7]
- [P8：跨图发布与权威状态安装][p8]
- [P9：真实地图 222000000 传送内容][p9]
- [P10：真实地图 222000001 传送内容][p10]
- [P11：当前玩家初始 seed][p11]
- [P12：PokeMan 传送规则定义][p12]
- [P13：Up 事件与移动意图][p13]
- [P14：传送触发范围常量][p14]

### Skill 专题补充源码

- [K1：玩家攻击内容与固定产品校验][k1]
- [K2：玩家攻击运行桥接][k2]
- [K3：普通攻击策略及明确关闭的 MobSkill][k3]
- [K4：Mob 普通攻击执行与投射物推进][k4]
- [K5：Mob 普通攻击定义派生][k5]
- [K6：M8.5 来源研究中的普通攻击 / MobSkill 区分][k6]
- [K7：Mob 普通攻击内容校验][k7]
- [O1：OpenMS SkillSystem 委派执行与业务耦合][o1]
- [O2：OpenMS 世界、运动与生成对象协调][o2]
- [O3：OpenMS 召唤物独立状态与推进][o3]
- [O4：OpenMS 身体形态与原角色表现关联][o4]

### 三源审查补充依据

- [A1：三源对齐方法][a1]；[A2：079 声明台账][a2]；[A3：079 缺口台账][a3]；[A4：证据登记][a4]；[A5：文档分类][a5]。
- [A6：079 到达首拍研究][a6]；[A7：当前运动连续性与接触几何][a7]；[A8：当前几何源状态][a8]；[A9：当前 Combat 私有候选][a9]。
- [A10：接触三源研究][a10]；[A11：玩家攻击三源研究][a11]。
- [V1：062 工程与状态说明][v1]；[V2：固定函数状态表][v2]。本轮具体函数及限制见第 27.5 节。
- OpenMS 的 [阶段执行][o5]、[目标与攻击][o6]、[接触结算][o7]、[Mob 生命周期][o8]、[几何][o9]、[运动][o10]、[技能位移][o11]、[Portal][o12]、[到达][o13]、[骑乘组合][o14]、[资源持有][o15]、[版本证据][o16]。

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

[p1]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/systems/adventure-map/portal-logical-index.mjs
[p2]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/systems/adventure-map/portal-trigger.mjs
[p3]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/systems/adventure-map/portal-automatic.mjs
[p4]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/systems/adventure-map/portal-target-resolve.mjs
[p5]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/systems/adventure-map/portal-arrival.mjs
[p6]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/systems/adventure-map/portal-transaction.mjs
[p7]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/systems/adventure-map/portal-runtime-bridge.mjs
[p8]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/systems/adventure-map/portal-cross-map-commit.mjs
[p9]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/content/%5BFSDB%5Dadventure/%5Bgroup%5Dmap.Portal/map.222000000.jsonl
[p10]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/content/%5BFSDB%5Dadventure/%5Bgroup%5Dmap.Portal/map.222000001.jsonl
[p11]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/components/ms-field/src/field-state.mjs
[p12]: https://github.com/lithdoo-labs/pokeman/blob/ee7c60ef1fd715e73b2125e425091b9374a195b4/game-libs/map/src/semantics.ts
[p13]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/systems/adventure-map/portal-controls.mjs
[p14]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/systems/adventure-map/portal-constants.mjs

[k1]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/systems/adventure-map/player-attack-content-plan.mjs
[k2]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/systems/adventure-map/player-attack-runtime.mjs
[k3]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/systems/adventure-map/mob-ordinary-attack-policy.mjs
[k4]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/systems/adventure-map/mob-ordinary-attack-runtime.mjs
[k5]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/systems/adventure-map/mob-ordinary-attack-plan-build.mjs
[k6]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/design/references/M8.5-MOB-COMBAT-RESEARCH.md
[k7]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/systems/adventure-map/mob-ordinary-attack-plan.mjs
[o1]: https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/skills/skill-system.js
[o2]: https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/skills/skill-world-controller.js
[o3]: https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/skills/skill-summons.js
[o4]: https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/skills/skill-forms.js

[a1]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/design/references/IMPLEMENTATION-ALIGNMENT-REFERENCE.md
[a2]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/research/source-of-truth/claims.csv
[a3]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/research/source-of-truth/gaps.csv
[a4]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/research/source-of-truth/evidence.csv
[a5]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/research/source-of-truth/documents.csv
[a6]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/research/result/stage-readiness/T085-G38-FIRST-TICK-CONTEXT.md
[a7]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/systems/adventure-map/contact-geometry.mjs
[a8]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/systems/adventure-map/contact-plan.mjs
[a9]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/systems/adventure-map/map-combat-runtime.mjs
[a10]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/design/references/M8.3-PLAYER-CONTACT-RESEARCH.md
[a11]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/design/references/M8.4-PLAYER-ATTACK-RESEARCH.md
[v1]: https://github.com/colemancda/MapleStory-v62-Decomp/blob/e7e4ca75337fbb9581127614f7de8b6bfa83e4be/README.md
[v2]: https://github.com/colemancda/MapleStory-v62-Decomp/blob/e7e4ca75337fbb9581127614f7de8b6bfa83e4be/PROGRESS.csv
[v3]: https://github.com/colemancda/MapleStory-v62-Decomp/blob/e7e4ca75337fbb9581127614f7de8b6bfa83e4be/src/c/gmsv62/FUN_0043f3d6.c
[v4]: https://github.com/colemancda/MapleStory-v62-Decomp/blob/e7e4ca75337fbb9581127614f7de8b6bfa83e4be/src/c/gmsv62/FUN_00409842.c
[v5]: https://github.com/colemancda/MapleStory-v62-Decomp/blob/e7e4ca75337fbb9581127614f7de8b6bfa83e4be/src/c/gmsv62/FUN_005c5b12.c
[v6]: https://github.com/colemancda/MapleStory-v62-Decomp/blob/e7e4ca75337fbb9581127614f7de8b6bfa83e4be/src/c/gmsv62/FUN_005d5a8e.c
[v7]: https://github.com/colemancda/MapleStory-v62-Decomp/blob/e7e4ca75337fbb9581127614f7de8b6bfa83e4be/src/lifted/msmain/chunk_001e9.c
[v8]: https://github.com/colemancda/MapleStory-v62-Decomp/blob/e7e4ca75337fbb9581127614f7de8b6bfa83e4be/src/lifted/msmain/chunk_001ea.c
[v9]: https://github.com/colemancda/MapleStory-v62-Decomp/blob/e7e4ca75337fbb9581127614f7de8b6bfa83e4be/src/c/gmsv62/FUN_0067db5b.c
[v10]: https://github.com/colemancda/MapleStory-v62-Decomp/blob/e7e4ca75337fbb9581127614f7de8b6bfa83e4be/src/c/gmsv62/FUN_00444e82.c
[v11]: https://github.com/colemancda/MapleStory-v62-Decomp/blob/e7e4ca75337fbb9581127614f7de8b6bfa83e4be/src/c/gmsv62/FUN_005cbf42.c
[v12]: https://github.com/colemancda/MapleStory-v62-Decomp/blob/e7e4ca75337fbb9581127614f7de8b6bfa83e4be/src/c/gmsv62/FUN_007a9287.c
[o5]: https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/skills/skill-combat-controller.js
[o6]: https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/skills/skill-attack.js
[o7]: https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/combat/offline-field.js
[o8]: https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/combat/offline-mobs.js
[o9]: https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/physics/hitboxes.js
[o10]: https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/physics/simulation.js
[o11]: https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/physics/skill-relocation.js
[o12]: https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/world/portal-system.js
[o13]: https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/world/field-arrival.js
[o14]: https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/skills/skill-riding-composition.js
[o15]: https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/skills/skill-resources.js
[o16]: https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/docs/client-evidence.md

### 内容样例补充依据

- 玩家样例直接核对 Skill / Level、Morph 和导入记录，并以运行代码与产品采用说明判断实际范围。
- 怪物样例核对普通攻击、身体/表现及模板引用审计；源审计不是本轮重新打开 WZ 的结果。
- OpenMS 补充具体族映射、Rush、召唤弹道和区域路径；其工程实现不升级为 CMS079 证据。

[c1]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/content/%5BFSDB%5Dadventure/%5Bstruct%5Dskill.Skill/skill.5121003.json
[c2]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/content/%5BFSDB%5Dadventure/%5Bstruct%5Dskill.Skill/skill.5121004.json
[c3]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/content/%5BFSDB%5Dadventure/%5Bstruct%5Dskill.Skill/skill.5121005.json
[c4]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/systems/adventure-map/player-attack-policy.mjs
[c5]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/content/%5BFSDB%5Dadventure/%5Bstruct%5Dskill.Morph/morph.1001.json
[c6]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/content/%5BFSDB%5Dadventure/%5Bgroup%5Dskill.MorphFrame/morph.1001.jsonl
[c7]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/research/result/m8/skill-import-manifest-snatch.json
[c8]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/content/%5BFSDB%5Dadventure/%5Bgroup%5Dmob.Attack/mob.2230108.jsonl
[c9]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/content/%5BFSDB%5Dadventure/%5Bgroup%5Dmob.Attack/mob.3230200.jsonl
[c10]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/design/references/M8.5-CONTENT-AUDIT.json
[c11]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/content/%5BFSDB%5Dadventure/%5Bstruct%5Dmob.Mob/mob.3000001.json
[c12]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/content/%5BFSDB%5Dadventure/%5Bstruct%5Dmob.Mob/mob.8220001.json
[c13]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/systems/adventure-map/mob-ordinary-attack-adoption.mjs
[c14]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/content/%5BFSDB%5Dadventure/%5Bgroup%5Dmob.Attack/mob.4230201.jsonl
[c15]: https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/skills/skill-world-rules.js
[c16]: https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/skills/skill-combat-rules.js
[c17]: https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/physics/skill-rush.js
[c18]: https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/skills/skill-summon-projectile.js
[c19]: https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/skills/skill-areas.js
[c20]: https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/combat/mob-skill-status.js
[c21]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/content/%5BFSDB%5Dadventure/%5Bgroup%5Dskill.Level/skill.5121003.jsonl
[c22]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/content/%5BFSDB%5Dadventure/%5Bgroup%5Dskill.Level/skill.5121004.jsonl
[c23]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/content/%5BFSDB%5Dadventure/%5Bgroup%5Dskill.Level/skill.5121005.jsonl
[c24]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/design/architecture/M8.4-CONTENT-AND-PRODUCT-DECISIONS.md
[c25]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/content/%5BFSDB%5Dadventure/%5Bgroup%5Dmob.Attack/mob.3000000.jsonl
[c26]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/content/%5BFSDB%5Dadventure/%5Bgroup%5Dmob.ActionFrame/mob.3230200.jsonl
[c27]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/content/%5BFSDB%5Dadventure/%5Bgroup%5Dmob.ActionFrame/mob.2230108.jsonl
[c28]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/content/%5BFSDB%5Dadventure/%5Bgroup%5Dmob.AttackVisualFrame/mob.3230200.jsonl


## 16. Actor 共同基础模型：结合现有实现的建议

本节把 Avatar 与 Mob 的共同基础能力进一步收敛为模型建议。已确认二者需要共同基础接口；本节不要求采用继承型基类，也不要求内部状态使用完全相同的数据结构。

### 16.1 现有实现呈现的共同点与差异

| 维度 | Avatar 当前实现 | Mob 当前实现 | 模型判断 |
| --- | --- | --- | --- |
| 身份 | 玩家身份及场景表现身份 | instanceId、placementId、templateId | 需要共同的运行实例身份，但身份来源不同 |
| 世界位置 | worldX / worldY | 根据 stationary/ground/free motion 推导 | 需要共同的世界位置观察能力，不要求内部表示相同 |
| 朝向 | facing，受运动/动作影响 | motion、reactionFacing、template mirroring 共同决定 | 需要共同的朝向观察能力，朝向决策仍可不同 |
| 运动 | 地面、跳跃、下落、攀爬、游泳等 | stationary、ground route、free roaming | 需要共同的运动状态边界，不应强行统一 MovementState 结构 |
| 身体 | 普通身体、变身身体、装备纸娃娃 | MobTemplate 提供动作和外观 | 需要共同的 Body/Appearance 引用或观察能力，组合规则不同 |
| 动作 | locomotion、技能/反应表现 | stand、move、fly、hit1、die1 等 | 需要共同的当前动作观察能力，动作集合不必相同 |
| 碰撞 | 身体边界、脚点、Foothold/Rope 接触 | Mob contact profile、地图支撑与接触 | 需要共同的碰撞查询/几何语义，具体碰撞配置可以不同 |
| 输入/行为 | 外部输入形成意图 | Mob AI 产生移动目标和行为意图 | 不属于共同基础接口 |

现有依据包括 AvatarPlan 对动作、帧、层、锚点的约束，以及 Mob runtime 对不同 motion kind、动作时钟和实例身份的管理。[S9][s9] [S7][s7]

### 16.2 建议的共同基础能力

Actor 建议只覆盖地图运行模块确实需要同时处理 Avatar 和 Mob 的能力：

| 共同能力 | 语义 | 不应包含 |
| --- | --- | --- |
| Identity | 本次运行中可稳定引用的实体身份 | 内容模板 ID 不能代替实例 ID |
| WorldPose | 世界坐标与朝向的统一观察语义 | 不要求底层坐标存储结构一致 |
| Motion Observation | 当前运动模式、实际速度及运动相关事实 | 不把 Avatar 与 Mob 的运动算法合并 |
| Body / Shape | 当前身体形态及其空间轮廓引用 | 不把装备业务、MobTemplate 全部塞入 Actor |
| Collision Capability | 提供碰撞形状、接触查询或地图模拟所需的几何信息 | 不让 Renderer 成为碰撞权威 |
| Action Observation | 当前动作身份、播放阶段或动作呈现所需状态 | 不统一所有动作名称和动作规则 |

这里的“接口”首先是共同的模型语义和可观察/可控制能力边界。它可以由组合式对象、协议或适配器实现；不预设必须有 Actor 父类。

### 16.3 Avatar 与 Mob 的专有部分

| Avatar 专有 | Mob 专有 |
| --- | --- |
| MovementConfig：由外部业务提供的最终移动/跳跃等配置 | MobTemplate：类型定义及默认运动/表现定义 |
| 玩家输入意图及输入边沿 | BehaviorDefinition / BehaviorState |
| EquipmentSet 与 AvatarAppearance 组合 | MobSlot 来源与 SpawnRule 关联 |
| AvatarSkill 登记 | 怪物专属行为配置 |
| BodyForm 的玩家形态切换 | Mob 专属动作集合和运动类型 |

业务属性仍在模块外。Actor 不承载 HP、等级、攻防、经验、背包、装备加成或技能属性计算。战斗相关状态与能力也不在本节定义。

### 16.4 Actor 不等于所有动态对象

Actor 的判定标准不是“地图里会动”，而是对象是否具有角色式的空间运动、身体/碰撞和动作语义。

因此：

- Avatar、Mob，以及有独立运动、碰撞、动作的召唤物是 Actor。
- 固定区域和陷阱是 MapObject，即使它们具有动画、触发范围或攻击能力。
- Projectile 的身份与生命周期仍待收敛；不能仅因它有位置和速度就自动纳入 Actor。
- Portal、MobSlot、EntryPoint 不是 Actor。
- VisualEffect 通常不是 Actor。
- NPC 是否属于 Actor，取决于是否需要角色式运动、碰撞和动作；仅静态站立或对话触发的 NPC 可以先作为 MapObject。

### 16.5 现有实现需要整理的地方

1. Avatar 的世界位置、运动接触和表现动作目前分散在 fieldState、movementState、presentation 等结构中；抽取时需要形成一个明确的 Avatar 聚合，但不能把 renderer 的 paint plan 当作 Actor 状态。
2. Mob 的 motion 是按 stationary/ground/free 分类的专有状态；应通过 Actor 的共同观察语义暴露位置、朝向和运动事实，而不是强制重写成 Avatar 的 movement schema。
3. AvatarPlan 与 Mob appearance 都有动作帧和资源引用，但两者的内容格式及播放策略不同。可以共享表现能力语义，不应为了统一接口而抹平资源/动作差异。
4. 碰撞系统应使用 Actor 当前身体/碰撞配置和地图静态几何；碰撞结果更新 Actor 状态，但碰撞几何本身不属于 Renderer。

---

## 17. Map 内部对象体系：结合现有实现的建议

Map 是一张地图在当前 Handler 运行中的实例。它引用 MapDefinition，拥有地图内运行状态和地图对象的生命周期；它可以访问 Handler 持有的 Avatar，但不拥有 Avatar。

建议按职责将 Map 内部组织为四个区域。它们是概念分区，不要求实现为四个 Manager 或四个独立包。

### 17.1 Static World：静态世界定义与空间查询

| 模型 | 主要职责 | 当前代码依据 |
| --- | --- | --- |
| MapEnvironment | 水域、地图边界和影响模拟的环境条件 | map-environment / FieldPlan |
| Terrain / Foothold | 地面支撑、平台连接、路线和接触查询 | foothold-collision-plan |
| Ladder / Rope | 攀爬和绳索空间查询 | rope-collision-plan |
| CollisionGeometry | 统一描述地图静态碰撞输入的概念 | 目前分散在 foothold/rope plans |
| Static Scene Object | Back、Tile、Obj 等静态地图内容及表现引用 | FieldPlan root、map projection、world depth plan |

静态世界至少有两个不同视角：

- **Spatial World**：Movement、碰撞、落点和地图边界需要的数据。
- **Static Presentation**：背景、Tile、Obj 等绘制内容与排序信息。

它们可以来自同一地图内容源，但不是同一份模型。Foothold 是空间支撑结构；它的可视化表示（如果有）只是表现，不是碰撞权威。RenderNode tree 也不是 MapDefinition 本身。

当前 FieldPlan 将 root RenderNode、fieldState、Foothold/Rope、MapEnvironment、Portal index、Mob plan 和 WorldDepthPlan 聚合在一起。它是现有启动/发布计划，不宜直接成为最终 Map 的领域模型。[S4][s4]

### 17.2 Dynamic World：动态实体与生成

| 模型 | 所有权/关系 | 说明 |
| --- | --- | --- |
| Actor Registry | Map 组织查询；不改变各 Actor 的所有权 | 统一发现当前地图中的 Actor |
| Avatar | Handler 持有，Map 访问并通过 Avatar 的受控能力推进 | 不复制 Avatar 状态 |
| Mob Registry | Map 管理 | 管理当前地图生成的 Mob 实例 |
| MobSlot | Map 管理运行占用；静态 Slot 定义来自 MapDefinition | 表达出生位置、支撑/活动范围及占用 |
| SpawnRule | Slot 的生成配置 | 关联默认 MobTemplate、生成条件和数量策略 |
| MobTemplate | DefinitionCatalog / 内容定义 | 可被多个 Slot/Mob 引用 |
| Mob | Map 管理的 Actor 实例 | 有独立实例身份和 Mob 专属状态 |
| SummonedActor | Map 管理，Actor Registry 可查询 | 有独立运动、碰撞、动作；创造者不是所有者，不自动继承 MobTemplate/技能集合 |

现有 placements 同时携带出生位置、运动类型、templateId、路线/活动范围等信息，接近 SlotDefinition 与 SpawnRule 的合并结果；templates 对应 MobTemplate；runtime.mobs 对应 Mob 实例及其状态。[S3][s3] [S7][s7]

需要明确当前能力与目标模型的差异：

- 当前主要是静态 placements 在 Map Runtime 创建时一次性形成固定 Mob population。
- 当前 snapshot 要求完整 admitted population，并按 placement 恢复。
- 当前没有通用的运行时 Slot 创建、任意换模板、自动重生机制。

因此，MobSlot/SpawnRule 的独立运行管理属于抽取后的模型整理和后续能力，不应描述为当前已经完整实现。

### 17.3 Map Interaction：地图交互与连接对象

| 模型 | 归属 | 说明 |
| --- | --- | --- |
| Portal | 当前 Map 的交互对象/运行视图 | 提供触发条件和目标连接 |
| PortalDefinition | MapDefinition | 静态传送内容 |
| EntryPoint | MapDefinition | 可到达的锚点，不要求具有出口能力 |
| NPC | Map 管理的 MapObject；是否为 Actor 待按运动需求决定 | NPC 身份、位置、外观和交互触发可分开 |
| Reactor / Interactive Object | Map 管理的 MapObject | 具有独立状态或触发行为，但不必是 Actor |
| 固定区域 / 陷阱 | Map 管理的 MapObject | 可有触发、攻击、碰撞与表现；由技能生成也不改变对象分类 |
| Trigger Region | MapDefinition / Map | 表达区域触发条件，可关联 Portal、NPC 或其他交互 |

Portal/EntryPoint 的具体关系与传送过程见第 9 节。本节强调：**Map Interaction 不等同于 Actor Registry**。Portal、MobSlot、EntryPoint 不因为有坐标就成为 Actor。

NPC 也不应预先强制归入 Mob。只有当 NPC 需要与 Avatar/Mob 共享角色式运动、身体碰撞和动作能力时，才适合实现 Actor 共同接口；静态 NPC 可以先作为地图交互对象。

### 17.4 Runtime Context：地图运行上下文

| 模型 | 归属 | 说明 |
| --- | --- | --- |
| Map Runtime Clock | Map | 当前地图的逻辑时间，接受统一模拟推进；离图暂停/恢复与时间偏移需明确，不另开权威调度循环 |
| MapSnapshot | Handler 管理的缓存值 | 保存非活动 Map 的可恢复运行事实，不是后台运行的 Map |
| Map Instance Generation | Map Runtime | 区分同一 MapDefinition 的不同运行实例 |
| Runtime Effect | 当前 Map/场景 | 短期表现与运行产物分别管理；不等同于业务 Buff |
| Skill Runtime 的地图执行上下文 | Handler 的协调器引用当前 Map | 与 Combat / Movement / Actor / Map 参与统一模拟，执行不拥有另一份地图状态 |
| CameraState | 场景表现上下文 | 由 Handler/Presentation 侧持有；Map 提供边界和空间约束 |
| World Depth / Render Projection | Presentation Support | 从静态对象和 Actor 的空间状态推导排序/RenderNode，不作为领域实体 |

MapSnapshot 应保存 Map 自己拥有的事实，例如 Mob、Slot 占用、地图内机关状态和模拟时间；不应保存一份 Avatar 的权威副本。恢复地图时，Handler 将当前 Avatar 重新关联到恢复后的 Map，并按当前入口/位置规则处理。

### 17.5 Map 内部所有权与查询关系

Static World、Dynamic World、Map Interaction、Runtime Context 是组织职责；所有权和查询视图另行表达：

```mermaid
flowchart TD
  H["Handler"] -->|"拥有"| A["Avatar"]
  H -->|"管理活动实例"| M["Map"]
  M -->|"拥有"| B["Mob"]
  M -->|"拥有"| S["召唤 Actor"]
  M -->|"拥有"| O["MapObject"]
  M -->|"组织查询"| R["Actor Registry"]
  R -.->|"访问"| A
  R -.->|"查询"| B
  R -.->|"查询"| S
```

MapObject 包括固定区域、陷阱和相应交互对象，不因有位置或触发能力进入 Actor Registry。MapSnapshot 仍由 Handler 管理；Map 中运行上下文可以提供快照数据，不拥有另一个持续推进的 Map。

### 17.6 与当前代码目录的职责映射

| 当前实现 | 建议归属 | 抽取时的处理 |
| --- | --- | --- |
| field-plan-model.mjs | MapDefinition admission / plan validation | 将空间计划、静态表现计划和运行初始化输入分开 |
| map-simulation-plan.mjs | MapDefinition 的 Mob/空间模拟定义 | 保留内容验证；将 Adventure 产品清单断言移出通用模块 |
| map-runtime-state.mjs | Mob Registry / Mob Runtime | 保留实例身份、状态和快照验证；未来再引入 SlotState |
| map-session.mjs | Map Runtime / MapSnapshot 管理 | 可作为 Map 运行实例管理的实现基础，但不等同于完整 Map 模型 |
| foothold-collision-plan.mjs | Static World / Terrain | 作为运动与碰撞权威输入 |
| rope-collision-plan.mjs | Static World / Ladder-Rope | 作为攀爬与接触权威输入 |
| portal-logical-index.mjs | Map Interaction / PortalDefinition | 保留逻辑身份，不依赖 RenderNode 身份 |
| world-depth-plan.mjs | Presentation Support | 保留世界排序，不作为 Map 领域对象 |
| field-scene-runtime.mjs | Presentation / Camera Projection | 从 Map 状态与静态表现计划生成场景投影 |
| components/ms-avatar、components/ms-mob | Renderer Components | 消费 Actor 的表现投影，不拥有 Actor 业务状态 |

### 17.7 本轮建议的 Map 边界

1. Map 拥有地图实例自己的运行状态、Mob Registry、MobSlot 运行占用和地图交互对象状态。
2. Handler 拥有 Avatar；Map 通过 Avatar 的受控能力参与地图模拟，不保存第二份玩家状态。
3. MapDefinition 提供静态空间、环境、Portal/EntryPoint、Slot 定义和静态场景内容。
4. Map 的空间模拟依赖 Static World；表现系统消费静态场景和 Actor 投影。
5. Camera、WorldDepthPlan、RenderNode、Custom Element 不作为 Map 领域对象。
6. Skill Runtime 由 Handler 协调，具体执行受当前 Map 上下文约束；战斗过程与结算见第 21–25 节。召唤 Actor、固定区域和陷阱由 Map 管理；Projectile 的通用身份和跨图策略仍待决定。

---

## 18. 当前模型决策状态补充

### 本轮建议收敛

- **Actor**：Avatar 与 Mob 共享 Identity、WorldPose、Motion Observation、Body/Shape、Collision Capability、Action Observation 等基础语义；不要求统一内部状态结构，也不要求建立继承型父类。
- **Map**：按 Static World、Dynamic World、Map Interaction、Runtime Context 四个职责区组织；这些是内部分区，不是强制的 Manager 划分。
- **Avatar 所有权**：继续由 Handler 持有；Map 只访问并通过 Avatar 的受控能力推进状态。
- **Mob 所有权**：Map 管理 Mob 实例、Slot 占用和 Mob Registry。
- **Presentation 边界**：FieldPlan/RenderNode/WorldDepthPlan 是内容计划或表现投影，不等同于 Map 或 Actor 领域模型。
- **战斗系统**：执行、命中与事件协作进入本轮设计；HP、伤害、死亡等业务规则仍由外部负责。Projectile 的判定责任和独立生命周期见第 28.4、28.9 节，具体支持策略继续由各能力内容明确。

### 后续待讨论

- Actor 共同基础能力的最小集合，以及 Avatar/Mob 各自的运动状态是否需要适配层。
- Map 的静态场景对象是否需要统一 MapObject 身份。
- NPC 在什么条件下成为 Actor，Reactor/机关是否采用独立模型。
- MobSlot 的动态创建、占用释放、重生和快照规则。
- Map Runtime Clock 在离图、暂停、恢复时的推进语义。
- Runtime Effect、召唤 Actor 和固定 MapObject 的生命周期及快照范围。
- CameraState 的最终所有权和多视口扩展需求。


## 19. 独立技能领域与运行能力的注册关系

本节衔接第 7 节技能总模型与第 21–25 节战斗模型。技能可以改变运动、身体或地图对象，也可以产生攻击；Combat 是被调用的执行域之一。以下结构是模型建议，尚未实现为公共 API。

### 19.1 模块与业务的边界

| 职责 | 权威方 | 内容 |
| --- | --- | --- |
| 内容提供 | 外部提供，各领域分别验证 | PlayerSkillDefinition、MobSkillDefinition、MobTemplate，以及动作、运动、几何和表现内容 |
| 玩家技能触发 | 外部业务发起，模块校验运行准入 | 外部决定学习/消耗/业务冷却等资格；玩家领域与 Runtime 判断当前场景、身体和能力是否允许开始 |
| Mob 技能选择 | 内置 Mob Behavior | 根据该 Mob 的目标、距离、状态和已配置行为选择 MobSkillSet 中的使用绑定 |
| 技能协调 | Skill Runtime | 组织一次执行的阶段、依赖、占用与 Capability 分发 |
| 实际运行 | Combat / Movement / Actor / Map | 推进攻击、运动、身体、地图对象等事实，参与统一模拟提交 |
| 业务结算 | 外部业务 | HP、伤害、暴击、护盾、Buff/被动属性、死亡资格、经验和其他游戏规则 |
| 运行反应 | 外部选定，模块验证并执行 | 受击动作、冲量、明确的动作/碰撞限制、身体切换、退场与表现 |
| 展示策略 | 外部业务及表现层 | 数字、Miss 文案、音效等产品反馈，不作为位置和结算权威 |

内容注册不意味着模块执行任意外部 JavaScript。首版沿用有限的内置行为与经验证的内容配置；本轮不增加通用技能脚本语言、任意 AI 回调或属性计算回调。

### 19.2 Definition Catalog 只组合，不统一技能定义

Handler 的运行配置可以组合地图、模板、外观等目录，以及两套独立技能 Registry。Catalog 是内容组织入口，不是第三个 SkillRegistry，也不要求统一注册函数或公共 Skill schema。

| 定义集合 | 只负责解析的内容 | 允许的关系 |
| --- | --- | --- |
| PlayerSkillRegistry | PlayerSkillDefinition | AvatarSkill 引用玩家定义；玩家领域解释动作与能力需求 |
| MobSkillRegistry | MobSkillDefinition | MobSkillSet 中的绑定引用怪物定义；怪物领域分别解释定义与模板使用要求 |
| MobTemplate 集合 | 怪物身体、运动、碰撞、行为、普通攻击与 MobSkillSet | MobTemplate 可引用怪物技能，不能引用玩家技能作为兜底 |
| 其他内容目录 | 身体/动作、地图、外观、几何、表现与必要的能力内容 | 两域可以使用相同底层资源或执行机制，但不因此共享技能基础定义 |

两套技能定义分别维护身份、版本、内容解释和验证。校验项都可能涉及资源闭包、时间数据、动作支持与几何合法性，但无需相同字段结构、技能等级模型或共同 validator。执行中的定义引用保持版本稳定，更新不应原地改写正在执行的含义。

AttackDefinition 是既有 Combat 模型中的候选内容概念，不是两类技能定义的共同父类。是否将不同来源的攻击内容规范化为统一 AttackDefinition，需要在 Combat 内容边界中另行决定；本轮只确认底层执行能力可以共享。

源数据库/CMS/WZ 的读取及技能业务数据加工留在适配/业务侧。Adventure 的固定技能清单、素材指纹、模板数量等审计断言属于产品内容验证，不能直接成为两个通用 Registry 的合法性规则。[K1][k1] [K3][k3] [K5][k5]

### 19.3 两个独立引用链

| 玩家领域 | 怪物领域 |
| --- | --- |
| PlayerSkillRegistry 索引 PlayerSkillDefinition | MobSkillRegistry 索引 MobSkillDefinition |
| Avatar 持有 AvatarSkill，后者引用玩家定义 | MobTemplate 持有 MobSkillSet，集合中的模板绑定引用怪物定义 |
| 玩家输入/外部业务选择 AvatarSkill | Mob Behavior 从本模板集合中选择绑定，再解析所引用定义 |
| 玩家领域完成定义解释与运行准入 | 怪物领域完成定义解释与运行准入 |
| Skill Runtime 协调本次执行 | Skill Runtime 协调本次执行 |

一个 PlayerSkillDefinition 可被多个玩家登记关系复用；一个 MobSkillDefinition 可被多个 MobTemplate 引用。**不允许同一技能定义跨玩家与怪物两个领域复用。** 表现相似的技能也应分别提供本领域定义；共用内容资源和执行能力即可。

MobTemplate 不携带某只 Mob 的当前目标、选择游标、施放进度或 HP。实例运行状态放入 Mob；HP 和其他业务属性仍在外部。

### 19.4 AvatarSkill、MobSkillSet 与实例状态

| 维度 | AvatarSkill | MobSkillSet / MobSkillState |
| --- | --- | --- |
| 登记归属 | Avatar | 集合归 MobTemplate，状态归每只 Mob |
| 定义引用 | 仅 PlayerSkillDefinition | 绑定仅引用 MobSkillDefinition，并关联模板自身动作/使用要求 |
| 使用选择 | 外部业务或已映射的玩家输入 | 内置 Mob Behavior 自动选择 |
| 业务资格 | 学习、MP、装备和业务冷却在外部 | 不引入怪物 HP/MP/疾病公式；内容配置与最终运行状态由外部提供 |
| 模块内限制 | 身体/场景/动作/能力和资源合法性 | 目标/距离/当前行为、必要执行间隔及同类运行合法性 |
| 进行中执行 | 关联 Skill Runtime 管理的 SkillExecution | 同样关联执行，但不复制到共享模板 |

MobSkillState 是对每只 Mob 的技能运行状态的归类，建议复用或组织到现有 BehaviorState / MobState 中。目标、占用和选择进度只保留一份权威数据，不再并行创建另一套“技能 AI 状态”。

动作恢复、自动行为的执行间隔与业务冷却要区分。模块可以推进内容中明确的执行节奏；外部业务 Buff/属性改变节奏时，应提供最终运行配置，而不是让模块读取加成来源并计算。

### 19.5 当前实现与目标结构的距离

当前玩家路径具有 skillPlan、playerAttackContentPlan 和特定技能 admission；怪物路径是 MobTemplate.ordinaryAttacks 及内置普通攻击行为。两者并未实现上述两套 Registry，更未实现通用 MobSkill。[S11][s11] [K1][k1] [K3][k3] [K4][k4]

抽取时保留可验证的运行机制，拆出产品绑定和业务结算，再逐步补齐独立的怪物技能内容解释。不能把 ordinaryAttacks 改个字段名就宣称完成 MobSkill，也不能先复制玩家技能 schema 再称两个领域完全独立。

### 19.6 模板技能绑定与内容闭包

真实内容要求 MobSkillSet 不只保存一组技能 ID。建议以 MobSkillBinding 表达“本模板怎样使用某项怪物领域定义”：引用该领域的稳定定义/变体，关联本模板的身体动作、明确解释后的释放要求和选择条件。它是模板层的关联值，不持有某只 Mob 的目标、当前占用或阶段进度。

共享 MobSkillDefinition 保留技能自身的含义；模板动作及其使用关系归 Binding；实例选择与执行仍归 MobSkillState / BehaviorState 及 SkillExecution。不同技能可以使用相同动作，同一技能也允许被不同模板以不同绑定使用，不能以动作名称代替技能身份。

第 29.5 节的固定来源审计给出 3000001 对 110/1、123/1 的引用，以及 8220001 中多技能共享 action 值的记录；正式 FSDB 尚未保留这些技能引用，完整 MobSkill 定义和执行也未闭合。这里收敛的是关系，不证明这些技能已经可注册执行，也不从 action 数字或 effectAfter 值猜出运行时序。[C10][c10] [C11][c11] [C12][c12]

## 20. 玩家技能、怪物技能与普通攻击的入口

### 20.1 玩家技能：外部主动触发

玩家输入通过 ActionBinding 选择 AvatarSkill；外部完成业务资格判断后，玩家领域解析其 PlayerSkillDefinition，模块验证场景、身体、动作占用与资源条件，再由 Skill Runtime 创建并推进 SkillExecution。没有按键的外部主动触发也使用同一玩家领域关系。

外部负责是否学习、解锁、满足 MP/职业/装备/任务和业务冷却条件。模块负责定义是否已登记、所需能力是否支持，以及当前执行条件是否允许；业务资格通过不等于本次运行准入必然成功。持续/蓄力等能力还需按第 7.10 节表达后续阶段授权，不能默认第一次许可永久覆盖全部阶段。

现有 SKILL_BY_BUTTON、admitSkill、applyAdmission 将 west/east/north、固定技能 ID、变身身体、地面限制、重用时间和表现计划放在一起。应将产品按键与业务条件拆出，保留本领域的资源解释与模块的运行准入。[S11][s11]

现有变身路径会改变 activeBody 而不创建攻击，说明玩家技能可以只使用 Actor/表现能力；不应要求每个 PlayerSkillDefinition 都有 AttackExecution。纯属性被动则直接由外部计算最终配置，无需伪造执行过程。

### 20.2 Mob 技能：行为选择后进入怪物领域

MobTemplate 引用 BehaviorDefinition 和 MobSkillSet。每只 Mob 维护自己的目标、追击/脱离状态、选择进度、执行占用及必要计时；这些与普通行为状态协调，不能存入模板。

自动行为先验证目标和行为条件，在自己的 MobSkillSet 中选择绑定，解析其中引用的已登记 MobSkillDefinition 和本模板使用关系，经怪物领域准入后交给 Skill Runtime。选择成功、准入成功和执行完成是三个不同事实；内容缺失或不支持不能静默转成玩家技能。

保留此前决定：首版使用内置状态机/决策算法，外部提供数据配置；不提供任意外部 AI 代码或回调。业务属性仍在外部，行为算法消费的是已给定的运行条件和参数。

当前 decideMobCombat / stepMobOrdinaryAttacks 已具备目标、仇恨、追击、受阻、冷却和普通攻击选择机制，可以作为行为运行基础。但当前实际选择的是 ordinaryAttacks，mobSkillEnabled 为 false；这不是已经存在的 MobSkillRegistry。[S7][s7] [K3][k3] [K4][k4]

### 20.3 普通攻击可以直接使用 Combat 能力

| 来源 | 是否需要技能登记 | 执行关系 |
| --- | --- | --- |
| AvatarSkill | 需要玩家领域登记 | PlayerSkillDefinition 经 Skill Runtime 执行，可产生 0..N 个攻击阶段 |
| MobSkillSet 选择的绑定 | 需要怪物领域登记 | 绑定引用的 MobSkillDefinition 及模板使用要求经 Skill Runtime 执行，可组合多个能力 |
| MobTemplate 的普通攻击 | 不必注册成 MobSkill | 内置行为可直接启动 Combat 过程，同时取得必要动作占用 |
| 召唤物行动或陷阱触发 | 由该对象的内容与行为决定 | 可以直接调用已支持的 Combat 能力；不必继承创造者的技能集合 |
| Actor 身体接触 | 不要求技能或攻击登记 | 接触事实与攻击执行分别表达 |

统一 Skill Runtime 不意味着所有动作、接触和普通攻击都要伪装成技能。普通攻击与技能可以共享 Combat 能力和 Actor 占用机制；共用并发约束也不能变成第二条按键准入链。

当前 Mob 普通攻击来源于 attackN/info，包含矩形、圆形或投射物执行；info/skill 则是另一类技能引用。存在 ball、magic 或攻击动画并不能证明 MobSkill 行为已实现。历史 M8.5 研究只记录其来源区分，本轮以实际 runtime/policy 确认当前支持边界。[K3][k3] [K4][k4] [K5][k5] [K6][k6]

## 21. SkillExecution、AttackExecution 与几何模型

### 21.1 技能协调与领域内执行

| 模型 | 代表什么 | 权威方及生命周期 |
| --- | --- | --- |
| SkillExecution | 一次技能使用的协调过程：阶段、能力依赖、完成/取消 | Skill Runtime；从准入成功到本次流程结束 |
| AttackExecution | 一次攻击阶段：有效窗口、目标检测和命中记录 | 当前 Map 的 Combat Runtime；有自己的进度与结束条件 |
| MovementExecution | 确有持续过程的受控运动，例如冲刺 | Movement 职责域；更新同一 Actor 的 MovementState |
| Actor 动作占用 | 本次执行取得的动作/转向/运动限制 | Actor 当前执行状态；与外部最终限制区分 |
| 生成对象 | 召唤 Actor、固定区域、陷阱等运行实例 | Map；可以超出父 SkillExecution 的寿命 |

SkillExecution 可关联 0..N 个领域内过程，不强制创建 AttackExecution。多阶段、持续/蓄力等是模型可以容纳的关系，是否全部进入首版仍待第 25 节收敛。即时移动或配置应用也不必为了形式一致创建长寿命执行对象。

同一个 SkillExecution 只记录一次发起和协调进度；AttackExecution、Actor 动作和表现各自维护所属过程。统一模拟驱动它们，不能重复处理按键、各自决定新技能准入，或分别覆盖 Actor 的身体与坐标。

攻击来源必须能区分**直接执行者与创造者**：

- 技能攻击和普通攻击的直接来源通常是 Avatar、Mob 或召唤 Actor。
- 陷阱/固定区域可以是直接来源 MapObject。
- 创造者 Actor、原始技能领域和来源 SkillExecution 是可选的因果关联；不替代直接来源实例，也不要求创造者当前仍在场。
- 目标引用继续使用目标 Actor 的实例身份；是否开放可受击 MapObject 另行决定。

建议用一个轻量的“运行来源引用”表达 Actor / MapObject 的类别、实例身份和所属地图上下文，不要求增加新的继承基类。既有 sourceActorId 的概念只适用于来源确为 Actor 时，不能把陷阱 ID 填入 Actor ID 字段。

每次 AttackExecution 应能关联自己的执行身份、来源实例、定义/能力内容、开始时间、当前进度、方向、有效窗口和命中记录。定义归属不等于执行身份；MobTemplate ID、Slot ID 或 skillId 不能替代本次执行或目标生命的身份。

SkillExecution 正常完成不自动销毁已生成的投射物、召唤物或特效，也不撤销已提交 HitResult。AttackExecution 若仍承担飞行判定就继续存活；若已将责任委派给明确持有的独立过程，可以先结束，但不能留下只有 Renderer 推进的权威判定。具体取消传播及 Projectile 生命周期见第 7.8、22.4、28.4、28.9 节。

### 21.2 运动接触、受击几何与表现几何分开

| 几何视角 | 用途 | 关系 |
| --- | --- | --- |
| 运动锚点与地形接触 | 脚点、Foothold/Rope、layer/platform 和运动查询需要的参数 | 属于 Actor 运动状态及 Map 空间约束，不由受击框或图片轮廓代替 |
| Hurtbox / 受击身体几何 | 攻击检测使用的目标区域 | 按身体/姿态或明确动作帧规则选择；普通身体不必随每个动画帧变化 |
| Hitbox / 攻击几何 | 某个攻击节点或有效窗口的区域/轨迹 | 由该攻击能力的内容与运行位置产生；不等同于特效图片范围 |
| Actor 接触几何 | 身体接触候选，可能包含主框与额外接触框 | 可有独立内容与收缩/扫掠规则；不自动等于一次攻击 |
| 地图空间几何 | Foothold、Rope、边界及已支持的阻挡 | 不要求全部表示为通用实体 AABB 碰撞 |
| 表现几何 | 图片尺寸、origin、部件 anchors 与图层 | 供外观合成和绘制使用，不授权伤害、不自动决定地形支撑 |

Actor 的 Body / Shape 能力应提供这些视角所需的内容或查询，不要求所有用途共用一个矩形。CMS079 C-058 的运动查询宽度是调用方参数；OpenMS hitboxes 的普通受击框、morph 替换和 mount 组合也与脚点分开。062 FUN_0043f3d6 呈现类似分支，但 RAW-src 只表示编译状态，不是 CMS079 完整身体行为证明。[A2][a2] [O9][o9] [V3][v3]

需要保留四种不同事实：源数据是否存在、模块是否支持解释、当前运行几何是否可参与、外部业务是否允许命中/如何结算。Adventure contact-plan 中 mainRect 为 null 表示 source-absent，且当前校验拒绝零面积矩形；不能把它自动改称合法空框或业务无敌。特定缺框帧采用运行空几何时，应保留源缺失事实与明确采用规则。缺资源、缺定义或缺几何不能用 PNG 边界、上一帧框或另一版本数据静默补齐。[A8][a8] [A10][a10]

普通身体可按姿态选择固定受击框，形态或组合身体可以使用明确帧/锚点几何；实际选择规则来自对应内容能力。逻辑动作进度驱动几何，Renderer 的迟到加载或实际绘制完成不能反向成为碰撞权威。

扫掠检测需要区分连续运动与离散迁移。当前 Adventure 接触计算使用当前帧两端包围范围，并不等于所有攻击都采用精确连续碰撞检测；普通投射物另有相对线段路径。各能力应明确采样/扫掠规则，不能把当前 helper 宣称为所有原版碰撞的共同算法。[A7][a7] [K4][k4]

### 21.3 HitResult 表达几何/执行事实，不表达伤害

下列关联用于攻击产生的 HitResult；身体接触使用第 21.6 节的 ContactFact，二者均可进入外部结算。建议攻击 HitResult 至少关联：

- eventId（当前 Handler 会话内唯一）。
- mapInstanceId / mapGeneration。
- simulationTick / eventSequence。
- attackExecutionId，可选 skillExecutionId。
- 直接来源实例引用（Actor 或 MapObject）、targetActorId；创造者 Actor 可作为单独的来源关联。
- hitPoint / intersection / hitboxId / hurtboxId。
- contact kind 和目标有效性上下文。

HitResult 不应包含模块自己计算的 HP damage、暴击或死亡结论。外部业务可以在 Resolution 中带回用于 UI 的显示数值，但该数值不是模块权威属性。

### 21.4 Hit、Miss、Blocked 与结束原因

- **Hit**：在明确的判定节点或有效窗口中，对已进入本次目标集合且通过运行准入/重复命中约束的目标，几何检测成立，产生 HitResult。仅存在矩形交叠不足以决定是否报告。
- **Miss**：约定的攻击判定阶段正常完成，未产生获准的 HitResult；按该阶段的汇总策略报告，不能每个 Tick 重复发送。
- **Blocked**：本能力明确支持的地图/对象阻挡导致攻击终止或截断；并非所有技能都必须做同一种遮挡判断。
- **取消、拒绝、上下文失效**：保留各自的结束原因，不因为 HitResult 数量为零就自动归为 Miss。

几何 Hit 不等于业务伤害成立。外部仍可判定闪避、免疫、格挡或业务 Miss；业务选择是否将某类对象排除在候选外，与命中后怎样结算是不同关系，均不能通过篡改几何来混淆。

### 21.5 目标选择与命中准入（本轮审查补充）

“合法目标”需要有明确来源，不应只依赖 Actor Registry 枚举或命中后的 HP 结算。

| 关系/状态 | 负责的内容 | 边界 |
| --- | --- | --- |
| 最终目标资格/关系输入 | 外部给出本次允许作用的对象关系或资格 | 阵营、业务免疫来源等留在外部；模块不建立属性系统 |
| 空间候选 | Map 和相应几何查询找到当前可能参与的实例 | 不以屏幕是否可见决定目标存在 |
| TargetSelectionRule | 本次能力的数量上限、顺序、锁定/跟随/重选规则 | 是执行内容/规则，不是通用敌我业务 |
| TargetSelectionState | 已选择的实例、必要原点/方向与代次关联 | 归所属执行；不持有第二份 Actor 状态 |
| 命中准入与重复命中记录 | 当前节点/窗口、目标有效性、每目标次数或间隔等约束 | 先通过准入再形成获准几何事实；不会因每帧重叠而无限报告 |

这些名称首先表示关系与状态值，不要求新增一组公开 Manager。目标资格变化、目标退场/重生、地图变化或位移不连续时，需要按该能力规则复核；是否补选新目标不能隐含由枚举顺序决定。重复准入记录与对应事实在同一候选中提交，放弃候选不能留下“已打过”的记录；已提交事实的后续结算不重新做过去的几何判定，详见第 28.3、28.4 节。

当前 Adventure 在首次业务节点固定 selection.origin 和 targets，后续节点只复核原集合；OpenMS 则明确拆出 select / eligible / targetBody，并在投射物到达时检查目标生命代次。079 G47 的目标接收与命中准入仍 OPEN-STATIC；062 FUN_005d5a8e 只提供先条件门、后几何的 RAW 结构参考，不能据此冻结所有原版目标规则。[S12][s12] [O6][o6] [A3][a3] [V6][v6]

### 21.6 身体接触到外部结算的闭环

身体接触不需要伪造 SkillExecution 或 AttackExecution。建议 ContactFact 表达通过接触准入后的来源、目标、地图实例、接触类别及事件身份；它与攻击 HitResult 保留不同事实类型，但都可以进入第 22 节的受控外部结算 / Runtime Reaction。

接触有自己的准入、候选优先级和重复触发规则。连续重叠不意味着每帧都结算；外部业务给出的最终可参与状态与模块的接触节奏分别生效。重复触发记账随 ContactFact 提交，不等待外部结果返回；Pending 本身不代表保护或禁止后续接触。ContactFact 与 HitResult 共用同一目标生命的反应顺序，具体候选优先级不由此统一。外部选择不造成业务伤害时，也可以按需返回表现或运行反应，详见第 28.5 节。

因此，attackExecutionId 对攻击 HitResult 有意义，对 ContactFact 不适用。共用结算关联与 Reaction 验证，不代表共用技能定义或将全部接触升级为攻击。OpenMS 的 contactDamage 与普通攻击通过不同来源进入 proposeMobHit / prepareMobHitAdmission / commitHitOutcome，说明可以共用入伤边界而保留事实区别；其 HP、保护常数及具体策略不移入本模块。[O7][o7]

### 21.7 阶段、节点、目标与显示行的基数

SkillExecution、AttackExecution、命中节点、HitResult、业务结果与数字显示行之间不固定为一一对应。

- 一个攻击阶段可以有一个或多个明确节点/窗口。
- 一个节点可以作用于零个或多个目标，形成各自的事实。
- 一次业务结算可以生成多条显示行；显示行数不决定 AttackExecution 数量。
- 动画帧数、attackCount、特效总时长也不自动定义命中节点。

M8.4 源研究明确区分 demolition 的身体、命中表现和专用业务段时间；062 存在独立表读取路径，但本轮没有取得可作为 CMS079 定时依据的完整原始表值。OpenMS resolve 在一次 shot 到达后循环多条 damage line，也说明不能按数字显示行反推运行实例。具体多段策略继续由内容采用与执行规则明确。[A11][a11] [V7][v7] [O6][o6]

---

## 22. Combat Event 与外部 Resolution

### 22.1 同步 Resolver 与异步 Event/Resolution 分开

沿用第 22.5 节已记录的决定：默认使用本地同步 Resolver，按需启用异步 Event/Resolution。二者共享事实与运行反应的含义，但提交时机不同。攻击 HitResult 和获准的 ContactFact 都可进入这条协作关系，事实类型和有效作用域继续保留。

同步路径在私有 Tick 候选中形成命中事实，调用有界、确定性的外部 Resolver，将验证后的 Resolution 与候选一起提交。提交成功后再发布事实通知。

异步路径先提交运行事实并形成有界 Pending 记录，再通知外部业务；外部稍后提交关联结果。模拟不等待网络或其他异步工作。

普通事件监听是提交后的通知，不是隐式 Resolver。监听器不能重入改写 Actor 状态，也不能用抛错回滚已提交事实；外部通过明确的 Resolution/Reaction 关系请求受控反应。具体调用形式、字段和事件名称仍未定稿。

### 22.2 事件类别

| 事件 | 产生方 | 含义 |
| --- | --- | --- |
| skill.started | 模块 | SkillExecution 正式创建 |
| skill.phase.changed | 模块 | 技能进入配置阶段 |
| skill.completed | 模块 | 技能流程完成 |
| skill.cancelled | 模块 | 技能流程取消，携带原因 |
| mob.skill.selected | 模块 | Mob 行为已选择注册技能；可作为诊断事件 |
| attack.started | 模块 | AttackExecution 开始 |
| attack.hit | 模块 | 一条通过目标/节点准入的几何命中事实 |
| attack.missed | 模块 | 约定判定阶段正常完成，未产生获准 HitResult；取消、拒绝和上下文失效分别表达 |
| attack.blocked | 模块 | 攻击被阻挡，且定义要求报告 |
| actor.contacted | 模块 | 一条获准的 ContactFact，可进入外部结算；不要求 AttackExecution，也不等同于伤害 |
| attack.resolution.applied | 模块 | 对应运行结果已完成处理，包含合法的无需反应结果；不证明外部业务存储也已提交 |
| attack.resolution.rejected | 模块 | 本次结果提交被拒绝；是否终结原 Pending 由其作用域、期限或显式终结决定 |

以上为概念事件类别，具体名称尚未冻结；其中结果处理也适用于 ContactFact，不能因为暂名带 attack 就限制接触结算。命中/未命中反馈应区分事实事件和视觉呈现命令：
- attack.hit / attack.missed 是模块产生的执行事实。
- 外部业务可以决定显示伤害数字、Miss、闪避、免疫、格挡、音效或其他产品反馈。
- 模块只执行已支持的表现请求，不自行决定某个游戏应显示什么文字或数值。

### 22.3 HitResolution 与 Reaction 的分层

建议将外部返回内容概念上拆成两部分，分别关联攻击 HitResult 或 ContactFact 的事件身份。HitResolution 是原文攻击场景下的候选名称，不要求接触事实补造 attackExecutionId；具体公共命名未定。

**Business Resolution（业务结算结果）**
- 对应 eventId / targetActorId。
- 业务结果：accepted hit、evaded、immune、guarded 等。
- 可选 display payload（例如显示伤害数值、文本 key、颜色/图标 key）；这些只用于表现。
- 外部业务自己的 HP/状态更新在外部完成，不复制到 Actor。

**Runtime Reaction（模块运行反应）**
- 按需选择模块支持的受击/动作反应；合法结果可以不请求反应。
- 可选运动冲量/击退参数。
- 可选短时执行保护/硬直参数（需定义其对运动、碰撞和后续攻击的作用）。
- 可选死亡/退场表现请求。
- 可选反馈表现资源/锚点引用。

Reaction 必须经过模块校验，不能传入任意函数、任意内部状态快照或任意 RenderNode 树。外部不能直接设置 Mob 的 motion、life、AI target、actionElapsedMs 等内部字段。

部分技能还存在“业务结果许可来源后续步骤”的关系，它与对目标应用 Reaction 分开。同一次合法结果可以分别关联两者；Runtime 仅推进定义中已声明的受支持步骤，继续验证来源执行及阶段窗口，不接受任意业务回调。这里的结果接受指轮到该事件、完成关联和作用域校验并进入本次提交，不包括仅收到或暂存合法载荷。目标被本次有效结果退役，不自动撤销来源仍满足条件的后续步骤；其他尚未处理 Pending 仍按原目标退役规则失效。来源阶段过期也不能触发迟到后续。完整条件依赖样例见第 29.7 节。

如果业务结果是 Evade/Immune/Guard，模块仍可以收到不产生伤害的 Resolution，并执行外部选择的反馈。合法结果也可以不请求任何运行反应或表现；按无操作完成处理并释放顺序位置，不强制制造受击动作。

几何 Miss 没有获准 HitResult，因此不进入该命中事实的结算；仍可以保留已选目标等诊断关联，不要求总是没有目标引用。外部可订阅该事实并单独选择视觉反馈。

### 22.4 事件身份、顺序与幂等

所有 CombatEvent 至少需要：
- handlerSessionId。
- mapInstanceId / mapGeneration。
- simulationTick。
- 单调 eventSequence。
- eventId。
- 直接来源实例引用（Actor 或 MapObject；系统事件可为空），以及可选的创造者/来源执行关联。
- executionId（适用时）。

外部 Resolution 必须携带对应 eventId 和目标身份。模块应：
1. 拒绝未知或过期 eventId。
2. 拒绝目标已退役或 Map generation 不匹配的结果。
3. 对重复 eventId 保证幂等，不重复应用反应。
4. 限制待处理 Resolution 的数量和存活时间。
5. 对同一目标的多个 Resolution 使用明确提交顺序，不以 Promise 完成先后决定状态。
6. 在所属 Map 上下文失效、目标 Actor 退役或 Handler 关闭时，使对应未完成请求失效。某个执行取消是否传播到已创建产物，按其自身作用域规则判断，不能按来源链无条件级联删除。
7. SkillExecution、AttackExecution 或来源 Actor 后来结束，不撤销已经提交的事实，也不单独使其 Pending 失效。结算保存必要的最小事实与历史关联，不要求来源仍活跃；未产生事实的独立陷阱/区域仍按自己的来源有效性运行。
8. HitResult 与 ContactFact 共用同一目标生命的顺序关系。结果提交尝试与 Pending 的终结分开：一次错目标、非法反应或重复尝试被拒绝，不自动放弃原合法事件；已应用或已终结事件不能被迟到提交重新打开，详见第 28.5 节。

### 22.5 异步结算与 20ms Tick

现有 M8.5 Combat Runtime 在 20ms Tick 内构造私有候选，将 Mob Simulation、玩家攻击、怪物攻击、Incoming Hit、反馈状态和事件序号一起校验后提交。这个模块内部候选边界应保留。20ms 是当前工程采用值；079 的运动步进证据或 OpenMS 的 30ms 不能直接要求整个 lrss-msc 采用同一原版节拍。[S8][s8] [A9][a9] [A2][a2] [O10][o10]

**默认采用同步结算，允许按需启用异步结算。**

- **同步默认路径**：模块在命中事实形成后调用外部提供的本地同步 Resolver。Resolver 必须是有界、快速、确定性的计算，不执行网络/文件 I/O，不返回 Promise，不重入修改 Handler/Map。其返回的 Resolution 作为同一业务候选的一部分校验，并与该 Tick 的状态一起提交。若 Resolver 抛错或返回非法结果，整个候选不提交，遵循现有 Combat Runtime 的原子提交语义。
- **异步可选路径**：模块先提交执行进度和 HitResult 事实，再发布事件；HitResult 进入有界 Pending Resolution 集合。外部可以稍后提交与 eventId 对应的 Resolution。20ms Tick 不等待异步结果，网络/AI/远程服务只能使用此路径。
- 两种模式共享 HitResult、Resolution 验证和 Reaction 应用语义，区别仅在结果何时返回、在哪个提交边界应用。

**模块候选与外部业务状态分别持有，并关联提交结果。** 现有原子性只覆盖模块持有的候选，不能自动回滚 Resolver 已经写入的外部 HP、背包或数据库。第 28.10 节收敛为：候选计算阶段不向外部权威状态提交副作用；业务私有候选由业务方持有，同一批次的后续计算读取该候选的前序结果；两边完成必要校验后，由宿主在其承诺范围内协调提交，成功后才发布通知。具体调用与失败恢复协议仍待接口设计，不宣称跨系统事务已经解决，也不改变同步默认、异步可选的决定。[A9][a9]

**Pending 期间允许同一目标继续受到后续攻击。** 不因为某个命中等待外部结算而冻结目标、停止 Mob/Avatar 模拟或禁止后续 Hit Detection。每个命中事件独立拥有 eventId 和 Pending 状态。

异步结果可能乱序返回，因此需要同时区分“结果到达顺序”和“业务应用顺序”：
1. 外部 Resolution 可以先到达，但模块按同一目标生命的攻击/接触事实 eventSequence 串行应用，避免较晚反应先覆盖较早反应。
2. 不同目标之间不必相互等待，可分别推进各自的结算队列。
3. 较早事件超时、被显式终结或因目标退役而失效时，必须记录终结并释放顺序位置，使后续事件不被永久阻塞。拒绝一次非法结果提交不自动终结原事件；具体处理见第 28.5 节。
4. 事件过期、目标退役、Map generation 改变或 Handler 关闭时，未完成 Pending 结果失效；迟到结果拒绝。
5. Pending 队列必须有容量和期限上限，避免外部长期不响应造成无限积累。

这意味着异步模式下，**世界模拟继续前进，但同一目标的 Reaction 按事件顺序提交**。它不会冻结目标，也不承诺外部 HP 业务数据在远程响应前已经更新；产品需要接受这一短暂业务延迟，或对显示层采用 pending/预测反馈。

### 22.6 Miss 与反馈

Miss 有两种来源：

1. 模块几何 Miss：约定判定阶段正常完成而没有获准 HitResult；取消、拒绝或上下文失效分别报告。
2. 外部业务 Miss：几何上已 Hit，但业务判定为闪避、免疫、格挡或无效。

两者应保留不同事实来源。外部可以为两种 Miss 选择不同反馈：
- 几何 Miss：挥空动作、挥空音效、弹道消失。
- 业务 Miss：闪避动作、Miss 文案、免疫特效、格挡效果。

模块不应根据 HP 或伤害结果反推命中，也不应强制每次 Hit 都显示伤害数字。

---

## 23. Mob 自动技能与行为模型

### 23.1 外部提供定义，模块执行行为

建议 MobTemplate 引用 MobMovementDefinition、MobAppearanceDefinition、MobCollisionDefinition、MobBehaviorDefinition 和 MobSkillSet。

每个 Mob 实例持有独立 BehaviorState。行为定义是共享内容，状态是实例运行事实。

首版采用**固定的内置行为模型 + 外部数据配置**，不支持外部自定义 AI 代码或任意决策回调。这里的“固定”指状态机和决策算法由模块定义，不是把所有 Mob 的行为参数写死。

首版内置有限的行为状态/转换，例如：
- Idle / Stand：无有效目标时待机。
- Patrol：按 MobTemplate / Slot 的移动定义巡逻。
- Aggro：获得目标并维持有限时长的仇恨/关注关系。
- Pursuit：在允许范围内追踪目标。
- Windup / Attack：满足条件后自动选择并触发已注册技能或普通攻击。
- Recovery：攻击后恢复，等待冷却或重新决策。
- Disengage / Return：目标失效、超出脱离范围或持续受阻时结束追击并返回基础行为。

外部通过 BehaviorDefinition 配置状态转换阈值、目标筛选范围、追击/脱离距离、技能优先级、距离区间、冷却、恢复时间和受阻策略；不能替换模块的状态机算法。模块负责从 Map Actor Registry 获取目标候选、验证目标仍有效、评估配置条件、选择技能、通过 SkillExecution Runtime 启动执行，并维护每只 Mob 自己的 BehaviorState。

以后如果出现确切需求，再单独设计受限的自定义 Decision Port；不把它纳入首版，也不让不确定耗时的外部代码进入 20ms 实时模拟。

### 23.2 AI 决策与技能执行分离

Mob Behavior 决定是否行动、选择普通攻击还是本模板的一项技能绑定；怪物领域解释绑定引用的定义和模板使用关系；Skill Runtime 决定本次能力步骤如何协调；Combat / Movement / Actor / Map 推进各自过程。

| 层次 | 负责的事实 |
| --- | --- |
| Mob BehaviorState | 目标、距离判断、受阻、选择进度和行为阶段 |
| MobSkillSet / MobSkillBinding | 该模板可选择的定义引用、动作/时序使用关联与选择配置 |
| 怪物领域解析 | 本次 MobSkillDefinition 的含义及所选模板绑定的运行要求 |
| Skill Runtime / SkillExecution | 执行身份、阶段依赖、能力协调与结束/取消 |
| 各能力域 | 攻击、运动、身体或世界对象的实际运行 |

玩家和怪物可以使用相同底层 Capability，但各自技能定义保持独立。Mob Behavior 不读取 AvatarSkill，不将同 ID 玩家技能视为替代定义。普通攻击可沿既有 Combat 入口执行，同样遵守 Actor 的运行约束。

### 23.3 现有 M8.5 的可复用与产品耦合

可复用的机制：
- Aggro lease、目标有效性上下文。
- Ground/Free/Stationary 不同移动模型。
- Pursuit intent 只在 Tick 成功提交后保留。
- Attack cursor、serial、cooldown。
- 普通攻击 release / projectile / recovery 时间线。
- 同一 Combat Owner 中统一推进移动和攻击。

必须从通用模型移出的产品耦合：
- 固定 playerId 和 Adventure player session / scene context。
- 固定 68 个 MobTemplate、35 个普通攻击和特定素材来源闭包。
- skillHitCount 达到 3 次的死亡规则。
- 固定玩家技能 ID、Morph ID、按钮映射。
- 固定 damage number、颜色和反馈资源。

当前 Mob 普通攻击 plan validator 含固定模板闭包、攻击数量和来源统计校验。这是 Adventure 内容审计，不是 PlayerSkillRegistry、MobSkillRegistry 或通用 MobTemplate 目录的合法约束。[K7][k7] 当前玩家技能 admission 也将 west/east/north、固定技能 ID、Morph 身体和产品运动条件写在同一模块中，需要拆成产品绑定与通用执行准入。[S11][s11]

---

## 24. 与 PokeMan Battle 的关系及首版建议

### 24.1 可借鉴的设计

PokeMan Battle 的价值主要在于：
- Definition/Resolved Battle 输入先验证，再创建 Simulation。
- Simulation 是其 Battle 领域事实的权威。
- DecisionPort 只提交 Plan，Simulation 验证和执行。
- PresentationPort 负责展示，不反向成为业务状态权威。
- Replay、事件序列和确定性模拟具有明确边界。

这些原则适合借鉴到 lrss-msc 的候选状态、事件顺序、输入验证和 Presentation 隔离。

### 24.2 不应直接照搬的部分

PokeMan Battle 自己管理 HP、Team、Skill Damage、Protection 和 BattleResult，因为它的目标是独立的回合制 Battle Simulation。lrss-msc 的既定边界则是地图运行模块，HP、伤害、死亡等仍由外部游戏业务负责。

因此不应直接把 PokeMan 的 HP/maxHP、Team、BaseDamage/Coefficient、Turn/Plan/BattleResult 或 Grid Position 搬进 lrss-msc 的 Actor 或 CombatContext。

可复用的是 Simulation 的权威边界和确定性提交思想，而不是它的 RPG 领域模型。

### 24.3 首版范围建议

以下是完整技能执行模块的目标范围。第 29.9 节进一步划分首个抽取切片和后续扩展；当前真实 MobSkill 内容尚未闭合，不能因保留该目标就宣称双领域执行已实现。

首版战斗执行模型建议覆盖：
1. 外部分别提供 PlayerSkillDefinition、MobSkillDefinition 和 MobTemplate，经各自 Registry / 内容目录验证。
2. AvatarSkill 引用与玩家主动触发。
3. MobTemplate 的 MobSkillSet 和数据驱动自动行为。
4. 统一 Skill Runtime 按 Capability 分发；SkillExecution 与 AttackExecution 保持不同的生命周期。
5. 动作帧/时间窗驱动的 Hitbox 与 Actor Hurtbox 检测。
6. HitResult、ContactFact、几何 Miss、可选 Blocked 事实。
7. 默认本地同步 Resolver，按需异步提交关联原事实的 Resolution；不限定只有攻击能进入结算。
8. 模块验证并执行有限的 Runtime Reaction。
9. 有界 pending、重复提交幂等、Map/Actor generation 过期检查。
10. 统一 Tick 候选、事件序列和提交后发布。

首版不包括：
- 模块内置 HP、伤害、暴击、属性、经验、掉落。
- 通用 Buff/Debuff/状态属性系统。
- 任意外部 AI 脚本。
- 多人网络权威、服务器回滚和分布式战斗同步。
- 完整 Boss 阶段/复杂技能脚本语言。
- 将玩家与怪物技能合并成共同基础定义，或强制所有普通攻击也注册成技能。

---

## 25. 当前技能与战斗模型决策、建议及待收敛关系

### 已记录的业务与执行边界

1. 玩家技能、怪物技能和 MobTemplate 内容由外部提供，模块验证并执行；两种技能定义保持独立。
2. AvatarSkill 表达玩家技能登记；玩家使用由外部输入/业务主动触发。Mob 行为从自己的 MobSkillSet 自动选择怪物技能。
3. 模块负责技能协调，以及动作、运动、攻击几何、命中、接触和受支持的地图对象运行。
4. 外部负责 HP、伤害、暴击、Buff/被动属性、死亡资格、经验和其他游戏规则。
5. 外部以已选定的最终配置或受控 Resolution/Reaction 请求模块更新运行状态；模块不保存属性变化来源。
6. 普通攻击、身体接触与技能攻击分别表达；可以共享运行能力，不必共用技能定义。
7. Combat 参与当前 Map 的实时运行，引用 Actor / MapObject 身份，不拥有 Avatar 或其他世界实体。

### 此前已记录的决策，继续保留

1. **外部结算同步性**：默认使用本地同步 Resolver；按需允许异步 Event/Resolution。两种模式共用结果契约。
2. **Pending Hit 的目标策略**：等待异步结算时，世界继续模拟且同一目标可继续受到攻击；同一目标的 Reaction 按命中 eventSequence 串行应用，不同目标可独立结算。
3. **Mob Behavior**：首版采用模块内置固定状态机/决策模型，外部提供数据参数和技能集合；不支持任意外部 AI 代码或决策回调。

### 本轮用户已确认的技能决策

1. **两个技能领域完全独立**：PlayerSkillRegistry / PlayerSkillDefinition 与 MobSkillRegistry / MobSkillDefinition 连基础定义也不共享。
2. **被动和 Buff 的属性业务全部外置**：只将影响运动、动作、身体和碰撞的最终配置/状态传入模块。
3. **召唤物按运行能力分类**：有独立运动、碰撞、动作的召唤物属于 Actor；固定区域和陷阱属于 MapObject。
4. **统一 Dispatcher 方向**：由统一 Skill Runtime 按 Capability 分发给 Combat / Movement / Actor / Map。

### 基于上述决定的本轮模型建议

- Handler 持有一个 Skill Runtime；执行实例关联当前 Map 上下文，使用既有统一模拟时间。
- 两个领域各自解释定义；共用的是一次执行的协调和底层能力，不增加共同 SkillDefinition 中间层。
- SkillExecution、Actor 占用、领域内过程、生成对象四种生命周期分别表达。
- 召唤 Actor 与固定 MapObject 由 Map 管理，保留创造者/来源执行引用；不自动继承创造者的技能集合或生成位。
- 战斗直接来源扩展为 Actor 或 MapObject，创造者另作关联，避免把陷阱强制纳入 Actor。
- 结束父执行不撤销已提交命中或独立世界对象；取消与跨图按具体作用域处理。

这些是关系收敛建议，不代表持有者、数据结构和首版支持范围均已获得单独确认。

### 仍需收敛的关系

| 问题 | 当前方向 | 尚未决定的内容 |
| --- | --- | --- |
| 两域定义与 Capability 的映射 | 各自解释；第29节已有玩家/普通攻击正例与真实MobSkill缺闭包样例 | 第一条完整MobSkill正例，以及扩展能力的内容验证闭包 |
| 模板技能使用关系 | MobSkillSet 内的 Binding 关联独立定义与模板动作/使用要求 | 源 action 数字映射、释放语义及实际注册支持 |
| 业务结果驱动后续 | 来源后续步骤与目标 Reaction 共享必要关联，各自校验，支持同候选共同提交 | 具体能力的来源等待窗口、异步失效和条件分支采用 |
| 同一 Actor 的执行并发 | 按实际占用约束；第 28.6 节建议冲突默认拒绝 | 哪些能力可并行、显式排队/替换与中断优先级 |
| 执行取值与阶段授权 | 许可覆盖本次阶段发生；不足时默认停止未提交后续段 | 每项能力的锁定时点、首批持续/蓄力及有界待授权范围 |
| 目标与接触准入 | 资格/选择分层；重复记录与事实同提交，攻击/接触共用目标顺序 | 首批能力的锁定/重选、重复作用范围、候选数量和优先级 |
| 外部业务提交 | 业务私有候选与模块候选分别持有，宿主协调承诺范围内的成功 | 具体调用、安装保证、失败恢复及持久化要求 |
| 多阶段和持续输入 | 模型容纳多步骤、保持/释放/取消 | 首版是否支持蓄力、引导、多段攻击和组合依赖 |
| 身体与碰撞切换 | Actor 单一权威；准备结果验证后统一安装相关身体上下文 | 各身体的动作/几何内容、合法落位与特殊中断规则 |
| 召唤物行为 | 成为 Actor 不自动获得某种技能集合 | 内置跟随/行动范围、是否需要独立生成定义 |
| 来源与目标类型 | MapObject 可为直接来源；历史创造者不要求活跃，旧引用不绑定新生命 | 是否有可受击 MapObject，哪些过程有来源在场的实际依赖 |
| 执行取消与派生对象 | 已提交事实不撤销；未提交过程按活跃依赖传播 | 各已发攻击、投射物、召唤物、陷阱的具体依赖与收尾策略 |
| 跨图与快照 | Avatar 由 Handler 持有；Map 对象首版不自动跟随迁移 | 各对象的离图退场/快照规则、扩展跟随迁移及恢复校验 |
| 到达与运动恢复 | 普通 Portal 推荐首拍恢复；预查询保留为显式兼容路径 | 首批迁移能力的具体到达内容、环境特例和兼容配置 |
| 资源关系 | 定义、准备绑定、消费者分开；父结束不提前释放，迟到准备无安装权 | 缓存预算、资源适配形式、各对象快照恢复所需逻辑数据 |
| Combat 几何与反应 | 保留第 21、22 节边界 | Hurtbox 动态性、Reaction 组合、Miss/Blocked 表现范围 |
| 普通攻击内容 | 可以直接调用 Combat，无需变成 Skill | 是否统一为 AttackDefinition，以及不同来源内容如何适配 |
| 事件与结算保存 | 有界 Pending、顺序与幂等 | 是否需要跨进程持久化/重放；本轮不新增此承诺 |

本轮仅收敛 Model 与关系，不冻结 TypeScript/JavaScript 方法、Registry 注册参数、事件名称、字段结构或发布 API。

## 26. 用现有实现检验技能模型关系

### 26.1 可以抽取的机制与必须拆出的产品规则

| 现有实现 | 可保留的机制 | 按本轮模型需要调整的关系 |
| --- | --- | --- |
| admitSkill / applyAdmission | 请求、准入与正式执行分开 | 产品按键和固定技能 ID 属于输入映射；领域解析分别进入两套技能域 |
| activeCast / effects[] / advancePresentation | 身体与特效各自保存进度 | 不把身体动作结束等同于所有执行/效果结束 |
| beginPlayerAttack / cast.nextNodeIndex | 由已准入执行建立攻击，独立推进命中节点 | Combat 接受执行关联，不重复做按键选择；攻击不成为共同技能基础定义 |
| playerAttackContentPlan | 稳定的攻击几何、目标效果与资源内容 | 固定等级、技能清单和资源帧数属于产品适配校验 |
| scaledMovementConfig / morphStatsFromLevelRows | 运动参数消费与身体状态基础 | 技能等级读取、跳跃加成、变身业务持续期和到期恢复移到外部 |
| stepMobOrdinaryAttacks | 内置行为、动作占用、释放节点、投射物推进 | 保留普通攻击来源；MobSkill 定义与执行支持需要独立补齐 |
| sceneEpoch / mapGeneration / castSerial | 识别本次执行及其上下文，拒绝迟到状态 | 统一 Skill Runtime 继续保留实例作用域，不用 skillId 代替执行身份 |
| Subsystem 的候选推进与提交 | 统一模拟时间及提交顺序 | Skill 与 Capability 加入同一推进过程，不另建权威时钟 |

以上分别来自当前技能表现、玩家攻击内容/状态/运行、怪物普通攻击与 Subsystem；源码已包含战斗执行，但尚没有本文的两套 Registry 与统一 Skill Runtime。[S8][s8] [S11][s11] [S12][s12] [K1][k1] [K2][k2] [K3][k3] [K4][k4]

OpenMS 的 SkillSystem.controllerFor 将执行交给不同 controller，世界 controller 再分别处理运动、形态、召唤物等；召唤物保存自己的位置、动作和攻击进度。这支持能力委派与独立生命周期的方向。其完整技能系统还依赖 learned profile、TemporaryStats、HP/MP 和业务计时，因此只能借鉴执行组织，不能直接成为 lrss-msc 的定义基础。[O1][o1] [O2][o2] [O3][o3] [O4][o4]

### 26.2 四个模型验证场景

以下是验证关系能否闭合的概念场景，不表示当前代码已支持所有能力。

**变身。** 玩家领域定义提供可执行的身体/表现内容。外部决定本次采用的形态及最终移速、跳跃、碰撞配置；Skill Runtime 经 Actor 能力执行切换。Avatar 身份与 EquipmentSet 保持，BodyForm 改变，过渡动画可以独立结束。业务形态到期时，外部提交新的最终状态，不由模块撤销技能加成或恢复旧配置。

**运动先行的冲刺攻击（概念样例）。** 一次 SkillExecution 协调 Actor 动作、Movement 持续运动与 Combat 攻击阶段。Movement 使用当前 Map 几何推进同一 Actor；Combat 使用推进后的合法位置和约定的攻击节点。运动被阻挡时，后续阶段如何继续由明确执行规则决定，不通过播放距离或动画终点直接设置角色坐标。该顺序不是所有 rush 的共同规则；第 29.7 节的 OpenMS 样例先取得业务命中结果许可，再启动来源运动，需要另一种明确依赖。

**召唤。** 玩家或怪物领域各用自己的定义启动本次执行。Map 能力创建具备独立运动、碰撞、动作的召唤 Actor，赋予独立实例身份并记录创造者/来源。施放动作和 SkillExecution 可以先结束，召唤物由 Map 继续推进；它不自动继承玩家技能集合，也不必成为 MobSlot 的占用者。

**陷阱。** 技能创建固定 MapObject；触发时由陷阱作为直接来源使用 Combat 能力，创造者只保留归属/因果关联。一次施放早已结束，陷阱仍可存在；几何命中后继续沿用外部 Resolver/Resolution。陷阱自己不是 Actor，创造者已退场也不能把来源错误解析成同 Slot 或同模板的另一个实例。

### 26.3 下一轮模型工作的落点

以下是 v0.6/v0.7 的收敛计划；第 28 节已推进其中的通用关系，具体能力内容仍需继续验证：

1. 各能力的执行占用、组合依赖与冲突规则，覆盖动作和运动同时发生的情况。
2. SkillExecution、攻击/运动过程、生成对象之间的完成/取消传播，以及 Map 切换时的作用域变化。
3. 两个技能领域各自的首批内容样例与支持闭包，用普通攻击、变身、受控运动、召唤/陷阱等真实内容检验关系；未支持内容明确保留为缺口。

后续按第 28.11 节将这些规则映射到两个技能领域各自的真实内容样例和支持范围，再设计 Registry、Avatar、Skill Runtime 和 Map 的具体接口。

## 27. CMS079、GMS062、OpenMS 整体审查记录

本节保留 v0.7 的三源审查记录；场景收敛与新增工作基线见第 28 节。证据等级没有因后续采用某条设计规则而改变。

### 27.1 结论与本次范围

**现有架构主线可以保留；它具备独立地图运行模块所需的定义、实例、状态和业务边界，但不能据此宣称已经覆盖三类参考的完整行为。** 本轮没有发现需要推翻用户四项技能决策、Handler/Avatar 所有权或属性外置边界的证据。

本轮对 v0.6 做静态交叉核对，将实际影响关系闭环的缺口补到正文，并在本节保留证据与差异。新增文字是模型建议和证据修正，不表示已经实现能力，也不将未决的默认策略改记为用户已确认。

核对范围覆盖：Handler/Avatar、MapDefinition/Map/MapSnapshot、Actor、MobSlot/Template/Mob、身体/外观、运动/几何、Portal、双技能领域、Skill Runtime/执行生命周期、召唤物/MapObject、目标/接触/结算、Mob Behavior，以及时间与资源关系。

### 27.2 三类来源的使用等级

| 来源 | 本次实际依据 | 可支持的结论 | 不能据此声称 |
| --- | --- | --- | --- |
| CMS079 | 固定仓库 claims/evidence/gaps/documents 台账、已登记来源审计和首拍研究 | 已闭合声明范围内的目标版本事实，及明确仍未闭合的范围 | 本轮重新验证了原始二进制/WZ；内容字段存在就证明完整运行行为 |
| GMS062 | 固定提交的 raw C、相关 lifted 指令、已核对的部分 PROGRESS 行、项目方法说明 | 相邻版本的条件门、几何、时序和调用结构参考 | RAW-src 已有行为 parity；匿名字段可直接按报告猜名；等同 CMS079 |
| OpenMS | 固定提交的物理、Portal、技能、身体、召唤与战斗实现 | 该工程实际如何组织和执行；可对照的可行机制 | 其所有权、HP/属性系统、常数、服务器规则或本地策略是 lrss-msc 必须采用的原版结构 |
| lrss-msc 自主设计 | 用户决策及本文建议 | 模块化边界、API 所需模型关系与明确的产品采用规则 | 因合理、可运行或两类参考一致就升级为 CMS079-PROVEN |

079 台账优先于历史单篇报告；GMS062 与 OpenMS 相互一致也不能补成目标版本已证。OpenMS 证据页标明其所研究客户端为版本 83；本轮不能把 OpenMS 简称为“079 源码”。各来源固定身份见第 15 节。[A1][a1] [A2][a2] [A3][a3] [A4][a4] [A5][a5] [V1][v1] [O16][o16]

079 中与本设计关系最直接的状态：

- **G38：CLOSED-STATIC**，Portal 到达写入与首次运动接触重建已闭合，不能继续笼统标为未知。
- **G41：CLOSED-STATIC**，目标范围内绳梯、坐下/站起及相应输入分支已闭合。
- **G40：PARTIAL-STATIC**，运动有较强底座证据，但部分特殊分支与鞋属性安装仍有缺口。
- **G43–G49：OPEN-STATIC**，Mob 池/协议、运动、动作、战斗、MobSkill/状态及生命周期尚未取得完整目标版本闭环。台账部分 implementation_impact 描述的是 M8.2 当时范围，不能反推当前工程仍没有战斗。
- **C-030/C-034/C-035/C-039** 的 A 级事实分别有明确作用域，不能从运动步进/物理数据或攻击随机输入推广出完整技能/怪物算法。
- **C-043/C-100** 支持外观图层和部件组合数据；不证明技能骑乘或整个 Actor 类结构。
- **G10：PARTIAL-STATIC**，相机共享状态及部分变换/写入有证据，完整跟随节奏等仍需采用规则。[A2][a2] [A3][a3]

### 27.3 整体模型审查矩阵

| 模型主题 | 审查判断 | 证据或差异 | 处理位置 |
| --- | --- | --- | --- |
| Handler 拥有 Avatar，Map 受控访问 | 保留，属于模块所有权决定 | 原客户端跨图重建运动上下文不要求重建玩家身份；OpenMS 持有方式也不构成强制边界 | 第 2、5 节 |
| MapDefinition / Map / Snapshot | 保留 | 共享内容、活动状态、暂停快照是不同关系；不声称对应原版服务器地图池 | 第 3、17 节 |
| MobSlot / Template / 实例生命 | 保留，完整生成/重生策略待定 | 079 G43/G49 未闭合；OpenMS 使用生命代次避免旧攻击命中新生命，不要求相同对象复用方式 | 第 4 节 |
| Actor 与身体外观 | 保留并补复合身体 | 普通、morph 与 riding 的组合和几何选择不同；stationary 模式仍可有角色实体语义 | 第 4.1、6.3 节 |
| 运动与碰撞 | 补充分离关系 | 脚点/地形、受击/接触框与图片边界不是一个 Shape；缺源不等于免疫 | 第 21.2 节 |
| Portal / EntryPoint / TransferState | 保留，明确到达策略差异 | 079 首拍重建与当前预查询不同；严格名称拒绝也不同于 OpenMS 的缺名回退 | 第 9.5、9.6 节 |
| 玩家与怪物技能领域 | 保留完全独立 | 参考不要求共享基础定义；当前 ordinaryAttacks 不等于 MobSkill 已实现 | 第 7、19、20 节 |
| Skill Runtime / Capability | 保留统一协调 | 共享执行机制不统一定义；要补输入取值时点和阶段授权 | 第 7.10 节 |
| 召唤 Actor / MapObject | 保留用户分类 | OpenMS 的 summons 由世界 controller 持有；Map 持有是本模块选择，来源引用不决定生命周期 | 第 7.7、7.8 节 |
| 攻击、目标与命中 | 补齐选择/准入 | 资格、空间候选、数量/排序、锁定与重复命中是独立关系 | 第 21.5、21.7 节 |
| 身体接触与外部结算 | 补齐闭环 | 接触可进入受控结算/反应，无需伪造 AttackExecution | 第 21.6、22 节 |
| Mob Behavior / 外部 Resolver | 保留既定方向 | 内置 AI、同步默认与异步协议是模块决策；三源不证明其具体协议 | 第 22、23、25 节 |
| 运行时间、表现与资源 | 保留分层并注明作用域 | 统一推进不等于所有过程共用一个进度变量；20ms 和资源持有策略属于工程选择 | 第 7.5、7.9、17.4、22.5 节 |

该矩阵用于判定模型是否完整，不是“功能已完成”列表。资料中的常数、支持数量、重生时间和版本特例没有转成 lrss-msc 公共默认值。

### 27.4 需要在接口设计前补齐的关系

**一、目标选择与命中准入。** 当前“相交即 Hit”的描述不足以约束实际执行。已补最终资格输入、空间候选、选择规则/状态、节点准入及重复命中关系。现有 Adventure 的第一次节点锁定与 OpenMS 的选择/飞行到达复核各有依据；不选择某一种为全部技能的默认。[S12][s12] [O6][o6] [V6][v6]

**二、接触到结算。** ContactFact 与攻击 HitResult 分开，但都能关联外部结算和 Runtime Reaction。接触不需要 attackExecutionId；连续重叠也不自动意味着每拍结算。OpenMS contactDamage 与普通攻击共享入伤边界，提供工程参考。[O7][o7]

**三、身体/运动/表现几何与源缺失。** 已改正将 Body Geometry 同时泛指所有碰撞用途的写法。普通身体、形态帧、骑乘组合与运动锚点分别选择；源缺失、显式采用空几何、不支持/未准备和业务资格各自记录。当前 Adventure 不接受用画布边界补缺框，也不能将 null 矩形直接当免疫。[A8][a8] [A10][a10] [O9][o9] [V3][v3] [V4][v4]

**四、离散迁移与到达恢复。** 已补旧位置历史和接触连续性重置，并区分迁移提交与首拍接触重建。否则同图传送可能留下贯穿两端的虚假扫掠范围。079 G38 有明确证据；第 28.7 节进一步给出普通 Portal 的首拍恢复工作基线，保留当前预查询兼容路径。[A6][a6] [A7][a7] [O10][o10] [O11][o11]

**五、执行上下文与阶段许可。** 已补哪些输入锁定、哪些事实实时查询，以及持续段/释放段的业务授权关系。不会将 MP、道具、Buff 或属性公式移回模块。首版若不具备这些关系，应明确暂不支持对应持续/蓄力能力。[O5][o5] [O6][o6]

**六、外部结算提交边界。** 同步 Resolver 默认继续保留，但内部候选不提交不能自动撤销外部已写入的 HP。文档已将该范围说清：业务私有候选、成功确认和异常后的幂等仍需设计。此项来自当前原子候选机制的作用域分析，不假称三源已有通用外部事务方案。[A9][a9]

这些补充主要是规则、关联与运行状态值，不要求立即增设六套顶层子系统或公开 class。

### 27.5 062 直接核对记录与证据局限

本轮读取 raw 文件时同时保留文件头“未经审定”说明；部分函数又与固定 PROGRESS.csv 或 lifted 指令对照。以下状态不代表原版运行或完整 parity：

| 固定参考位置 | 本轮核对状态 | 可使用范围 |
| --- | --- | --- |
| FUN_0043f3d6 | PROGRESS：RAW-src | 普通身体、形态缓存、组合、朝向与旧位置几何的结构观察 |
| FUN_00409842 | PROGRESS：RAW-draft | 资源/矩形读取及特定空矩形分支导航，不推广为所有缺源的处理 |
| FUN_005c5b12 | PROGRESS：RAW-src | Mob 当前/旧位置几何处理的结构观察 |
| FUN_0067db5b | PROGRESS：RAW-src | 输入运动分量与既有状态合并的结构参考；不据此推断全部状态下的冲量规则 |
| FUN_00444e82 | PROGRESS：RAW-draft | 身体形态切换的局部结构参考，不据此恢复完整业务有效期 |
| FUN_005cbf42 | PROGRESS：RAW-draft | 待处理命中记录的局部结构参考，不据此冻结通用结算协议 |
| FUN_007a9287 | PROGRESS：RAW-src，并与 lifted 对照 | 专用重用截止计算的局部参考；raw 变量名存在合并问题 |
| lifted f_msmain_007a9287 与 f_msmain_007a71f1 相关指令 | 已直接读固定 chunk_001ea / chunk_001e9 | 区分独立重用截止与专用段时间表读取，不作为 CMS079 数值依据 |

七条已核对 PROGRESS 行来自 blob a6f11ff6f5177583110d539fed28e5d2c01d9a90。RAW-src 的含义只是该层通过编译；062 项目 README 与 PARITY 说明没有将这种状态等同于行为正确。本轮未运行其 parity harness。[V1][v1] [V2][v2] [V3][v3] [V4][v4] [V5][v5] [V9][v9] [V10][v10] [V11][v11] [V12][v12]

需要特别避免把 raw 命名当已恢复语义：FUN_007a9287 的 raw 输出将相关 ID 比较合并成相同指针名，而 lifted 指令区分相邻技能 ID 及其返回值。该例只支持“核对实际指令和作用域”，不支持从某个额外时间值推导通用冷却或多段命中时序。[V7][v7] [V8][v8] [V12][v12]

### 27.6 明确保留的自主选择与后续验证点

以下内容不因参考资料包含另一种实现就被替换：

- Handler 拥有 Avatar；Actor 只统一必要能力，内部表示可以不同。
- 玩家/怪物技能连基础定义也不共享；统一的是 Skill Runtime 与底层能力。
- 属性、被动、Buff、HP 和伤害业务在外部。
- 召唤角色与固定区域/陷阱按已确认语义分类；Map 持有其运行实例。
- 同步结算默认、异步可选、Pending 期间继续模拟，以及内置 Mob Behavior。
- 当前普通同图传送保留 Map 实例，缺失/歧义命名目标严格拒绝。

同时明确下列采用范围：

| 事项 | 本轮结论 |
| --- | --- |
| 20ms / 30ms | Adventure 当前20ms与OpenMS30ms分别记录；079 C-030是特定运动步进证据，不是全系统统一时钟结论 |
| Portal 到达 | 079已证首拍重建可作为对齐方向；第28.7节推荐为普通Portal工作基线，当前提前查询支撑保留为兼容策略 |
| 地图 ID 相同 | 不永久等同于复用同一实例；普通位置迁移与脚本/特殊进入路径有不同作用域 |
| 名称回退 | OpenMS缺名回退ID0不移入当前严格解析策略 |
| Aggro / 冷却 / 重生 | OpenMS含本地与服务端参考规则；不采用其常数为通用默认，也不要求复用同一对象表示新生命 |
| Camera | 跟随与边界可保留当前策略，不宣称已恢复079全部跟随节奏 |
| 资源与世界对象 | 执行结束、对象退场和资源释放分别明确；共享定义不保存可变就绪状态 |
| 三源历史文档 | 其“当时未实现”的覆盖说明不替代固定提交实际源码；模型建议也不反向升级原版证据 |

v0.7 提出的场景计划已在第 28 节进行静态推演：单目标与多节点攻击、持续段授权失败、身体接触反应、同图瞬移经过怪物、跨图首次落地、骑乘与变身、召唤物先后退场、目标重生后的迟到攻击，以及外部结算候选失败。推演用于收敛模型关系，不表示这些运行测试已执行。

## 28. 场景推演与模型关系收敛

### 28.1 本轮范围与结论

本节以 v0.7 的三源审查为起点，用完整场景检查“谁持有状态、何时形成事实、何时失效、失败后保留什么”。不新增公共接口、字段 schema、事件协议或技能统一基类，也不扩大为通用事务、网络同步或属性框架。

**工作结论：顶层 Model 不需要继续膨胀，主要补足现有模型之间的身份、依赖、提交与有效期关系。** 本节的模型不变量用于约束后续设计；冲突拒绝、阶段失败停止、普通 Portal 首拍恢复等是推荐工作基线，属于本轮设计选择，未追记为用户逐项确认或 CMS079 原版事实。

| 场景 | 本轮收敛的关系 | 主要依据 |
| --- | --- | --- |
| 多节点、多目标攻击 | 选择状态与实时准入分开；事实与重复准入记录同提交 | 现有玩家攻击节点、OpenMS 目标选择 |
| 目标重生与迟到弹道/结果 | 目标生命、判定责任、已提交事实的独立有效期 | OpenMS shots、当前 Mob/Map 身份 |
| 持续接触与异步乱序 | 接触记账时点；同目标顺序；提交尝试与事件终结分开 | OpenMS 接触链、已有异步决策 |
| 持续/蓄力许可失败、输入竞争 | 阶段发生、许可范围、占用归属与迟到输入失效 | OpenMS pulse/release、当前施放与攻击分层 |
| 同图瞬移、跨图首次落地 | 运动连续性、到达提交、接触恢复分开 | CMS079 G38、当前 Portal、OpenMS 迁移 |
| 变身/骑乘与较新配置交错 | 期望输入、准备结果、生效身体及用途几何 | 当前 activeBody、OpenMS forms/riding |
| 召唤物/陷阱先后退场 | 创建提交即确定 Map 持有；来源与资源消费者分开 | 当前来源模型、OpenMS 世界对象与资源 |
| 外部结算候选失败 | 模块候选、业务候选、提交确认与通知范围 | 当前 Map Combat Runtime 的原子候选作用域 |

以上为静态场景推演。源码支持与自主采用规则分别说明；079、062 的证据等级沿用第 27 节，不从推演结果反向提高证据等级。

### 28.2 身份、状态与依赖的最小集合

| 所属模型/关系 | 必须能区分的事实 | 不应被替代为 |
| --- | --- | --- |
| Definition 引用 | 所属技能领域或内容类别、稳定内容版本 | 裸 skillId 跨领域或跨版本查找 |
| Map 上下文 | 地图定义、运行实例、当前有效运行作用域 | mapId 相同就认为所有旧执行仍有效 |
| Actor / MapObject | 某次实例与生命，和历史来源引用 | Slot、模板、对象地址或渲染节点 |
| 执行 / 阶段发生 | 一次执行及其中某次节点、脉冲或释放 | 技能 ID、可重复节点名称或按键名称 |
| Actor 占用 | 哪次执行当前持有哪种控制，以及外部最终限制 | 一个全局 busy 标志或一次 cancel 清空所有限制 |
| 准备与生效关联 | 外部期望、对应准备候选、当前已安装状态 | 资源返回顺序自动成为状态生效顺序 |
| 运动连续性 | 哪些相邻位置/几何采样允许组成路径 | 只看 sceneEpoch 或 Map 实例是否变化 |
| HitResult / ContactFact | 已提交事实、目标生命、顺序及必要来源/内容关联 | 指向已经销毁父执行的唯一活动指针 |
| Pending Resolution | 等待结果、结果就绪待序、已应用或已终结 | 一次结果提交尝试的成功/失败 |
| 资源使用关系 | 哪些仍存活的执行、身体、对象或表现正在使用绑定 | 父 SkillExecution 的单一存活标志 |

这些首先是语义与关联值，不要求每行新增 class，也不要求实例 ID、生命代次、运行代次都公开为数字字段。每次出生永久不同的实例 ID 已能区分生命时，可以不额外增加重复身份。

依赖要区分两种用途：**历史关联**解释“由谁造成”；**活跃依赖**决定“还能否继续运行”。记录创造者并不自动要求创造者仍在场。实际需要来源位置、持续控制、目标生命或 Map 几何的过程，必须分别验证这些活跃依赖。

### 28.3 多节点攻击：锁定选择不等于冻结目标

以第一次选择 A、B，后来 B 离开而 C 进入范围为例：

1. 两个技能领域分别完成自己的解释与准入，Runtime 建立本次 SkillExecution，并关联所需 AttackExecution。
2. 到达规定的选择节点，使用最终资格、空间候选、数量及稳定排序规则，形成 TargetSelectionState。只锁定该能力明确要求锁定的原点、朝向和目标身份。
3. 每个作用节点复核目标生命、地图、当前资格、对应几何和重复准入。锁定型能力继续检查 A、B；重选型能力才可选择 C，不能因 B 消失而隐式补选。
4. 当前节点对每个获准目标形成事实；事实和重复准入记录共同提交。候选失败时两者都不生效，不能残留次数已耗或“已经命中”的标记。
5. 单个目标分支失效不自动结束其他分支。节点结束后按声明范围汇总结果，继续下一节点或结束本过程。

建议首先明确支持两类关系样例：现有玩家攻击的“首节点锁定、后续复核”，以及声明选择时点的独立射击/延迟过程。它们是能力样例，不形成跨玩家/怪物领域的共同定义结构，也不承诺已实现所有重选或追踪能力。

**Miss 的范围必须明确。** 一个节点、一次攻击阶段和整次技能使用不是相同范围。只有约定判定范围正常完成且没有获准事实时才产生几何 Miss；目标分支失效、准入拒绝、取消和阻挡分别保留原因。多条伤害显示也不反推多个节点或多个事实。

现有 stepPlayerAttackTick 的首节点选择与后续实时 views 复核支持上述分层；OpenMS select / eligible / targetBody 和一次 shot 的多条结果显示提供另一组工程参考。锁定策略及具体数值不升级为全部技能或 CMS079 的通用要求。[S12][s12] [O6][o6]

### 28.4 迟到弹道、目标重生与事实有效期

设投射过程 P 在地图 M 中选中了目标生命 A1；施放动作结束后，A1 退役，原 Slot 又生成 A2。

| 时点/对象 | 本轮关系规则 |
| --- | --- |
| P 尚未产生事实 | 验证 P 自身的运行责任和所需活跃依赖；A1 失效后不能把原引用自动改为 A2 |
| 父动作或 SkillExecution 结束 | 可以释放其占用；P 是否继续由释放后的实际依赖决定 |
| AttackExecution 的节点生产结束 | 若它仍持有 P，继续保留所需运行部分；或者把后续判定委派给明确持有的独立过程 |
| HitResult 已提交，P/父执行随后结束 | 事实保持成立；Pending 不再依赖父对象活跃，也不重新检查过去的几何相交 |
| 目标移动、转向或更换身体 | 不倒改既有事实；新的 Reaction 按当前运行状态校验，不能用旧 Actor 快照覆盖当前位置/配置 |
| A1 退役、所属 Map 作用域失效或期限到达 | 终结对应 Pending；迟到结果不能作用于 A2，原事实也不改称 Miss |

只有能力明确支持重新选择时，P 才能启动新的目标选择/准入；这应当表达为新选择，不能掩盖原目标已经失效。

**判定责任不能悬空。** 可以由 AttackExecution 保活推进 P，也可以委派给独立过程，但不能先销毁全部逻辑持有者，再让 Renderer 或迟到资源回调产生权威 Hit。纯尾随视觉只能结束自己的表现。

Pending 保存关联和校验所需的最小不可变事实：目标生命、Map 作用域、事实类别、事件顺序、必要来源/内容版本，以及确有需要的命中方向或位置；不保活完整 Avatar、整个定义或渲染树。它的历史有效性与 Reaction 在当前状态下能否应用是不同问题。

OpenMS reserveShot 保存目标代次，launchShot / resolve 再核验；step 独立推进 shots。当前怪物普通投射物仍与 Mob alive/目标上下文耦合，因此来源退场后的飞行策略必须逐能力声明，不直接从某一实现推导通用结论。[O6][o6] [K4][k4]

### 28.5 持续接触、结果乱序与终结

**接触的发生与结果返回速度无关。** Map 产生重叠候选后，使用当前资格、接触类别、数量/优先级及重复规则决定是否提交 ContactFact。提交时同时记录该次触发；结果 Pending 期间仍继续模拟，并按明确接触规则允许后续事实。未返回的结果不产生虚构保护，保护仅在相应最终状态或 Reaction 真正生效后影响准入。

重复规则可以作用于目标、来源—目标关系或某个接触组，具体由能力明确；几何连续段重置不自动清空这些规则。网络延迟、同图瞬移或一次结果重试不能意外重置接触计数。接触单独准入、再进入共享受击边界，可参考 OpenMS contactDamage 链；其伤害、防御和保护常数留在模块外。[O7][o7]

对同一目标生命依次提交 F1（攻击）和 F2（接触），采用以下顺序：

| 情况 | 模块结果 |
| --- | --- |
| F2 结果先返回 | 记录为结果就绪待序，不能抢先覆盖目标状态 |
| F1 合法结果随后可应用 | 先应用 F1，再以当前状态校验并处理 F2 |
| F1 是合法的无需反应结果 | 以无操作完成 F1 并释放顺序位置，不等待一个不存在的受击动作或反馈 |
| F1 超时或被明确终结 | 记录终结并释放顺序位置，F2 可继续 |
| F1 的反应使目标生命退役 | F2 按原生命失效终结，不能转给下一只 Mob |
| 针对 F1 提交错目标、非法反应或错误关联 | 拒绝该次尝试；原合法 Pending 默认仍受期限和显式终结规则管理 |
| 同一结果重复、或终结后迟到 | 不重复应用，不重新打开事件；保留可判定的原处理结果或迟到结论 |

一次结果已收到不等于运行处理已完成；完成（包含合法无操作）也不证明外部业务持久化成功。格式/关联合法但暂时不适用的反应，同样不能暗中跳过：可修正、等待还是终结必须由支持策略规定，并始终有界。永久的目标生命/地图作用域失效则明确终结。

共同的目标顺序只约束提交后的反应次序，不规定同 Tick 一律“接触优先”或“攻击优先”。事实生成次序必须来自确定的推进/准入规则，具体冲突、替换和保护仍由各自能力解释。不同目标可独立推进。

有界 Pending 的容量、期限和拥塞处理仍需在支持范围中给定。容量耗尽不能静默遗失已提交事实，也不能伪造 Miss 或无限冻结世界；本轮不写死数值和拥塞产品策略。

### 28.6 阶段许可、释放输入与动作占用

业务许可关联“本次执行中的本次阶段发生”。同一定义节点被重复执行时，每次发生需要能够区分。一次外部许可可以显式覆盖一段、多段/次数或整次执行；模块不计算 MP、消耗和来源，也不要求每个脉冲请求一次外部回调。

| 场景时点 | 推荐工作基线 |
| --- | --- |
| 开始获准并满足运行条件 | 建立执行，取得实际需要的动作/运动占用 |
| 某阶段被有效许可覆盖且运行准入通过 | 在同一候选中提交该阶段事实及发生进度，重入不能重复提交 |
| 后续段无有效许可、被拒绝或必要运行条件失败 | 停止尚未提交的后续段，结束持续控制，释放仍属于本执行的占用 |
| 停止后旧许可迟到 | 不复活该阶段，也不移给下一次相同技能执行 |
| 保持输入变为释放输入 | 只表达阶段意图；释放还需要该阶段的许可和运行准入 |
| 已中断的 E1 后来收到松开/完成通知，E2 已开始 | 只能识别 E1 的结束，不释放 E2 占用，不清除外部限制 |

**占用冲突默认拒绝新执行。** 排队、替换、强制中断以及能力间并行，需要在相应能力支持中显式声明。未冲突的独立过程可以继续；不能用“一个 Actor 同时只能有一个活跃 SkillExecution”来阻止所有飞行攻击、尾效或 Map 对象。

**默认不无限等待授权。** 异步待授权只有在明确支持时才存在，需确定期限、哪些阶段暂停、占用如何保留及失败退出。世界和其他 Actor 继续推进；迟到许可不能补放本来未获准提交的攻击。停止后已提交事实和已释放独立产物按自身生命周期继续，不统一回滚。

这是在 OpenMS commitPulse / commitRelease、release / cancelHold 等阶段边界上提出的模块采用规则；其具体消耗和计时不引入。许可与业务代价的提交关系见第 28.10 节。[O5][o5]

### 28.7 同图瞬移与跨图首次接触恢复

**同图 A→B 瞬移。** 准备阶段检查目标位置和该能力所需空间条件；成功后同一个 Avatar 在同一个 Map 中安装 B，并切断 A→B 的运动历史。随后查询从 B 开始：只在中间的怪物没有因这段迁移形成接触候选，B 处真实重叠仍正常参与准入。连续冲刺仍按连续运动处理，不能仅因位移大就当瞬移。[A7][a7] [O10][o10]

| 迁移关系 | 必须保留或处理的内容 |
| --- | --- |
| 同图保留 | Map 实例、Mob 人口、地图运行状态；Avatar 身份、最新业务最终配置和技能登记 |
| 所有离散迁移重建 | 旧位置连续性、依赖旧位置的接触/查询和插值；不能靠 sceneEpoch 是否变化判断是否需要重置 |
| 按能力决定 | 速度、朝向、动作控制、输入限制及是否立即安装已选地形支撑 |
| 独立处理 | 已提交事实、接触重复规则和 Pending；不因重置几何历史而全部清空 |
| 跨图额外处理 | 当前 Map 与 Avatar 绑定、目标环境、来源空间引用和运行作用域；旧准备结果不随快照复活 |

普通 Portal 的推荐时间线为：来源意图 → Handler 持有 TransferState → 准备目标与 EntryPoint → 提交前核验当前来源及最新 Avatar 配置 → 安装目标 Map/落点并清理旧接触 → 下一次目标地图运动推进尝试建立支撑。目标准备期间无权推进 Avatar；可恢复的准备拒绝或取消只结束该次尝试，不恢复请求瞬间的人物快照。发布或运行故障按明确的故障边界处理。

**推荐普通 Portal 采用首拍接触恢复，当前提前查询保留为 Adventure 兼容策略。** 079 G38 支持到达写入与后续接触重建分离；未查到有效支撑时继续空中或对应环境状态，不为“传送完成”伪造 grounded。到达、接触恢复和实际落地是不同事实。[A6][a6] [P5][p5]

该工作基线不覆盖全部技能瞬移。OpenMS commitTeleport 在重置运动后立即绑定先前选出的合法 Foothold；相应 Movement 能力可以采用这种明确的目标规则。Portal 锚点偏移、速度和相机节奏也不成为所有离散迁移的默认。[O11][o11]

MapDefinition 身份、所选 Map 实例、场景表现代次、运动连续段分别使用。同 mapId 的特殊进入路径是否复用实例由迁移方式决定；当前只承诺普通同图迁移复用，不新增脚本/网络实例地图。MapSnapshot 恢复自己的事实，Avatar 始终按本次进入关系与当前配置到达。[P7][p7] [P8][p8] [O12][o12]

### 28.8 身体/骑乘切换与配置准备竞争

设当前身体 B1、运动配置 M1 生效；外部提出 B2，资源仍在准备；之后又改为 B3 并更新 M2。

1. 外部期望输入、准备中的候选、当前生效配置分别记录关联。提出 B2 不等于 B2 已经安装；必要逻辑资源未就绪时，当前有效身体保持，不先取消碰撞。
2. 更晚的 B3 取代 B2 后，B2 迟到的准备结果无权安装。清理其不再需要的使用关系；共享缓存中仍被别的消费者使用的资源不被连带销毁。
3. B3 在运行校验及必要准备完成后，于确定的模拟边界生效。身体选择、动作映射与相关用途几何使用同一个有效上下文；互相依赖的配置作为同一次变化提交，不出现半个身体。
4. M2 不被 B2/B3 的旧准备快照覆盖。独立的最终运动参数可按其生效规则更新；确需与身体同时变化的参数先保留为共同候选，不引入装备/Buff 计算。
5. 仅重新验证受影响的关系。普通外观变化不自动清除地形接触或归零速度；运动模式、锚点或相关地形查询参数确实改变时，重新验证受影响的支撑和合法位置。身体尺寸变化不授权模块隐式把人物搬到另一个位置。
6. 身体用途几何不兼容时建立明确的采样边界，避免把两个不同身体的矩形任意并成“经过的空间”；普通逻辑动作切帧不一律当迁移。旧已提交事实仍保持，后续查询用新身体。
7. 新身体与当前占用冲突或无法合法安装时，默认拒绝该次安装并保留有效状态；待应用或强制切换仅在明确能力中支持，不能靠部分替换解决冲突。

业务形态或 Buff 到期时，业务重新提供最终配置；模块不恢复施放时缓存的 B1/M1，也不维护业务来源叠加栈。source-absent 继续作为来源事实；只有明确的内容采用规则才可解释为运行空几何，缺资源和业务免疫仍分别处理。

当前 activeBody、OpenMS forms 保留同一模拟身份，以及 riding composition 的组合锚点提供结构依据；上述生效代次与原子身体变化属于模块关系建议，不声明原实现已经具有这些通用保障。[S11][s11] [O4][o4] [O9][o9] [O14][o14]

### 28.9 派生对象、取消传播与资源释放

Map 创建能力成功提交时，明确生成实例的持有者。召唤 Actor、固定区域和陷阱由 Map 持有；SkillExecution 记录创建事实和因果关联，可以先结束。对象自身行为、未完成的攻击和尾随表现各有结束条件。

| 对象/过程 | 父执行正常结束 | 父执行取消或创造者退场 | 资源关系 |
| --- | --- | --- | --- |
| 尚未提交的阶段、仍由施法者持续控制的动作/运动 | 按流程停止生成新步骤 | 必需控制丢失则结束；释放自身占用 | 释放仅由该过程使用的绑定 |
| 已释放的飞行/延迟过程 | 可继续到自己的判定终点 | 按释放后的实际依赖处理；规则需显式说明来源是否必须在场 | 在自身判定/表现结束前继续持有必要资源 |
| Map 持有的召唤 Actor、区域、陷阱 | 不随父施放结束 | 历史来源仍可保留；需要创造者控制/跟随时必须声明失去依赖后的停止、待机或退场规则 | 由实际实例继续持有，不能因技能登记或父执行结束统一释放 |
| 已提交事实与 Pending | 继续按事实/目标作用域处理 | 不撤销过去事实，不保活整个父执行 | 仅保留结算和反应必要的逻辑关联；需要表现资源时由相应消费者持有 |
| 纯尾随表现 | 可独立收尾 | 按表现策略结束，不产生新的权威世界事实 | 最后一个消费者结束后释放自己的使用关系 |

**首版工作基线不承诺召唤物自动跨图。** 固定区域和陷阱归来源 Map；需跟随跨图的召唤类型、快照保存能力和失去创造者的具体策略，必须进入该能力的支持说明。未声明必要依赖处理的内容不进入支持集合，不能运行时继续解引用已退役创造者，也不能暗中选择跨图重建。

Map 非活动时仍按既有快照模型处理，不因召唤物存在就新增后台权威模拟。保存的只是明确可恢复对象的逻辑状态和内容引用；未支持的对象如何退场要由离图规则给出。旧 Map 的 Pending、准备中的传送、Promise 和表现句柄不通过快照重新生效。

资源关系维持三层：共享稳定定义 → 当前上下文的准备绑定 → 活跃消费者的使用关系。准备失败不提交半个对象；迟到准备要核对请求和作用域；父执行释放自己的使用关系，不释放仍被身体、飞行过程、召唤物或尾效使用的资源。必需逻辑数据与可选纯表现资源分开，不额外承诺所有可选图片都阻止世界推进。

OpenMS 的 summons/world controller 与 SkillResources 提供独立推进、逐类迁移和失效资源处理的工程参考；其 Buff/HP 继承、具体持有结构和数值不移入本模块。这里不冻结公开 ResourceManager、引用计数或租约 API。[O2][o2] [O3][o3] [O15][o15]

### 28.10 外部业务候选与模块提交

**同步 Resolver 的默认方向保持，候选计算与权威状态写入分开。** 当前 Map Combat Runtime 的候选、版本检查与提交说明模块内可以先准备再安装；它没有提供外部数据库或任意回调的自动回滚能力。[A9][a9]

| 阶段 | 模块持有的内容 | 外部业务持有的内容 | 对外可观察性 |
| --- | --- | --- | --- |
| 准备 | 本 Tick/步骤的执行、几何事实、进度和 Reaction 候选 | 对应批次的业务私有候选及结算结果 | 不发布“已经发生/已成功”通知，不写外部权威状态 |
| 关联校验 | 候选仍对应有效 Map、Actor、事件与当前修订 | 使用的业务候选与其基准仍有效 | 任一失败，相关候选均不宣称提交成功 |
| 协调安装 | 安装已校验的模块候选 | 由宿主按其承诺范围安装业务候选 | 必须明确整体成功的范围，不能将回调返回当作跨系统成功 |
| 完成通知 | 已提交事实、运行反应的处理结果 | 已提交的业务结果与关联 | 成功后再通知；监听器异常不能回滚已发生的提交 |

业务候选是业务方自己的状态，不进入 Actor 或 Registry。一次批次中的后续结算若依赖前一次结果，应读取该批业务候选的前序变化；不能一部分读已提交 HP、一部分读尚未提交的结果。几何/接触重复记录、阶段发生进度与相应模块候选一起安装，放弃候选也不残留占用或“已经触发”的记录。

**本地强一致需要宿主的明确能力。** 若产品要求两个内存状态一起生效，应由宿主协调一个不让出执行权、不重入、不在安装阶段运行可能失败用户逻辑的提交边界：会失败的计算/验证在准备阶段完成，最终安装只处理已验证状态，外部观察在双方成功后开放。这是集成层的前提，不是 lrss-msc 能对任意业务存储单方面保证的能力。未能保证安装阶段成功时，必须按显式故障/恢复关系报告，不能一边成功后把另一边失败包装为正常完成；具体调用、安装顺序和恢复协议后定。

同步 Resolver 抛错、返回非法 Reaction 或候选过期时，模块候选不提交，业务私有候选也应放弃；尚未公开的候选不能留下外部 HP 变化。候选重试必须重新验证，不得接受已放弃候选的旧结果。若既有集成在 Resolver 内已写 HP，其副作用不会因模块拒绝而消失，该集成不满足此工作基线。

异步路径不同：运行事实先提交，之后等待外部结果。事实已经发生；反应未应用、超时或被拒绝，不等于业务 HP 没有改变。外部需要将自己的业务处理关联到原事件并保证重试不重复扣算；模块只保证自身反应不会重复应用。对于业务读写顺序有要求的同目标事件，业务方也必须采用其声明的顺序或基准，模块的 Reaction 队列不能替外部修复早已乱序写入的数据。

阶段许可同样不等于业务扣费完成。若业务规则要求成本随某阶段成功提交，应将其业务候选与该阶段提交结果关联；若业务选择按尝试消耗，应明确作为独立业务提交，不是候选计算中的隐式副作用，也不会随候选放弃自动撤销。取消流程不在模块内部自动退款或重算。

本节确定候选归属、关联、成功范围和失败不得伪装成功的约束；不承诺跨进程原子性、持久化、断线重放或通用事务 API。同步与异步仍共享事实和 Reaction 含义，提交时机与保证范围分别表达。

### 28.11 本轮工作基线、通过判据与下一步

以下新增采用规则只列为工作基线，不加入第 14、25 节的“用户已确认”清单：

| 事项 | 本轮建议 | 仍按能力或后续集成确定 |
| --- | --- | --- |
| Actor 占用冲突 | 拒绝新执行，旧执行只释放自己的占用 | 哪些并行、排队、替换和中断受支持 |
| 阶段许可不足 | 停止未提交后续段，不无限等待 | 许可覆盖范围及显式有界待授权模式 |
| 普通 Portal 到达 | 写入落点后首拍尝试恢复接触 | 当前 Adventure 兼容策略与其他迁移能力 |
| 身体切换 | 准备/验证完整后一次生效，旧准备不得覆盖新输入 | 特殊动作中断、合法落位及等待策略 |
| 创建对象与跨图 | 创建提交后由 Map 持有；首版不自动迁移召唤物 | 对象失依赖、离图退场与快照支持 |
| 外部结算 | 私有候选与成功确认分开，明确宿主保证范围 | 实际调用、失败恢复与持久化需求 |

后续实现或内容接入必须能回答下列判据；本轮是模型推演结果，没有将其记为运行测试通过：

| 判据 | 预期结果 |
| --- | --- |
| A/B 已选，B 离开、C 进入 | 锁定能力不偷偷补 C；其他能力按声明重选 |
| 同一节点/阶段重入，或候选失败重试 | 不重复提交事实，不留下失败候选的次数/占用 |
| A1 退役，Slot 生成 A2，旧弹道到达 | 不命中 A2；按原目标分支结束或明确重选 |
| 命中后父执行/来源结束，目标仍有效 | 原事实和有期限的结算关联仍可处理 |
| 接触持续重叠，外部响应变慢 | 触发节奏由接触规则决定，Pending 不成为隐式保护 |
| F2 先回，F1 后回或超时 | 同目标按事实顺序处理；超时能释放顺序位置 |
| 先收到错误结果，再收到有效结果 | 错误尝试不自动废弃合法 Pending；已终结事件不重开 |
| 持续段许可失败，旧释放/许可随后到达 | 不补放未获准攻击，不释放新执行占用 |
| A→B 同图瞬移，中途有 Mob | 不产生贯穿两端的接触扫掠，B 处正常检查 |
| Portal 落点尚无支撑 | 传送可成功，后续运动尝试落地，不伪造 grounded |
| B2 加载中被 B3/M2 取代 | B2 迟到不覆盖新身体或移速，不制造空碰撞窗口 |
| 召唤物晚于施放结束、尾效晚于对象退场 | 各自保留需要的状态与资源，按实际消费者释放 |
| 模块候选被拒绝 | 未公开事实，业务私有候选不变成已提交 HP |
| 异步反应被拒绝但业务已写入 | 保留双方不同处理结果，不宣称自动回滚业务 |

**本项内容支持闭包计划已在第 29 节推进。** 两套独立领域分别核对真实内容、执行机制和缺口，列清 Capability、取值节点、占用、目标规则、阶段许可、取消依赖、资源与离图要求。普通攻击与真正 MobSkill、已存在内容与扩展工程样例分别记录，不为填表建立共同技能 schema。

尚未冻结的是各能力的具体内容和数值、支持组合、目标/接触优先级、Pending 限额与拥塞处理、召唤物离图/快照范围，以及宿主提交适配。先证明所选样例能完整表达，再据此设计 Registry、Avatar、Skill Runtime 与 Map 的接口；不以顶层 Model 数量继续扩张代替这些具体关系。

## 29. 真实内容样例、支持闭包与首批抽取范围

### 29.1 本轮结论与“闭包”的含义

本节直接核对固定 Adventure 正式 FSDB、当前消费者/采用规则、既有来源审计，以及固定 OpenMS 工程链。目的在于回答：一个具体内容要被声明为支持，哪些定义、参数、动作、几何、许可、执行与退出关系必须一起成立。

**内容闭包**是一个声明支持的能力切片所需依赖和语义均有明确解释；不等同于原始数据已导入、图片能找到、类名存在或参考项目能执行。这里的审查主题供两个领域分别使用，不构成共同技能基础定义、统一 schema、通用脚本或公开 SupportManager。调用者提供自定义内容时同样可以声明明确采用规则，无需向核心提交本项目的 WZ 指纹、原版证据等级或固定技能清单。

本轮收敛两处新增关系：

1. **MobSkillSet 内需要模板使用绑定。** 怪物技能身份与模板的身体动作/使用时序不是一一对应。
2. **Capability 依赖需要说明所依赖的事实。** 动画阶段完成、几何事实成立、外部业务许可是不同条件；来源后续步骤与目标 Reaction 分别校验。

首批抽取建议选择已有 Adventure 内容和明确运行机制；OpenMS 的瞬移、持续/蓄力、召唤、区域作为后续内容样例；真正 MobSkill 以已经找到的具体引用作为缺闭包样例继续取证。这些是范围建议，不表示新的两套 Registry 或统一 Runtime 已实现。

### 29.2 真实样例总表

| 样例 | 来源及当前范围 | 对模型的验证 | 本轮定位 |
| --- | --- | --- | --- |
| 玩家 5121003 超级变身 | 正式玩家内容关联 Morph1001，已有身体/表现路径 | Actor 身体切换；最终参数外置；身体资源独立持有 | 首批抽取候选 |
| 玩家 5121004 金手指 | 正式内容；当前产品采用八个命中节点 | Actor 占用与 Combat 多节点分离，锁定后复核 | 首批抽取候选；保留产品时序标签 |
| 玩家 5121005 索命 | 已正式导入；只有普通攻击兼容切片，特殊移动禁用 | 单节点多目标；声明支持切片而非按名称补齐能力 | 首批仅纳入明确兼容范围 |
| 怪物 2230108 / attack1 | 矩形普通攻击，已有内容和执行 | 普通攻击入口、释放节点、身体与攻击几何分开 | 首批抽取候选，不登记为 MobSkill |
| 怪物 3230200 / attack1 | 固定方向飞行普通攻击 | 释放时取值、独立飞行、来源依赖、三条进度分开 | 首批飞行样例，不扩成通用追踪弹 |
| 怪物 3000001 → 110/1、123/1 | 来源审计有引用，正式模板 skill 为 null，MobSkill 禁用 | 独立怪物定义与模板绑定；不完整内容明确拒绝 | 真实缺闭包样例 |
| OpenMS 2101002 / 3121004 / 3221001 | 分别有 teleport / continuous / charge 工程链 | Movement、阶段许可与保持/释放 | 后续内容候选，非 Adventure 已支持 |
| OpenMS 2121005 / 3111002 | 跟随召唤与固定站位 puppet | Actor 分类看实际能力，静止不是 MapObject 判据 | 召唤内容候选/分类反例 |
| OpenMS 2111003 / 4221006 | 两种区域路径，作用方式不同 | 固定 MapObject 不自动等于周期直接伤害 | 区域候选，不冒充陷阱 |
| OpenMS 1121006 Rush | 业务命中结果之后启动来源冲刺 | 结果许可依赖、来源与目标两条作用关系 | 复杂组合后置 |

玩家三份 Skill/Level 均已在固定提交读取；历史 M8.1 文档中的“5121005 尚未导入”不再代表当前内容状态。OpenMS 例子都属于其玩家技能工程路径，不因使用相同底层能力而变成怪物领域的正例。[C1][c1] [C2][c2] [C3][c3] [C7][c7] [C15][c15] [C16][c16]

### 29.3 玩家领域的三个完整映射样例

#### 29.3.1 超级变身：定义关联身体，业务负责最终配置

5121003 的 20 个等级行均引用 Morph1001；Skill 自身 actions、visualNodes 为空。身体动作与几何来自 Morph，切换表现还使用公共 Transform / TransformOnLadder 内容。不能因为技能没有自身 effect 分支就认为不存在身体能力，也不能制造不存在的技能视觉节点。[C1][c1] [C21][c21] [C5][c5] [S11][s11]

| 闭包项 | 本样例应明确的关系 |
| --- | --- |
| 定义与能力 | AvatarSkill 引用玩家定义；定义关联身体内容；主要调用 Actor，不必产生 AttackExecution 或 Map 生成对象 |
| 外部输入 | 已选 BodyForm、最终 MovementConfig 及确需的运行限制；学习、MP、属性加成、业务有效期和冷却由外部解释 |
| 取值与提交 | 本次身体内容版本稳定；准备完成后复核当前请求和 Actor/Map，按第 28.8 节一致安装 |
| 占用 | 切换及过渡有自己的阶段；身体业务存续不等于一直占用施法动作 |
| 目标 | 当前 Avatar 本身；不选敌，不生成虚构命中事实 |
| 退出与资源 | 外部给后续最终身体选择；旧准备不能覆盖新配置；当前身体继续持有动作/几何资源，切换表现独立收尾 |

当前实现仍在 morphStatsFromLevelRows / tickMorph / scaledMovementConfig 中读取等级1、维护形态期限并计算跳跃修正，这些业务需要移到外部兼容层。抽取出的核心消费最终配置，不保存加成来源，不按旧缓存自行恢复。[S11][s11]

Morph1001 源有 33 个动作、239 个逻辑帧；当前 presentation 只选择 10 个动作、93 帧。首批支持需要列明实际动作集合，不能把源目录存在等同整个动作目录可运行。invisible 根字段也不直接表示人物透明、无碰撞或业务无敌。[C5][c5] [C6][c6] [S11][s11]

#### 29.3.2 金手指：多节点采用规则与业务数值分开

5121004 正式内容含 demolition 动作、attackCount=8、mobCount=1，以及 effect / hit/0 / mob 分支。当前兼容路径以 Morph1001/demolition 为身体，Actor 管理动作占用，Combat 管理节点、目标与事实。这里的 mob 是目标表现分支，不表示创建 Mob。[C2][c2] [C22][c22] [S11][s11]

| 发生位置 | 本样例采用关系 |
| --- | --- |
| 开始 | 固定玩家领域定义/变体、采用的动作节奏与朝向；验证身体、地图、动作和资源；外部给最终业务许可 |
| 首个作用节点 | 使用当时合法来源位置形成原点，按当前资格/主受击框选择目标，并保存本次原点和目标生命 |
| 后续节点 | 复核原集合的当前生命、资格和几何；本样例不补选；节点/目标的重复记录与事实共同提交 |
| 占用与许可 | 身体占用与攻击节点各自推进；一次许可可以明确覆盖全部八节点，不要求八次扣费或外部往返 |
| 取消 | 停止未提交节点；已提交事实继续处理；失去必需身体/Map 条件时按本能力依赖结束 |
| 资源 | 身体、使用表现、目标命中表现、目标标记各有消费者；循环表现必须有明确结束依据 |

固定 policy 的节点为 540、720、900、1080、1260、1440、1620、1800ms，采用等级30、攻速6。这组时刻是产品采用；attackCount=8、动画帧数或 Hit 表现时长都不提供这八个原版时点。具体数值可作为当前兼容样例记录，不进入通用 Registry 合法性规则。062 专用表值的证据缺口沿用第 27 节。[C4][c4] [C24][c24] [S12][s12]

demolition 的第1、2、3帧缺源 lt/rb，其中第3帧还是持续1620ms的1×1图。必须保留 source-absent 与明确几何采用规则，不能按图片补框、自动赋予无敌或删除小图以改变时序。[C6][c6] [A8][a8]

现有随机结果0–200、超过阈值击退、按技能命中次数死亡属于产品业务。首批抽取要将这些放入外部兼容结算，核心只生成事实、验证 Reaction 并执行受控运动；已有 legacy 路径不等于已经外置完成。[C4][c4] [S12][s12]

#### 29.3.3 索命：有界兼容切片不冒充完整特殊移动

5121005 已有正式 Skill、30级数据及视觉内容。当前采用 Actor + Combat：270ms 单节点、最多6目标、首节点确定原点/目标、普通反馈与普通击退。源没有 attackCount 字段，不能补一个“默认1”再声称它来自源；单节点来自明确采用规则。270ms 还需按当前模拟步覆盖该节点，不能把资源时间和实际执行提交拍混为一个概念。[C3][c3] [C23][c23] [C4][c4] [C24][c24]

本样例沿用金手指的准入、占用、事实和资源分层，但不因此创建 MovementExecution、投射物或 MapObject。当前 snatchSpecial 明确 disabled；牵引、玩家冲刺、怪物瞬移和眩晕没有因普通击退存在而完成。time=1、mob repeat/pos 等源值不能独立证明一秒状态、无限持续或特殊位置处理。[C4][c4] [C24][c24]

首批可声明“索命普通攻击兼容切片”；如果请求完整特殊移动，则明确不支持。后续至少要补齐移动谁、轨迹/终点、取值时点、与命中或业务许可的依赖、目标/地形限制、占用冲突和退出规则，不能按名字或相似特效静默补成通用冲刺。[A11][a11]

### 29.4 怪物普通攻击正例：入口独立，几何与时序明确

| 闭包项 | 2230108 / attack1 | 3230200 / attack1 |
| --- | --- | --- |
| 正式内容类型 | type 0 矩形普通攻击 | type 2 飞行普通攻击 |
| 入口 | MobTemplate 普通攻击，经内置 Behavior 选择 | 同左；magic、conMP 和 ball 不使它成为 MobSkill |
| 能力 | Actor 动作占用 + Combat 释放节点/几何 | Actor 占用 + Combat 释放与后续飞行过程 |
| 源时间 | attackAfter=400ms，身体9帧共1170ms | attackAfter=850ms，effectAfter=980ms，身体16帧共2200ms |
| 当前采用 | 400ms释放，20ms步下身体退出取1180ms；恢复另有产品规则 | 850ms量化到860ms释放；缺 effect delay 明确采用100ms；缺 bulletSpeed 明确采用240px/s |
| 取值 | 起手保存方向/目标上下文，释放读取当前来源位置和玩家身体 | 起手保存方向；释放从当前来源位置构造发射点并瞄准当时目标框中心，发出后方向固定 |
| 几何/重复 | 使用声明矩形；一次执行只解决一次释放 | 逻辑点相对线段对当前主框；出生点内命中或后续一次碰撞尝试；不用 ball 图片尺寸作物理半径 |
| 生命周期 | 身体占用、释放事实、目标表现分别结束 | 身体、effect、飞行进度分别结束；本样例要求来源 alive 及目标上下文有效，致死/脱离会取消自身飞行 |
| 外部业务 | HP、伤害、防御、死亡、业务资格在外部 | 同左；MP、magic 解释及其他业务副作用也在外部 |

表中源值与显式采用值分别来自正式记录、派生和当前 runtime。它们解释两个具体切片，不成为所有 Mob 的20ms节拍、弹速、恢复时间或飞行算法。当前 runtime 确实已有普通攻击链，不能用历史报告的“尚未实现”概述替代固定源码。[C8][c8] [C9][c9] [C13][c13] [C26][c26] [C27][c27] [C28][c28] [K4][k4] [K5][k5]

当前可以明确支持固定方向、有限寿命/距离的普通飞行策略；追踪、穿透、反弹、多弹或来源退场后持续，不因第 28 节允许独立过程就自动进入该样例范围。来源依赖属于此切片的显式规则，不能在抽取时悄悄改变。

两个分类反例也应保留：3000000 / attack1 有 magic=1，仍是 type 1 圆形普通攻击；4230201 / attack1 有源拼写 desease=125、level、conMP，当前采用排除这些副作用。普通几何能力可以单独支持，但不能因此建立 MobSkill 或内部 Buff 系统。[C25][c25] [C14][c14] [C13][c13]

### 29.5 真正 MobSkill 的已知引用与模板绑定

固定仓库的 M8.5-CONTENT-AUDIT.json 记录了以下来源值：

| MobTemplate | 技能 ID / 源等级 | 模板 action 值 | 当前正式 FSDB |
| --- | --- | --- | --- |
| 3000001 | 110 / 1；123 / 1 | 两项均为1 | actions 有 skill1，info.skill 为 null，没有普通 attackN |
| 8220001 | 200 / 77；123 / 8；131 / 7 | 分别为1、2、2 | 有 attack1、skill1、skill2，info.skill 为 null |

该审计的源 WZ 记录包含 region=EMS、version=79，并明确 SkillWzOpened=false、MobSkill 在排除范围。本轮只读取已有审计和正式 FSDB，不将元数据推导成新的目标客户端行为证明。上述 effectAfter=0 只保留为源值，不据此决定释放/结算时点，也不猜这些技能 ID 的名称、伤害、状态或召唤效果。[C10][c10] [C11][c11] [C12][c12]

action 数字与 skill1/skill2 动作共存，足以提示需要模板使用关系，但当前消费者并未闭合 action 数字如何映射到动作。因此本轮的自动映射也不记为已证事实。

建议关系如下：

```mermaid
flowchart TD
  T["MobTemplate"] -->|"持有"| S["MobSkillSet"]
  T -->|"提供"| A["身体动作内容"]
  S -->|"包含"| B["MobSkillBinding"]
  B -->|"引用定义或变体"| D["MobSkillDefinition"]
  B -->|"关联本模板用法"| A
  I["Mob BehaviorState"] -->|"选择绑定"| B
  B -->|"解析并准入"| E["SkillExecution"]
  I -.->|"关联当前执行"| E
```

这里的 Binding 是 MobSkillSet 内的关联值，不要求公开类。它保存模板如何使用独立怪物定义，包括所选变体、身体动作关联、已经解释的释放/选择要求。目标、选择和占用状态由 Mob 的唯一权威状态维护；技能阶段进度由 SkillExecution 维护，Binding 和 BehaviorState 不复制一份。不同定义可共用模板动作，动作不能作为技能 ID；源等级77也不能被玩家最大等级30之类规则拒绝。

当前缺口可以明确到具体层次：

| 所需关系 | 已有证据 | 仍需补齐 |
| --- | --- | --- |
| 模板引用与绑定 | 具体 ID/等级/action 的来源审计 | 正式怪物领域引用和模板使用解释 |
| 独立定义 | MobSkill 管线路径形式已有研究 | 对应 ID/等级的实际内容及能力语义 |
| 身体与作用阶段 | 模板有动作资源线索及 effectAfter 源值 | 动作映射、占用、释放、目标/资格、必要业务许可 |
| 执行与资源 | 普通攻击机制存在，但 MobSkill 被禁用 | 必需能力组合、资源闭包、实例有效性和取消/离图规则 |

因此110/1、123/1目前是**明确拒绝样例**。Mob 的显示、运动或其他已支持普通攻击可以独立启用；如果调用者声明启用某条技能绑定，则缺闭包必须明确失败，不能悄悄删除绑定、改成 attack1、借用玩家定义或用空效果冒充支持。[K3][k3] [K6][k6]

OpenMS 的 mob-skill-status.js 处理的是玩家技能作用于 Mob 的状态，包含属性/DOT逻辑，不是独立的怪物施法 Registry。它不能填补这里的怪物技能正例，也不会改变属性外置边界。[C20][c20]

### 29.6 扩展样例：Movement、阶段技能与生成对象

以下均只取得固定 OpenMS 的工程路径，没有取得对应 Adventure 正式内容与完整资源准备。ID用于定位样例，不作为核心内置支持清单。[C15][c15] [C16][c16]

| 样例 | 已明确的能力关系 | 正式支持前必须补齐 |
| --- | --- | --- |
| 2101002 teleport | 当前 Map 内选合法目标，离散迁移后按能力绑定已选支撑；不创建 Portal | 最终范围、方向/地形取值时点、合法落点与失败规则、必要资源；不复用 Portal 的所有默认值 |
| 3121004 continuous | 保持阶段反复产生脉冲，已释放弹道有自己的寿命 | 每次阶段发生与许可覆盖、脉冲内容、占用/取消、弹道与资源；MP/弹药外置 |
| 3221001 charge | 保持与释放分别准入；有效保持时长是运行事实 | 释放窗口、一次释放内容和结束规则；时长对应伤害倍率由业务解释 |
| 2121005 follow summon | Map 生成独立 Actor；位置、动作、目标与攻击进度独立 | 自身用途几何/碰撞支持、行为参数、目标生命检查、失去创造者及离图规则 |
| 3111002 stationary puppet | 固定站位仍有独立位置、受击动作和接触参与 | 按实际 Actor 能力分类，明确支持的身体/运动模式；不搬入其 HP/仇恨业务 |
| 2111003 / 4221006 area | 固定 MapObject，但一个有周期作用，另一个由保护范围查询使用 | 空间作用事实、目标/重复规则、业务最终资格、资源与离图；不统一为周期扣HP |

三个不能靠借用类名补齐的关系：

- **静止召唤不自动是 MapObject。** stationary 可以只是 Actor 的运动模式。纯固定区域、陷阱继续属于 MapObject，不能为了覆盖名词把 puppet 当陷阱。[O3][o3]
- **召唤飞行需单独闭合生命检查。** 已读 stepSummonProjectile 只显式检查 target.alive 和寿命，没有普通 shots 的同样代次字段。不能把普通投射物的验证直接视为召唤路径也已满足；接入时要独立验证来源/目标关联，并解除逻辑进度对表现槽位剩余时间的依赖。[C18][c18] [O3][o3] [O6][o6]
- **区域作用不自动是直接伤害。** OfflineField.externalSkillImpact → SkillAttack.external 的 area 分支走目标状态作用；4221006还跳过一般周期分支。模块可以维护空间查询与明确作用事实，业务决定状态/伤害或最终限制，不把原工程的免疫与属性规则装入 MapObject。[C19][c19] [O6][o6] [O7][o7]

本轮没有取得完整的“等待触发 → 触发一次 → 退场”陷阱内容链。陷阱模型继续保留，尚不作为已具备可发布内容的正例。

### 29.7 Rush 样例：来源后续步骤与目标反应分开

OpenMS 将1121006归为 rush。实际顺序为：发起攻击、选择目标、保存飞行/作用记录、核验目标生命、执行本地伤害，再由 resolveStatus 的 total>0（或相应status路径）调用 onRushHit。对1121006，onRushHit 启动 Avatar 自身冲刺；目标位移由后续 displaceImpact / displaceMobSkill 另外处理。[C15][c15] [O2][o2] [O6][o6] [C17][c17] [O8][o8]

这说明该工程例子的 Movement 不是几何相交后无条件启动。lrss-msc 不读取 total、HP 或伤害公式，模型应表达外部业务结果给出的最终许可。

| 关联 | Runtime 应判断什么 |
| --- | --- |
| 前置阶段完成 | 本次执行的明确逻辑阶段已完成；不能用实际绘制/声音完成替代 |
| 运行事实条件 | 前置事实已提交，或已在同一有效私有候选中验证并与后续步骤共同提交；满足该能力声明的运行关系 |
| 业务结果条件 | 轮到该事件，关联及作用域校验通过并进入本次结果提交，且许可覆盖来源后续步骤；仅收到或暂存载荷不满足此条件 |
| 来源后续步骤 | 来源 Actor、Map、执行、占用与阶段窗口仍有效，只能启动预先声明的受支持能力 |
| 目标 Reaction | 原目标生命及当前状态仍允许对应反应，独立处理其退出或拒绝 |

一个具体反例：目标可能被本次伤害击杀，但 Avatar 的 rush 仍启动；目标位移则因 dead 被拒绝。因此本次合法结果导致目标退役，不能无条件取消来源后续步骤。反过来，尚在等待处理的结果已关联失效目标、来自未知事件或来源窗口已经过去，也不能用“来源独立”绕过校验。[O6][o6] [O2][o2] [O8][o8]

同步路径可在同一私有候选中依次验证前置事实、业务候选和后续步骤，最后共同提交；放弃候选不能留下公开的冲刺或其他副作用。异步路径中，F2 的合法载荷即使先到，也只处于待序状态；若 F1 后来使目标退役，F2 仍失效。仅当正在处理的本次有效结果自身导致目标退役时，已声明来源步骤才可在自身作用域仍有效的条件下随同次提交处理。

能力必须说明各条件分支：例如目标在本次结果中退役而不再位移，可以是正常的不执行分支；非法参数或不受支持的 Reaction 仍属于结果/候选失败，不能以“各分支独立”为由悄悄部分提交。来源窗口过期也需明确该来源分支的终结，不隐式改写其他合法事实；这些策略在纳入具体能力时给定。

该例的取值也不同：Avatar 冲刺使用回调时的 sim.facing 和 system.info(id).lt.x；目标位移使用 shot 中的朝向/内容，以及当时双方位置。参考代码并未替 lrss-msc 定义完整异步窗口或 Map 代次保护。接入前必须决定哪些输入在执行中稳定、哪些实时读取，不能按同 ID 临时解析最新定义。[O2][o2] [O6][o6]

若采用异步业务结果，需要有来源等待窗口、占用和取消规则；超过窗口时不倒带 Avatar、不默认补发冲刺，也不作用于下一次同名技能。来源后续步骤和目标 Reaction 共用必要的因果/结果关联，各自拥有实际运行责任；不是允许业务传任意回调。这种组合先保留关系，暂不进入首个抽取切片。

### 29.8 支持判定、源字段与失败边界

一个样例声明“支持”前，应按本领域依次完成下列检查主题。两个领域各有自己的定义与验证，不因此要求相同字段结构或继承共同基类。

| 层次 | 必须回答的问题 | 缺失时的边界 |
| --- | --- | --- |
| 来源/自定义采用 | 内容事实是什么，哪些语义和数值是产品明确选择？ | 来源未明不猜字段；自定义内容可用明确规范，无需仿造原版来源 |
| 领域解释 | 玩家定义或怪物定义/模板绑定究竟表示哪些能力？ | 不能跨领域查同 ID，不因同资源/动作就视为同定义 |
| 静态依赖 | 需要的身体动作、用途几何、时序、目标/重复规则、资源与退出条件是否完整？ | 缺必需依赖不能登记为可执行支持；不把可选表现变成隐式物理兜底 |
| 能力支持 | 各步骤及其依赖方式是否在模块支持范围内？ | 能识别不等于能执行；完整能力请求不静默降级成兼容切片 |
| 本次准备 | 资源绑定及其请求/Map/Actor作用域是否仍有效？ | 迟到准备不覆盖新状态，不半安装身体或对象 |
| 执行准入 | 当前运行条件、占用、最终许可及节点有效性是否满足？ | 单次拒绝不篡改稳定定义，不伪造 Miss，不提交半个阶段 |

源字段分流必须依据已知消费者和明确采用，不能按名称统一解释：

| 源内容例子 | 本模块边界 |
| --- | --- |
| damage、MP/conMP、HP、防御、经验、业务冷却、Buff持续期 | 由外部业务读取并计算；核心不重建来源属性系统 |
| speed/jump 的加成或等级数值 | 外部计算最终 MovementConfig；核心使用最终值推进状态 |
| 已解释的 lt/rb、mobCount、身体动作与节点时间 | 可以形成该能力的几何/选择/动作内容或最终输入；不要求核心读取原始等级表 |
| attackCount、time、invisible、repeat、pos、effectAfter | 保留源语义与采用范围；单独存在不证明节点时点、免疫、状态时长、位移或释放 |
| 玩家视觉分支 mob、怪物 magic、skill1 动作 | 分别不等于生成 Mob、真正 MobSkill、完整技能定义 |

来源目录可以保留未支持资料；可执行内容集合必须明确哪些切片已经闭合。调用方可以显式只启用模板的普通行为，但不能在其要求某项技能时静默删去未支持绑定。资源“存在”也不等于已经准备好或解释正确：本轮只核对所选引用在固定仓库树中的存在性，没有把它升级为图像解码、整个游戏资源闭包或运行验收。

### 29.9 首批抽取顺序与范围

| 顺序 | 建议内容 | 完成这一项应意味着什么 |
| --- | --- | --- |
| 第一组：沿用现有内容机制 | 5121003身体切换、5121004多节点、5121005普通攻击兼容切片；Mob矩形/圆形/固定方向飞行普通攻击及已有接触 | 分别解释内容，剥离产品属性/伤害/固定清单，保持第28节身份、提交和生命周期不变量；不宣称恢复完整079技能 |
| 第二组：独立 Movement | 2101002型瞬移作为明确后续样例 | 补齐目标版本内容或显式产品采用，验证地形、当前Avatar、迁移连续性与资源；不用伤害回调驱动第一例 |
| 第三组：阶段与生成 | 有限持续段、一个召唤Actor、一个固定区域，分别闭合 | 每项都有许可范围、独立身份/目标规则、取消、资源与离图说明；不把区域或静止召唤改称陷阱 |
| 怪物技能独立推进 | 从3000001的110/1、123/1等真实引用取得第一条正例 | 补正式定义、模板绑定、作用阶段、必需资源和运行验证；ordinaryAttacks不能替代完成 |
| 复杂结果依赖后置 | 1121006型Rush、完整索命特殊移动、其他组合 | 明确外部结果许可、来源阶段窗口、目标反应及异步退出后再进入支持集合 |

第一组是可开始抽取的内容候选，不是已发布功能。当前 legacy 代码尚未成为独立 PlayerSkillRegistry / MobSkillRegistry、统一 Skill Runtime 或完整外置 Resolver。第24节的双领域目标保持；首个切片可以暂时只有怪物普通攻击，但能力说明必须准确，不能标成“玩家与怪物技能均已支持”。

各能力的量化规则、目标排序和兼容数值在对应内容采用中保留；它们不成为所有调用方的固定常数。首批身体缺框帧的合法采用、宿主业务提交、Pending限额和资源准备等仍须在实现前完成具体支持说明，不能仅凭样例有源文件就跳过。

### 29.10 本轮产出与后续落点

本轮已取得三类结果：

- 玩家三例、怪物普通攻击两例的定义—动作—执行映射；明确当前机制和需外置产品业务。
- 真正 MobSkill 的具体引用缺口及模板绑定关系；普通攻击、技能引用、目标状态副作用各自分类。
- Movement、阶段技能、召唤、区域的真实扩展样例，以及 Rush 所要求的结果许可依赖。

下一步可围绕第一组样例整理各 Model 必须提供/观察的能力和状态变化：PlayerSkillRegistry 解释独立定义；Avatar 持有登记、最终配置与占用；Skill Runtime 协调声明步骤与有效期；Combat 产生事实；Movement/Actor 应用受控变化；Map 持有空间和对象；宿主完成业务结算。MobSkillRegistry 和模板绑定单独验证，不用普通攻击把缺口隐藏。

需要进一步决策的事项已具体到能力：首批缺框帧采用、业务结果驱动步骤的异步窗口、Pending拥塞、召唤/区域的离图规则，以及第一条 MobSkill 内容取得。其余已有关系可作为后续接口设计依据；本轮仍不冻结方法、字段schema、注册参数或回调协议。
