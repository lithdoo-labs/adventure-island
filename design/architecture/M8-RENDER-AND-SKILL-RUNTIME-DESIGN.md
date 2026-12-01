# M8 怪物、技能与人物变身的呈现运行时总体设计

> **状态（2026-12-01）：M8.2 已按 Architecture Reconciliation 完成统一权威、确定性时间线、全图运行时和 Node/Chromium/PWA 验收；公开 ABI 仍未批准或冻结。** 最终状态与实测见 [M8.2 Runtime Reconciliation Evidence](../roadmap/M8.2-RUNTIME-RECONCILIATION-EVIDENCE.md)，内部合同与差距矩阵见 [Reconciliation Matrix](../roadmap/M8.2-RUNTIME-RECONCILIATION-MATRIX.md)。

本文把研究结论、现有 Field/LoomRealm 架构和指定技能连接为一套运行时设计。来源采用原则见 [M8.2 来源采用决策](./M8.2-MOB-RUNTIME-SOURCE-ADOPTION.md)；本轮逐函数、逐指令核对见[受击、技能与形态来源证据](../references/M8-COMBAT-AND-FORM-SOURCE-EVIDENCE.md)。OpenMS、GMS062 和目标 CMS079 的证据分别记录，原版等价问题继续由研究台账管理。

## 1. M8 产品范围与采用的测试策略

M8 完成全部已发布地图的怪物呈现，并加入超级变身、金手指、潜龙出渊三项人物技能，以及双方受击、数字反馈和怪物死亡的可运行闭环。真实攻防、命中率、暴击、等级缩放等数值公式由后续能力替换测试结果策略。

| 能力 | M8 目标 |
| --- | --- |
| 怪物 | 使用同一套地图局部实例身份、动作时间、世界投影和资源生命周期；支持受击及测试死亡 |
| 超级变身 | 人物进入独立形态身体，继续移动/施法/受击，并可解除和恢复普通外观 |
| 金手指、潜龙出渊 | 当前身体动作、独立效果、目标反馈和时间线协同 |
| 人物及怪物受击 | 每次伤害应用使用 `miss` 或 `hit(1–100)` 测试结果；接纳、保护、动作、反冲和反馈按来源处理 |
| 怪物死亡 | 第三次被接纳的正伤害应用进入死亡；MISS 不计数，同一多段施放可以达到三次 |
| 场景完整性 | 支持离屏资源恢复、快照恢复、跨图清理和迟到结果隔离 |

用户明确采用的测试替代点只有数值结果提供器与怪物致死判据；它们属于 `PRODUCT-DECISION`，不能扩展为简化受击、动作打断或物理规则的依据：

- 数值提供器输出 MISS 或 1–100 的整数，替代真实数值公式。技能的每次 impact、目标与真实伤害行仍按原有调用粒度进入受击入口，不能合并成每次施放一个目标结果。
- 怪物每次被接纳的正伤害应用使 `effectiveHitCount` 加一，第三次触发死亡。MISS、重复投递、视觉重绘和被拒绝的应用不计数；受击反应被门槛或期限抑制不等于伤害应用被拒绝。
- 数值、MISS 概率与采样策略由显式测试配置及固定 seed/脚本序列记录。逐行结算不证明原版 MISS 逐行独立抽取，也不证明整批共享一次 MISS；未闭合的原版相关性不由测试配置代替。
- 玩家 MISS 仍建立受击保护；怪物零伤害仍可进入名称显示、仇恨等来源路径。它们与正伤害反应、测试计数和死亡分别处理，不能概括为“MISS 不改变状态”。
- 超级变身不经过攻击结果随机器。测试血条若启用，明确表达 `remainingHits / 3`；随机值不同时驱动另一套真实 HP 归零规则。人物受击呈现不自动新增人物死亡或复活产品范围。
- 真实数值公式、通用职业成长、通用 MobSkill/status/DOT、奖励、掉落、自动复活与 CMS079 网络协议不因这份呈现设计而自动启用；本阶段已可达的反应、动作、物理和技能条件不得因此被删成统一规则。

### 1.1 M8 固定 Controls 按键绑定

M8 使用当前固定 `@loomrealm-game/common-controls` Controls v1 逻辑按键，不增加用户改键、配置持久化或新的输入协议。键位是本项目已确定的产品绑定：

