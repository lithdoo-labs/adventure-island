# M8 怪物、技能与人物变身的呈现运行时总体设计

> **状态（2026-11-30）：用户已确定 M8 产品范围；本文是面向现有代码的候选实现设计。** 本次文档更新不表示组件、内容导入或游戏能力已经实现，也不冻结公开 ABI。现有代码基线为 `8a25922a43d623b718f1b6f1f8b002737ce9643c`；实际实施阶段与退出条件统一见[实施路线图](../roadmap/IMPLEMENTATION-ROADMAP.md)。

本文把研究结论、现有 Field/LoomRealm 架构和指定技能连接为一套运行时设计。来源采用原则见 [M8.2 来源采用决策](./M8.2-MOB-RUNTIME-SOURCE-ADOPTION.md)；原版等价问题继续由研究台账管理。

## 1. M8 产品范围与采用的测试策略

M8 完成全部已发布地图的怪物呈现，并加入超级变身、金手指、潜龙出渊三项人物技能，以及双方受击、数字反馈和怪物死亡的可运行闭环。真实攻防、命中率、暴击、等级缩放等数值公式由后续能力替换测试结果策略。

| 能力 | M8 目标 |
| --- | --- |
| 怪物 | 使用同一套地图局部实例身份、动作时间、世界投影和资源生命周期；支持受击及测试死亡 |
| 超级变身 | 人物进入独立形态身体，继续移动/施法/受击，并可解除和恢复普通外观 |
| 金手指、潜龙出渊 | 当前身体动作、独立效果、目标反馈和时间线协同 |
| 人物及怪物受击 | 每个已接纳交互结果为 `miss` 或 `hit`；命中的每个测试数字为 1–100 的整数 |
| 怪物死亡 | 三次有效命中后进入死亡；MISS 不计数 |
| 场景完整性 | 支持离屏资源恢复、快照恢复、跨图清理和迟到结果隔离 |

以下是本轮选定的简化测试政策，均属于 `PRODUCT-DECISION`：

- 一次技能施放对同一目标及其 generation，最多计一次有效命中。接触或脚本受击也必须先形成一个独立 `interactionId`。数字行数、动画帧数和命中特效数量不增加有效命中次数。
- 一个结果为 MISS 时生成 MISS 反馈，不增加怪物计数，不触发命中受伤/死亡转换；施放者已经开始的释放动作及释放效果按技能定义收尾。
- 一个结果为 hit 时，可以派生多行 1–100 的测试数字；这些值一次生成并保留。本轮不要求数字总和决定怪物死亡。
- MISS 概率由显式测试配置提供；固定 seed 和脚本结果序列都是必要入口。文档不把未指定概率写成原版命中率。
- 超级变身是形态能力，不经过攻击结果随机器。
- 测试血条若启用，使用 `remainingHits / 3` 的明确测试比例。人物的受击呈现不自动定义一套人物死亡或复活规则。
- 真实数值公式、通用职业成长、通用 MobSkill/status/DOT、奖励、掉落、自动复活与 CMS079 网络协议不因这份呈现设计而自动启用。

## 2. 研究结论到本项目决策

### 2.1 三项技能的定向核对表

| 技能 | 固定参考中的 ID | 研究输入 | 本项目设计决定及待核对内容 |
| --- | --- | --- | --- |
| 超级变身 | `5121003` | OpenMS `MORPH_SKILLS` 与独立 Morph.wz 提取路径 | 增加 `FormState` 和 `ms-morph`。CMS079 的中文名、形态 ID、性别映射、动作目录、持续时间及转换效果单独对账 |
| 金手指 | `5121004` | OpenMS `TRANSFORM_ATTACKS`；邻近版本 `demolition` 动作及多段反馈 | M8 采用变身准入；拒绝时不生成已命中结果。核对目标版身体动作、`effect/hit/mob` 等真实分支，多行数字与一次有效命中分开 |
| 潜龙出渊 | `5121001` | 邻近版本 `dragonstrike` 动作与 `effect/hit/tile` 分支；OpenMS 不把它列入必须变身集合 | 分别核对普通与变身身体动作及准入；记录全部源分支，再决定明确的效果放置与时间线 |

这些 ID 是目标内容审计入口，不代替 CMS079 Skill/String/Morph 原件的闭包验收。GMS v62 的匿名 `RAW-src`/`RAW-draft` 仍用于结构导航，不直接提供完整技能 API 或原版参数。

