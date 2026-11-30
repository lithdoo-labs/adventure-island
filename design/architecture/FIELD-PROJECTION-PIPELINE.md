# Field 内容到画面的投影管线

> **状态：2026-11-30 M8 架构候选，未冻结。**
> 本文将现有 Field 管线扩展到 [M8 怪物、技能与变身总体设计](./M8-RENDER-AND-SKILL-RUNTIME-DESIGN.md)。M8 新组件、状态和策略仍待实现；既有 M2–M7 的事实不因文档更新而扩展。本文不冻结最终字段 schema、Canvas 数量或 `stack-rank` 编码。
>
> **M2 实测（2026-11-18）：** [`components/ms-map-adapter/`](../../components/ms-map-adapter/) 已对 `222000000` 实现纯数据管线 `MapFacts → ResolvedMapScene → OrderedDrawable[] → PaintUnitPlan[] → RenderNode candidate`，证据见 [M2-ADAPTER-EVIDENCE.md](../roadmap/M2-ADAPTER-EVIDENCE.md)。该实现不批准生产 ABI、Back type1–4 布局、Portal 视觉深度或 Canvas 预算。

## 1. 为什么需要独立投影层

FSDB、Subsystem state 和 Renderer component 解决的是不同问题：

- FSDB 保存“源内容是什么”；
- Subsystem 保存“当前游戏世界是什么状态”；
- Render Projection 决定“当前权威状态应呈现为什么树”；
- Component 决定“收到已解析呈现状态后怎样画”。

如果组件直接读取 FSDB，它就必须理解 WZ 路径、UOL、Foothold、Portal target、世界排序和缺失语义，Renderer 会变成第二个业务系统。投影层用于阻止这种泄漏。

## 2. 总体数据流

| 阶段 | 输入与产出 |
| --- | --- |
| 内容构建 / Content Loader | 构建期读取源 FSDB，验证记录与引用闭包并发布计划；运行时通过 Content capability 读取已发布计划与资源。指定 Skill/Morph/数字仍需定向补齐 |
| Adapter / Resolvers | 解析放置、动作、origin/anchors、遮挡、资源和技能视觉分支；产生有限的 render-ready 定义 |
| Field Runtime | 持有人物/怪物实例、Movement、FormState、SkillCastState、逐行伤害应用、独立受击反应及死亡阶段 |
| Render Projection | 从同一份状态产生身体、效果、数字和信息块；统一世界排序、静态分批与节点身份 |
| RenderDomain / Store / WebProjector | 提交 retained 树或已有数据变化，机械投影到受管理的组件树 |
| Custom Elements | 局部求帧、资源读取/解码、Canvas 与纯视觉取样；不提交技能、命中或生命周期结果 |

一次技能可产生身体动作、多个攻击触发和伤害行、多个效果和数字，以及目标受击/死亡的关联更新。`castId / impactId / damageLineOrdinal / interactionId / outcomeId / generation / sceneEpoch` 是应用侧关联，不是新增的 LoomRealm 顶层协议字段。伤害接受、反应动作与数字出现分别推进，不能由一个视觉回调合并决定。

## 3. 内容加载阶段

构建工具可以使用源 FSDB 文件；发布后的运行时内容和资源通过 Content capability 读取。资源调用是 `resource(databasePath, namespace, key, expectedContentVersion, { signal })`；其中 databasePath 是安装内的逻辑数据库选择。三字段 ResourceRef 须由显式应用绑定补齐数据库，不能把宿主文件路径、私有 URL 或隐式跨库回退暴露给组件。

加载结果至少应区分：

| 状态 | 含义 | 处理方向 |
| --- | --- | --- |
| `SOURCE-PRESENT` | 源 group/record 存在并可解析 | 继续验证 |
| `SOURCE-EMPTY` | 源节点存在但无记录 | 合法空集合或按产品规则处理 |
| `SOURCE-ABSENT` | 源节点本来不存在 | 不自动补空记录 |
| `RESOURCE-MISSING` | 记录引用的逻辑资源不存在 | 内容闭包失败 |
| `UNSUPPORTED` | 内容真实存在但当前产品未实现 | 阻止发布或显式降级 |

缺文件不能在没有 manifest/导入证据时自动解释为空集合。

