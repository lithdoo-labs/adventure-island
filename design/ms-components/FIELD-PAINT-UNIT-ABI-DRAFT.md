# Field Paint Unit 共享定义与 M8 候选合同（Draft）

> **状态：2026-12-01 候选合同已有 M8.2 有界实现 / NOT FROZEN。** Mob、Morph、数字、效果和信息块已接入严格 Validator、投影与浏览器验收；这不构成正式 ABI 批准。完整结果见 [M8.2 Evidence](../roadmap/M8.2-COMPLETE-RUNTIME-EVIDENCE.md)。
> **组件不做 Schema / ABI 版本协商**：不添加 `formatVersion`、`schemaVersion` 或兼容分支。`sceneEpoch` 是 M8 运行时隔离身份，可由 key、ownerRef 或 retained data 关联；它不是 Schema 版本，也不扩展 LoomRealm 顶层字段。字段调整同步当前文档、Validator、投影和测试。
> **平台资源身份例外**：`ResourceRef.contentVersion` 是 LoomRealm `resource(databasePath, namespace, key, expectedContentVersion, { signal })` 所要求的 Content 内容身份/完整性参数，不是组件 Schema 版本，不得删除。三字段 ResourceRef 通过明确的应用资源绑定补齐 `databasePath`，不省略平台实际参数。
> 场景层级见 [Field Component Tree](./FIELD-COMPONENT-TREE-DRAFT.md)，M8 范围与状态所有权见 [M8 总体设计](../architecture/M8-RENDER-AND-SKILL-RUNTIME-DESIGN.md)；OpenMS 深度参考见 [World Rendering Architecture](./WORLD-RENDERING-ARCHITECTURE-DRAFT.md)。
> 内容与平台边界分别见 [FSDB 内容模型](../content/FSDB-CONTENT-MODEL.md)、[Field 投影管线](../architecture/FIELD-PROJECTION-PIPELINE.md) 和 [LoomRealm 运行时与渲染架构](../architecture/LOOMREALM-RUNTIME-AND-RENDERING.md)。本 ABI 只接收投影后的 presentation state，不直接承载 FSDB record。


## 0. LoomRealm attrs / data / event 通道

| 通道 | 传输与接收方式 | 保留语义 | 适合承载 |
| --- | --- | --- | --- |
| `attrs` | string map；WebProjector 通过 `setAttribute` / `removeAttribute` 更新，组件通过 `observedAttributes` / `attributeChangedCallback` 响应 | 当前值保留在 RenderNode 中，新投影可恢复 | 简单标量、坐标、显隐、排序 |
| `data` | plain JSON object；WebProjector 调用 `receiveRenderData(fullCurrentData)` | retained state；回调收到完整当前 data，不是本次 Patch | 图片资源引用、绘制记录、Clip、布局 |
| `RenderEvent` | 独立瞬时消息；调用目标组件的 `receiveRenderEvent({ name, data })` | 不写入 retained state，不缓存、不保证重放 | 明确允许丢失的纯视觉脉冲；M8 技能、形态及有效反馈的主要恢复路径是 retained state |
| `emitCustomEvent()` | Web Presentation API v3 的可信发布出口；boolean 路径经 Session Events，`broadcast: "top-frame"` 精确投递接受时的 Top Frame | Framework 绑定来源并检查 currentness；不是 RenderEvent ACK，也不是视觉完成回报 | 仅在明确需要反向业务输入时使用，业务另行校验意图 |

- `RenderDomain.update()` 对 data 的顶层成员做 retained 更新；但 `receiveRenderData()` 接收更新后的完整 data 对象，不接收局部 Patch。
- attrs 没有 `receiveRenderAttrs()` 回调；属性变化通过 Custom Element 标准 attribute lifecycle 处理。多个相关 attr 依序写入时，组件应合并读取完整当前值，避免观察中间组合状态。
- RenderEvent 按精确 `targetKey` 投递，不等同于 DOM bubbling。持久状态必须通过 attrs/data 表达，不能依赖 Event 恢复。
- 当前 v3 已退役旧 InputGate / `input.*` 路径。`channel` 是发布选项，不能退回固定广播 channel 加 `data.channel` 的过滤方案；相关源身份和目标 Frame/Activation 由平台绑定，组件不可伪造。

