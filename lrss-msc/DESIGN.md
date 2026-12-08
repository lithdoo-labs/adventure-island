# lrss-msc Model 与关系设计草案

状态：DRAFT v0.4；已确认 Avatar / Map 所有权关系、Avatar 与 Mob 的共同基础接口；战斗系统模型暂缓设计。

日期：2026-12-08（Asia/Shanghai）。

本轮先确定有哪些 Model、它们各自表达什么、归谁持有，以及彼此的关系。暂不设计方法签名、Builder 参数、事件订阅形式、错误码或发布协议。上一版接口草案保留在 Git 历史中，不作为本轮已经确定的前提。

本轮围绕以下目标展开：最外层 Handler 接收上下左右和 action 输入；Handler 管理当前 Map 和 Avatar；Map 上有 MobSlot，结合 MobTemplate 生成具有独立状态的 Mob；Avatar 管理装备外观、移动/跳跃等运行配置和已注册的 Skill。业务方自行定义属性、读取数据并计算装备或技能的影响，只将本模块需要的最终配置交给模块。

## 1. 总体模型

建议保留用户提出的主线：**Handler 管理一次运行，Map 管理地图内的对象，Avatar 表示玩家，MobSlot 与 MobTemplate 共同确定一只 Mob 的出生。**

需要同时区分三类概念：

| 类别 | 回答的问题 | 例子 |
| --- | --- | --- |
| 定义 | 模块需要哪些地图、身体、动作和表现定义？ | MapDefinition、MobTemplate、EquipmentAppearanceDefinition、SkillDefinition |
| 运行实例 | 这次运行中的哪一个对象？ | Handler、Map、Avatar、Mob、SkillCast |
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

### Avatar 与 Map 的访问和控制关系\n\n已确认的所有权关系是：**Handler 持有 Avatar；Handler 管理当前 Map；当前 Map 可以访问这个 Avatar，并通过 Avatar 提供的受控能力影响其运行状态。**\n\n这不是 Map 持有 Avatar，也不是 Map 和 Avatar 各自保存一份玩家状态。Map 提供地图环境、地形与碰撞条件；Avatar 持有自身位置、运动和身体状态。Map 的模拟过程需要推动角色时，使用 Avatar 所提供的控制边界完成状态推进。\n\n这种安排允许 Avatar 在 Map 切换时保持同一个角色身份，同时让不同 Map 在自己的环境中驱动该 Avatar。Handler 负责确保 Map 当前访问的是正确的 Avatar，并协调地图切换期间的绑定关系。\n\n### 输入与输出是两个方向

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
- 对 Handler 当前 Avatar 的访问关系；Map 不拥有 Avatar，也不保存重复的角色状态。
- 地图内的投射物、临时效果和其他运行对象。
- 当前地图运行时间和需要保留的场景状态。

同一个 MapDefinition 可以在不同运行中产生不同 Map 实例。地图定义身份与运行实例身份应分别理解。

### 3.3 非活动地图是快照

Handler 当前只推进一个活动 Map。离开的地图可以保存 MapSnapshot，返回时按策略恢复。

MapSnapshot 是状态值，不是另一个仍在后台推进的地图对象。当前代码也是一个 active runtime 加非活动业务快照；缓存恢复保留实例代次和怪物状态，不代表重新生成一批怪物。[S5][s5] [S6][s6]

按本模型扩展后，快照还需要保持 Slot 占用与 Mob 归属的一致性；若允许再次生成，出生代次和生成进度也属于地图状态，不能只恢复怪物而遗漏生成位状态。恢复旧生命与分配新生命应保持身份不冲突。

“返回同一地图”“恢复旧实例状态”“创建新的地图实例”是三个需要区分的事实。

