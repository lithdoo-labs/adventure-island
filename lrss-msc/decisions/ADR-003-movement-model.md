# ADR-003：Movement 状态、配置与世界环境

状态：PROPOSED — 可冻结为首批运行模型基线  
适用范围：Avatar 与 Mob 的运动能力语义；首批实现先验证 Avatar 地面/空中/绳梯  
依据：DESIGN.md 第 16、17、28–31 节；Adventure Island movement runtime；CMS079、GMS062、OpenMS 参考

## 决策

**Movement Runtime 是由当前 Map 推进上下文调用的确定性状态转换能力；Actor 持有唯一实际 MovementState，宿主提供 Avatar 最终 MovementProfile，Map 提供空间环境与碰撞定义。**

Movement Runtime 不拥有 Actor，不创建第二份位置/速度，不自行启动独立时钟，也不从装备、Buff 或技能等级推导属性。

M8.6 的 MobSkill slow 提供了重要补充：它只缩放主动控制通道，不等于把基础 MovementProfile 全局乘以一个系数。地面主动驱动、空中主动转向和绳索主动攀爬可以受限，而重力、既有惯性、跳跃起跳冲量、击退和地图力保持各自规则。该细节是 Adventure 产品采用，不自动成为 lrss-msc 默认；但模型应为基础参数与临时主动控制状态留出明确分离。

### 三类输入与一个权威结果

1. **MovementProfile**：Avatar 的最终基础运动参数，由宿主提供。装备、被动、Buff 和职业计算全部在外部。
2. **Active Movement Control**：可选的临时输入/动作控制状态，例如禁止主动输入、限制主动地面驱动/空中转向/攀爬速度。它不是基础物理参数，也不是通用属性 Modifier；来源、资格、期限和是否应用由宿主业务或明确启用的技能能力决定。模块只执行已经确定的控制状态。
3. **Map Spatial Definition**：Foothold、Rope/Ladder、Seat、MapEnvironment、边界等地图空间输入。
4. **Movement Intent / Events**：方向、跳跃、下蹲、攀爬等输入意图与边沿事件，由 Handler/Map 协调。
5. **MovementState**：Actor 当前唯一实际状态，包括位置、速度、朝向、运动模式、支撑/绳索接触和必要的运动历史。


Map 的静态空间定义不覆盖 Avatar 的最终 MovementProfile。Mob 使用 MobTemplate 的运动定义或明确的 Mob 运动采用，不要求与 Avatar 的 MovementProfile schema 相同；两者只共享必要的观察/推进语义。

### MovementState 与 ActionState 正交

MovementState 表达实际运动事实，例如：
- Land / Airborne；
- Grounded 与当前 Foothold 接触；
- Climbing 与 Rope 接触；
- Swimming；
- Sit / Prone 等经明确采用的特殊运动/姿态状态；
- World position、velocity、facing、层/平台和连续性历史。

ActionState 表达当前动作、播放进度及占用，例如 stand、walk、jump、fall、rope、swim、hit、die。两者之间通过显式的动作映射规则连接；Renderer 只消费已提交状态。

当前 Adventure 数据同时有 `mode` 与 `locomotion`，不能机械地将这两个字段直接升格为通用公共枚举。抽取时要先明确它们各自的物理语义与表现映射。

### 推进与碰撞规则

- 一个 Handler/Map 逻辑推进协调当前 Actor 的运动；首批可采用 Adventure 的 20ms 兼容步长，但它是内容/兼容 profile 的选择，不是所有宿主的强制频率。
- Movement 需要 Map 的静态空间查询；Foothold 支撑、落地 sweep、Rope 抓取/攀爬与 Water 运动是不同环境能力。
- 连续运动使用前后位置/扫掠历史；离散传送或瞬移必须重置连续性历史，避免跨越整条路径产生虚假接触。
- MovementProfile 变更在下一适用推进边界生效；不直接重写实际速度、位置或已经发生的起跳冲量。若需要即时改变运动，必须是明确的 Movement Reaction/Impulse。
- Active Movement Control 只影响其明确声明的控制通道；不得隐式改写重力、既有速度或与该控制无关的运动过程。
- 运动推进输出新的 MovementState 候选；候选通过校验后才提交，ActionState/Presentation 随后依据已提交状态更新。
- Movement Runtime 不判定 HP、伤害、暴击或业务死亡。