| 逻辑按键 | 键盘物理 code | 标准手柄位置 | M8 请求 | 准入与行为 |
| --- | --- | --- | --- | --- |
| `west` | `KeyC`（C） | 西侧面键：Xbox X / PlayStation □（standard index 2） | 超级变身 `5121003` 状态切换 | 按下时读取当前权威 FormState：未处于该超级变身则请求进入；已处于该形态则请求解除。不是 Renderer 直接切换身体 |
| `east` | `KeyX`（X） | 东侧面键：Xbox B / PlayStation ○（standard index 1） | 金手指 `5121004` | 仅在超级变身来源技能状态与 Morph 能力等实际准入满足时请求施放；普通形态拒绝 |
| `north` | `KeyV`（V） | 北侧面键：Xbox Y / PlayStation △（standard index 3） | 潜龙出渊 `5121001` | 本项目产品规则：仅在超级变身状态下请求施放；这是产品决定，不宣称为 CMS079/OpenMS 已证明门槛 |

输入接入规则：

- 一次性变身/技能请求只消费 `controls.event` 的 `action="down"` 且 `repeat=false`；`up`、键盘重复 down 和持续 held state 都不再次触发。手柄按下边沿与键盘首次按下使用同一逻辑事件。
- `controls.state` 继续服务 Movement 的持续方向/跳跃状态；不得从 State 刷新、重连 baseline 或每帧 held 集合重复施放技能。
- 处理入口在当前 Adventure Map Frame 的 Controls consumer 内，按逻辑 `button` 分派请求。不得在 `ms-avatar`、`ms-morph`、`ms-effect` 中监听 DOM 键盘事件，也不得直接判断 `KeyC/KeyX/KeyV`。
- 按键只提交业务请求。Subsystem 在处理请求时读取最新 FormState、技能来源状态、Morph 能力、资源准备和技能专属条件；按键本身不授予施放资格，不直接创建 Cast/Impact/HitOutcome。
- West 的切换根据处理请求时的权威形态决定进入或解除。解除形态不顺带清空已接纳 shot；它们继续遵循各自的取消、目标代际和场景生命周期。
- 同一时刻收到多个逻辑按键时，按 Controls Event 实际交付顺序处理；每个请求都针对处理时的权威状态重新检查资格。不另造“先变身再攻击”的隐式批次优先级。
- 动作占用期间允许一个已经完成资格检查的攻击进入 Field-owned admission queue；第二个等待输入以 `ACTION_QUEUE_FULL` 明确拒绝。排队请求不提前选择目标或消耗随机结果，前一动作结束才建立自身动作／impact 时间线；Form 解除不清除已接纳 shot，scene retirement 会清除。
- 现有 `south` / Z 跳跃、方向键移动、`up` Portal/攀爬、`down` 下蹲/下落及 Tab 长按全屏控制保持不变。Controls v1 的固定映射、14 个逻辑按键、手柄 OR、State-before-Event 与 Frame/Activation 语义均不修改。

实施状态：`presentation.json` 加载统一 Controls 浏览器脚本，Base 创建 `game-controls-input`，Adventure Map 同时消费 Movement state、Portal Up 边沿和 West/East/North 的非重复 down edge。C/X/V 的 M8.2 业务绑定已由真实 PWA E2E 验收；没有修改 Controls v1 ABI 或新增 DOM 键盘监听。

## 2. 研究结论到本项目决策

### 2.1 三项技能的定向核对表

| 技能 | 固定参考中的 ID | 研究输入 | 本项目设计决定及待核对内容 |
| --- | --- | --- | --- |
| 超级变身 | `5121003` | OpenMS `MORPH_SKILLS` 与独立 Morph.wz 提取路径 | 增加 `FormState` 和 `ms-morph`。CMS079 的中文名、形态 ID、性别映射、动作目录、持续时间及转换效果单独对账 |
| 金手指 | `5121004` | OpenMS `TRANSFORM_ATTACKS` 与逐行攻击；GMS062 分支检查 Morph 能力及 `5121003` 技能状态 | 按超级变身来源状态、能力和实际动作准备共同准入；逐伤害行应用与数字显示分离。目标版 `effect/hit/mob` 等分支仍逐项核对 |
| 潜龙出渊 | `5121001` | 邻近版本 `dragonstrike` 动作与 `effect/hit/tile` 分支；OpenMS 不把它列入必须变身集合 | 分别核对普通与变身身体动作及准入；记录全部源分支，再决定明确的效果放置与时间线 |

这些 ID 是目标内容审计入口，不代替 CMS079 Skill/String/Morph 原件的闭包验收。GMS v62 已有受击计时、闪灰、条件性表情和金手指资格的原指令交叉证据；其匿名 `RAW-src`/`RAW-draft` 状态并不表示完整语义恢复。只采纳已闭合分支，不能直接把整份反编译文件当成完整技能 API 或 CMS079 参数。

定向复核还发现：