M8 的内容准入按能力分别检查：Mob 身体、普通 Avatar 技能动作、Morph 身体、施放/命中效果和数字字形各有闭包。M8.1 只证明 Mob 四表已导入，不能把已审计的技能候选或历史 Morph 元数据壳当成当前可用资源。技能只准备三个指定入口及其实际可达分支，不因出现原始字段就开启完整职业或状态系统。

身体框 `source-absent` 保持缺失。显式指定目标的测试可以验证呈现和三次死亡策略，但不能据此宣称碰撞已恢复，也不能把图片边界写回为源身体框。


## 4. Adapter 输出原则

Adapter 可以解释 FSDB 关系和 CMS079 数据，但不拥有当前游戏状态。

### 4.1 地图 Drawable

候选中间记录：

```ts
interface ResolvedMapDrawable {
  stableId: string;
  sourceKind: "back" | "tile" | "obj" | "portal-visual";
  sourceOrder: number;
  worldX: number;
  worldY: number;
  sortKey: number;
  tieKey: string | number;
  bounds: { x: number; y: number; width: number; height: number };
  frames: readonly ResolvedFrame[];
  updateClass: "static" | "local-animation" | "camera-relative";
}
```

这只是说明所需信息，不是冻结 ABI。关键要求：

- placement 必须保留稳定 source identity 和 source order；
- placement 与 TileFrame/ObjFrame/BackFrame/HelperFrame 的关联在 Renderer 之前完成；
- sortKey 和 tieKey 由投影侧计算并可审计；
- component 不接收原始 WZ/UOL 路径；
- resource 使用 `{namespace,key,contentVersion}` 逻辑引用，并有显式 databasePath 绑定；读取、去重和迟到结果核对使用完整资源身份。

### 4.2 Avatar appearance

Avatar Adapter 负责：

- 从选中 Part 解析 action/frame；
- 处理 redirect 和 weapon stance；
- 输出已解析的 origin/anchors 和锚点依赖顺序；
- 计算并输出 zmap 绘制顺序；
- 根据 islot/vslot/smap 导出 priority/tag 等遮挡 metadata；
- 输出当前角色实际需要的有限动作和逻辑资源矩形。

`ms-avatar` 不读取 `avatar.Part`、`avatar.PartFrame` 或 `avatar.Resource` 表，也不根据装备编号自行查内容；它根据 render-ready origin/anchors、zOrder、priority/tag 在局部 Canvas 中执行布局、遮挡和绘制。

### 4.3 Mob 与 Morph 身体

- Mob 的模板、地图放置、运行实例和 generation 分离；组件只消费当前身体所需的已解析动作目录与投影状态。
- Morph 从独立形态内容解析。普通装备外观仍由人物状态保留，不将 Morph 包装成 body/head/equipment 组合。
- 每种身体显式定义动作映射与锚点：例如普通人物动作意图如何映射为目标 Morph 的实际动作名，必须经源目录核对。
- Mob/Morph 可复用 Sprite Clip 取样和资源工具，但不能把 Avatar 的纸娃娃 `ms-action` 当成所有实体的通用数据格式。
- 身体时间来自 Subsystem，离屏释放/重建不重新开始动作。原数据缺 timing 的处置按对应能力的来源决定，不套用跨版本默认值。

### 4.4 指定技能的呈现定义

M8 以超级变身、金手指、潜龙出渊为有限入口。参考 ID 分别为 `5121003 / 5121004 / 5121001`，CMS079 的名称、动作、形态和分支仍需定向对账。

每条 SkillPresentationDefinition 至少提供：

1. 可用身体类型、来源技能与形态能力准入、已解析身体动作；
2. 释放/命中/转换等视觉轨道及资源引用；
3. 每个轨道的起点、锚定方式、朝向、世界排序关系和寿命；
4. 攻击触发、真实伤害行及反馈映射，测试数值提供器只替代数值结果；
5. 技能专属受击处理，以及目标死亡、变身到期和跨图分别适用的取消或收尾规则。

潜龙的 `tile`、金手指的 `mob` 等源分支必须纳入内容审计；现有参考不足以把节点名称直接解释为平铺或目标变形。需要空间重复时由投影给出明确、有界的放置集合，经排序和预算验证后才选择合批。

效果资源的动画帧只提供呈现时间，不能单凭某个画面出现或结束推导业务命中。测试触发时点缺少目标证据时应作为显式产品配置，保留其来源类别。