## 4. Actor 基础模型，以及 MobSlot、MobTemplate 与 Mob\n\n### 4.1 Actor：Avatar 与 Mob 的共同基础接口\n\n已确认 **Avatar 和 Mob 具有共同的基础接口**。建议将其概念命名为 `Actor`，用于表达地图中具有空间位置、运动和身体表现的运行实体。这里首先确定的是共同模型/接口边界，不意味着必须建立一个包含所有行为的继承型基类。\n\n共同基础能力候选包括：\n\n- 稳定的运行实例身份。\n- 当前世界位置、朝向和实际运动状态。\n- 当前身体/形态及其碰撞轮廓。\n- 当前动作状态及其表现所需信息。\n- 可供 Map 查询或推进的空间与运动状态。\n\nAvatar 与 Mob 在共同基础接口之上保留各自的特有部分：\n\n| 共同基础 Actor | Avatar 特有 | Mob 特有 |\n| --- | --- | --- |\n| Identity、MovementState、Body/BodyForm、ActionState、Collision Profile | 玩家输入意图、MovementConfig、装备外观、AvatarSkill | MobTemplate、MobSlot 来源、BehaviorState、Mob 专属运行配置 |\n\nActor 不承载 HP、等级、攻防、经验、背包等业务属性，也不强迫 Avatar 拥有 Mob AI 或 Mob 拥有玩家输入/技能登记。MobTemplate 仍然是 Mob 的类型定义；Avatar 的初始化定义可选用 AvatarDefinition。\n\nMap 面向 Actor 的共同基础能力处理空间模拟，但需要访问 Avatar 特有能力时，仍通过 Avatar 自己的边界完成；不能因为二者共享 Actor，就把 Avatar 的所有权转交给 Map。\n\n这一抽象应以真正重复且由地图运行模块共同消费的能力为限。若某项能力只是字段名称相似、生命周期或语义不同，则不应为了统一而强行放入 Actor。\n\n### 4.2 MobSlot：地图上的生成位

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
- 普通攻击定义。
- 默认行为参数，例如巡逻、追击和攻击条件。
- 相关表现资源。

“在哪里巡逻”属于地图和 Slot；“这类怪物可以怎样移动和攻击”属于模板。模板的运动参数可由调用方预先选定或计算，不包含装备/技能加成来源或通用属性公式。当前目标、剩余冷却和受击状态不放进共享模板。

当前代码的 templates 已含 motionKind、speedPercent、actions、contact、attack 与普通攻击定义，能够直接支撑这个区分。[S3][s3]

### 4.5 Mob：某一次出生的怪物

Mob 是实现 Actor 共同基础接口的运行实例。在这个 Slot 生成模型中，每个 Mob 关联：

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
| 接触与攻击运行 | 命中检测记录、冷却/阶段计时、攻击过程、击退等 |

读取 MobState 是观察这一只怪物的状态；它不是另一份可独立修改的怪物真相。Map 的运行过程统一维护这些状态之间的一致性。调用方可以结合这些状态和自己的数据处理业务；MobState 不因此扩展为 HP、攻防或属性计算系统。

当前 Mob 状态已有 instanceId、placementId、templateId、motion、action、combat 和 AI/普通攻击状态。当前产品用有效技能命中计数处理死亡，尚不是通用 HP 系统。这是现有产品规则，不能据此把完整的属性、伤害或死亡数值公式纳入模块；命中检测、攻击执行和生命阶段本身仍可保留。[S7][s7]

### 4.6 死亡、退场与再次生成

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
  A -->|"发起一次施放"| C["SkillCast"]
  C -->|"本次采用的定义"| T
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
- 当前地图内的目标、施放关联和临时对象关联。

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

## 7. SkillDefinition、AvatarSkill 与 SkillCast

“Avatar 注册 Skill”建议拆成三个概念，范围限定在本模块需要执行的内容。