1. OpenMS 的 Morph 身体独立于 Character 装备纸娃娃，普通外观所有权在变身期间保留。
2. 所查邻近版本超级变身 Skill 节点并没有通用 `action/effect` 分支。因此不能预先要求一个不存在的 Skill/effect Clip；转换效果须核对实际 Morph/Effect 消费路径。
3. OpenMS 的 `skillVisuals()` 可以编译广泛的源视觉分支，但默认 `SkillResources` 消费范围更窄。潜龙 `tile` 和金手指 `mob` 在本次对应技能路径中没有得到完整消费证明。
4. 资源名 `tile` 不能直接推导重复布局；`mob` 不能直接推导某种目标状态。若需要多个效果放置，由已审查的技能呈现计划显式给出。
5. 身体动作时间、特效寿命、数字行延迟、逐行伤害应用及死亡计数分别建模。OpenMS 会逐真实伤害行调用目标受击入口；数字组件播放、重绘和恢复不会再次调用该入口。
6. OpenMS 玩家受击不统一切换身体 `hit` 阶段；保护、表情、alert、身体颜色、外力及技能专属打断独立。怪物的伤害、反应期限、当前攻击和反冲也不能压成单一互斥状态。
7. OpenMS 形态取消不直接清空排队攻击；数字的延迟行在激活时采样目标位置/当前帧几何，随后固定世界锚点。对应实现边界见来源证据文档。

### 2.2 来源与设计的分工

| 输入 | 本项目采用什么 | 保留的边界 |
| --- | --- | --- |
| CMS079 FSDB 源内容 | ID、动作、origin、帧顺序、正 delay、资源引用及显式缺失 | 不由图片大小补游戏身体框，不将派生测试值写回源表 |
| OpenMS | 已阅读代码中的受击接纳、逐行攻击、反应与物理分离、形态身体、反馈时序和资源生命周期 | 区分实现事实与其 GMS083 归因；90% 普通反冲、现代公式等本地政策不自动采纳，缺省 timing 也不是 CMS079 事实 |
| GMS v62 | 已用 lifted 原指令核对的受击保护/闪灰/表情条件/技能资格；其他调用链继续作候选 | 不把匿名 RAW 的立即数别名或语法可编译状态当作完整恢复；外层调度、完整打断矩阵与目标版本 parity 仍分别闭合 |
| 当前 Field/LoomRealm | Subsystem 权威、RenderDomain、只读 replica、机械 WebProjector、局部 Canvas | 不假定平台已经有 RenderClockProvider、ProjectionBatch 或跨组件像素原子提交 |

## 3. 组件与所有权模型

### 3.1 主体、视觉实例和资源身份

| 对象 | 身份与所有者 | 生命周期 |
| --- | --- | --- |
| 模板、动作和不可变素材 | Content/Adapter，按来源及内容版本识别 | 可被多个实体与多个视觉实例共享 |
| 玩家 | 人物权威状态，保持同一业务身份 | 变身不创建另一个玩家，不改写装备选择 |
| 怪物实例 | 当前地图实例池，区分模板、放置、运行实例和 generation | 地图提交创建；死亡移除或地图退役结束本代 |
| 形态状态 | 玩家 `FormState` | 进入、刷新、取消、到期；跨图保留剩余权威时间 |
| 技能施放与攻击触发 | `castId` 下有独立 `impactId`/shot，关联来源技能及施放时形态 | 准入、身体动作、排队攻击和反馈分别结束；形态取消不隐式取消全部 shot |
| 逐行结果与接纳回执 | `outcomeId` 及 cast/impact/目标 generation/`damageLineOrdinal` 关联 | 同一伤害应用只接纳一次；显示恢复不会重新随机或重复计数 |
| 反馈计划 | `feedbackId`、批次与目标 generation、激活时机 | 待激活时采样指定代际；激活后固定锚点，不因目标退役重新结算 |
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

## 4. 状态分解与时间合同

以下为逻辑模型，不是已存在的代码类型或冻结的 wire schema。应用状态进入 RenderNode 的 attrs/data/children，LoomRealm 五字段不变。

