# lrss-msc Model 与关系设计草案

状态：DRAFT v0.5；保留已确认的 Avatar / Map 所有权、共同基础接口和业务属性边界；补充基于现有代码的 Portal 模型建议。战斗系统继续暂缓设计。

日期：2026-12-08（Asia/Shanghai）。

本轮先确定有哪些 Model、它们各自表达什么、归谁持有，以及彼此的关系。暂不设计方法签名、Builder 参数、事件订阅形式、错误码或发布协议。上一版接口草案保留在 Git 历史中，不作为本轮已经确定的前提。

本轮围绕以下目标展开：最外层 Handler 接收上下左右和 action 输入；Handler 管理当前 Map 和 Avatar；Map 上有 MobSlot，结合 MobTemplate 生成具有独立状态的 Mob；Avatar 管理装备外观、移动/跳跃等运行配置和已注册的 Skill。业务方自行定义属性、读取数据并计算装备或技能的影响，只将本模块需要的最终配置交给模块。

## 1. 总体模型

建议保留用户提出的主线：**Handler 管理一次运行，Map 管理地图内的对象，Avatar 表示玩家，MobSlot 与 MobTemplate 共同确定一只 Mob 的出生。**

需要同时区分三类概念：

| 类别 | 回答的问题 | 例子 |
| --- | --- | --- |
| 定义 | 模块需要哪些地图、身体、动作和表现定义？ | MapDefinition、MobTemplate、EquipmentAppearanceDefinition、SkillDefinition |
| 运行实例 | 这次运行中的哪一个对象？ | Handler、Map、Avatar、Mob、Portal |
| 配置、状态与关系值 | 模块收到什么运行配置，对象现在是什么情况？ | MovementConfig、MobState、MovementState、EquipmentSet、AvatarSkill、InputIntent |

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
- 本次运行引用的地图、怪物、装备外观、技能执行等定义。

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
- Mob 实例及其状态。
- 对 Handler 当前 Avatar 的访问关系；Map 不拥有 Avatar，也不保存重复的角色状态。
- Portal 的运行视图与地图内临时表现；战斗对象的具体归属留待战斗专题确定。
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

Actor 不承载 HP、等级、攻防、经验、背包等业务属性，也不强迫 Avatar 拥有 Mob AI 或 Mob 拥有玩家输入/技能登记。MobTemplate 仍然是 Mob 的类型定义；Avatar 的初始化定义可选用 AvatarDefinition。

Map 面向 Actor 的共同基础能力处理空间模拟，但需要访问 Avatar 特有能力时，仍通过 Avatar 自己的边界完成；不能因为二者共享 Actor，就把 Avatar 的所有权转交给 Map。

这一抽象应以真正重复且由地图运行模块共同消费的能力为限。若某项能力只是字段名称相似、生命周期或语义不同，则不应为了统一而强行放入 Actor。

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
- 默认行为参数，例如巡逻；战斗相关行为和攻击定义的公共模型后置。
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

现有 Mob 运行状态可以按以下信息组理解。身份、运动和基本动作是本轮模型基础；涉及攻击、受击、死亡的分组仅记录现有实现，其公共模型和协议继续后置：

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

旧攻击、目标引用或延迟效果不能因为 Slot 相同，就自动作用到新生的 Mob。

缓存恢复原来的 Mob 状态与在 Slot 中生成新 Mob 也必须分开。当前恢复会保留业务实例身份，而重新建立表现绑定。[S5][s5] [S7][s7]

## 5. Avatar：Handler 持有的玩家实例

Avatar 是实现 Actor 共同基础接口的玩家角色实例，由 Handler 持有。当前 Map 可以访问 Handler 持有的 Avatar，并通过 Avatar 提供的受控能力推动其地图内状态；Map 不拥有 Avatar，也不创建第二份玩家对象。

Avatar 主要包含：

- 模块内角色身份和初始配置。
- 当前装备外观组合。
- 业务方给定的 MovementConfig。
- 注册的技能及其执行所需的角色级运行状态。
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
  S -->|"引用定义"| T["SkillDefinition"]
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

角色身份持续不意味着所有状态都保留。身体形态、冷却、施放中的技能、投射物和保护状态如何跨图处理，需要分别制定规则。当前跨图路径会重新建立 presentation；完整的独立 Avatar 聚合仍是本次设计目标。[S8][s8]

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

MovementConfig 不记录装备、技能、buff、等级等来源，也不提供叠加、撤销加成或计算优先级的规则。来源变化时，业务方重新给出所需配置；模块不会再叠加一次。修改参数对当前动作何时生效属于后续执行语义，不在这一轮设计具体接口。

MobTemplate 同样可以带本模块使用的默认运动配置；Mob 的实际运动状态仍独立保存。这不要求 Avatar 与 Mob 继承同一个通用属性对象。

当前变身代码保存 morphSpeedBonus，但保持基础行走速度，同时应用变身的跳跃修正。这是当前产品把技能效果与运动配置组合起来的行为；按照已确认边界，抽取时这类业务加成计算应由外部完成，模块接收计算后的运动配置。[S11][s11]

### 6.3 外观与身体形态

建议区分：

- Avatar 的模块内身份与当前装备外观组合。
- AvatarAppearance：基础外观与装备部件组合得到的外观描述。
- BodyForm：当前采用的身体形态，例如普通身体或变身身体。

BodyForm 可以直接决定动作资源、身体几何和碰撞配置，它仍属于同一个 Avatar。变身隐藏装备外观不等于业务上卸下了装备。

BodyForm 不自动派生移动或跳跃加成。业务方若希望某个形态移动更快或跳得更高，需要独立提供相应 MovementConfig。