定向复核还发现：

1. OpenMS 的 Morph 身体独立于 Character 装备纸娃娃，普通外观所有权在变身期间保留。
2. 所查邻近版本超级变身 Skill 节点并没有通用 `action/effect` 分支。因此不能预先要求一个不存在的 Skill/effect Clip；转换效果须核对实际 Morph/Effect 消费路径。
3. OpenMS 的 `skillVisuals()` 可以编译广泛的源视觉分支，但默认 `SkillResources` 消费范围更窄。潜龙 `tile` 和金手指 `mob` 在本次对应技能路径中没有得到完整消费证明。
4. 资源名 `tile` 不能直接推导重复布局；`mob` 不能直接推导某种目标状态。若需要多个效果放置，由已审查的技能呈现计划显式给出。
5. 身体动作时间、特效寿命、数字行延迟、业务命中及死亡计数分别建模。不存在“播放一帧就结算一次”或“一行数字就受击一次”的隐式规则。

### 2.2 来源与设计的分工

| 输入 | 本项目采用什么 | 保留的边界 |
| --- | --- | --- |
| CMS079 FSDB 源内容 | ID、动作、origin、帧顺序、正 delay、资源引用及显式缺失 | 不由图片大小补游戏身体框，不将派生测试值写回源表 |
| OpenMS | 实例/资源分离、形态替代身体、动作投影、效果和数字的独立寿命 | 不整体搬入速度、冷却、攻击公式、协议或默认缺省 timing |
| GMS v62 | 调用链、图层与内容结构候选 | 不把语法可编译状态当作语义恢复或 CMS079 parity |
| 当前 Field/LoomRealm | Subsystem 权威、RenderDomain、只读 replica、机械 WebProjector、局部 Canvas | 不假定平台已经有 RenderClockProvider、ProjectionBatch 或跨组件像素原子提交 |

## 3. 组件与所有权模型

### 3.1 主体、视觉实例和资源身份

| 对象 | 身份与所有者 | 生命周期 |
| --- | --- | --- |
| 模板、动作和不可变素材 | Content/Adapter，按来源及内容版本识别 | 可被多个实体与多个视觉实例共享 |
| 玩家 | 人物权威状态，保持同一业务身份 | 变身不创建另一个玩家，不改写装备选择 |
| 怪物实例 | 当前地图实例池，区分模板、放置、运行实例和 generation | 地图提交创建；死亡移除或地图退役结束本代 |
| 形态状态 | 玩家 `FormState` | 进入、刷新、取消、到期；跨图保留剩余权威时间 |
| 技能施放 | `castId` 对应一次接纳的施放 | 独立的开始、阶段、目标、取消和结束 |
| 命中结果 | `outcomeId` 及交互/目标 generation 关联 | 只接纳一次；显示恢复不会重新随机或重复计数 |
| 视觉实例 | Render Projection 发布的 `visualInstanceId` 与当前 RenderNode key | 可独立于业务主体和资源租约结束 |

`normalAppearanceRef` 表示人物普通外观的逻辑选择或适配计划引用，不是把装备 ID 直接塞入现有 `ms-avatar.data.appearance`。后者仍消费 render-ready 数据。

### 3.2 视觉类型

| 组件 | 责任 | 不持有的权威 |
| --- | --- | --- |
| `ms-world-item` | 世界锚点、显隐、排序及一个活动视觉子类型 | 形态准入、技能结果、碰撞 |
| `ms-avatar` + `ms-action[]` | 普通人物纸娃娃、身体动作、独立表情与身体修饰 | 装备选择、技能成功、无敌期限 |
| [`ms-morph`](../ms-components/ms-morph.md) | 变身身体的独立动作目录及局部帧呈现 | 变身时限、金手指准入、解除决定 |
| [`ms-mob`](../ms-components/ms-mob.md) | 怪物身体动作、受击/死亡姿态及身体修饰 | 有效命中计数、死亡/复活决定 |
| [`ms-effect`](../ms-components/ms-effect.md) | 施放、目标、转换等独立效果实例 | 命中判定、攻击范围推断 |
| [`ms-combat-number`](../ms-components/ms-combat-number.md) | 一条完整 MISS/数字的字形组合与视觉寿命 | 随机数、HP 差分、死亡计数 |
| [`ms-nameplate`](../ms-components/ms-nameplate.md) | 名称、测试血条等明确输入的信息块 | 目标选择、生命值推算 |