### 首批状态范围

首批 Avatar 运行样例支持：
- Land：stand/walk、grounded；
- Airborne：jump/fall、Foothold landing；
- Prone：当前采用的地面下蹲/趴下运动行为；
- Climb：Rope 接触、沿 Rope 运动、离开 Rope；
- 由 MapEnvironment 明确启用的 Water/Swim 暂不列入首批地面 profile，保留模型扩展位置；
- Seat/Sit 需要对应内容与交互数据时单独启用，不因 MovementState 中存在 seat 字段就默认支持所有地图。

Mob 的 stationary/ground/free 是现有 Mob 专有运动定义，不强制映射为 Avatar 的 Land/Airborne schema。首批 Mob 运动只验证已选 2230108 的普通攻击/站位行为，不据此冻结通用 Mob AI 运动。

## 现有代码依据

- `systems/adventure-map/movement-sim.mjs`：确定性状态转换、20ms 业务步长、Foothold 支撑、空中速度积分、跳跃/下落、接触历史与座位状态。
- `systems/adventure-map/movement-step.mjs`：按 MapEnvironment 选择陆地/水域路径，并协调 Rope 捕获与攀爬状态。
- `systems/adventure-map/movement-rope.mjs`：独立 Rope 接触、攀爬、离绳和跳离处理。
- `systems/adventure-map/foothold-collision-plan.mjs`、`rope-collision-plan.mjs`：渲染无关的地图空间定义与查询。
- `systems/adventure-map/movement-config.mjs`：当前 Adventure 从 physics.default 派生并验证运动常数；通用 Avatar 最终配置仍须由宿主提供，不能把该产品默认记录当作装备/Buff 合成器。
- main 的 M8.6 MobSkill slow/ seal/ stun 通过玩家控制会话与 movement intent/active control 路径协作；它证明临时控制不应被误建模为基础物理属性加成。其 80% 等具体比例和各模式规则是产品采用，不是 CMS079 通用默认。
- `systems/adventure-map/portal-arrival.mjs` 与 `contact-geometry.mjs`：到达位置、运动初始化和连续接触历史需要明确处理。
- 当前 Avatar 状态仍分散在 FieldState.player 与 movement authority；Mob 使用自己的 motion 结构。因此这是要抽取的共同能力边界，不是声称已经存在统一 Actor Movement 对象。

## 079 / 062 / OpenMS 证据边界

- CMS079 已有特定 Foothold、Rope、部分运动与到达行为证据；G40 仍为部分闭合，不将所有 Movement 机制标为原版已恢复。
- GMS062 的物理和角色状态函数用于核对候选数据流；未通过语义审查/parity 的 RAW-draft 不作为冻结数值来源。
- OpenMS 的物理、Rope、Teleport 和固定步进用于工程交叉验证；其数值和规则不自动成为 CMS079 默认。
- 20ms 是当前 Adventure 兼容 profile 的采用，不要求所有调用方都采用相同模拟频率。

## 首批验收条件

1. 同一个 Avatar 从 Handler 输入推进地面行走、跳跃、空中运动、Foothold 落地和 Rope 攀爬，位置/速度/接触状态只有一个权威来源。
2. 运动配置更新在正确边界生效，不重写既有位置、速度或已经发生的跳跃。
3. MapEnvironment、Foothold 和 Rope 决定空间约束；RenderNode 或图片资源不参与运动权威。
4. 同图瞬移重置 sweep/contact 历史；目标位置的后续真实接触仍能正常建立。
5. MovementState 与 ActionState 分离；动作资源缺失或 Renderer 更新失败不会使运动状态回滚或改写。
6. Avatar 与 Mob 可以通过共同运动语义观察，但保留各自状态 schema 和运动策略。

## 后续待定

- 通用 MovementProfile 的最小参数集合及不同 MapEnvironment 的能力扩展。
- Airborne、Climbing、Swimming、Seat 等状态在其他内容源下的兼容边界。
- 运动控制限制与技能占用的仲裁/优先级。
- GMS062 候选物理函数的逐项 parity 及 CMS079 尚未闭合运动声明。