当前身体以 BodyForm 为准；RuntimeStatus 仅记录模块实际推进的形态切换、计时或动作限制等执行状态，不能再保存一份独立矛盾的身体选择。变身来自哪个业务技能、装备或状态，以及相关数值如何计算，由业务方处理。

当前 activeBody 已经区分 avatar/morph，动作选择和接触几何也使用这一上下文，这是形态模型的基础。[S11][s11]

## 7. Skill 模型（外部注册，执行模型见第 19–24 节）

SkillDefinition 由外部调用方注册到模块可访问的定义集合。模块不负责技能学习、解锁、职业归属、等级成长、MP 消耗或属性加成；这些由外部业务决定。

AvatarSkill 表达当前 Avatar 被外部业务登记为可使用的技能引用/配置。它不是业务上的“已学习技能”权威记录。MobTemplate 可以引用其可自动使用的技能定义，Mob 的行为状态决定何时选择和触发。

ActionBinding 与技能登记是不同关系：输入 action 可以选择某个 AvatarSkill，也可以触发非技能行为。玩家技能由 Avatar/Handler 的受控触发能力发起；Mob 技能由 Map 内 Mob Behavior Runtime 自动选择和触发。

| Model | 语义 | 所有权/来源 |
| --- | --- | --- |
| SkillDefinition | 可复用的技能执行与表现定义，不包含 HP/伤害业务公式 | 外部注册，模块验证并索引 |
| AvatarSkill | 当前 Avatar 可由玩家触发的技能引用/配置 | Avatar 持有，业务方决定登记内容 |
| MobSkillSet | MobTemplate 可自动选择的技能引用集合 | MobTemplate 引用外部注册定义 |
| SkillExecution | 一次技能执行过程，可能包含一个或多个攻击阶段 | 模块运行时创建 |
| AttackExecution | SkillExecution 中的一次具体攻击执行；也可由 Mob 普通攻击等非 Skill 来源创建 | Map Combat Runtime 管理 |

技能执行和战斗模型的进一步定义见第 19–24 节。业务属性、HP、伤害、死亡和成长规则仍由外部业务负责。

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

RuntimeStatus 只表示本模块确实需要执行的短时状态，例如受击恢复、动作锁定、形态切换进度，以及后续明确保留的保护或执行计时。它关联 Avatar 或 Mob，不持有业务 buff 列表、属性来源、叠加规则或加成撤销逻辑。该名称是对已有运行状态的归类，不要求立即建立统一状态管理框架。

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

建议首轮保留当前到达行为：

1. 由目标锚点计算候选脚点；当前兼容规则为 x 不变、y 减 10，最终位置仍经过目标环境和支撑查询处理。
2. 速度归零，保留到达前朝向；若将来需要入口指定朝向，再明确覆盖规则。
3. 解除源地图的地面/绳梯接触，按目标地图的陆地或水域状态重新建立运动关系。
4. 不强制所有落点 grounded。当前代码会避免把角色吸附到明显更高的平台；需要时从到达点自然下落。
5. 相机跟随新的位置，并受目标 Map 边界约束。

10 像素偏移是现有内容兼容规则，不必固化成所有外部地图格式的通用要求。Arrival 的几何合法性、支持查询和运动初始化由模块处理；外部业务不应为落点伪造地面接触或运动状态。[P5][p5] [P6][p6]

**首次进入与指定传送目标应分开。** 可以建议 MapDefinition 具有一个明确的默认 EntryPoint，供首次进入或调用方明确选择缺省入口时使用；这是新增设计。对于已经指定但缺失/歧义的落点，维持拒绝，不退回 sp、第一条记录或地图默认出生点。[P4][p4] [P11][p11]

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

“同图传送”不能实现为无条件重新进入地图，否则会意外重置怪物或地图状态。[P6][p6] [S5][s5] [S8][s8]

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
- 身体形态与短时执行状态的跨图规则；涉及战斗的部分继续后置。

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
| Projectile | 战斗专题待定 | 当前代码已有投射物状态，本轮不确定其公共模型和所有权 |
| RuntimeStatus | 被作用的 Avatar/Mob | 记录动作限制、受击恢复等直接执行状态，不计算属性加成 |
| VisualEffect | 当前场景，关联实体或世界位置 | 画面表现，不持有伤害真相 |
| CameraState | Handler 当前场景的表现上下文 | 跟随 Avatar，受 Map 边界约束 |
| MapSnapshot | Handler 的缓存 | 保存非活动地图状态，不自行推进时间 |
| DefinitionCatalog | 共享运行/表现定义集合 | 索引地图、模板、装备外观、技能执行定义，方便引用与复用 |
| GameEvent | 临时结果值 | 表达已发生的地图、运动和交互事实；HitResult 的具体模型留待战斗专题 |

普通攻击投射物和行为状态已存在于当前运行模型中，但完整的上述统一命名与对象组织属于本次设计方向。[S7][s7]

## 11. 所有权、基数与跨图关系

| 关系 | 建议基数与含义 |
| --- | --- |
| Handler — Avatar | 1 个玩家实例 |
| Handler — 当前 Map | 0..1 个活动实例 |
| Handler — MapSnapshot | 0..N 份缓存状态 |
| Handler — TransferState | 建议最多 1 个进行中的传送过程 |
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
| AvatarSkill — SkillDefinition | 每项引用 1 个定义 |
| Avatar — SkillExecution | 0..N 个执行实例；具体并发/取消策略见第 19–25 节 |
| SkillExecution — AttackExecution | 0..N 个攻击阶段；非攻击技能可以没有 AttackExecution |