金手指的来源准入需要表达超级变身 `5121003` 的技能状态及 Morph 能力，不能仅凭当前存在一个 Morph 组件放行；潜龙出渊仍检查其身体动作、武器和范围准备条件。形态结束与已排队 shot 的生命周期分开，禁止统一取消旧形态所有未提交结果。具体事实和未闭合项目见 [受击、技能与形态来源核对](../references/M8-COMBAT-AND-FORM-SOURCE-EVIDENCE.md)。

## 5. 世界排序

### 5.1 CMS079 已闭合事实

当前 source-of-truth 已提供：

- Tile key：`z + 10*(layer*3000-zM)-1073721834`；
- Obj key：`layer*30000+z-1073739824`；
- ordered-tree comparator 与 equal-key 确定性二级比较；
- Avatar 插入 key 与 Tile/Obj 使用同一 `-2^30` key family；
- Avatar 局部 zmap/smap 顺序与世界顺序相互独立。

这足以支持“所有世界 Paint Unit 进入同一确定性序列”的架构结论，但不自动决定 CSS `z-index` 的具体编码。

### 5.2 投影步骤

候选流程先将 FSDB 事实转换为 CMS079 规范化深度键和确定性二级键，再排序全部 drawable records，按插入区间切分 Paint Unit，最后生成安全整数 stack-rank 与权威同级顺序。

Renderer 只消费最终排序结果，不能读取 Foothold 或 sibling DOM 再做 y-sort。

M8 需要将现有 [单玩家插入计划](../../systems/adventure-map/movement-render-projection.mjs) 扩展为多实体计划：玩家身体、多个 Mob、独立效果、数字和信息块共同排序。Morph 替换身体时沿用同一人物世界位置与排序，不生成第二个玩家实体。

来源采用决策里的普通 Mob `29991 + …` 是相对公式；进入当前包含 `-0x40000000` 基值的键空间前必须显式转换并核对字段映射。类型各自的局部渲染器只消费最终 rank。数字/效果/名称的插入关系作为产品呈现规则记录，不自动借用其他版本常数。


## 6. Static Batch Planner

Static Batch Planner 属于内容准备或 Render Projection，不属于 `ms-map-batch` Custom Element。

### 6.1 安全条件

一个静态 Canvas batch 中的记录必须在最终绘制序列中连续，并且当前启用能力的所有可达独立 Paint Unit 都不需要插入其内部。

例如最终顺序为 A、B、动态身体、C 时，不能把 A/B/C 画进同一个 Canvas 后只修改 Canvas 的 CSS z-index；至少需要在动态身体插入点拆成 A/B 与 C 两段。

### 6.2 切分维度

候选切分顺序：

1. 先按完整世界顺序排列；
2. 在可达动态深度插入点切开；
3. 再按 region、资源驻留和 Canvas 像素预算切分；
4. 为每个 batch 产生独立 identity、world bounds 和 placement list；
5. 通过真实 profiling 调整，而不是预设固定 Canvas 数量。

### 6.3 不变量

- 一个 placement 只能属于一个 Paint Unit；
- batch 内绘制顺序必须完整确定；
- 异步资源到达不能改变排序；
- batch 分裂后新节点使用 fresh key；
- Camera 移动不重新规划 batch；
- Canvas 大小与数量是性能选择，不是地图 layer 数量的直接映射。

## 7. Field Runtime 权威状态

| 状态域 | 权威内容 | 生命周期范围 |
| --- | --- | --- |
| PlayerState / MovementState | 人物身份、装备/普通外观、位置速度、接触与动作意图 | 玩家；场景切换按现有事务迁移 |
| PlayerHitState | 有符号保护或等价语义、独立表情、alert 和闪灰相位；物理冲量交给 Movement | 玩家；不替代身体动作或技能阶段 |
| FormState | 当前形态、来源技能与能力、formInstanceId、开始/结束时间、动作映射 | 玩家；M8 跨图保留剩余权威时间 |
| MobPool / MobLifeState | 地图局部实例、generation、有效正伤害应用次数、死亡阶段 | 地图实例池 |
| MobReactionState | pushed 判定、反应期限、反冲运动，与当前动作及待触发攻击分开 | 当前怪物代际 |
| SkillCastState | castId、施放者/形态、时间线、impact/shot、目标、逐行结果和取消原因 | 当前场景中的一次技能施放；不以形态结束统一退役 |
| HitOutcome / 伤害应用记录 | interaction/cast/impact、目标代际、damageLineOrdinal、outcomeId、MISS/测试值及接纳结果 | 数值生成后固定；业务接纳只执行一次 |
| FeedbackPlan / 呈现实例清单 | 待激活反馈及其目标代际、激活时刻；激活后固定锚点、视觉身份和年龄 | 对应场景/结果或主体关联，和业务伤害生命周期分开 |
| Camera / PortalTravel | Camera、目标地图准备、提交 token 与失败 | 现有 Field 事务 |

