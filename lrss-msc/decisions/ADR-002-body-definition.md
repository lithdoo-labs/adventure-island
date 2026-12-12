# ADR-002：BodyDefinition、Appearance 与 Action 的边界

状态：PROPOSED — 可冻结为首批内容模型基线  
适用范围：Avatar、Morph、Mob 及后续 SummonedActor  
依据：DESIGN.md 第 16、21、29–31 节；AvatarPlan、Mob appearance、ContactPlan 与 Morph1001 源内容

## 决策

**BodyDefinition、AppearanceDefinition、ActionDefinition 与用途几何分开表达。**

它们可以由同一份源内容派生，也可以共享资源引用，但不能合并成一个“Sprite/Body”对象。

### BodyDefinition

描述 Actor 当前身体形态所支持的角色运行语义：

- 身体身份/形态身份；
- 可用动作集合及动作映射；
- 身体用途几何的引用或采用结果；
- 身体锚点及身体切换所需的兼容关系；
- 该身体支持的运动/动作能力约束（只表达模块执行所需的部分）。

BodyDefinition 不保存 Actor 世界位置、实际速度、HP、装备资格或形态业务期限。

### AppearanceDefinition

描述如何把身体和外观绘制出来：

- Avatar 部件、装备部件和表达部件；
- PartFrame、Resource、图集裁剪；
- origin、anchors、z-order、DrawOrder、LayerSlot、遮挡关系；
- 具体动画帧资源和可选表现资源。

AppearanceDefinition 不产生运动、碰撞或命中事实。图片宽高、origin、anchor 和图集裁剪框不能自动推导 Hurtbox 或地形碰撞。

M8.7 NPC 的 bodyClip 是纯显示 clip：它使用源 origin、flip、帧和资源绘制 NPC 身体，不代表 Actor BodyDefinition，也不提供 Hurtbox、ContactGeometry、Movement Collision 或动作占用。NPC 的身体显示相位由 MapPresentation owner 管理，不进入 Actor ActionState。

### ActionDefinition / ActionState

ActionDefinition 描述动作可用帧、播放模式、帧时长和表现引用；ActionState 是某个 Actor 当前动作及播放进度的运行事实。

ActionState 与 MovementState 正交。Movement 状态可以通过显式映射选择动作，但动作帧不能成为运动状态的权威来源。

### Geometry Definitions

几何至少区分：

- Body / Movement Collision：身体与地图运动/空间查询相关；
- Hurtbox：作为攻击目标时可被命中的区域；
- ContactGeometry：Actor 身体之间的接触区域；
- Hitbox：某次 AttackExecution 的攻击区域；
- Map Collision：Foothold、Rope、静态阻挡等地图几何。

底层可复用矩形、圆形和 sweep 算法；语义、资格和生命周期独立。几何可按动作帧变化，但“源数据缺失”“显式空集合”“不支持”“当前不激活”必须区分。

## 身体选择与安装

- Avatar 的当前 BodySelection 由外部业务决定；模块负责校验支持性、准备依赖并在有效边界安装。
- Morph 是一种 BodyDefinition 选择/替换来源，不是普通装备部件。
- Riding 可组合 Avatar 与 Mount 的身体表现和锚点，但骑乘的运动/碰撞语义须显式定义，不能仅通过 RenderNode 合成得出。
- Mob 的身体定义来自 MobTemplate；其动作和几何采用独立于 Avatar 的内容格式。
- Body 准备期间保留当前有效身体；新请求取代旧请求后，旧准备结果不得安装。
- 身体安装不重置世界位置或实际速度，除非显式的运动/位置转换规则要求；几何变化需要重新验证受影响的空间关系。
- 可选特效准备失败不撤销身体安装；必需身体资源或必需几何缺失时拒绝该次安装。

## 现有代码依据

- `components/cms-actor/src/avatar-model.mjs` 定义 AvatarPlanV1：动作、帧、层、origin、anchors、资源版本、绘制顺序和纸娃娃布局。
- `components/cms-actor/src/adventure-adapter.mjs` 通过 Part、PartFrame、Resource、DrawOrder、LayerSlot 和资源图集生成 AvatarPlan；部件锚点解析与最终绘制顺序是不同过程。
- `systems/adventure-map/contact-plan.mjs` 将源帧主框与额外接触矩形分别解释，并显式记录 `source-absent`；该接触几何不等于 AvatarPlan 的图片边界。
- `systems/adventure-map/skill-presentation.mjs` 当前把 Morph 选择、表现过渡、业务期限及部分运动加成耦合在一起；抽取时须把业务期限/属性计算外移。
- `components/ms-mob/src/validate.mjs` 以 Mob 自身动作/帧/资源 schema 校验表现输入，说明 Mob 不必复用 Avatar 纸娃娃 schema。
- main 的 `components/ms-npc` 与 `systems/adventure-map/npc-plan.mjs` 使用独立 NPC 显示计划；其 BodyClip/NamePlan/MarkerClips/ScreenPlan 是非 Actor 呈现数据，不得并入 Avatar/Mob BodyDefinition。

## 079 / 062 / OpenMS 证据边界

- CMS079 的源帧与动作证据可用于具体身体/几何采用，但缺失帧不能通过图片推测补齐。
- GMS062 可用于检查身体锚点、帧和几何的候选消费路径；RAW-draft 不能作为最终语义证明。
- OpenMS 的身体、纸娃娃、骑乘与 hitbox 结构可作工程参考，不等于 CMS079 的身体规则。
- 首批普通 Avatar 的站立/趴下身体框是明确的 OpenMS-reference product adoption，不得标记为 CMS079 原版事实。
- Morph1001 的 58 个逻辑帧、52 个资源 key 是当前所选内容的静态核对结果，不等于资源解码或运行通过。

## 首批验收条件

1. 普通 Avatar 的纸娃娃部件可按锚点、遮挡和图集数据正确组合；资源缺失时可定位失败，不生成虚假几何。
2. Morph1001 的五项动作完整加载，58 个逻辑帧所引用的 52 个资源均闭包；跨目录 UOL 引用正确解析。
3. 同一身体动作帧可分别提供表现帧与对应用途几何；缺失几何不会被图片尺寸替代。
4. 身体切换准备期间旧身体继续有效；过期请求不能覆盖新身体或更新的 MovementConfig。
5. 切换动作、表现重建或 Renderer 故障不会反向修改 Actor 的运动/碰撞状态。

## 后续待定

- 首批 BodyDefinition 中哪些用途几何需要逐帧，哪些可以采用稳定身体默认值。
- Riding 是否作为 BodyComposition 的独立扩展能力。
- 身体变化后，对当前 Foothold、Rope 或 Contact 的具体重验证策略。