“MobSlot 最多一只在场 Mob”是建议的占用关系，不等于删除所有退场记录。当前固定人口模型仍保留每个 placement 的 Mob 记录；未来重生需定义历史记录与当前占用的关系。

### 跨图时建议分别处理

| 内容 | 建议归属/处理方向 |
| --- | --- |
| Avatar 身份、装备外观、当前运动配置、技能注册 | 归 Handler 持有的 Avatar，建议跨图持续；业务方可独立更新配置 |
| Avatar 位置与碰撞接触 | 按目标 EntryPoint 和目标 Map 环境重新建立；不恢复为该地图缓存中的旧玩家坐标 |
| Map 的 Mob 人口和已有运行状态 | 按地图缓存策略保留或重建；同图传送不重新生成 Mob |
| 当前 SkillExecution、战斗目标、投射物 | 执行取消/恢复与跨图清理策略见第 19–25 节；不随 MapSnapshot 盲目恢复 |
| 身体形态、保护等运行状态、冷却 | 逐项决定保留还是清理；业务属性和状态来源不由模块缓存 |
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
| skillPlan、playerAttackContentPlan | SkillDefinition 的执行基础 | 当前具体技能集合与产品规则仍固定；抽取执行内容，不吸收业务属性公式 |
| reuseDeadlineBySkill | AvatarSkill 的角色级运行状态 | 可以归并为技能注册与运行状态 |
| presentation.activeCast 与 attackOwner.state.cast | SkillCast 的不同部分 | 前者偏身体动作阶段，后者持有业务节点/目标摘要；拟议模型需要整理两者关系，不能只改一个名字 |
| activeBody | BodyForm | 已有普通身体与变身身体区分 |
| effects、攻击反馈、投射物状态 | VisualEffect / Projectile 的基础 | 生命周期需要在模型层分别说明 |
| SKILL_BY_BUTTON、held buttons | ActionBinding / InputIntent | 产品输入配置应与技能定义分开 |

对应依据见地图计划、运行状态、地图会话、角色模型、技能表现及攻击业务状态源码。[S3][s3] [S5][s5] [S7][s7] [S9][s9] [S11][s11] [S12][s12]

## 14. 当前模型决策状态

### 用户已确认

1. **Avatar 的所有权**：Handler 持有 Avatar；当前 Map 可访问它，并通过 Avatar 提供的能力控制状态。Avatar 是角色状态的唯一权威。
2. **共同基础接口**：Avatar 和 Mob 具有共同基础接口；Actor 是建议名称，具体能力仍需收敛。
3. **属性边界**：业务方负责属性定义、计算和变化来源。模块只接收直接影响自身运行的配置，维护运行状态。
4. **战斗业务结算边界已明确，执行模型见第 19–24 节**：技能/Mob 内容外部注册；玩家技能主动触发，Mob 技能由行为运行时自动触发；模块产生执行和命中事实，外部负责伤害/HP/死亡等业务结算，模块落实经验证的反应。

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
- Map、Actor、Runtime Effect 的生命周期和快照规则。
- MobSlot 是否支持临时创建、动态换模板、重生，以及离图后的生成计时策略。
- Portal 类型与触发能力的归一化、默认 EntryPoint、运行时启停/重定向、传送失败分类，以及自动门离图后的重触发记忆是否需要快照化。

首轮不需要同时加入完整背包、交易、任务、掉落、多人、通用存档或统一 Entity/Component 框架。需要扩展时，基于已明确的定义、实例和状态关系再增加模型。

## 15. 分析基线与源码依据

本轮编辑起点为分支 `design/lrss-msc` 的文档提交 `034da6c4c4a7c177bc21cb9225cd2baff697533e`；运行代码分析固定基于 Adventure `9841bfea1598db0d93dbadaf43e3fff6c1981246`。PokeMan 参照固定为 `ee7c60ef1fd715e73b2125e425091b9374a195b4`。本文只调整设计文档，没有实现上述新增模型或运行行为。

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
- Avatar、Mob 是 Actor。
- Projectile 是否属于 Actor 暂缓到战斗专题；不能仅因它有位置和速度就自动纳入。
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
| Trigger Region | MapDefinition / Map | 表达区域触发条件，可关联 Portal、NPC 或其他交互 |

Portal/EntryPoint 的具体关系与传送过程见第 9 节。本节强调：**Map Interaction 不等同于 Actor Registry**。Portal、MobSlot、EntryPoint 不因为有坐标就成为 Actor。

NPC 也不应预先强制归入 Mob。只有当 NPC 需要与 Avatar/Mob 共享角色式运动、身体碰撞和动作能力时，才适合实现 Actor 共同接口；静态 NPC 可以先作为地图交互对象。

### 17.4 Runtime Context：地图运行上下文

| 模型 | 归属 | 说明 |
| --- | --- | --- |
| Map Runtime Clock | Map | 当前地图模拟时间；离图暂停/恢复策略需要明确 |
| MapSnapshot | Handler 管理的缓存值 | 保存非活动 Map 的可恢复运行事实，不是后台运行的 Map |
| Map Instance Generation | Map Runtime | 区分同一 MapDefinition 的不同运行实例 |
| Runtime Effect | 当前 Map/场景 | 非战斗的短期地图表现可归此处；战斗效果暂缓 |
| CameraState | 场景表现上下文 | 由 Handler/Presentation 侧持有；Map 提供边界和空间约束 |
| World Depth / Render Projection | Presentation Support | 从静态对象和 Actor 的空间状态推导排序/RenderNode，不作为领域实体 |

MapSnapshot 应保存 Map 自己拥有的事实，例如 Mob、Slot 占用、地图内机关状态和模拟时间；不应保存一份 Avatar 的权威副本。恢复地图时，Handler 将当前 Avatar 重新关联到恢复后的 Map，并按当前入口/位置规则处理。

