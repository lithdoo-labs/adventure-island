# ADR-007：最小 Map 内容定义与引用闭包

状态：PROPOSED — 内容模型基线，待导出与运行验证  
适用范围：MapDefinition、SpatialDefinition、MapInteractionDefinition、PopulationDefinition、MapPresentationDefinition、最小双地图 Profile  
依据：MINIMAL-FSDB.md 第 2–4、8、11、13、14 节；DESIGN.md 第 17、31、33 节；ADR-006；Adventure Island main 的地图、Portal、Mob plan 与 NPC plan 实现

## 背景

ADR-006 已确定 MapInstance 的五个内部领域及其所有权。下一步需要明确安装内容如何表达这些领域，而不把运行状态、Adventure 产品 Plan 或 Renderer 树塞入 MapDefinition。

现有最小 FSDB 提案已识别两张地图（222000000、222000001）的 Map/Foothold/Rope/Portal 来源、内容资源及缺少原生 Mob Placement 的事实。main 的多地图实现也表明 bootstrap key 只是兼容读取别名，稳定地图身份必须使用 mapId。M8.7 的 NPC 显示需要可选 Presentation 内容域；它不能成为逻辑地图内容或 Mob Snapshot 的强制依赖。

## 决策

**MapDefinition 是稳定 mapId 的内容根；空间、交互、人口和表现定义分开引用；运行实例和状态不进入内容定义。**

内容分为五个可独立版本化的部分：

1. MapDefinition：地图身份、来源、兼容戳及各定义引用。
2. SpatialDefinition：WorldBounds、Foothold、按能力选择的 Rope/Ladder、环境和可选空间能力。
3. MapInteractionDefinition：PortalDefinition 与 EntryPointDefinition，使用 mapId + 局部稳定 identity 建立连接。
4. PopulationDefinition：MobSlotDefinition、SpawnRule 与 MobTemplate 引用。
5. MapPresentationDefinition：可选的地图布局、NPC display、Static Obj、VisualFlow 和 WorldDepth 输入。

这些部分可以由同一内容包承载，但身份、兼容戳和运行状态语义不合并。

## 核心规则

### MapDefinition 与身份

- MapDefinition 使用稳定 mapId；bootstrap key 不成为 MapIdentity。
- MapInstance identity/generation 与 mapId 分离。
- MapDefinition 只引用不可变定义，不保存 Avatar、Mob、Slot occupancy、PortalState、NPC phase、RenderNode 或 Renderer/DOM 状态。
- 逻辑兼容戳覆盖空间、交互、人口及影响逻辑解释的 adoption/adapter 输入。

### SpatialDefinition

- Foothold/Rope 等局部 ID 只在所属 mapId 内有效。
- 运行时空间索引、路线和查询结构可以派生，但必须由锁定输入和采用规则重建。
- 地面 profile 不因源中存在 Rope 就自动承诺攀爬；portal-roundtrip profile 若要求自然攀爬，必须闭合 Rope、运动能力采用、身体动作与资源。
- 不从图片尺寸、origin 或表现锚点推导碰撞/支撑几何。

### PopulationDefinition

- MobSlotDefinition 表达出生空间与约束；SpawnRule 将 Slot 与已准入 MobTemplate 关联。
- 首批一个 Slot 一个默认 Template，maxAlive=1；复杂模板池、动态 Slot 与波次系统暂不纳入。
- Slot occupancy、出生代次和当前 Mob Identity 属于 MapInstance 的 SlotState，不进入内容定义。
- 当前两图没有原生 mob.Placement；试验 Slot 必须是带独立 identity/version/sourceType 的 fixture overlay，不伪造原生 sourceIndex。
- 候选 fixture anchor 选为 map 222000000 的 (45,333)，Foothold (layer 5, platform 0, id 312) 中点；这是静态 source geometry 候选，身体净空/碰撞/运行 Spawn 仍待验证。

### MapInteractionDefinition

- PortalDefinition 使用 mapId 内稳定 portalId，同时保留原始 sourceOrder/source identity。
- Portal 的目标使用 targetMapId + targetEntryPointId，不引用 bootstrap key 或目标 MapInstance。
- 源 pn 可能重复，不作为全局唯一身份；目标 tn 必须在目标地图解析为唯一 EntryPoint。
- 包外目标、歧义、缺失入口明确标记不可用或拒绝，不删除/改写原始源行，也不回退默认出生点。
- Portal 视觉资源是可选 Presentation 依赖，不决定逻辑连接是否存在。