## 1. 范围与上游传输契约

既有基础范围为 ms-scene-view、ms-map-back、ms-map-batch、ms-world-item、ms-map-object、ms-portal-visual。M8 将共同身份、时间和资源原则用于 Avatar／Action 扩展及新增 Mob、Morph、数字、效果、信息块；各类素材结构仍由单组件合同定义。

每个节点均使用 LoomRealm 固定五字段 RenderNode：`key / tag / attrs / data / children`，其中 attrs 仅 string → string，data 为 plain JSON object。不允许传入 HTMLElement、Canvas、ImageBitmap、函数、Uint8Array、URL capability、WZ/FSDB 路径或二进制。LoomRealm 管理 Light DOM 与 key 生命周期，业务组件管理私有 Shadow DOM/Canvas/图片。

- `RenderDomain.update` 对存在节点只改变 attrs/data 的**顶层成员**，不能通过该 API 改 children、key 或 tag；组件的 `receiveRenderData` 始终接收完整当前 data。结构增删、body tag 切换与重排使用 RenderDomain.replace()；不得假设已有单节点 append/remove 公共 API。
- 首次投影可能先 connected、再 attrs、最后 receiveRenderData；因此 connectedCallback 不能直接把空壳当合法视觉对象。数据交付失败不会被 WebProjector 无条件重试；必须维护明确的 pending/invalid/ready 局部状态。
- 同 generation 的 carrier replacement 可以复用同一 live HTMLElement；结构相等的 data 不保证再次触发 `receiveRenderData()`。组件须保存当前合法输入，并在重连/资源恢复时按当前相位恢复，不能依赖重复数据回调重建业务状态或重播效果。
- 同一 wire Domain 生命周期内已移除 key 不得复用；同一存活 key 不得改变 tag。场景切换选择 stable scene root key + 全新子节点 key，或全新 root，需明确生命周期；绝不能删除后原位复用同一 key。
- 组件不能修改被 LoomRealm 管理的 host attrs、受管 Light DOM children 或其顺序，也不能创建/删除其他 RenderNode。可以更新**自己的 Shadow DOM/CSS style 私有呈现状态**。
- Render commit 原子 ≠ 各组件图片解码/Canvas 帧原子。跨组件场景转场的可见性门闩属于未完成的集成设计，而非 LoomRealm 现成 ProjectionBatch。

## 2. 共同字段规范（既有约定与 M8 增量）

### 2.1 attrs 数值、显隐与 stack

通用 attr 名称：

| 字段 | 类型 | 值与语义 |
| --- | --- | --- |
| `stack-rank` | 必需 string（World Paint Unit） | 规范正整数十进制，无前导 0，范围 1..2147483646，投影已结合 worldDepth 和 tieOrder；非 scene root；css z-index |
| `visible` | 必需 string（有视觉表面的标签） | 精确 `true` 或 `false`；false 只隐藏呈现，不等于游戏对象被销毁 |
| `world-x / world-y` | 需要世界位置的节点 | 非指数有限十进制 string，坐标单位为游戏世界像素；不预减 Camera |
| `view-x / view-y` | Back 专用屏幕定位 | 非指数有限十进制 string，Viewport 内容坐标；已经由业务 Render Projection/背景布局数据计算 |
| `camera-x / camera-y` | scene root 专用 | 非指数有限十进制 string，世界 Camera 左上角；只在共同 World Plane 应用一次 |