### 17.5 Map 内部总体关系

```mermaid
flowchart TD
  H["Handler"] -->|"owns"| A["Avatar"]
  H -->|"current instance"| M["Map"]
  MD["MapDefinition"] --> M

  M --> SW["Static World"]
  M --> DW["Dynamic World"]
  M --> MI["Map Interaction"]
  M --> RC["Runtime Context"]

  SW --> ENV["MapEnvironment"]
  SW --> GEO["Terrain / Foothold / Rope"]
  SW --> STATIC["Static Scene Objects"]

  DW --> REG["Actor Registry"]
  REG -.-> A
  REG --> MR["Mob Registry"]
  MR --> MOB["Mob"]
  DW --> SLOT["MobSlot"]
  SLOT --> RULE["SpawnRule"]
  RULE --> TEMPLATE["MobTemplate"]

  MI --> PORTAL["Portal"]
  MI --> ENTRY["EntryPoint"]
  MI --> NPC["NPC / Reactor / MapObject"]

  RC --> SNAP["MapSnapshot"]
  RC --> CLOCK["Map Runtime Clock"]
  M -.->|"access & controlled update"| A
```

图中 Actor Registry 是 Map 对当前地图实体的组织/查询视图，不改变 Handler 对 Avatar 的所有权。MapSnapshot 也不拥有仍在运行的 Map 对象。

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
6. 战斗相关对象（Projectile、SkillCast、HitResult、DamageNumber 等）的最终归属和统一模型继续后置；本节不以当前 M8.5 实现强行确定通用战斗体系。

---

## 18. 当前模型决策状态补充

### 本轮建议收敛

- **Actor**：Avatar 与 Mob 共享 Identity、WorldPose、Motion Observation、Body/Shape、Collision Capability、Action Observation 等基础语义；不要求统一内部状态结构，也不要求建立继承型父类。
- **Map**：按 Static World、Dynamic World、Map Interaction、Runtime Context 四个职责区组织；这些是内部分区，不是强制的 Manager 划分。
- **Avatar 所有权**：继续由 Handler 持有；Map 只访问并通过 Avatar 的受控能力推进状态。
- **Mob 所有权**：Map 管理 Mob 实例、Slot 占用和 Mob Registry。
- **Presentation 边界**：FieldPlan/RenderNode/WorldDepthPlan 是内容计划或表现投影，不等同于 Map 或 Actor 领域模型。
- **战斗系统**：执行、命中与事件协作进入本轮设计；HP、伤害、死亡等业务规则仍由外部负责。Projectile 的通用身份、生命周期与跨图策略需结合第 19–24 节进一步细化。

### 后续待讨论

- Actor 共同基础能力的最小集合，以及 Avatar/Mob 各自的运动状态是否需要适配层。
- Map 的静态场景对象是否需要统一 MapObject 身份。
- NPC 在什么条件下成为 Actor，Reactor/机关是否采用独立模型。
- MobSlot 的动态创建、占用释放、重生和快照规则。
- Map Runtime Clock 在离图、暂停、恢复时的推进语义。
- Runtime Effect 的非战斗范围与生命周期。
- CameraState 的最终所有权和多视口扩展需求。


## 19. 战斗系统定位与外部注册模型

本节基于 Adventure Island M8.1–M8.5 现有实现，并结合已经确定的 Actor、Map 和属性边界，提出 lrss-msc 战斗执行模型。它是领域模型建议，不是已实现 API。

### 19.1 战斗系统的职责边界

lrss-msc 是实时地图运行模块，负责战斗执行，不负责完整 RPG 战斗业务规则。

| 职责 | 权威方 | 内容 |
| --- | --- | --- |
| 内容定义 | 外部提供，模块验证和执行 | SkillDefinition、MobTemplate、Mob Behavior Definition、动作/攻击几何/表现资源引用 |
| 玩家技能触发 | 外部业务发起，模块校验运行准入 | 外部决定玩家是否拥有/允许使用技能；模块判断当前动作、场景和资源是否允许开始 |
| Mob 技能触发 | 模块自动运行 | Mob Behavior Runtime 根据目标、距离、状态、冷却和注册技能选择并触发 |
| 实时执行 | lrss-msc | 时间轴、动作、攻击阶段、Hitbox、投射物运动（若纳入）、碰撞与命中检测 |
| 命中事实 | lrss-msc | 哪次执行在何时与哪个 Actor 的哪一几何区域发生交叠 |
| 业务结算 | 外部业务 | HP、伤害、暴击、抗性、护盾、死亡、经验、掉落、任务等 |
| 结算后的运行反应 | 外部选择，模块验证并执行 | 受击动作、运动冲量、保护/硬直、死亡表现、反馈表现等模块支持的反应 |
| 纯 UI/叙事反馈 | 外部业务决定，产品表现层呈现 | Miss 文案、伤害数字格式、音效、业务提示等 |

核心原则：**模块报告可验证的运行事实，外部业务决定游戏规则结果；外部不能直接改写 Actor/Mob 内部状态，而是提交与事实事件关联的受控 Resolution。**

外部注册表示调用方提供并注册可执行定义，不意味着模块必须执行任意外部 JavaScript。首版优先使用经过 schema 验证的数据定义和有限的行为配置；不可信脚本、任意插件代码和远程执行策略不属于本模型。

### 19.2 Definition Catalog

建议由 Handler/模块运行配置建立一个不可变或版本化的 Definition Catalog，至少包含：