| 状态 | 最少需要表达的内容 |
| --- | --- |
| `FormState` | `formId`、`formInstanceId`、来源 skill、形态能力、普通外观引用、开始/到期时间、当前动作映射 |
| `SkillCastState` / 攻击触发记录 | `castId`、skill、caster identity/generation、施放时形态、身体动作实例、各 `impactId`/shot 的触发时间、目标/代际、真实伤害行、明确取消原因 |
| `PlayerHitState` | 有符号保护计时或等价的结果种类与期限、独立表情/alert 时间、身体颜色相位；外力写入权威物理状态 |
| `MobReactionState` | `pushed` 判定结果、反应期限、反冲时长/速度/方向；与当前动作、动作进度及 `pendingAttack` 分离 |
| `ActorPresentationState` | `bodyKind`、当前 render-ready 外观、`actionInstanceId/action/frameIndex/elapsedMs`、独立表情实例及时间、身体修饰 |
| `HitOutcome` / 接纳回执 | `interactionId`、可选 `castId/impactId`、`outcomeId`、目标 identity/generation、`damageLineOrdinal`、已生成的 MISS/数值；另记是否接纳、是否正伤害、是否致死和反应判定 |
| `MobLifeState` | `effectiveHitCount`、`alive/dying/removed`、死亡动作与开始时间、明确移除条件 |
| `FeedbackPlan` 与短命视觉描述 | 批次/反馈/视觉实例身份、目标代际、激活时间、显示行序、待激活采样规则；激活后的固定世界锚点、排序、当前年龄、寿命及独立取消关联 |

上述类型按职责组合，不要求建立同名公共类或把全部业务字段传给组件。玩家身体动作、表情、保护与物理状态可以同时变化；怪物攻击与反冲可以并存。禁止用全局 `hurt > cast > walk`、统一 `isHurt` 或“所有施法都不被打断”代替实际条件。

### 4.1 权威时钟与视觉取样

- 身体动作、形态时限、技能阶段、命中接纳和业务移除的时间属于 Subsystem。
- OpenMS 的场景/受击更新使用 30 ms 固定步进，技能系统还保留独立的到期时间语义；GMS062 已核对 ±1500 写入及每次 30 的推进量，但外层调度链未完整闭合。当前项目 Movement 的 20 ms 入口不能直接宣称与来源等价。实施前明确物理/受击步进、动作/impact 时间、Buff 到期、显示延迟的映射与同刻执行顺序。
- 统一调度所有权不意味着混用时钟或丢弃全部积压时间。后台、暂停、恢复和跨图必须逐类规定时间推进；不得让“丢 backlog”静默延长所有保护、技能或形态期限。时间适配属于应用，不假定 LoomRealm 已提供公共 RenderClock。
- 现有 Avatar 由 Subsystem 投影 `frame-index/elapsed-ms`；M8 先统一这条实际路径，再扩展独立表情和动作实例身份。不能复制当前 retained 与本地 one-shot 混合但未完整协调的行为。
- 纯数字上移/淡出或特效帧可以局部取样；从上游给出的当前年龄恢复，后续状态校正。禁止相减不同系统时钟的绝对时间，禁止把接收时刻自动当作每次重播起点。
- 同名动作再次施放必须有新的播放实例身份；位置更新和资源恢复不改变该身份。
- `opacity` 的候选应用值沿用 0–255；tint 使用明确 RGB 颜色调制。身体修饰只影响当前身体，不自动作用于名称/数字。
- 普通身体表情与身体动作独立。Morph 没有相应独立脸部层时，不能拼接普通人物的表情素材。

### 4.2 技能呈现定义

三个技能各有已核对的执行定义与有限 `SkillPresentationDefinition`：前者描述准入、身体动作、目标获取、impact/shot、伤害行及技能专属取消，后者描述已验证视觉分支、锚点、排序、激活时机、寿命与收尾。数值提供器只填入结果，不拥有技能触发或取消规则。

```mermaid
flowchart TD
    C["已接纳施放"] --> A["身体动作与效果轨道"]
    C --> S["排队攻击与逐行结果"]
    S --> R["目标接纳与生命状态"]
    R --> H["条件性反应与物理冲量"]
    S --> N["延迟反馈计划"]
    A --> P["统一 Render Projection"]
    H --> P
    R --> P
    N --> P
```

释放身体动作、施放效果、目标效果、数字行和死亡动作可以有不同时间轴。技能伤害行按照执行定义进入目标入口，显示延迟不会延迟或重放伤害。来源不足的触发点保留待核对诊断，脚本注入只能证明测试范围；不根据 artwork、Canvas 完成回调或碰撞外观猜测业务命中时刻。

### 4.3 形态准入与结束政策