有限十进制字面量只接受 `-?(0|[1-9][0-9]*)(\.[0-9]+)?`，必须再检验 Number.isFinite；负零不合法。实际坐标范围和速度上限由容量测试确定。`stack-rank` 是在当前 World Domain **所有直属 Paint Units 间唯一的整数**；相等 depth 的对象也必须获得不同 rank，避免依赖 DOM 加载顺序。它不是 CMS079 原始 worldDepth，不是 LoomRealm Domain zIndex，不是 CSS 32 位之外的无限精度值。超出容量必须由投影端显式处理，不能静默压缩成相等 z-index。

所有定义了 attrs 闭集的节点不接受未声明的项目 attrs；字段集合需要调整时，直接修订对应组件文档与实现；不引入 Schema 版本协商、兼容分支或迁移。CSS 用于 DOM 宿主排序时必须保证对应 element 是同一 stacking context 的**可比较兄弟 Paint Units**；局部 Shadow DOM 不得跨父级插入地图像素。

### 2.2 JSON ResourceRef

~~~ts
type ResourceRef = {
  namespace: string;
  key: string;
  contentVersion: string; // sha256: + 64 lowercase hex
};

type SourceRect = { x: number; y: number; w: number; h: number };

// 一个可裁剪图片：Canvas 源页尺寸与裁剪区域均可在 decode 后复核。
type ImageRegion = {
  resource: ResourceRef;
  pageWidth: number;         // positive integer
  pageHeight: number;        // positive integer
  source: SourceRect;      // non-negative xy; positive wh; fully inside page
};

type StaticDraw = {
  origin: [number, number];  // logical image anchor measured in source pixel space
  flip: boolean;
  opacity: number;           // integer 0..255, convert to alpha /255 at paint
};
~~~

来源图片与图集页均通过 `WebPresentationContext.resources.resource(databasePath, namespace, key, contentVersion, { signal })` 获取 Uint8Array bytes、mime 和 contentVersion。`databasePath` 是安装内的逻辑数据库选择参数，不是宿主文件系统路径或 URL；三字段引用只有在应用资源绑定明确选择数据库后才可读，禁止猜测默认库或跨库回退。资源身份及去重键必须包含绑定后的数据库、namespace、key 和 contentVersion。

只允许安全类型的可解码图片，拒绝版本不一致、尺寸不符与非法裁剪矩形。资源 ID 不得替换为私有 URL/path。当前共享读取池不等于共享 decoded-image cache；取消一个消费者的等待也不能假定底层共享读取已终止，迟到结果仍需按本地生命周期与完整资源身份校验。

几何字段：坐标/原点为有限数；SourceRect、声明页尺寸必须是整数；opacity 仅 0..255；默认不允许静默转换或 trim。所有 optional 字段都在各自 schema 中明确；所有 JSON schema 默认**拒绝未知字段**。

### 2.3 两种坐标路径

普通世界 Paint Unit：
~~~text
world position + local origin → world-plane
world-plane CSS transform(-camera-x,-camera-y) → viewport
~~~

Back 视觉 Paint Unit 可能使用与普通 Map Obj 不同的视差/滚动和 viewport-relative 定位。初版选择在 attrs 中显式提供 `view-x/view-y`（已经过当前 Camera/背景布局求值的屏幕位置），其宿主在共同 World Plane 内必须**抵消** scene 的 -Camera 变换，即 world-plane local position = view position + camera offset，避免被扣两次 Camera。该值更新路径必须经真实 CSS/Canvas 测试；不是声称 OpenMS GMS083 Back 与普通 Obj 拥有相同坐标变换。

### 2.4 M8 身份与场景隔离（候选增量）

下表是逻辑合同，不是所有节点都必须重复的字段表。编码可以通过已有 key、ownerRef 或 retained data 表达，完整 attrs/data 闭集需在实现前明确。