- SkillDefinition：技能的执行时间轴、动作引用、攻击阶段、几何和表现引用。
- MobTemplate：怪物身体/动作、运动定义、碰撞定义、Behavior Definition 和 MobSkillSet。
- MobSkillSet：MobTemplate 可以自动选择的 SkillDefinition 引用及选择元数据。
- AttackDefinition：一次攻击阶段的执行定义。可由 SkillDefinition 引用，也可用于 Mob 普通攻击等非 Skill 攻击。
- 共享的 Animation、Effect、Geometry 内容引用。

注册时应验证：
1. ID 在对应 Registry 内唯一；Skill ID 和 Mob Template ID 属于不同命名空间。
2. 所有跨定义引用都能解析，禁止悬空 Skill ID、资源引用和动作引用。
3. 时间轴、帧序、几何、目标类别、并发策略和资源版本符合模块支持的 schema/ABI。
4. Definition Catalog 在一个 Handler 运行期间具有稳定的版本/内容身份；运行中的定义更新应通过显式版本切换，不原地修改正在执行的实例。
5. 通用验证只检查格式、边界和引用闭包；Adventure 的来源指纹、固定技能数量、68 个怪物模板、35 个攻击等产品审计断言留在产品构建/验收工具，不进入通用模块 validator。

外部注册内容可以来自不同数据库或内容包。Definition Catalog 只负责建立运行期可解析的身份与引用，不接管外部数据库、CMS/WZ 解析或产品内容所有权。

### 19.3 SkillDefinition 与 MobTemplate 的关系

建议模型关系：

    DefinitionCatalog
      ├── SkillRegistry
      │     ├── SkillDefinition A
      │     ├── SkillDefinition B
      │     └── SkillDefinition C
      └── MobTemplateRegistry
            ├── MobTemplate X
            │     ├── Body / Movement / Collision
            │     ├── BehaviorDefinition
            │     └── MobSkillSet -> SkillDefinition A, B
            └── MobTemplate Y
                  └── MobSkillSet -> SkillDefinition C

Avatar 不需要复制 SkillDefinition，只持有外部业务为它登记的 AvatarSkill 引用/配置。MobTemplate 同样引用技能定义，不复制定义内容。一个 SkillDefinition 可以被多个 Avatar 或 MobTemplate 复用。

MobTemplate 不应携带某只 Mob 的 HP、当前冷却、目标、施放进度等运行状态；这些分别属于外部业务和 Mob 实例状态。

### 19.4 AvatarSkill 与 MobSkillSet 的区别

| 维度 | AvatarSkill | MobSkillSet |
| --- | --- | --- |
| 所属 | Avatar | MobTemplate / Mob Behavior |
| 内容来源 | 外部业务登记 | 外部注册的 MobTemplate 引用 |
| 触发方 | 玩家输入经产品映射后主动触发 | Mob Behavior Runtime 自动选择 |
| 业务资格 | 外部业务决定是否登记/允许 | 外部内容决定技能是否属于该模板；运行条件由行为配置表达 |
| 运行准入 | 模块检查 Actor 当前能否执行 | 模块检查 Mob 状态、目标、距离、冷却和执行占用 |
| 成长/属性 | 外部业务 | 外部业务 |

AvatarSkill 不应被解释为模块的职业/学习/解锁系统。若技能需要等级、MP 或装备条件，产品先处理这些条件，再决定是否向模块提交触发请求。模块仍执行自己的 busy、body、scene、资源和动作合法性校验。

Mob 的技能集合也不意味着每只 Mob 同时施放全部技能。选择由 Mob Behavior Runtime 根据模板配置和当前运行状态决定。

---

## 20. 玩家技能与 Mob 自动技能的触发模型

### 20.1 玩家技能：外部主动触发

玩家触发路径建议为：

    Player Input
      -> Product ActionBinding
      -> External Business Qualification
      -> AvatarSkill reference
      -> Module Admission
      -> SkillExecution

外部业务负责输入如何映射、角色是否已学习/装备/解锁技能，以及 MP、等级、职业、装备、任务和外部业务冷却等资格。

模块负责 SkillDefinition 是否已注册且兼容、Avatar 是否仍有效、当前 BodyForm/MovementMode/动作占用/场景准备/转场状态是否允许执行，以及执行冲突、执行时钟、动作和攻击阶段。

现有 Adventure 的 SKILL_BY_BUTTON、admitSkill、applyAdmission 将按钮、固定技能 ID、变身形态、地面条件、冷却和表现定义放在同一产品实现中。抽取时应把按钮映射与业务资格移出模块；将运行时合法性保留在模块。现有 Morph 既是技能又改变 BodyForm，说明不应假设所有 SkillDefinition 都会创建 AttackExecution；可以存在只改变角色身体/表现状态的技能类型。[S11][s11]

### 20.2 Mob 技能：行为运行时自动触发

建议 MobTemplate 引用 BehaviorDefinition 和 MobSkillSet。Map 中每只 Mob 持有独立 BehaviorState，例如：
- 当前目标与目标有效上下文。
- Aggro / disengage 状态。
- 当前行为阶段（patrol、pursuit、windup、recovery 等）。
- 技能选择游标或策略状态。
- 每项技能的模块执行冷却/占用状态。
- 被阻挡时长、重试或放弃状态。

Mob 技能自动触发路径：

    Mob Behavior Tick
      -> Validate Target
      -> Evaluate Behavior Conditions
      -> Select Registered Mob Skill
      -> Check Module Admission
      -> Create SkillExecution
      -> Advance Execution

外部提供技能列表和数据驱动的行为参数；模块负责执行通用的巡逻、追击、距离判断、技能选择和冷却机制。首版不建议注入任意外部 AI 脚本或远程 AI 回调，因为它会把不确定耗时和业务代码带入 20ms 实时模拟。若以后需要自定义决策，应另设受限的纯函数/异步 Decision Port，并明确它不直接修改运行状态。