- 超级变身：资源与动作映射准备且施放准入通过后进入；已处于同一形态时，只有再次通过施放准入才刷新本次形态身份与时限，不叠加多个身体。
- 金手指：检查超级变身对应的来源技能状态、形态能力、身体动作/时长及其他实际准入条件。GMS062 对应分支同时检查 Morph 能力和 `5121003` 状态，不能降为“任意 Morph”布尔值；失败时不创建已命中结果或数字，不回退成普通攻击。
- 当前来源几何未闭合，因此目标区域是点名的 `PRODUCT-DECISION`，不是 CMS079 事实：金手指为朝向前方 X `0..320`、脚点相对 Y `-120..80`、最多 1 个；潜龙出渊为 X `0..520`、Y `-180..100`、最多 6 个。两者都要求 impact 时当前 generation 的来源 bodyRect，并按前向距离、垂直距离、sourceIndex、runtimeId 稳定排序；缺矩形或资格来源不明时 fail closed。
- 潜龙出渊：普通/变身各自有明确动作支持表；只有经目标源对账的路径或单独声明的产品路径才开放。
- 形态到期/取消：清理形态自身状态和资源关系，恢复普通身体，并按当前有效动作/移动状态重新投影。新施放重新检查资格；已接纳的身体动作、排队 shot 和反馈按各自已核对的生命周期推进，不能因 FormState 清理而统一清空。场景退役、目标代际失效和技能明确取消分别记录原因。
- 玩家受击入口中的技能专属取消与形态取消是两条路径。OpenMS 的 Chakra 特例及 GMS062 的条件分支不构成三技能在所有路径下一律可打断/不可打断的证明；完整矩阵仍需逐入口核对。
- 形态字段按真实消费路径映射。`speed/jump` 等字段需对账移动消费者，`superman` 或尚未恢复原名的 metadata 布尔值不能靠名称推断无敌；也不能未经核对就把形态限定为仅换外观。

## 5. 测试结果、受击与死亡

### 5.1 测试结果提供器

测试数值提供器位于 Subsystem 的实际伤害生成入口，返回可重放的 `HitOutcome`。准入、目标获取、攻击触发、受击接纳与保护仍由对应业务模块执行。

- 技能保留 `castId → impactId → targetId/targetGeneration → damageLineOrdinal`；接触或脚本输入分配 `interactionId`。同一个 impact 可以有多条真实伤害行，每条独立经过目标入口。
- 每条结果的数值在生成时记录，MISS 用明确的结果种类表达；数字组件按展示合同显示 MISS 或 1–100。固定 seed、抽样策略和脚本序列可重现 MISS、1、100 及多段混合序列，但脚本覆盖不证明原版随机相关性。
- `damageLineOrdinal` 是伤害身份；`lineIndex`、字形、间距、显示延迟属于反馈。两者可以有确定映射，不能因 Renderer 创建或恢复一行数字而再次伤害。
- 几何路径只在来源闭合或已明确标注的产品范围内开放。显式目标注入可以验证受击与呈现合同，不等于恢复源缺失碰撞。
- 玩家接触通过真正的接纳与保护路径限流；不能把任意演示重入间隔当成原版受击窗口，也不能每个渲染帧生成新受击。

### 5.2 计数与幂等

技能伤害应用以 `(castId, impactId, targetId, targetGeneration, damageLineOrdinal)` 去重，并由 `outcomeId` 关联生成结果与接纳回执；接触/脚本使用相应交互身份。批次反馈另有稳定身份。不存在每个 cast-target 只能伤害一次的限制。

接纳回执是本项目明确增加的内部语义。OpenMS `damageMob()` 的布尔返回值表示此次是否致死，非致死有效伤害同样返回 `false`；不能直接把该布尔值映射为 `accepted`。是否接纳、是否正伤害、是否启动反应和是否致死分别记录。

| 已接纳结果 | 计数变化 | 主体与反馈 |
| --- | --- | --- |
| 已接纳 MISS | 不变 | 玩家建立非正保护；怪物可更新名称/仇恨；不启动普通正伤害反应，不触发测试死亡 |
| 已接纳正伤害，原计数 0 或 1 | 加 1 | 再按 `pushed`、反应期限、动作资源和当前攻击判断反应；没有新 `hit1` 也可计数 |
| 已接纳正伤害，原计数 2 | 加 1，进入 `dying` | 只触发一次死亡，清理怪物待触发攻击和反冲；已有批次反馈独立收尾 |
| 重复应用、过期 generation、已 dying/removed 的新伤害 | 不变 | 拒绝新业务接纳，不重复伤害/死亡；不因此删除同一已生成批次的剩余反馈 |

一个多段技能可以在一次施放内累计到第三次有效受击。OpenMS 在同一批次中继续派发已生成伤害线的反馈，目标死亡后则拒绝再次产生业务伤害。实现应分别保存批次反馈与逐行接纳回执，不能把展示数、受击动画次数或施放次数当成死亡计数。

### 5.3 死亡和移除