| Model | 表达什么 | 状态归属 |
| --- | --- | --- |
| SkillDefinition | 动作要求、执行时间线、命中/接触规则、投射物与表现描述 | 可共享的执行定义，不含通用属性加成公式 |
| AvatarSkill / RegisteredSkill | 这个 Avatar 在模块中登记了哪项技能，以及业务方选择的执行变体/配置 | 属于 Avatar，保存必要的技能运行状态 |
| SkillCast | 一次技能执行过程的候选概念 | 暂缓设计，不作为当前已确定模型 |

业务上的技能等级、成长、属性效果和伤害公式由调用方定义。若等级会改变动画或执行范围，调用方选定本模块需要的变体或配置后提供；模块不根据技能等级计算角色属性，也不自动把技能效果加入 MovementConfig。

注册关系可以由 SkillSet/SkillBook 集中保存，它首先是一个集合，不必增加一个独立运行管理器。

### 7.1 注册、输入绑定与施放互相独立

- 注册表示模块知道如何为这个 Avatar 执行或表现一项技能。
- ActionBinding 表示某个逻辑 action 当前对应哪个已注册技能或其他行为。
- 施放表示一次实际被执行的过程。

注册本身不等于业务上已经学会、解锁或满足装备资格。一个技能可以已经注册但没有快捷 action；换按键布局也不应改变 SkillDefinition。

本轮属性边界不要求把所有冷却或阶段计时移出模块。模块若负责执行已配置的复用等待，其当前进度归 Avatar 自己的技能状态，不能放在共享定义中；时长如何受到装备或属性影响，由业务方计算。具体冷却职责仍在后续行为设计中确认。

当前 reuseDeadlineBySkill、activeCast 与技能计划已经分开，能作为这一关系的基础；当前技能集合与按钮映射仍固定，通用注册模型需要新增。[S11][s11]

### 7.2 SkillCast 与效果的寿命分开

一次施放可以驱动身体动作、执行一次或多次命中检测、生成投射物、特效或模块明确支持的运行反应。调用方根据运行结果与自己的数据处理属性、伤害等业务。

SkillCast 保留本次实际采用的技能定义与执行变体，不能一直反向读取可变的 AvatarSkill。之后调整技能注册或 action 绑定，不会悄悄把正在执行的技能换成另一项；是否中断另按规则处理。方向等值可在开始时捕获，位置及所需运动配置如何读取按执行语义确定，不借此引入通用属性快照。

需要区别：

- 施放者当前身体动作结束。
- 本次技能执行与命中检测完成。
- 投射物、命中特效或业务方给定的数字显示结束。

SkillCast 结束后，某些效果可以继续存在。是否允许、何时取消，由对应运行模型的规则决定，不能用“动画播完”统一代替这些时刻。显示一个伤害数字，也不意味着模块负责计算这个数值。

变身、解除变身等能力可能立即改变身体形态，不需要一段持续存在的攻击施放过程；移动/跳跃参数的变化仍由业务方独立提供。因此一次技能使用可以对应零或一个持续 SkillCast；当前角色至多一个活动攻击施放的限制可以先保留为规则。[S11][s11]

怪物普通攻击目前可作为 MobTemplate 的攻击定义与 Mob 自己的执行状态。以后怪物技能确实具有共同的执行语义时，再复用 SkillDefinition/SkillCast 概念，不必本轮强行把全部攻击迁入同一实现。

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
| RuntimeStatus | 被作用的 Avatar/Mob | 记录动作限制、受击恢复等直接执行状态，不计算属性加成 |
| VisualEffect | 当前场景，关联实体或世界位置 | 画面表现，不持有伤害真相 |
| CameraState | Handler 当前场景的表现上下文 | 跟随 Avatar，受 Map 边界约束 |
| MapSnapshot | Handler 的缓存 | 保存非活动地图状态，不自行推进时间 |
| DefinitionCatalog | 共享运行/表现定义集合 | 索引地图、模板、装备外观、技能执行定义，方便引用与复用 |
| HitResult / GameEvent | 临时结果值 | 关联来源与目标，表达检测到的命中/接触及运行事实，供外部处理业务 |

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
| Avatar — EquipmentSet | 一组装备外观组合 |
| Avatar — MovementConfig | 业务方提供的当前运动配置 |
| Avatar — MovementState | 本模块推进的当前运动状态 |
| Avatar — AvatarSkill | 0..N 项已注册技能 |
| AvatarSkill — SkillDefinition | 每项引用 1 个定义 |
| Avatar — 活动 SkillCast | 首轮按当前单次攻击模型限制为 0..1 |
| SkillCast — 效果/结果 | 战斗模型暂缓设计，本轮不确定关系 |