当前 M8.5 的 decideMobCombat、stepMobOrdinaryAttacks 已具备 target、aggro、pursuit、blocked、cooldown、attackCursor 和自动普通攻击选择机制，可作为数据驱动 Behavior Runtime 的基础。但目前它绑定单一玩家 target context、Adventure 的攻击策略与固定普通攻击内容，不能原样视为通用 Mob Skill 系统。[S7][s7]

### 20.3 普通攻击与 Skill 的关系

不应把“所有攻击都是玩家 Skill”，也不应把“Mob 普通攻击一定不是 Skill”写死。

建议区分：
- SkillDefinition：可由 Avatar 或 Mob 的技能集合引用的可注册能力。
- AttackDefinition：某个执行阶段实际采用的攻击时间轴和几何。
- Mob Basic Attack：可以是 MobTemplate 的默认攻击定义，不一定需要经过玩家 Skill 注册关系。
- SkillExecution：一次完整技能使用，可能包含零个、一个或多个 AttackExecution。

因此一个变身/移动技能可能没有攻击；一个多段 Skill 可以创建多个 AttackExecution；Mob 的普通近身攻击可以使用 AttackDefinition 而没有 SkillExecution；Mob 的火球技能则可由 MobSkillSet 选择 SkillDefinition，再产生 SkillExecution 和 AttackExecution。

---

## 21. SkillExecution、AttackExecution 与几何模型

### 21.1 两层执行实例

建议分开 SkillExecution 和 AttackExecution：

| 模型 | 代表什么 | 生命周期 |
| --- | --- | --- |
| SkillExecution | 一次技能使用，包括起手、阶段推进、完成/取消 | 从技能准入到技能流程结束 |
| AttackExecution | 一次具体攻击阶段，负责攻击时间轴、有效窗口、目标检测和命中记录 | 从该攻击阶段开始到命中窗口关闭/攻击阶段结束 |

SkillExecution 可引用 0..N 个 AttackDefinition/AttackExecution。攻击阶段可按技能时间轴顺序或配置触发。SkillExecution 完成不必然意味着由它生成的所有投射物或视觉效果同时结束；这些对象的生命周期需要独立管理，战斗后续再确定通用 Projectile 模型。

一次 AttackExecution 应具有稳定 executionId、sourceActorId、definitionRef、开始时间、当前阶段/年龄、朝向/方向、有效窗口和命中记录。目标引用必须使用 Actor 实例身份，不能使用 MobTemplate ID 或 Slot ID 代替。

### 21.2 Hitbox、Hurtbox、Body 与 Contact 分开

| 几何概念 | 用途 | 由谁定义/消费 |
| --- | --- | --- |
| Body Geometry | 身体空间、地形碰撞、定位锚点 | Actor 身体定义 + Map Movement |
| Hurtbox | 允许攻击命中的受击区域 | Actor 当前身体/动作帧定义 |
| Hitbox | 某个 AttackExecution 在有效窗口中的攻击区域 | AttackDefinition / 动作帧 |
| Contact Geometry | Actor 与 Actor 身体接触，不等同于攻击 | Actor 身体/接触定义 + Map Contact Runtime |
| Map Collision Geometry | Foothold、Rope、静态阻挡等 | Map Static World |

它们可以共用矩形、圆形、线段、扫掠测试等几何算法，但不能因为底层算法相同就合并业务语义。玩家与怪物身体接触不自动生成 AttackExecution；攻击 Hitbox 与目标 Hurtbox 相交才产生攻击命中事实。

当前代码已经根据 Avatar/Mob 的动作帧选择 Contact Frame，并对前后位置做 swept contact；普通攻击另外使用 rectangle/circle/projectile 几何。说明帧相关碰撞已存在，但目前 Contact 和 Attack Geometry 的内容格式、仲裁和反馈仍有产品耦合。[S7][s7]

### 21.3 HitResult 表达几何/执行事实，不表达伤害

建议 HitResult 至少关联：
- eventId（当前 Handler 会话内唯一）。
- mapInstanceId / mapGeneration。
- simulationTick / eventSequence。
- attackExecutionId，可选 skillExecutionId。
- sourceActorId、targetActorId。
- hitPoint / intersection / hitboxId / hurtboxId。
- contact kind 和目标有效性上下文。

HitResult 不应包含模块自己计算的 HP damage、暴击或死亡结论。外部业务可以在 Resolution 中带回用于 UI 的显示数值，但该数值不是模块权威属性。

### 21.4 Hit、Miss、Blocked 的定义

- **Hit**：攻击有效窗口内，Hitbox 与一个或多个合法目标 Hurtbox 几何相交，产生 HitResult。
- **Miss**：攻击有效窗口关闭时，没有产生任何 HitResult。Miss 是一次攻击执行的汇总结果，不应每个 Tick 重复发送。
- **Blocked**：攻击被地图静态阻挡或明确的阻挡几何终止/截断；是否作为玩家可见事件由攻击定义决定。

几何 Hit 不等于业务命中成功。外部业务仍可将其判定为 Dodge、Evade、Immune、Guard 或业务 Miss。多段攻击的每个 AttackExecution 分别汇总 Hit/Miss；同一攻击命中多个目标产生多个 HitResult。若一次执行命中过至少一个目标，不再额外产生该执行的整体 Miss。

---

## 22. Combat Event 与外部 Resolution

### 22.1 双向协作，不让事件监听器直接改写状态

建议采用两阶段协作：

1. 模块提交运行 Tick 和命中事实，随后发布不可变 CombatEvent。
2. 外部业务消费事件、执行自己的结算，再提交与 eventId 对应的 HitResolution / Reaction 指令。