每个独立世界视觉单元通过自己的 `ms-world-item` 参与共同排序。跟随主体的名称或光效也由投影解析锚点；组件不查询相邻 DOM、原始 FSDB 或另一份场景注册表。

Mob/Morph 可共享 Sprite Clip 取样与资源工具。Avatar 的 `ms-action` 含纸娃娃部件、锚点和内部层序，不能直接当作所有 Sprite 动作的通用公开子组件。

### 3.3 人物身体替换

M8 选择“稳定世界宿主 + 单个活动身体子类型”：普通形态为 Avatar，变身形态为 Morph。

- 玩家世界宿主和业务身份保持，坐标/朝向/深度持续投影。
- 活跃节点不能在相同 key 下改变 tag；删除的 key 不能在同一 Domain identity universe 内重新引入。换形及恢复需要结构提交，并为新的身体分配新子节点 key。
- 普通外观逻辑选择与不可变内容身份保留；RenderNode key 不承担资源缓存身份。
- 目标形态的必要内容和动作映射先准备。准备失败不提交新的 FormState/身体选择。
- retained 树提交和新 Canvas 像素就绪分别验证；不能把资源预取或组合身份当作平台像素原子性的证明。

## 4. 最小状态与时间合同

以下为逻辑模型，不是已存在的代码类型或冻结的 wire schema。应用状态进入 RenderNode 的 attrs/data/children，LoomRealm 五字段不变。

| 状态 | 最少需要表达的内容 |
| --- | --- |
| `FormState` | `formId`、`formInstanceId`、来源 skill、普通外观引用、开始/到期时间、当前动作映射 |
| `SkillCastState` | `castId`、skill、caster identity/generation、施放时形态身份、当前阶段、开始时间、已接纳目标、取消状态 |
| `ActorPresentationState` | `bodyKind`、当前 render-ready 外观、`actionInstanceId/action/frameIndex/elapsedMs`、独立表情实例及时间、身体修饰 |
| `HitOutcome` | `interactionId`、可选 `castId`、`outcomeId`、目标 identity/generation、结果、固定的数字展示计划 |
| `MobLifeState` | `effectiveHitCount`、`alive/dying/removed`、死亡动作与开始时间、明确移除条件 |
| 短命视觉描述 | 视觉实例身份、场景关联、内容版本、已解析锚点、排序关系、开始时间/当前年龄、寿命和取消关联 |

### 4.1 权威时钟与视觉取样

- 身体动作、形态时限、技能阶段、命中接纳和业务移除的时间属于 Subsystem。
- 现有 Avatar 由 Subsystem 投影 `frame-index/elapsed-ms`；M8 先统一这条实际路径，再扩展独立表情和动作实例身份。不能复制当前 retained 与本地 one-shot 混合但未完整协调的行为。
- 纯数字上移/淡出或特效帧可以局部取样；从上游给出的当前年龄恢复，后续状态校正。禁止相减不同系统时钟的绝对时间，禁止把接收时刻自动当作每次重播起点。
- 同名动作再次施放必须有新的播放实例身份；位置更新和资源恢复不改变该身份。
- `opacity` 的候选应用值沿用 0–255；tint 使用明确 RGB 颜色调制。身体修饰只影响当前身体，不自动作用于名称/数字。
- 普通身体表情与身体动作独立。Morph 没有相应独立脸部层时，不能拼接普通人物的表情素材。

### 4.2 技能呈现定义

三个技能各有一条有限的 `SkillPresentationDefinition`，包含：目标源 ID/等级、形态准入、身体动作映射、已验证视觉分支、每条轨道的锚点/排序/开始时机/寿命、测试命中触发点、取消与收尾规则。

```mermaid
flowchart TD
    I["施放请求"] --> C["技能实例与时间线"]
    C --> F["形态与身体动作状态"]
    C --> E["技能效果实例"]
    C --> H["测试命中结果"]
    H --> N["MISS／数字实例"]
    H --> M["怪物计数与死亡状态"]
    F --> P["统一 Render Projection"]
    E --> P
    N --> P
    M --> P
```

释放身体动作、施放效果、目标效果、数字行和死亡动作可以有不同时间轴。来源不足的测试触发点必须作为产品配置记录；不根据 artwork、Canvas 完成回调或碰撞外观猜测业务命中时刻。