第三次有效受击在权威状态中立即使实例不可再次接纳伤害，清理 `pendingAttack`、反冲及存活期状态，并选定死亡呈现。业务侧按已准备的死亡动作时间/明确测试移除政策推进 `dying → removed`。Canvas 播放完成不决定移除，图片解码慢也不延长业务生命。

死亡素材或 timing 不完整时，必须在能力准备阶段明确诊断和限定可验证范围，不静默补默认 delay，不伪称源死亡动画完整。自动复活、奖励、掉落是后续独立能力；测试重置若需要重新生成，必须创建新的 generation。

### 5.4 玩家接纳、保护与反应

- OpenMS 接纳普通受击后，正伤害写 `+1500 ms`，非正伤害写 `−1500 ms`；两者非零时都阻止普通本地路径再次接受受击。可以用等价的保护种类/期限表示，不要求公开负数计时字段。
- 仅正伤害启动对应表情、alert 和正计时闪灰路径；MISS 不新启动这些表现，也不无条件清掉之前存在的表情/alert。GMS062 表情 helper 在 Morph 存在时抑制普通人体表情。
- 外力在 Subsystem 物理模块处理，保留无方向、抗性和来源差异；不能给每个 hit 固定 Render 位移。GMS062 本地来源分支会按结果生成冲量，但外部已结算来源可传入冲量，不能泛化为所有 MISS 都强制清零所有外力。
- 普通正伤害不统一把身体 phase 改成 `hit`。技能打断按具体路径处理；攻击姿态本身也不构成统一无敌条件。

### 5.5 怪物伤害、动作与反冲

| 条件 | 伤害/测试计数 | 反应与当前攻击 |
| --- | --- | --- |
| 不存活、不活动、技能限制或来源无敌条件拒绝 | 不接纳 | 不启动新反应 |
| 零伤害 | 不增加正伤害计数 | 可更新名称/仇恨，不新启动普通反冲 |
| 正伤害低于 `pushed` | 正常接纳 | 不启动新受击反应 |
| 反应期限仍有效或缺少 `hit1` | 正常接纳 | 不重启反应，期限不是伤害无敌窗口 |
| 满足反应条件且未攻击 | 正常接纳 | 进入相应受击姿态并按运动条件反冲 |
| 满足反应条件且正在攻击 | 正常接纳 | 保留攻击姿态/进度及待触发攻击，可同时反冲 |
| 达到测试致死条件 | 该次加到三 | 转死亡并清理待攻击、反冲；死亡优先于非致死反应 |

反冲经已支持的地面/飞行物理路径推进，受地形与运动类型约束，不等于给宿主加一段 CSS 位移。1–100 数值可能全部低于某些模板的 `pushed`；验收选择跨门槛夹具，而不是改低源门槛或强制所有 hit 播 `hit1`。完整 AI 可以后续独立扩展，当前可达受击物理仍须有真实所有者及验证。

### 5.6 反馈激活、锚点与收尾

OpenMS 技能数字先排队，到每行激活时采样该目标当前位置和当前帧几何，再解除跟随、固定世界锚点。所查金手指与潜龙数字使用默认 `line × 120 ms` 显示延迟；金手指行间距 15，普通行间距 30；这是该固定 OpenMS 实现的值，尚非 CMS079 常量证明。

在本项目中，待激活计划由 Subsystem 侧呈现调度持有，投影使用权威姿态和内容几何解析锚点。目标提前退役时保留该代际最后的可解析姿态/几何供本批反馈收尾，此处是避免重新附着的 Loom 适配决定；不得转查新 generation。激活后的数字携带固定锚点与当前年龄进入 `ms-combat-number`，目标随后移动、死亡或移除均不再次触发伤害。形态、目标或场景的不同取消原因分别处理，场景退役会清理所属视觉实例。

## 6. 资源内容与适配

M8.1 已完成的是 `struct.mob.Mob`、`group.mob.Placement`、`group.mob.ActionFrame`、`resource.Mob` 四表，详见[M8.1 记录](../roadmap/M8.1-MOB-CONTENT-IMPORT-EVIDENCE.md)。新增能力需要自己的内容审计与发布闭包。