这些状态属于 Subsystem，组件只保存副本与局部资源状态。测试 RNG 由可配置策略拥有并支持 seed/固定序列；Renderer 不能重新掷骰。

M8 测试策略按总体设计生成双向 `MISS` 或 1–100 数值。技能去重身份覆盖 `(castId, impactId, targetId, targetGeneration, damageLineOrdinal)`；其他交互使用等价身份。每个被接纳的正伤害应用累计一次，第三次进入 dying，同一多段施放可以达到第三次。MISS、传递重试、数字节点或动画帧不增加次数。怪物受击反应期限不阻止伤害；新反应还要检查 pushed、hit1 和当前攻击等条件，不能让显示次数决定测试死亡。

玩家 MISS 仍进入保护期；普通闪灰、受击表情与物理冲量有各自条件。怪物 MISS 可以更新名称显示及仇恨相关状态。正伤害、反应、攻击继续和死亡是独立结果，不能统一由 `hurt` 阶段覆盖。死亡后拒绝新的业务伤害，同时保留同一已生成批次仍有效的反馈计划；不得将它们重新归属给重生代际。

## 8. Render Projection 输出

### 8.1 Scene root 与世界宿主

`ms-scene-view` 继续消费场景身份、Camera、ordered direct children 和 retained 显隐。地图 Paint Units 与 `ms-world-item` 是同级可比较单元。

| 视觉载体 | 投影输入 | 主要更新 |
| --- | --- | --- |
| 既有 Map Back/Batch/Object/Portal | 已解析内容、资源、世界 rank | 视图/局部动画或必要属性更新 |
| `ms-world-item` | 视觉实例身份、可选归属、锚点、世界坐标、rank、visible | 位置/rank/显隐；不因移动重画内部 Canvas |
| `ms-avatar` | 普通外观、身体与表情实例/时间、身体修饰 | retained 动作、表情、外观 |
| `ms-morph` / `ms-mob` | 对应 Sprite Clip、身体实例/时间、朝向与修饰 | 动作/帧/时间；不选择业务状态 |
| `ms-effect` | 有界效果定义、锚定后的变换、时间与排序 | 当前取样与寿命 |
| `ms-combat-number` | 已确定反馈、排版 lineIndex、字形、激活后固定锚点和年龄 | 数字局部取样；无随机、目标查询和伤害结算 |
| `ms-nameplate` | 已确定名称/测试血条、跟随锚点、样式与显隐 | 文本/填充/位置 |

后五类是世界宿主内的局部视觉，宿主才参与世界排序。一个玩家宿主的活动身体为 Avatar 或 Morph；名称/数字/效果用独立宿主，不因身体翻转或色调而被连带修改。

### 8.2 技能和受击的关联更新

一次被接纳的伤害应用可按各自条件：

- 更新人物或怪物身体动作、表情与修饰；
- 更新投影后的击退位置；
- 创建独立 MISS/数值和命中特效；
- 更新怪物有效受击次数及对应测试血条；
- 在第三次有效命中时投影死亡阶段。

这些变化共享明确的 cast/impact/interaction/outcome、damageLineOrdinal 和目标 generation 关联。实际伤害行、数字排版行、受击反应和 Hit 效果实例分别有身份与数量；不能限制每 cast 对目标只有一次伤害，也不能按数字重绘重复结算。

反馈可以在伤害结算后延迟出现。待激活行保留目标代际与显示时刻；激活时才用当时的位置和当前身体帧几何解析锚点，之后以固定世界位置取样。若目标提前退役，Loom 适配保留同代最后姿态/几何供本批反馈收尾；这是明确的适配决定，不能标为已核验的原版生命周期。不能让组件查询新一代目标或以显示延迟重新执行伤害；场景退役则清理该场景反馈。

### 8.3 update / replace / emit