事件监听是通知，不是隐式 RPC；监听器抛错不能回滚已提交的运行状态。不要在 20ms Tick 内直接 await 任意事件监听器或远程业务请求。

同步、确定性的本地业务若未来需要同 Tick 结算，可以单独设计显式同步 resolver/preflight 扩展，但不能把它和普通异步事件订阅混为一谈。

### 22.2 事件类别

| 事件 | 产生方 | 含义 |
| --- | --- | --- |
| skill.started | 模块 | SkillExecution 正式创建 |
| skill.phase.changed | 模块 | 技能进入配置阶段 |
| skill.completed | 模块 | 技能流程完成 |
| skill.cancelled | 模块 | 技能流程取消，携带原因 |
| mob.skill.selected | 模块 | Mob 行为已选择注册技能；可作为诊断事件 |
| attack.started | 模块 | AttackExecution 开始 |
| attack.hit | 模块 | 一条几何命中事实 |
| attack.missed | 模块 | AttackExecution 结束且没有命中目标 |
| attack.blocked | 模块 | 攻击被阻挡，且定义要求报告 |
| actor.contacted | 模块 | 两个 Actor 发生身体接触；不等同于伤害 |
| attack.resolution.applied | 模块 | 外部 Resolution 已验证并应用 |
| attack.resolution.rejected | 模块 | 外部结果因过期、重复、上下文不匹配或非法反应被拒绝 |

命中/未命中反馈应区分事实事件和视觉呈现命令：
- attack.hit / attack.missed 是模块产生的执行事实。
- 外部业务可以决定显示伤害数字、Miss、闪避、免疫、格挡、音效或其他产品反馈。
- 模块只执行已支持的表现请求，不自行决定某个游戏应显示什么文字或数值。

### 22.3 HitResolution 与 Reaction 的分层

建议将外部返回内容概念上拆成两部分。

**Business Resolution（业务结算结果）**
- 对应 eventId / targetActorId。
- 业务结果：accepted hit、evaded、immune、guarded 等。
- 可选 display payload（例如显示伤害数值、文本 key、颜色/图标 key）；这些只用于表现。
- 外部业务自己的 HP/状态更新在外部完成，不复制到 Actor。

**Runtime Reaction（模块运行反应）**
- 选择一个模块支持的受击/动作反应。
- 可选运动冲量/击退参数。
- 可选短时执行保护/硬直参数（需定义其对运动、碰撞和后续攻击的作用）。
- 可选死亡/退场表现请求。
- 可选反馈表现资源/锚点引用。

Reaction 必须经过模块校验，不能传入任意函数、任意内部状态快照或任意 RenderNode 树。外部不能直接设置 Mob 的 motion、life、AI target、actionElapsedMs 等内部字段。

如果业务结果是 Evade/Immune/Guard，模块仍可以收到不产生伤害的 Resolution，并执行外部选择的反馈。几何 attack.missed 没有目标，不需要 HitResolution；外部可订阅该事实并单独提交视觉反馈命令。

### 22.4 事件身份、顺序与幂等

所有 CombatEvent 至少需要：
- handlerSessionId。
- mapInstanceId / mapGeneration。
- simulationTick。
- 单调 eventSequence。
- eventId。
- sourceActorId（系统事件可为空）。
- executionId（适用时）。

外部 Resolution 必须携带对应 eventId 和目标身份。模块应：
1. 拒绝未知或过期 eventId。
2. 拒绝目标已退役或 Map generation 不匹配的结果。
3. 对重复 eventId 保证幂等，不重复应用反应。
4. 限制待处理 Resolution 的数量和存活时间。
5. 对同一目标的多个 Resolution 使用明确提交顺序，不以 Promise 完成先后决定状态。
6. 在 Map 离开、Actor 退役、执行取消或 Handler 关闭时，使相关未完成请求失效，并报告取消原因。

### 22.5 异步结算与 20ms Tick

现有 M8.5 Combat Runtime 在 20ms Tick 内构造私有候选，将 Mob Simulation、玩家攻击、怪物攻击、Incoming Hit、反馈状态和事件序号一起校验后提交。这个原子候选边界应保留。[S8][s8]

**默认采用同步结算，允许按需启用异步结算。**

- **同步默认路径**：模块在命中事实形成后调用外部提供的本地同步 Resolver。Resolver 必须是有界、快速、确定性的计算，不执行网络/文件 I/O，不返回 Promise，不重入修改 Handler/Map。其返回的 Resolution 作为同一业务候选的一部分校验，并与该 Tick 的状态一起提交。若 Resolver 抛错或返回非法结果，整个候选不提交，遵循现有 Combat Runtime 的原子提交语义。
- **异步可选路径**：模块先提交执行进度和 HitResult 事实，再发布事件；HitResult 进入有界 Pending Resolution 集合。外部可以稍后提交与 eventId 对应的 Resolution。20ms Tick 不等待异步结果，网络/AI/远程服务只能使用此路径。
- 两种模式共享 HitResult、Resolution 验证和 Reaction 应用语义，区别仅在结果何时返回、在哪个提交边界应用。

**Pending 期间允许同一目标继续受到后续攻击。** 不因为某个命中等待外部结算而冻结目标、停止 Mob/Avatar 模拟或禁止后续 Hit Detection。每个命中事件独立拥有 eventId 和 Pending 状态。