| 身份 | 用途 | 不替代 |
| --- | --- | --- |
| `visualInstanceId` | 一个世界视觉实例；替代当前宿主仅支持 Actor 的窄身份模型 | 模板 ID、业务实体 ID、资源 key |
| `ownerRef` | 可选的业务主体关联，包含足够的 entity／generation 信息 | 可变业务对象、DOM 引用 |
| `sceneEpoch` | 隔离地图替换前后的呈现与异步工作 | LoomRealm Domain generation、schemaVersion |
| `actionInstanceId` | 同名身体动作本次播放的身份 | 每帧计数或资源版本 |
| `formInstanceId` | 本次变身状态身份 | 当前身体 RenderNode key |
| `interactionId` | 接触、脚本测试或技能等一次交互 | 数字行号 |
| `castId` | 技能施放身份；技能场景下关联 interactionId | 每段视觉动画／每条数字 |
| `impactId` | 一次施放中的攻击触发／shot 身份 | castId 或数字出现时刻 |
| `damageLineOrdinal` | 某 impact 对某目标代际的一条真实伤害应用 | 数字排版行号、Canvas 帧号 |
| `outcomeId` | 已确定结果在传递、接纳和恢复时的幂等身份 | 重新抽样或追加一次伤害 |
| `lineIndex` | 一条视觉数字在其展示计划中的排版序号 | 业务伤害应用的触发器 |

去重与接纳在 Subsystem：技能结果区分 `castId / impactId / targetId / targetGeneration / damageLineOrdinal`；其他交互使用等价的 interaction 身份。相同业务伤害应用只接纳一次，同一 cast 对同一目标允许多个真实伤害应用。M8 测试死亡计数只累计被接纳的正伤害应用，第三次进入死亡；MISS、重复传递、数字创建或重绘不增加计数。一个多段技能可以在同次施放中达到第三次，怪物没有重启受击反应也不等于没有接受伤害。

玩家世界宿主可保持稳定，活动身体为 Avatar 或 Morph 的单个子类型。身体 tag 切换走 replace 并分配合法的新子 key，删除的 key 不复用。资源身份按 ResourceRef 保留，与身体节点 identity 分开。

### 2.5 M8 身体播放与样式（候选增量）

| 逻辑输入 | 共同约定 |
| --- | --- |
| bodyKind | avatar／morph／mob 的有限类型；投影选择对应组件，不让组件从 skillId 猜类型 |
| action／actionInstanceId | 已选动作及本次播放；同名新实例可重启，相位更新不得重启 |
| elapsedMs／frameIndex | 从同一权威时间派生；同时提供时必须一致，非法组合明确诊断 |
| expression 及其播放身份／时间 | Avatar 独立表情通道；Morph 不自动合成普通脸部层 |
| opacity | 与现有绘制约定一致，为 0..255 整数；身体范围与整个宿主范围区分 |
| tint | 明确的 RGB 三通道 0..255；wire 编排在组件合同中唯一确定，不接受任意 CSS filter |
| 帧／Clip 数据 | render-ready 内容，保留源 origin、帧序、资源版本与缺失语义 |

身体动作与业务迁移由 Subsystem 持有，Renderer 取样已投影状态。静态宿主移动不重发完整 Clip。Avatar 的层／锚点／slot 合成与 Mob／Morph 的 Sprite Clip 结构不同，共享工具不能合并成未经定义的同一数据形状。

玩家保护、表情、alert、闪灰与物理冲量分别建模；MISS 的保护不能省略，也不能用统一 `hurt` 状态覆盖施法。怪物伤害、`pushed` 门槛、反应期限、当前攻击及待触发攻击、反冲和死亡分别由 Subsystem 求值；组件收到的动作不负责再次裁决。证据与版本边界见 [受击、技能与形态来源核对](../references/M8-COMBAT-AND-FORM-SOURCE-EVIDENCE.md)。

缺 delay 的策略按内容类型和来源采用决策明确；不得从 OpenMS 的默认值、浏览器帧率或图片数量猜出 CMS079 动作时间。身体视觉 bounds 不能回填源碰撞矩形。