- 已有节点位置、Camera、rank、显隐及呈现时间优先 `update()`。
- retained data 的变化替换其对应 top-level value，不假设任意嵌套 Patch。
- 子节点增删、身体子类型替换、批次拆分或拓扑重排使用 `replace()`；仍 live 的节点可保持，新的身体/反馈 key 必须合法。
- `emit()` 只用于允许丢失、无需恢复的纯视觉冲量；技能阶段、FormState 和需要恢复的数字/效果有 retained 描述。
- 组件不得通过私有 DOM 插入/删除绕过平台拓扑，也不得建立另一份业务实体 registry。

初版保留独立反馈实例有拓扑成本，必须测量；需要合批时先证明排序区间和有界布局，不能为省更新把所有效果隔离到固定顶层。

### 8.4 结构提交不得回退已有标量更新

当前 [Subsystem](../../systems/adventure-map/subsystem.mjs) 维护 `activeRenderChildren`，但玩家位置、深度和 Avatar 动作的若干 `update()` 路径未把同一变更写回该树缓存。M8 增删反馈或切换身体前必须补齐这一集成边界：从最新权威状态重新派生完整候选树，或在每次成功发布后同步维护完整的已发布树缓存。禁止从陈旧 children 快照执行 replace，回退人物坐标、rank、动作相位或新实例。此处是待实现要求，不声称当前代码已修复。

## 9. Camera 投影

Camera 世界状态在 Subsystem，视觉变换在 `ms-scene-view`：

```text
screenX = worldX - cameraX
screenY = worldY - cameraY
```

候选 DOM 只在共同 `world-plane` 应用一次 Camera transform。普通 world item 不应再次减 Camera。

Back 可以有特殊视差、重复或 auto-scroll 变换，但它的宿主仍属于共同世界排序。Back component 不拥有 Camera follow 业务算法。

## 10. 人物呈现选择与身体投影

现有 [avatar-locomotion](../../systems/adventure-map/avatar-locomotion.mjs) 从移动状态选择普通身体动作。M8 需在其上游按来源规则协调当前形态、技能动作和移动，再独立投影保护、表情、颜色及物理反应；不能由后来的移动 tick 覆盖技能姿态，也不能用统一 `hurt > cast > walk` 或“受击永不打断施法”代替技能专属处理。

| 输入变化 | 投影落点 |
| --- | --- |
| 位置、Foothold 深度 | 世界宿主坐标/rank |
| 最终身体动作与朝向 | 当前 Avatar/Morph/Mob 的 retained 呈现状态 |
| 普通人物受击表情 | Avatar 独立表情实例与时间 |
| 身体闪烁/变色 | 当前身体 opacity（0–255）、RGB tint 和有限修饰输入 |
| FormState 进入/退出 | 稳定人物宿主下的活动身体子类型替换 |
| Camera | Scene root 的 Camera 输入 |

动作实例 ID 使同名连续技能可以重启，同时让同一实例的重复更新保持相位。身体和表情实例不共享一个隐含时间计数；Morph 没有脸部素材时不合成普通人的脸。

人物形态、来源技能、技能准入与动作目录需要明确对应表。Morph 对移动和其他状态的影响须追踪实际消费者；不能只凭字段名推断无敌，也不能因为数值公式暂缓而把已证实的行为统一删成外观切换。

普通外观和必要动作集合在准入前准备；身体坐标高频变化不重发完整外观计划，也不强制重新合成 Canvas。

## 11. 场景与身体事务

### 11.1 同图移动/传送

同图移动更新 Player/Movement/Camera。怪物池、FormState 和仍有效的实例身份不因画面位移重新建立。固定世界锚点的数字保持自身位置；跟随主体的效果按其投影规则更新。

### 11.2 跨图

当前 [portal-cross-map-commit](../../systems/adventure-map/portal-cross-map-commit.mjs) 与 [Subsystem](../../systems/adventure-map/subsystem.mjs) 的关键顺序是：准备候选 → 成功提交 Render tree → 安装新 authority。M8 复用这一顺序，将候选怪物池、当前玩家形态身体及其资源闭包一起纳入准备。

1. 验证触发和目标，准备目标内容、碰撞能力、实例池及投影。
2. 验证 prepare token 后，基于提交时最新人物状态重算候选；异步准备期间形态可能到期、刷新或取消，不能恢复 prepare 开始时捕获的旧状态。重算新增资源依赖时继续准备或明确失败，不能提交不完整身体。
3. 通过现有 Domain 结构提交发布候选树，成功后安装对应权威状态。
4. 切换 scene identity，清理旧地图 cast、数字、效果及怪物实例，隔离旧回调。
5. 保留玩家 FormState 的剩余权威时间，在新场景投影当前身体与姿态。