| 内容输入 | 需要保留/编译的内容 | 消费者 |
| --- | --- | --- |
| CMS079 Skill/String 的三个指定技能 | ID、中文名、等级、身体动作引用、形态引用、实际伤害行/触发参数、所有可达视觉分支和来源 | Skill 执行定义 / 有限呈现定义 |
| CMS079 Morph | 形态 ID、性别映射证据、能力与移动属性的真实消费者、动作目录、origin、delay、资源身份及缺失标记 | Form/Movement 适配及 `ms-morph` 的 render-ready Clip |
| Mob 受击与攻击条件 | 已存在的 `pushed`、动作时长、攻击触发信息、动作/身体框缺失分类；逐字段记录内容可用性 | 受击/物理/技能运行时；不在 `ms-mob` 内重新解释源规则 |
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
- 后续结构提交必须使用最新权威投影，或与已发布标量更新同步维护的完整树。当前 `activeRenderChildren` 不能在位置/深度/动作已更新后仍作为陈旧 replace 输入；新身体或数字插入不得把玩家回滚到旧姿态。发布失败时也不得把未成功状态记入已发布缓存。
- 本轮技能阶段、形态、受击与需要恢复的数字/效果使用 retained 描述。`emit()` 仅可承载允许丢失且不需恢复的纯视觉冲量。
- Custom Element 不自行修改 managed children、不删除自身 RenderNode、不反向更新业务权威。

容量分别记录单图业务实例、独立视觉实例、同时活跃数字/效果、Canvas 像素、解码与读取预算。2,133 是全地图放置合计，不能拿它与单个静态 batch 的 512 上限比较；审计中的单图 59 条也不是预先批准的运行时并发预算。

## 8. 提交、恢复与故障时序

| 场景 | 必须保持的结果 |
| --- | --- |
| 首次入图/异步跨图准备 | 内容和地图局部结构先准备；提交前重新读取当前玩家、形态期限及动作状态，再构造投影。不得提交异步准备开始时捕获的旧 FormState/位置；不会暴露半套实例关系 |
| 变身准备失败 | 普通身体与权威形态保持，不能靠已播放的转换特效冒充变身成功 |
| 换形及解除 | world identity 保持；新 body key/内容组合一致；旧解码回调不能覆盖新身体。新技能资格与已接纳 shot 生命周期分开 |
| 离屏再进入 | 依据当前权威时间取样，不从第零帧重新播放，也不重置三次受击计数 |
| Renderer/载体恢复 | Snapshot 含当前形态、施放阶段和有效视觉描述；不重随机、不重计数，不恢复已过期效果 |
| 跨图 | 玩家形态及剩余时间进入新场景；旧地图的 Mob/施放/效果/数字退役，迟到结果按场景和实例身份拒绝 |
| 目标移除后仍有本批反馈 | 已激活数字按固定锚点收尾；待激活行使用原代际保留的姿态/几何，不重新附着，也不再次伤害 |
| 受击与攻击同刻发生 | 按已核对的运行时阶段顺序执行，并记录接纳/反应/致死回执；Render 到达次序不决定攻击取消 |
| Render replace 失败 | 明确区分尚未安装新 authority 与旧画面可持续交互；不能把现有 fatal/close 路径描述为已经实现无损回滚 |

场景 epoch、业务 generation、形态/动作实例身份、资源版本和 RenderNode key 各有用途，不合并为一个万能 generation。它们是应用关联，不增加 LoomRealm 公共顶层字段，也不要求每个节点重复传完整上下文。

## 9. 现有代码接入点

| 当前入口 | M8 计划变更 |
| --- | --- |
| `components/ms-field/src/validate.mjs`、`limits.mjs`、`elements.mjs` | 有限视觉子类型、通用宿主身份/锚点、组件注册与验证 |
| `components/ms-avatar/src/ms-avatar.mjs`、`presentation-attrs.mjs`、`presentation-timing.mjs` | 统一 retained 身体/表情播放身份与时间；身体修饰；协调旧 one-shot 路径 |
| `components/cms-actor/src/adventure-adapter.mjs`、`ms-avatar/src/plan-projection.mjs` | 预发布本轮实际动作/表情集合；保持纸娃娃与 Morph 适配分开 |
| `systems/adventure-map/avatar-locomotion.mjs`、`subsystem.mjs` | 分离身体动作、表情、保护与物理反应；增加 Form/Cast/impact/逐行回执/MobLife/反馈调度的权威模块，避免堆成单个渲染状态机 |
| Movement 与 Simulation scheduler | 接入受击外力及怪物反冲的实际物理路径；明确当前 20 ms 与来源受击/技能时序的映射、恢复及同刻执行顺序 |
| `field-project.mjs`、`movement-render-projection.mjs` 与地图 batch planner | 多实体排序、稳定身份、静态批次安全边界；使结构提交基于最新状态，消除陈旧 children 覆盖标量更新 |
| 场景 epoch、Portal 事务与资源准备路径 | 准备/提交前重取权威状态；保留玩家形态剩余时间，清理地图局部攻击及反馈；独立检查 retained 与像素就绪 |
| 内容导入、PWA 打包与资源收集 | Skill/Morph/字形及实际效果分支的闭包、资源版本与诊断 |