### 2.6 M8 短命反馈（候选增量）

数字与效果首版使用当前有效的 retained 实例描述。上游提供相位、持续时间、资源、位置与排序，Renderer 可以做无业务含义的局部取样。局部时钟与权威时间不能直接跨进程相减；重新连接时由上游投影当前相位，已过期反馈不从头补播。

- 每条测试伤害结果为 MISS 或已确定的 1..100 整数。批次保存明确的逐行结果序列；原版 MISS 在行间是否共享判定尚未闭合，不能由 Renderer 强制整批同结果或逐行重新随机。
- 真实伤害行可以对应多行反馈；每个反馈有独立视觉身份与排版 lineIndex。业务受击计数以 Subsystem 的伤害应用为准，不能从数字节点数量倒推。
- 数字、效果 Clip 帧数和 Hit 效果实例数彼此独立。超级变身本身不产生攻击结果。
- 到期组件可以停止绘制与释放私有资源，但不自行删除受管节点；上游实例清单用 replace 收尾。
- 数字计划分为待激活与已激活：每行到显示时间才采样其目标代际的当前位置和当前帧几何，激活后固定世界锚点。目标业务死亡与已有批次反馈分开；提前退役时保留同代最后姿态/几何供本批次收尾，这是 Loom 适配决定，不绑定重生目标。场景退役清理该场景反馈。
- 固定世界锚点、主体跟随与投影运动分别定义。跟随位置由 Projection 更新，组件不查询邻居 DOM；显示延迟不延迟或重新执行伤害。
- 人物 Morph 切换时，独立数字与名称不继承身体 flip／opacity／tint。
- 形态到期改变身体与后续施放资格，不隐含清空已接纳攻击的排队结果；取消由技能执行实例的已核对规则决定。
- 合批前先确认排序区间，再测量拓扑更新、画布像素和资源预算。

## 3. 组件状态机与错误分类

每个有视觉绘制内容的组件状态候选：

~~~text
constructed → pending input → valid input → loading resource → ready
                              └── invalid (hold/no paint; error diagnostic)
                    loading ────┴── failed (invalid image, missing, budget)
connected/disconnected → stop/rebind local clock and cancel/ignore stale work
~~~

- 新节点未完成 attrs/data 时不可绘制未授权默认图。
- 同一节点当前输入 的部分资源晚到时不得暴露不完整的静态批次；先在私有离屏目标完整绘制，再同步提交这个批次可见画面。
- 输入非法时清除/隐藏当前不兼容视觉；不能继续把旧输入图冒充为当前数据。当前节点输入下的非关键图像资源失败是否允许降级，由产品场景验收策略决定。
- 引入的局部 diagnostic 名称：`INPUT_INVALID`、`UNSUPPORTED_CAPABILITY`、`RESOURCE_MISSING`、`CONTENT_IDENTITY_MISMATCH`、`IMAGE_INVALID`、`RESOURCE_LIMIT`、`DEPTH_PLAN_INVALID`、`STALE_RENDER_RESULT`。这些是业务诊断**提案**，不是 LoomRealm wire Error code 或回写游戏状态。
- LoomRealm resource client 的真实异常码仍为 Content 层定义的 `CONTENT_NOT_FOUND`、`CONTENT_CONFLICT`、`CONTENT_INVALID`、`CONTENT_UNAVAILABLE`、`CONTENT_CANCELLED`；业务组件应映射/记录，不假设平台替游戏重试。
- 限制数组长度、Canvas 总像素、PNG 解码驻留等业务预算必须有限、配置化并可追踪；**本稿不伪造固定浏览器性能上限**。

## 4. 跨组件提交和深度排序