准备失败不安装新场景。当前 Render replace 失败路径会进入 Subsystem 错误清理，不能把“没有提前安装新 authority”描述成已经保证旧地图仍可继续游玩；恢复保证需按实际代码验收。

当前代码已检查 prepare generation 和 travel token，但这些检查本身不等于完成上述人物/形态的提交前重算；M8 要把准备、重算、结构提交和 authority 安装列为不同步骤验证。

Render tree commit 与多个 Canvas 的像素 ready 不同。若需要遮罩或局部交接，应实现并验证呈现就绪策略；它不能决定业务是否已经换图。

### 11.3 同一人物换形

- 先准备目标形态的动作映射、内容与资源；失败保持旧 FormState。
- 保持人物和世界宿主身份，结构提交新身体子类型；不在同一个 live key 改 tag。
- 普通外观引用保留，解除时按当前外观和姿态重新生成合法身体。
- 形态到期改变身体和后续施放资格；已经接纳的攻击及排队 shot 按各自规则继续或取消，不因身体替换被统一清空。已生成数字与效果按各自计划收尾。
- 来源/组合/实例变化使旧解码和 paint 失效。应用组合身份能防止混合代际，但不冒充平台 ProjectionBatch 已实现。

## 12. 时间、Snapshot 与资源驻留

身体/表情/形态/技能/死亡的权威时间属于 Subsystem。Renderer 对有效描述执行取样，不能按 Canvas 完成事件推进生命周期。当前 Avatar 默认 Subsystem frame/elapsed 路径仍是实现基础；祖先 RenderClockProvider 和跨组件 ProjectionBatch 不是现成能力。

调度归属统一不等于时间语义合并。现有 Movement 与 Avatar 时钟、OpenMS 30 ms 受击推进、WZ 动作时长、攻击触发、数字显示延迟和形态/效果到期必须显式映射；不得将所有期限机械改成现有 20 ms tick，也不得默认丢弃 backlog 就冻结全部 buff 时间。暂停、追帧、跨图和恢复分别说明哪些时间推进，并用输入时间序列验收。

短命数字与效果也保留身份、锚点和当前有效时间描述。Snapshot 恢复当前阶段，已经过期的反馈不补播。局部 RAF 只服务于明确的视觉曲线，不能重新生成结果；若做插值，必须定义取样基准/暂停/校正，不能相减不同 clock 的绝对时间。

离屏允许释放呈现资源，不停止或重置实例状态。普通外观、当前形态和共享模板的资源身份与业务实例身份独立；共享读取不等于已存在全局共享 decoded bitmap 缓存。解码、Canvas 和反馈节点数量分别有有限预算。

## 13. 验收层次

1. **内容测试**：group presence、schema、resource closure、stable identity。
2. **Adapter 测试**：关联、排序、Avatar 遮挡、Morph 动作映射、三技能视觉分支、Portal target 与锚点。
3. **Subsystem 回放**：相同输入/时钟/seed 产生相同状态与投影；玩家 MISS 保护、怪物门槛/反应期限与伤害分离、攻击中反冲、同次多段施放第三次有效伤害致死、重复 outcome 去重。
4. **RenderNode snapshot**：树、key、attrs/data、children order、活动身体切换及当前技能/形态/反馈阶段恢复。
5. **真实 WebProjector**：DOM identity、slot、Shadow DOM、attrs/data 到达顺序；同身份重连和未变化 data 不再次回调时仍正确恢复。
6. **像素测试**：锚点、翻转、遮挡、身体修饰与独立名称、技能左右朝向、Camera 对齐、DPR。
7. **故障测试**：缺资源、慢资源、旧 epoch/目标 generation、map prepare/replace 失败、准备期间形态到期或刷新、carrier replacement，以及 update 后 replace 不回退位置/动作/深度。
8. **性能测试**：DOM 数、Canvas 数/像素、decode 并发、patch/reconcile、paint/composite。

M8 的指定技能、状态和实施增量以 [总体设计](./M8-RENDER-AND-SKILL-RUNTIME-DESIGN.md) 和 [路线图](../roadmap/IMPLEMENTATION-ROADMAP.md) 为准；本文维护 Field 集成边界，历史 Evidence 仍只证明其当时范围。