### 4.3 形态准入与结束政策

- 超级变身：资源与动作映射准备后进入；已处于同一形态时再次释放刷新本次形态身份与时限，不叠加多个身体。
- 金手指：M8 采用必须处于支持该动作的变身形态的准入；失败时不创建已命中结果或数字，不回退成普通攻击。
- 潜龙出渊：普通/变身各自有明确动作支持表；只有经目标源对账的路径或单独声明的产品路径才开放。
- 形态到期/取消：停止旧形态尚未提交的技能结果，恢复当前普通外观及当前移动姿态。已接纳结果及其固定世界锚点数字按既定寿命结束。
- 形态只在本轮赋予外观、动作及上述技能准入；源 `speed/jump/superman` 等字段不会因被导入而自动改变人物速度、无敌或攻防。

## 5. 测试结果、受击与死亡

### 5.1 测试结果提供器

测试策略放在 Subsystem 输入与权威状态转换之间。它可接收技能触发、受支持接触或显式脚本目标，产生保留的 `HitOutcome`。

- 技能交互以 `castId` 标识；其他输入先分配 `interactionId`。目标由运行时提供，不从 DOM 点击位置或图片尺寸反推碰撞。
- 每个结果为整个目标交互选定 `miss` 或 `hit`；命中结果的展示计划可有多行，每行的数值为 1–100 整数。MISS 计划不混入命中数字。
- 所有随机结果一次生成并记录。固定 seed 和强制结果入口必须能重现 MISS、1、100、连续三次命中等边界。
- 多行计划中的 `lineIndex`、延迟和字形样式只影响展示。其段数及延迟须来自已核对内容或明确测试配置，不从帧数推导。
- 几何路径只在 source-complete/已明确批准的产品范围下开放。显式目标注入可以验证呈现，但不等于源缺失碰撞已恢复。
- 接触演示必须配置交互接纳/重入间隔并分配交互身份，不能每个渲染帧产生新受击。

### 5.2 计数与幂等

对技能，最多接纳一个 `(castId, targetId, targetGeneration)` 的目标结果；对其他交互使用对应 `interactionId`。`outcomeId` 再保证传递和恢复幂等。

| 已接纳结果 | 计数变化 | 主体与反馈 |
| --- | --- | --- |
| MISS | 不变 | MISS 数字；无有效受击/死亡转换 |
| hit，原计数 0 或 1 | 加 1 | 怪物受击姿态及该结果的数字/目标效果 |
| hit，原计数 2 | 加 1，进入 `dying` | 只触发一次死亡；保留该已接纳结果的展示计划 |
| 重复结果、过期 generation、已 dying/removed 的新结果 | 不变 | 拒绝新业务接纳，不再次创建反馈 |

已经接纳的固定锚点数字可以在目标被移除后自然结束；它不能因为同位置生成新一代怪物而重新附着或重复结算。

### 5.3 死亡和移除

第三次有效命中在权威状态中立即使实例不可再次接纳命中，并选定死亡呈现。业务侧按已准备的死亡动作时间/明确测试移除政策推进 `dying → removed`。Canvas 播放完成不决定移除，图片解码慢也不延长业务生命。

死亡素材或 timing 不完整时，必须在能力准备阶段明确诊断和限定可验证范围，不静默补默认 delay，不伪称源死亡动画完整。自动复活、奖励、掉落是后续独立能力；测试重置若需要重新生成，必须创建新的 generation。

## 6. 资源内容与适配

M8.1 已完成的是 `struct.mob.Mob`、`group.mob.Placement`、`group.mob.ActionFrame`、`resource.Mob` 四表，详见[M8.1 记录](../roadmap/M8.1-MOB-CONTENT-IMPORT-EVIDENCE.md)。新增能力需要自己的内容审计与发布闭包。