### MapPresentationDefinition

- Presentation 是可选内容域，可关闭而不影响逻辑 Map/Actor/Movement/Combat。
- Presentation 使用独立兼容戳；纯显示变化不应无条件使 Mob/Map Snapshot 失效。
- 启用 Presentation 后，其声明资源必须闭包；运行时可选消费者失败不能改变逻辑事实。
- NPC display 不进入 Actor、MobSlot、Gameplay MapObject 或碰撞/交互资格。
- WorldDepth 只产生表现排序，不改变身份、位置、碰撞或所有权。

### 版本与快照兼容

- Map logical compatibility stamp 覆盖会改变空间、Portal 到达、人口和 Gameplay 状态解释的输入。
- Presentation stamp 覆盖布局、NPC display、VisualFlow、显示采用及其资源版本。
- MobTemplate stamp 覆盖所选动作、运动/行为、普通攻击、可选 MobSkill binding 及其资源版本。
- MapSnapshot 兼容性按实际参与逻辑的定义戳判断；纯显示 sidecar 独立验证，miss 不丢弃有效逻辑快照。
- 本 ADR 不冻结具体 hash 算法、序列化格式或缓存策略。

## 首批内容范围

Ground profile：
- Map 222000000 与 222000001；
- 两图 Foothold、MapEnvironment 和已选择的 Portal/EntryPoint 逻辑；
- 222000000 上一个显式 fixture MobSlot；
- MobTemplate 2230108 与其已选普通攻击闭包；
- Presentation 可关闭；
- 不要求 Rope 自然往返能力，除非选择 roundtrip profile。

Portal-roundtrip profile 是额外能力组合：
- 增加所需 Rope 内容和攀爬采用；
- 增加 Avatar 身体动作/资源；
- 分开验收自然操作往返，不能用直接修改位置替代。

## 当前静态候选证据

- 两图 Foothold 分别为 376/18 条；无重复局部 ID、悬空 prev/next 或零长度段。
- map0 的 2 条、map1 的 4 条 Foothold 具有 VR 外端点；候选 SpatialDefinition 保留它们，并明确 VR 不是硬裁剪边界。
- 2230108 选中 21 条 ActionFrame、1 条普通攻击、1 条攻击表现帧，合计 22 个不同逻辑资源 key。
- 证据和 SHA-256/source Git blob pin 位于 examples/minimal-map-content-v0；未执行 PNG 解码、资源准备或运行验证。

## 验收条件

1. 两份 MapDefinition 由 mapId 唯一识别，bootstrap alias 不参与逻辑身份。
2. Foothold/Rope 局部身份在 mapId 范围内唯一，引用无悬空。
3. Portal 通过 targetMapId + targetEntryPointId 解析；重复 pn 不导致身份冲突。
4. 包外 Portal 保留源事实并显式标记不可用。
5. fixture Slot 有独立来源身份，且合法出生点通过真实空间几何校验。
6. SpawnRule 指向存在且兼容的 MobTemplate；Slot 占用状态不写入内容。
7. Presentation 关闭时逻辑 Map 仍可装配；启用时资源闭包独立验证。
8. 纯 Presentation 变化不改变 Actor 身份、碰撞、Mob 逻辑兼容戳或有效 Mob Snapshot。
9. 两图往返保持同一 Avatar；自然 Rope 往返只在 roundtrip profile 中验收。

## 后续待定

- 候选 fixture Slot (45,333)/Foothold 312 的 Mob 身体净空、碰撞和运行 Spawn；
- EntryPoint 的最小空间约束字段与 Portal 到达校验；
- Map logical compatibility stamp 的精确输入规范；
- Presentation 与逻辑空间之间需要共享的最小锚点表达；
- 首批 MobTemplate 的具体内容字段与运行能力闭包；
- 是否需要多 Slot/模板池、动态 Slot 或更复杂的 SpawnRule。

这些问题在实际导出和运行验证前保持开放；不以猜测坐标、产品 Plan 字段或提前冻结接口来填补。