异步结果可能乱序返回，因此需要同时区分“结果到达顺序”和“业务应用顺序”：
1. 外部 Resolution 可以先到达，但模块按同一目标的命中 eventSequence 串行应用，避免较晚命中先覆盖较早命中的反应。
2. 不同目标之间不必相互等待，可分别推进各自的结算队列。
3. 较早事件超时、被明确拒绝或因目标退役而失效时，必须产生终结状态（expired/rejected/cancelled），使后续事件不被永久阻塞。
4. 事件过期、目标退役、Map generation 改变或 Handler 关闭时，未完成 Pending 结果失效；迟到结果拒绝。
5. Pending 队列必须有容量和期限上限，避免外部长期不响应造成无限积累。

这意味着异步模式下，**世界模拟继续前进，但同一目标的 Reaction 按事件顺序提交**。它不会冻结目标，也不承诺外部 HP 业务数据在远程响应前已经更新；产品需要接受这一短暂业务延迟，或对显示层采用 pending/预测反馈。

### 22.6 Miss 与反馈

Miss 有两种来源：

1. 模块几何 Miss：攻击窗口结束没有 HitResult。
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

Mob Behavior 决定“是否以及选择哪个技能”；SkillExecution 决定“这个技能如何执行”。

    MobBehaviorState
      -> target valid?
      -> target within skill range?
      -> cooldown ready?
      -> choose SkillDefinition
      -> SkillExecution
           -> phases
           -> AttackExecution
           -> Hit Detection

这允许同一个 SkillDefinition 被 Avatar 主动使用，也被 Mob 自动使用，但双方的触发来源和资格规则不同。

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

当前 Mob 普通攻击 validator 明确要求完整 68-template 闭包、35 个攻击和固定来源统计。这是 Adventure 内容审计，不是通用 Skill/Mob Registry 的合法约束。[S7][s7] 当前玩家技能 admission 也将 west/east/north、固定技能 ID、Morph 身体和产品运动条件写在同一模块中，需要拆成产品绑定与通用执行准入。[S11][s11]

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

首版战斗执行模型建议覆盖：
1. 外部注册 SkillDefinition 和 MobTemplate。
2. AvatarSkill 引用与玩家主动触发。
3. MobTemplate 的 MobSkillSet 和数据驱动自动行为。
4. SkillExecution 与 AttackExecution 的基本生命周期。
5. 动作帧/时间窗驱动的 Hitbox 与 Actor Hurtbox 检测。
6. HitResult、几何 Miss、可选 Blocked 事实。
7. 外部业务通过 eventId 提交 HitResolution。
8. 模块验证并执行有限的 Runtime Reaction。
9. 有界 pending、重复提交幂等、Map/Actor generation 过期检查。
10. 统一 Tick 候选、事件序列和提交后发布。

首版不包括：
- 模块内置 HP、伤害、暴击、属性、经验、掉落。
- 通用 Buff/Debuff/状态属性系统。
- 任意外部 AI 脚本。
- 多人网络权威、服务器回滚和分布式战斗同步。
- 完整 Boss 阶段/复杂技能脚本语言。
- 必须统一所有 Skill 与 Mob Basic Attack 的内部数据格式。

---

## 25. 当前战斗模型决策与待确认问题

### 已确认的方向

1. SkillDefinition 与 MobTemplate 由外部注册，模块负责验证、索引和执行。
2. AvatarSkill 表达当前 Avatar 可使用的技能引用；玩家技能由外部输入/业务主动触发。
3. Mob 的技能由 Mob Behavior Runtime 自动选择和触发，MobTemplate 提供行为和技能集合定义。
4. 模块负责 Skill/Attack 执行、动作时间轴、攻击几何、命中与接触事实。
5. 外部业务负责 HP、伤害、暴击、死亡、经验和其他游戏规则。
6. 模块通过事件报告事实；外部通过与事件身份关联的 Resolution/Reaction 请求模块执行受控反应。
7. 普通攻击与身体接触、Skill Attack 的语义需要区分；可共享几何算法和运行时基础设施。
8. 战斗仍属于 Map 的实时运行上下文；Combat Runtime 不拥有 Avatar/Mob，只引用 Actor 身份并参与统一 Tick。

### 已确认的决策

1. **外部结算同步性**：默认使用本地同步 Resolver；按需允许异步 Event/Resolution。两种模式共用结果契约。
2. **Pending Hit 的目标策略**：异步结算等待期间允许同一目标继续被攻击；同一目标的 Reaction 按命中 eventSequence 串行应用，不同目标可独立结算。
3. **Mob Behavior**：首版采用模块内置固定状态机/决策模型，外部提供 BehaviorDefinition 参数和技能集合；不支持任意外部 AI 代码或决策回调。

### 仍需决定

4. **Skill 与 Attack 的分层**：SkillExecution 的阶段编排是否首版必须支持多段攻击，还是先限制一个 Skill 对应一个 AttackExecution。
5. **Hurtbox 动态性**：是否所有目标 Hurtbox 都随动作帧变化；哪些 Body Geometry 与 Hurtbox 可以共享。
6. **Miss / Blocked 的产品反馈**：模块只报告事实，反馈表现由外部选择；模块首版支持哪些标准化视觉反应。
7. **Reaction 的标准范围**：受击动作、击退、硬直、保护、死亡表现是否全部首版纳入，及其组合/优先级。
8. **Projectile 生命周期**：投射物是否由 AttackExecution 生成但由 Map 持有；跨图、攻击取消、命中后分别如何处理。
9. **Mob 普通攻击是否统一为 AttackDefinition**：建议统一执行语义，但允许普通攻击没有 SkillExecution。
10. **战斗事件交付保证**：事件只保证当前 Handler 会话内顺序和一次性消费，还是需要持久化/重放；首版建议有界内存、顺序、幂等，不承诺跨进程持久消息。

在这些问题确认之前，不冻结具体 TypeScript/JavaScript API、事件名称的最终拼写或 Reaction 字段结构。