| 内容输入 | 需要保留/编译的内容 | 消费者 |
| --- | --- | --- |
| CMS079 Skill/String 的三个指定技能 | ID、中文名、等级、身体动作引用、形态引用、所有实际可达视觉分支和来源 | Skill adapter / 有限呈现定义 |
| CMS079 Morph | 形态 ID、性别映射证据、动作目录、origin、delay、资源身份及缺失标记 | `ms-morph` 的 render-ready Clip |
| 普通 Avatar 所需动作/表情 | 潜龙等实际动作、受击表情、动作实例与表情取样输入 | `ms-avatar` / `ms-action` |
| 技能/转换/命中效果 | effect、hit 及目标源实际存在的其他分支；每条的布局和触发语义 | `ms-effect` |
| 数字及 MISS 字形 | 字形图集、origin/基线/间距、样式与完整引用 | `ms-combat-number` |
| 名称和测试血条 | 已导入名称；目标样式或明确程序化产品样式 | `ms-nameplate` |

审计清单记录固定测试等级与所有可达分支。候选 namespace 在[内容模型](../content/FSDB-CONTENT-MODEL.md)中定义，完成导入前不标成现存表。PWA 白名单、资源收集和版本闭包须同步扩展。

资源读取可复用当前共享读取池；当前共享读取不等于已经拥有共享 decoded bitmap 缓存。实例、绘制对象、不可变资源租约分别管理，离屏释放不重置动作、形态或技能时间。

源字段与派生策略分离：不把 mock 数字、死亡阈值、形态实例、世界排序派生值或合成碰撞写回 FSDB。OpenMS 的技能缺 delay 默认值也不能直接成为 CMS079 规则。

## 7. 世界排序与更新合同

当前 `movement-render-projection.mjs` 按静态单元与单个玩家插入点计算层级。M8 必须扩展为多个主体、独立效果、数字和信息块的统一计划；只扩充标签白名单不足以完成接入。

- Avatar 与替代 Morph 使用同一人物的业务深度。
- 普通有 authored foothold 的 Mob 沿用已选定的可替换相对策略，并显式转换到当前 `DEPTH_BASE` 坐标系；不得将正的相对常数直接与现有绝对 sort key 比较。
- 效果、名称和数字的排序关系由具体呈现定义提供；不能让所有新类型凭类别固定压在所有地图对象上方。
- 静态 batch 只能合并在所有本阶段可达动态深度下安全的连续区间。必要时拆批，不通过局部 Canvas 内部 z 值假装跨宿主穿插。
- 高频位置、帧和现有实例 data 使用 `update()`；创建/删除、body tag 替换、children 或批次结构变化使用 `replace()`。
- 本轮技能阶段、形态、受击与需要恢复的数字/效果使用 retained 描述。`emit()` 仅可承载允许丢失且不需恢复的纯视觉冲量。
- Custom Element 不自行修改 managed children、不删除自身 RenderNode、不反向更新业务权威。

容量分别记录单图业务实例、独立视觉实例、同时活跃数字/效果、Canvas 像素、解码与读取预算。2,133 是全地图放置合计，不能拿它与单个静态 batch 的 512 上限比较；审计中的单图 59 条也不是预先批准的运行时并发预算。

## 8. 提交、恢复与故障时序

| 场景 | 必须保持的结果 |
| --- | --- |
| 首次入图 | 内容、候选 Mob 池与投影先准备，再按现有事务边界提交；不会暴露半套实例关系 |
| 变身准备失败 | 普通身体与权威形态保持，不能靠已播放的转换特效冒充变身成功 |
| 换形及解除 | world identity 保持；新 body key/内容组合一致；旧解码回调不能覆盖新身体 |
| 离屏再进入 | 依据当前权威时间取样，不从第零帧重新播放，也不重置三次受击计数 |
| Renderer/载体恢复 | Snapshot 含当前形态、施放阶段和有效视觉描述；不重随机、不重计数，不恢复已过期效果 |
| 跨图 | 玩家形态及剩余时间进入新场景；旧地图的 Mob/施放/效果/数字退役，迟到结果按场景和实例身份拒绝 |
| 目标移除后仍有已提交数字 | 数字按固定世界锚点与自身寿命结束，不查询新目标或产生业务结果 |
| Render replace 失败 | 明确区分尚未安装新 authority 与旧画面可持续交互；不能把现有 fatal/close 路径描述为已经实现无损回滚 |

场景 epoch、业务 generation、形态/动作实例身份、资源版本和 RenderNode key 各有用途，不合并为一个万能 generation。它们是应用关联，不增加 LoomRealm 公共顶层字段，也不要求每个节点重复传完整上下文。

## 9. 现有代码接入点