表中是实施落点，不是已完成代码变更。共同基础从首片建立；后续切片增加形态、技能、结果反馈与生命周期，不再次迁移实例或动作时钟所有权。

## 10. 可验证的设计退出条件

1. 三技能的内容、资格、动作、impact、伤害行和效果映射逐项有固定来源；未闭合分支与测试注入分别标记。
2. 玩家正伤害和 MISS 都建立保护；MISS 不新启动正伤害表情/闪灰。保护期限内的下一次本地受击被拒绝，期限结束后恢复接纳。
3. 玩家攻击中受击分别验证身体动作、表情、alert、冲量与技能专属处理；不以统一 hurt 或一律不中断通过验收。普通人体表情不叠到 Morph。
4. 怪物分别覆盖低于/达到 `pushed`、反应期限内继续伤害、缺 `hit1`、攻击中反冲及死亡清理待攻击；每项断言分别检查伤害与反应。
5. 单个多段施放注入 `MISS → hit(37) → hit(100) → hit(1)`，已接纳正伤害计数为 `0 → 1 → 2 → dying`；同 cast 的不同伤害行不被误去重，相同行重投不增加计数。
6. 第三次有效受击后拒绝新业务伤害；同一已生成批次的剩余反馈可以按计划收尾，不再次伤害或触发死亡。
7. 延迟数字激活前目标移动，按激活时位置/帧几何取锚点；激活后不跟随。同位置新 generation 不接收旧数字，视觉恢复不重结算。
8. 同一人物普通/变身切换保持位置、身份和正确普通外观；形态刷新与身体动作再次播放各有身份。金手指拒绝普通形态及不满足超级变身能力/来源状态的形态。
9. 潜龙左右朝向、普通/变身动作支持和实际效果分支按定义投影；动作、武器或资源未准备时诊断，不静默替代成另一种攻击。
10. 形态到期与已接纳 shot 并存：新施放资格重新检查，旧攻击按自己的生命周期推进；技能明确取消、目标失效与场景退役独立覆盖。
11. 资源慢加载、断连、快照、离屏、后台恢复与跨图不重抽数值或重置保护/反应/形态期限；跨图提交重取最新玩家与形态状态。
12. 标量位置/动作更新后插入数字或替换身体，不回滚已发布状态；同 carrier 复用、未变 data、资源晚到均不重启动作身份。
13. 当前发布地图/模板覆盖与业务实例、视觉实例、Canvas、资源预算分别记录；既有移动、Camera、Portal、地图遮挡及 PWA 闭包回归保持。
14. 新 Evidence 只记录实际执行的内容审计和验证；本轮静态源码核对不冒充运行时测试，M8.0/M8.1/R1–R3 历史结果不改写。

实施顺序及每片完成门统一见[实施路线图](../roadmap/IMPLEMENTATION-ROADMAP.md)。组件的具体局部合同见[组件目录](../ms-components/README.md)。

## 11. 固定参考

- [受击、技能与形态来源证据](../references/M8-COMBAT-AND-FORM-SOURCE-EVIDENCE.md)：玩家/怪物行为、逐行结算、数字激活、形态资格与取消、OpenMS 本地政策、v62 原指令及目标版本缺口的集中索引。
- [OpenMS SkillForms](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/skills/skill-forms.js)、[Morph 提取](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/tools/skill-world-data.js)、[形态分类](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/skills/skill-world-rules.js)。
- [OpenMS 技能准入与结果](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/skills/skill-attack.js)、[技能视觉编译](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/tools/skill-data.js)、[资源阶段选择](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/skills/skill-resources.js)。
- [OpenMS 怪物呈现](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/combat/offline-mob-renderer.js)、[数字与独立效果](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/combat/combat-presentation.js)。
- [邻近 v83 Skill 结构参考](https://github.com/P0nk/Cosmic/blob/fec53bc7714dc0f1ae3f50b2986cdf2727e0912a/wz/Skill.wz/512.img.xml)、[String 技能名](https://github.com/P0nk/Cosmic/blob/fec53bc7714dc0f1ae3f50b2986cdf2727e0912a/wz/String.wz/Skill.img.xml)、[Morph 1001](https://github.com/P0nk/Cosmic/blob/fec53bc7714dc0f1ae3f50b2986cdf2727e0912a/wz/Morph.wz/1001.img.xml)。这些仅作目标源对账入口。
- [v62 恢复状态](https://github.com/colemancda/MapleStory-v62-Decomp/blob/e7e4ca75337fbb9581127614f7de8b6bfa83e4be/docs/classes/README.md)、[本项目三源分析](../references/MOB-RUNTIME-ALIGNMENT-ANALYSIS.md)。