- 只有 Field Subsystem 的 Render Projection 决定 World 深度：静态 Tile/Obj、玩家、Mob、Morph 与独立效果／数字／信息块进入同一计划。静态来源、主体 Foothold、形态关系和已决定的效果策略先转换到共同排序空间，再生成每个独立宿主的唯一 rank。
- Canvas 内部多条 placement 必须构成对本阶段全部**可达独立**世界深度均安全的连续排序区间；对某个未来 Actor 的深度插入点不安全就切批或抽为独立 Obj。
- 静态 Canvas 批次中没有局部 Canvas 像素能越过其他兄弟 Paint Unit：不能给同一 Canvas 的前半图和后半图设不同 CSS z-index。
- 各 RenderNode 组件不可相互注册 Renderable，也不可自行重排 LoomRealm managed Light DOM；所有兄弟位置/排序由 Subsystem 投影并由 WebProjector 展示。
- 同一提交跨多个不同节点 attrs/data 没有提供保证可观察到原子画面的 WebProjector Canvas barrier。场景可见性/转换门闩尚须真实验证；Avatar 文档提出的 ProjectionBatch 仍是未实现的集成提案。

## 5. OpenMS 与 CMS079 来源边界

参考 pinned OpenMS GMS083 [client depth evidence](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/docs/client-evidence.md)、[StreamScene](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/rendering/stream-scene.js)、[EntityAnimation](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/rendering/animation.js)。GMS083 depth formula、renderer-serial tie-break、背景变换仅供行为参考；**CMS079 真值必须另行证据验证**，不能复制 OpenMS GPL-3.0 代码。

本轮按当前 gitlink `ab47fcb0b6b5ac9e20bf455a7efb55e201f7263e` 核对：[Render Update v1](https://github.com/lithdoo/loom-realm/blob/ab47fcb0b6b5ac9e20bf455a7efb55e201f7263e/doc/15-contracts/render-update-v1.md)、[Web Presentation API v3](https://github.com/lithdoo/loom-realm/blob/ab47fcb0b6b5ac9e20bf455a7efb55e201f7263e/doc/15-contracts/web-presentation-api-v3.md)、[反向事件路由](https://github.com/lithdoo/loom-realm/blob/ab47fcb0b6b5ac9e20bf455a7efb55e201f7263e/doc/10-architecture/web-presentation-custom-event-routing.md)、[PresentationResourceClient](https://github.com/lithdoo/loom-realm/blob/ab47fcb0b6b5ac9e20bf455a7efb55e201f7263e/packages/renderer/src/internal/presentation-resource-client.ts)、[WebProjector](https://github.com/lithdoo/loom-realm/blob/ab47fcb0b6b5ac9e20bf455a7efb55e201f7263e/packages/renderer/src/internal/web-projector.ts)。旧 v1 设计说明不覆盖当前资源签名和 v3 路由。

## 6. M8 同步实施与验证

新增类型的候选合同见 [ms-mob](./ms-mob.md)、[ms-morph](./ms-morph.md)、[ms-combat-number](./ms-combat-number.md)、[ms-effect](./ms-effect.md)、[ms-nameplate](./ms-nameplate.md)。这些文档不声明当前注册、Validator 或 PWA 内容闭包已支持它们。

进入相应实现切片时应同步：组件注册与脚本发布、world-item 子类型校验、完整字段闭集、资源收集／打包、身份与预算验证、统一世界排序以及实际 WebProjector 测试。旧源码只针对单个玩家的 rank 计划不能无审计地把新动态实例作为静态孩子。

关键验收包括：同名播放重启、两只同模板实例独立、Avatar/Morph 合法替换、逐行延迟激活后固定的数字锚点、主体跟随效果、玩家 MISS 保护、怪物反应期限内继续受伤、同一多段施放的第三次有效伤害应用致死、旧 sceneEpoch／generation 拒绝，以及不依赖重复 data 回调的离屏与 Snapshot 恢复。

来源缺失与准备失败继续准确记录；M8 测试命中结果不会关闭 CMS079 parity 缺口，也不会把缺源碰撞图补成真实身体框。历史 Evidence 的测试范围与结果保持原样。