| 当前入口 | M8 计划变更 |
| --- | --- |
| `components/ms-field/src/validate.mjs`、`limits.mjs`、`elements.mjs` | 有限视觉子类型、通用宿主身份/锚点、组件注册与验证 |
| `components/ms-avatar/src/ms-avatar.mjs`、`presentation-attrs.mjs`、`presentation-timing.mjs` | 统一 retained 身体/表情播放身份与时间；身体修饰；协调旧 one-shot 路径 |
| `components/cms-actor/src/adventure-adapter.mjs`、`ms-avatar/src/plan-projection.mjs` | 预发布本轮实际动作/表情集合；保持纸娃娃与 Morph 适配分开 |
| `systems/adventure-map/avatar-locomotion.mjs`、`subsystem.mjs` | 统一角色呈现选择；增加 Form/Cast/Outcome/MobLife 所有权和投影调度 |
| `field-project.mjs`、`movement-render-projection.mjs` 与地图 batch planner | 多实体排序、稳定身份、静态批次安全边界 |
| 场景 epoch、Portal 事务与资源准备路径 | 保留玩家形态；清理地图局部临时视觉和旧结果；独立检查 retained 与像素就绪 |
| 内容导入、PWA 打包与资源收集 | Skill/Morph/字形及实际效果分支的闭包、资源版本与诊断 |

表中是实施落点，不是已完成代码变更。共同基础从首片建立；后续切片增加形态、技能、结果反馈与生命周期，不再次迁移实例或动作时钟所有权。

## 10. 可验证的设计退出条件

1. 三技能的目标内容清单、形态准入、动作与效果映射逐项有来源或显式产品决定，未支持分支可定位。
2. 同一人物普通/变身切换保持位置、身份和正确普通外观；动作再次播放与形态刷新可区分。
3. 金手指普通形态拒绝；变身形态的多行反馈不会按帧/数字多计命中。
4. 潜龙左右朝向、普通/变身动作支持和所有批准效果分支按定义投影，不把未核验分支标为完成。
5. 人物普通/变身受击使用当前身体支持的表现；MISS、1、100 可以强制验证。
6. 固定 `MISS → hit(37) → hit(100) → hit(1)` 的结果序列得到 `0 → 1 → 2 → dying`，重复 outcome 不再触发死亡。
7. 第三次命中后拒绝新结果；死亡动作、移除与已有数字收尾相互独立。
8. 资源慢加载、断连、快照、离屏和跨图不改变随机结果、有效命中计数或当前形态时限。
9. 当前发布地图/模板覆盖与资源/视觉预算分别记录；既有移动、Camera、Portal、地图遮挡及 PWA 闭包回归保持。
10. 新 Evidence 只记录实际执行的内容审计和验证；M8.0/M8.1/R1–R3 历史结果不改写。

实施顺序及每片完成门统一见[实施路线图](../roadmap/IMPLEMENTATION-ROADMAP.md)。组件的具体局部合同见[组件目录](../ms-components/README.md)。

## 11. 固定参考

- [OpenMS SkillForms](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/skills/skill-forms.js)、[Morph 提取](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/tools/skill-world-data.js)、[形态分类](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/skills/skill-world-rules.js)。
- [OpenMS 技能准入与结果](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/skills/skill-attack.js)、[技能视觉编译](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/tools/skill-data.js)、[资源阶段选择](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/skills/skill-resources.js)。
- [OpenMS 怪物呈现](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/combat/offline-mob-renderer.js)、[数字与独立效果](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/combat/combat-presentation.js)。
- [邻近 v83 Skill 结构参考](https://github.com/P0nk/Cosmic/blob/fec53bc7714dc0f1ae3f50b2986cdf2727e0912a/wz/Skill.wz/512.img.xml)、[String 技能名](https://github.com/P0nk/Cosmic/blob/fec53bc7714dc0f1ae3f50b2986cdf2727e0912a/wz/String.wz/Skill.img.xml)、[Morph 1001](https://github.com/P0nk/Cosmic/blob/fec53bc7714dc0f1ae3f50b2986cdf2727e0912a/wz/Morph.wz/1001.img.xml)。这些仅作目标源对账入口。
- [v62 恢复状态](https://github.com/colemancda/MapleStory-v62-Decomp/blob/e7e4ca75337fbb9581127614f7de8b6bfa83e4be/docs/classes/README.md)、[本项目三源分析](../references/MOB-RUNTIME-ALIGNMENT-ANALYSIS.md)。