“MobSlot 最多一只在场 Mob”是建议的占用关系，不等于删除所有退场记录。当前固定人口模型仍保留每个 placement 的 Mob 记录；未来重生需定义历史记录与当前占用的关系。

### 跨图时建议分别处理

| 内容 | 建议归属/处理方向 |
| --- | --- |
| Avatar 身份、装备外观、当前运动配置、技能注册 | 归 Handler 持有的 Avatar，建议跨图持续；业务方可独立更新配置 |
| Avatar 位置与碰撞接触 | 按目标 Map 重新建立 |
| Map 的 Mob 人口和死亡状态 | 按地图缓存策略保留或重建 |
| 当前 SkillCast、目标引用、投射物 | 按地图上下文规则结束或转移，不能默认跟随 |
| 身体形态、保护等运行状态、冷却 | 逐项决定保留还是清理；业务属性和状态来源不由模块缓存 |
| 渲染对象身份 | 随表现重建，不能替代业务实例身份 |

## 11. 一个贯穿模型的例子

以下是概念示例，不表示仓库已经存在这些具体装备或技能内容。

1. Handler 持有玩家 Avatar，并进入一份村外地图定义对应的 Map。
2. 地图有两个 MobSlot：地面左侧与地面右侧，各自有出生位置、朝向和活动范围。
3. 两个 Slot 的默认生成配置都引用同一个“蜗牛”MobTemplate。
4. Map 生成蜗牛 A 与蜗牛 B。它们共享定义，但位置、目标、动作、受击累计和死亡状态各自独立。
5. 业务方读取自己的装备、技能和属性数据，计算当前所需移动/跳跃参数，将最终 MovementConfig 交给 Avatar；同时通过 EquipmentSet 选择武器外观。模块只组合外观、使用运动配置，不追踪两者是否有业务因果关系。
6. Avatar 注册“斩击”SkillDefinition，形成属于自己的 AvatarSkill；action 的绑定指向这项技能。
7. 用户触发 action，运行条件允许时开始一次 SkillCast。模块检测对蜗牛 A 的命中，记录执行状态并产生相应表现与结果事件；业务方读取这些信息并结合自己的数据处理数值业务。若业务决定改变移动/跳跃参数，再独立更新 MovementConfig。
8. 蜗牛 B 不因共享同一个模板而受到状态污染。
9. A 进入死亡、退场阶段。若将来允许该 Slot 再生成，新的蜗牛 C 使用新的 Mob 身份；旧技能目标不会自动变成 C。
10. 玩家切图，Avatar 的身份、装备外观和当前运动配置持续；旧地图保存或丢弃运行状态，由地图缓存规则决定。返回并恢复旧状态，与生成新的蜗牛，是不同过程。

## 12. 与现有代码的对应

| 现有代码/数据 | 对应 Model | 当前成熟度与设计差距 |
| --- | --- | --- |
| FieldPlan、MapSimulationPlan | MapDefinition | 已有定义基础，仍含产品和表现耦合 |
| map-session.active.runtime | 当前 Map | 已有单活动地图与快照缓存机制 |
| placements | MobSlot 的空间定义 + 默认生成关联 | 当前与 templateId 合写；动态占用/重生未完整建模 |
| templates | MobTemplate | 已有动作、运动、接触和普通攻击定义 |
| runtime.mobs | Mob + MobState | 已有独立实例、运动、AI、战斗与生命阶段 |
| fieldState、movementState、presentation | AvatarState 的不同部分 | 尚未整理成独立完整 Avatar 聚合 |
| AvatarPlan、内部 paint plan | 外观、身体与动画定义 | 用于装备外观与身体组合；业务装备属性不纳入模块 |
| movementConfig 与当前变身运动修正 | MovementConfig 的输入基础 | 运动参数可保留，装备/技能造成的加成计算应由业务方完成 |
| skillPlan、playerAttackContentPlan | SkillDefinition 的执行基础 | 当前具体技能集合与产品规则仍固定；抽取执行内容，不吸收业务属性公式 |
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
5. **属性边界（已确认）**：业务方负责属性定义、计算和变化来源。模块保留装备外观、MovementConfig 与 MovementState，装备、技能、形态不自动推导运动加成。
6. **Skill 的含义**：执行定义、角色注册关系、一次施放分别表达；输入绑定独立。技能登记不等于业务上的学习/解锁，也不触发通用属性计算。
7. **状态与表现**：身体形态、执行动作、直接影响执行的 RuntimeStatus、画面效果分别建模；通用业务 buff 留在模块外。

进一步需要选择的是：是否支持临时 Slot、Slot 是否支持运行中改变模板、何时允许再生成，以及离图后重生等待是否继续；哪些运行状态跨图保留；冷却等执行计时的具体归属；输入 action 是否只绑定技能或还包含交互。它们是模型语义问题，可以先讨论，再决定具体接口。属性计算与变化来源已明确归业务方，不再作为待选项。

首轮不需要同时加入完整背包、交易、任务、掉落、多人、通用存档或统一 Entity/Component 框架。需要扩展时，基于已明确的定义、实例和状态关系再增加模型。

## 14. 当前确认项与待设计范围\n\n### 已确认\n\n1. Handler 持有一个 Avatar，并管理当前 Map。\n2. 当前 Map 可以访问 Handler 持有的 Avatar，通过 Avatar 提供的受控能力推进其状态。Avatar 是角色状态的唯一权威，Map 不保存重复副本。\n3. Avatar 与 Mob 具有共同的 Actor 基础接口；共同接口仅覆盖模块确实共享的空间、运动、身体/碰撞和动作能力。\n4. 业务属性及装备/技能影响的计算由外部业务负责；模块只接收其运行所需的最终配置。\n\n### 暂缓设计\n\n战斗系统整体后置。本轮不确定 SkillCast、攻击、命中结算、HP、伤害、死亡协议、Projectile 以及玩家技能和怪物攻击的统一方式。当前代码仅作为未来分析的参考，不作为这些模型已经定稿的依据。\n\n### 仍需补充的核心模型问题\n\n- Map 的 Static World、Dynamic Actor、Runtime Effects 如何分组。\n- Actor 共同接口的准确范围，以及 Avatar/Mob 特有状态的边界。\n- Avatar 由 Map 访问和控制时，受控能力覆盖哪些状态，哪些状态变化仍由 Handler 或外部业务发起。\n- MovementConfig 的具体配置维度，以及配置变化与 MovementState 的同步语义。\n- BodyForm、Appearance、Animation 与 Collision Profile 的关系。\n- NPC、Reactor、可交互物件是否作为 Actor 特化或独立 Map Object。\n- Map、Actor、Projectile/Effect（如后续保留）的生命周期和快照规则。\n\n## 15. 分析基线与源码依据

本文本轮设计基线为分支 `design/lrss-msc` 当前 HEAD 的父提交 `b79bbc66ca793e0e939b3d3073dfadb8b957958e`；运行代码仍基于 Adventure `9841bfea1598db0d93dbadaf43e3fff6c1981246`。PokeMan 参照固定为 `ee7c60ef1fd715e73b2125e425091b9374a195b4`。本文只调整设计文档，没有实现上述新增模型或运行行为。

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
