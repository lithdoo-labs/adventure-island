# ms-avatar — 纸娃娃角色呈现组件设计

> **状态：2026-11-30 M8 候选合同；未冻结，未宣称本轮实现完成。** 本文依据 [M8 Render 与技能运行时总体设计](../architecture/M8-RENDER-AND-SKILL-RUNTIME-DESIGN.md) 修订技能、受击、表情和换形边界。M4–M7.8 的既有实现与历史验收保持其原范围。
> **契约维护：** 直接同步修订文档、Validator、投影和测试，不引入 `schemaVersion`、兼容分支或运行时协商。`ResourceRef.contentVersion` 仍是资源内容身份。
> **实现基线：** `8a25922` 的 [ms-avatar 实现](../../components/ms-avatar/src/ms-avatar.mjs) 接收六个呈现 attrs，默认使用 Subsystem 投影的帧和 elapsed；其旧 one-shot 与本地表情循环路径尚未统一。本文的 M8 目标不代表这些扩展已经存在。

## 1. 目标与职责

`ms-avatar` 消费已解析的纸娃娃外观、动作 Clip 和当前呈现状态，在局部 Canvas 合成身体、装备与面部表情。世界定位由 [ms-world-item](./ms-world-item.md) 承担；超级变身的独立 Morph 身体由 [ms-morph](./ms-morph.md) 承担。

| 所属层 | 职责 |
| --- | --- |
| Subsystem / Field Runtime | 拥有人物、装备、FormState、SkillCastState、受击保护、alert、动作与表情实例及物理冲量；按来源条件选择姿态和转换时机 |
| Adapter / Render Projection | 解析源内容与动作映射；生成外观、Clip、实例时间和身体修饰；选择当前身体子类型 |
| ms-avatar | 验证组合，按投影时间求帧，读取与解码资源，执行局部布局、遮挡、颜色调制和完整帧绘制 |
| ms-action | 保存并验证一个纸娃娃动作 Clip，向父组件提供只读定义；不播放、不下载、不绘制 |
| 世界投影 | 计算位置、Camera 和统一深度；名称、技能效果与数字有独立呈现实例 |

技能准入、命中、测试随机数、有效受击次数、死亡、冷却和形态到期都由上游决定。组件不根据动画结束提交这些结果。纸娃娃内部 zOrder/slot occlusion 与世界排序保持独立。

## 2. RenderNode 与呈现输入

继续使用 LoomRealm 的 `key / tag / attrs / data / children` 五字段。本文的应用字段不扩展平台顶层协议。直接子节点仅为 `ms-action`；身体部件和装备不是独立 RenderNode。

### 2.1 当前已实现的 attrs

`8a25922` 的 [呈现属性集合](../../components/ms-avatar/src/presentation-attrs.mjs) 和 [Field Validator](../../components/ms-field/src/validate.mjs) 包含以下六项：

| 属性 | 当前输入意义 |
| --- | --- |
| `action` | 当前已解析身体动作名，精确匹配动作子节点 |
| `facing` | `left` 或 `right` |
| `expression` | 当前表情名 |
| `one-shot-enabled` | 旧一次性动作路径的许可属性；不是技能准入状态 |
| `frame-index` | Subsystem 投影的身体帧索引 |
| `elapsed-ms` | Subsystem 投影的身体累计时间 |

当前 data 顶层为 `appearance / sprites / expressions`。当前六属性、数据校验和实际播放器不能与旧“四属性 + Renderer 独立技能时钟”描述混用。特别是当前默认 Subsystem clock 会停止本地 RAF，而旧 one-shot/表情代码仍有本地状态；M8 实现必须先统一这条链路。

### 2.2 M8 目标呈现合同

下表定义逻辑输入，不冻结它们最终落到 attrs 或 data 的字段形状；实现时须同步更新封闭校验集合。

| 通道 | 候选逻辑内容 | 更新意义 |
| --- | --- | --- |
| 身体播放 | `actionInstanceId / action / elapsedMs / frameIndex`、明确播放方式 | 同一实例继续取样；新实例即使动作同名，也表示新一次播放 |
| 面部播放 | `expressionInstanceId / expression / elapsedMs / frameIndex` | 与身体分开取样，支持移动或施法中的受击表情 |
| 身体修饰 | `opacity`（0–255）、明确 RGB `tint`、有限的闪烁/颜色修饰及其实例时间 | 只作用纸娃娃合成，不影响独立名称、数字或效果 |
| 组合关联 | 普通外观引用及父目录/动作定义的组合身份 | 使旧资源和不兼容的父子组合失效；不是 Schema 版本 |

高频位置仍不进入 Avatar。身体和表情的播放身份也不等于 RenderNode key、Content 版本或技能伤害结果 ID。两次分别通过受击准入的正伤害可以保持同一 `ms-avatar` 元素，同时投影新的表情实例身份；MISS 不因此创建新的受击表情实例。

### 2.3 retained 状态与瞬时事件

M8 的攻击、技能、受击表情／身体修饰与已定义的生命阶段使用可恢复的 retained 呈现状态；普通受击不被统一编码成身体 `hurt` 阶段。旧的“技能只由 transient action Event 触发”和“不增加播放身份或 retained 技能状态”限制不再用于 M8。

若保留纯视觉瞬时事件入口，它只承载允许丢失、无需恢复的局部冲量：

- 只作用于当前 live target，不补播旧事件；
- 不改变 retained 身体/表情实例，不制造 SkillCast 或命中结果；
- 不决定技能成功、结束、取消、无敌解除或形态退出；
- 缺少有效资源或组合时可以拒绝该视觉冲量，但不得修改业务状态。

`one-shot-enabled` 的现有路径需在实施时明确归并或收束，不得与新的 retained 技能播放器同时争夺当前动作。

## 3. 纸娃娃共享 data 与素材

现有父级 data 的三个目录保持分工：

| 目录 | 含义 |
| --- | --- |
| `appearance.zOrder` | Adapter 输出的角色内部层序，前景到背景；Painter 逆序绘制 |
| `sprites.pages/items` | 真实图像页、逻辑小图、Content 身份及裁剪矩形 |
| `expressions` | 已解析的表情帧和 Layer，不含业务准入或伤害规则 |

M8 的呈现状态和组合关联按 §2.2 扩展；不能把新字段写进文档后就宣称旧 Validator 已接受。

### 3.1 appearance 与组合关联

- zOrder 必须非空且名称唯一；每个身体或表情 Layer 的 z 必须存在。
- 装备、skin、hair、face 的业务选择在 Adapter 之前确定，不由组件按 ID 查 FSDB。
- 影响 Clip 兼容性的父目录变化与受影响动作定义必须同次 Domain 提交，并绑定可校验的组合身份，见 §8。
- 普通外观逻辑选择由人物状态保留；换成 Morph 不改写装备，也不把 Morph 假装成纸娃娃 body/head。

### 3.2 sprites：图像页与逻辑小图

- page 提供 `{namespace,key,contentVersion}` 与预期整页尺寸；item 提供 page ID 和页内 `source` 矩形。
- `contentVersion` 使用 Content API 的精确内容身份。不能传私有 URL、原始 WZ 或 PNG 字节。
- page 尺寸为正整数；source 起点非负、宽高为正，声明边界和实际解码边界都要验证。
- 同一完整资源身份的页面尺寸声明必须一致。缓存依完整资源身份共享，不能跨版本复用。
- 图集必须是实际像素合成结果；打包多个文件不等于图集。独立 PNG 作为一页时也使用同样的 page/item 引用。
- 不通过 trim 或重新居中改变源小图逻辑尺寸、origin 和 anchors；若以后引入裁剪优化，必须先定义保真的坐标映射。

### 3.3 expressions：独立表情目录与时间

表情帧沿用 `durationMs / layers`，Layer 使用当前身体帧建立的锚点。`default` 必须可解析，可以是无额外覆盖的静态帧。

- 表情实例身份决定是否是一次新的播放，重复投影同一实例不重启。
- 同名定义更新在兼容组合内保留权威 elapsed，再定位新帧表。
- 身体 `showFace=false` 只隐藏当前表情层，不暂停或重置表情实例。
- 未知表情产生明确诊断；不能悄悄选择另一个业务表情。
- Morph 没有独立脸层时，不复用普通人的脸部覆盖；其受击表现由当前形态定义决定。

## 4. Action 子节点与发布规则

`ms-action` 定义当前普通外观可触发的有限身体动作集合，包括待机、移动和本轮技能所需动作。受击首先独立处理保护、表情、修饰、物理和技能专属反应；只有来源确实要求身体动作切换时才纳入对应 Clip。实际源动作与“动作意图”由 Adapter 做明确映射，不假设存在名为 `hit` 的人物身体动作。

- 技能准入前应准备其可达动作、表情和资源闭包；当前 Adapter 默认发布有限集合，不能把源文件有某动作当成已经发布。
- 同一 Avatar 下动作名唯一。重名不能按 DOM 顺序任选。
- 动作名与节点身份分离；改名或重建使用 fresh key。
- 已有 Clip 的数据更新走 `update()`；子节点增删/重排走 `replace()`。
- `receiveRenderData()` 得到完整当前对象，嵌套帧表不是平台原生嵌套 Patch。
- Snapshot/replace 携带完整当前树；子节点拆分不提供自动流式加载。

纸娃娃 Clip 的字段、几何和快照通知见 [ms-action](./ms-action.md)。Mob/Morph 可共享取样工具，但使用各自已解析帧目录，不强行复用纸娃娃 Layer 合同。

## 5. 呈现取样与状态更新

### 5.1 身体实例

Subsystem 先按角色状态和技能专属规则选择身体动作与播放实例，再投影给 Avatar。普通受击不自动抢占当前攻击；是否取消技能需要有对应入口证据，不能建立统一 `hurt > cast > walk` 优先级，也不能声明施法一律不受打断。组件不根据一组业务布尔值自行裁决。

| 输入变化 | M8 目标行为 |
| --- | --- |
| 同一动作实例、更新 elapsed/frame | 定位当前帧，不重新播放 |
| 新实例但同名动作 | 使用新实例给出的起点/elapsed，支持重复施放 |
| 同实例的有效 Clip 定义修订 | 校验新组合后按当前 elapsed 重新 seek |
| 当前 Clip 缺失或失效 | 保留上游选择与时间，拒绝不合法像素；恢复后取样当前阶段 |
| 资源晚到 | 绘制当前阶段，旧请求不能补画捕获时的帧 |
| 动作视觉到达末帧 | 按声明播放方式显示或结束局部画面，不转换业务状态 |

### 5.2 表情与身体修饰

表情具有独立实例和时间，不被身体动作重启。身体 opacity（0–255）与 RGB tint 是不同视觉量；闪烁策略必须有有限、可校验的时间参数，不能以透明度替代颜色语义。

受击准入和保护不由闪烁结果决定。修饰只作用身体 Canvas；名称、血条、数字与特效是否采用同样修饰，由各自投影明确给出。

OpenMS 的 `applyHitPresentation` 与 062 受击／更新原指令支持以下独立状态，证据范围见 [源码核对](../references/M8-COMBAT-AND-FORM-SOURCE-EVIDENCE.md)：

| 已通过本地普通受击准入的结果 | 上游保护状态 | 传给身体的表现 |
| --- | --- | --- |
| 正伤害 | OpenMS 为 +1500 ms；非零期间阻止下一次普通本地受击 | 按独立条件请求受击表情、alert 与正计时闪灰；是否施加物理冲量由物理／抗性路径决定 |
| MISS／非正伤害 | OpenMS 为 −1500 ms；同样提供接纳保护 | 不启动新的正伤害闪灰／表情；不清掉已有 alert／表情，也不凭 MISS 结果强制替换身体动作 |

有符号计时可以用保持等价语义的应用状态表示，不要求向 Renderer 暴露原生对象偏移。闪灰计数与表情时间分别取样；062 已核对写入 ±1500 和每次向零推进 30 的原指令，原始外层调度链尚未完整追完，毫秒和固定步进映射引用 OpenMS 实现。其普通闪灰为 RGB 颜色调制，不能直接替换成透明度闪烁。

OpenMS 的正伤害明确调用 `interruptChakra`，未设置统一 `hit` 身体阶段；062 也以特定技能分支进入取消处理。M8 三技能的其它打断路径须按来源补齐，不能从该入口未取消就推定所有路径均不可打断。物理冲量写入 Simulation 后投影最终世界位置，不在 Avatar 局部偏移中替代。062 的“本地非正伤害不生成普通冲量”只适用于来源非空的本地生成分支，不覆盖已经携带外部冲量的另一入口。

### 5.3 帧定位

保留 Clip 的确定性取样规则：`loop` 对全段取模；`hold` 超时保持末帧；`suffix-loop` 首轮完整播放后只循环后缀。M8 的一次性身体阶段可使用明确的播放方式和阶段终点，取样结束不能自动决定接下来播放什么。

零时长、负值、缺失 timing 的转换按源类型和 Adapter 决策处理，不能将 Mob 的缺 delay 规则、Avatar Clip 的合法零帧和 OpenMS 的默认值合成一个通用兜底。大时间步直接定位当前帧，不逐帧补画。

## 6. 时钟、断连与恢复

身体动作、表情实例、FormState、技能阶段的权威时间属于 Subsystem。当前实现按投影 frame/elapsed 绘制；M8 继续保持这条权威边界。

Renderer 可以为明确的纯视觉修饰做局部取样。局部时钟不能推进技能、命中、死亡或变身期限；不同来源时钟的绝对时间不能直接相减。OpenMS 的保护／闪灰固定步进、动作累计时长及形态到期是不同时间合同，不能因现有移动 tick 为 20 ms 就全部改写成同一种计时。若增加插值或本地采样，需定义权威取样基准、暂停和校正，并验证它不会重启 retained 实例。

`RenderClockProvider` 仍是未落地的历史候选能力，本文不以祖先 Provider 或隐含全局 Clock 为 M8 已有基础。

| 场景 | M8 目标行为 |
| --- | --- |
| 同一 live 元素移动/重排 | 保留 identity；以最新 retained 状态取样 |
| 暂时断连/离屏释放 | 停止本地绘制并使旧 paint 失效；不暂停人物的权威时间 |
| 重连或新身体元素创建 | 从当前投影恢复动作、表情和修饰阶段，不能从零重播旧技能 |
| 载体失去连接 | 可保留最后合法像素，但不得把它当新 Patch 的权威 baseline |
| 最终销毁 | 释放本地租约和缓存引用；普通外观与形态业务状态仍由上游持有 |

## 7. 纸娃娃布局、遮挡与变换

Layer 的字段定义见 [ms-action.md](./ms-action.md)。本节固定 Painter 的解释顺序。

### 7.1 锚点布局

- Action 帧的 Layer 数组按**锚点依赖顺序**排列，通常为 body → head → face/hair → attached equipment；它不是最终 z 绘制顺序。
- 第一层作为根部件，以 Avatar 局部身体原点放置，并建立初始锚点表。
- 后续 Layer 有锚点时，按固定优先级寻找其本地锚点与已建立锚点表的第一个共同名称：navel → neck → hand → brow → handMove。将两点重合，计算该层原点。
- 只登记尚不存在的锚点，不覆盖先前建立的同名锚点。
- Layer 没有 anchors 时放在身体原点；Layer 声明了 anchors 但没有任何可匹配锚点时跳过该 Layer，并报告 LAYER_ANCHOR_MISSING，不猜测位置。
- Layer 的 origin 是小图内部与计算出的部件原点对齐的像素坐标；anchors 是相对该 origin 的局部向量。图集裁剪不改变它们。
- Expression Layer 使用当前身体帧建立的锚点表；不发布新锚点，也不另起一套身体布局。

### 7.2 zOrder 与 slot occlusion

- 先完成锚点布局，再执行 slot occlusion，最后按父级 zOrder 绘制。
- zOrder 为前景到背景；背景先画、前景后画。相同 z 的 Layer 保持输入数组顺序，较早项在后、较晚项在前。
- Layer 的 priority 与 tag 必须同时存在或同时缺省。它们是 Adapter 已解析的遮挡事实，不是 Renderer 反向解析 WZ 的入口。
- 参与遮挡的 Layer 按确定的绘制顺序逐层处理 slot token：更高 priority 可替换较低 priority 的 token 所有者；相同 priority 共存；某 Layer 在任一 token 上输掉时整层隐藏，已先占用的其他 token 不回滚。z 为 face 的 Layer 不参与该 slot 遮挡遍历。
- 需要 slot 遮挡的 CMS079 部件若缺少 islot/vslot/zmap/smap 元数据，Adapter 必须拒绝生成 Clip；不得省略遮挡字段来退化为全画。

### 7.3 变换顺序

每帧变换作用于整套身体合成：

1. 以当前身体局部原点为基准应用 frame move；只作用当前帧，不累计。
2. 完成锚点布局。
3. 按 frame rotate 绕身体原点顺时针旋转；当前 Clip 只接受 0°、90°、180°、270°。
4. 身体原画朝左。facing=right 与 frame flip 做 XOR；结果为真时绕身体原点水平镜像整套合成，位置和像素内容同时镜像。
5. 表情 Layer 与身体使用同一套最终变换。

## 8. 外观、身体替换与组合一致性

**Store 原子提交、DOM 回调完成、图像解码与像素就绪是四个不同边界。** 现有平台没有已经验证可用的 Avatar `ProjectionBatch` 开始/结束 API；M8 不把历史接口提案作为现成能力。

### 8.1 同次提交与可验证组合

| 变化 | 发布方式 |
| --- | --- |
| 不改变兼容关系的单 Clip 修订 | `update()` 该节点的 `data.clip` |
| 外观与动作集合不变，但目录/Clip 内容变化 | 同次提交更新父目录、受影响 Clip 和呈现状态 |
| 动作子节点集合变化 | `replace()` 发布候选树 |
| 普通 Avatar 与 Morph 身体互换 | 保持玩家世界宿主，结构提交替换身体子类型并使用 fresh key |

投影准备阶段验证完整的父目录和所有受影响 Clip；组件绘制前再读取当前直接子节点快照并验证组合。父目录与 Clip 要有可检查的组合身份关联，防止相同 sprite ID 在混合代际中误配。该应用关联不是 Schema 版本，也不是平台所有 callback 已完成的证明；只延迟一个 microtask 同样不能证明完成。

实现必须基于真实 WebProjector 验证 data/attrs/children 到达顺序和失败路径。若当前组合无法证明有效，则停止提交新像素并诊断，不能靠旧装备像素伪装新外观。是否需要宿主额外通知，应由这一验证结果决定，单独实现和记录。

### 8.2 变身交接

- 变身前准备目标 Morph 的内容、动作映射和资源；准备失败不提交新 FormState。
- 普通外观引用保留在人物状态，Avatar DOM 的销毁不能使装备选择丢失。
- 同一玩家宿主只承载一个活动身体。`ms-avatar → ms-morph → ms-avatar` 每次结构重建均使用合法的新子 key；被删除的动作子 key 也不能复活。
- 转换的身体和独立转换特效分别有自己的生命周期。特效结束不解除形态。
- 解除时根据当前普通外观和仍有效的角色／技能状态生成普通身体。形态结束与已接纳攻击生命周期分离，不能通过替换身体自动清空 queued shot；动作兼容或取消条件须在技能规则中明确，不能恢复过期的移动前姿态或猜造一次通用动作取消。
- 新身体内容已准备不等于 Canvas 已同帧就绪；局部就绪与交接画面须在浏览器验收中单独验证。

### 8.3 首次挂载与失效

`connectedCallback()` 不是数据完成通知。只有父目录、当前动作和所需表情构成有效组合时才绘制；不必等待无关动作。像素等待不会暂停权威时间。身体实例、组合身份或场景所有者变化后，旧加载/解码/paint 结果必须失效。

## 9. 图片资源、缓存与完整帧提交

### 9.1 资源读取和验证

ms-avatar 负责其当前纸娃娃呈现的身体 Action、表情和装备图片租约；人物装备选择与普通外观引用仍由 Subsystem 保留。它通过 LoomRealm Presentation Resource Client，在应用明确绑定的 databasePath 下按 namespace / key / contentVersion 读取完整图集页；调用签名与绑定责任见 [共享定义](./FIELD-PAINT-UNIT-ABI-DRAFT.md)。

- 返回的 contentVersion 必须与请求完全一致。
- MIME essence 必须属于 image/*。
- 解码后的整页宽高必须等于父 data 声明的 page 宽高。
- 每个 sprite source 都要针对实际解码页面重新验证边界。
- 同一资源身份跨父 data/Clip 的页面尺寸声明必须一致；冲突拒绝，不拉伸、不跨版本复用。
- 多个动作/表情引用同一页只读取、解码一次；Clip 不持有 PNG 或独立图片缓存。

### 9.2 缓存生命周期

M8 内部模块分工候选：

| 模块 | 职责 |
| --- | --- |
| PresentationSampler | 消费身体、表情和视觉修饰的 retained 播放实例与时间，求当前帧；不决定业务转换 |
| AvatarPainter | 消费已验证的组合和当前帧；布局、遮挡、变换、Canvas 完整帧提交 |
| AvatarResourceCache | 按完整 Content 身份共享整页读取/解码；并发、取消、pin/unpin、LRU 和释放 |

- 资源缓存至少在一个 Avatar 的全部 Action/Expression 间共享。现有共享读取池可复用 immutable Content 读取；跨组件共享 decoded bitmap 仍是需要实现和测量的能力，不能写成已存在。
- 在途读取可用 AbortController 取消；已经启动的 createImageBitmap() 不假定可以立即取消。
- 进入解码队列前、取得解码槽位后、解码完成后均检查条目身份、abort 状态和当前引用状态；已过期的排队任务不得启动。
- 解码并发必须有界；等待队列必须可取消。并发值由运行配置给出。
- 绘制期间 pin 资源；唯一释放路径使用 try/finally unpin。缓存只逐出未 pin 条目。
- 同一绘制轮次中的异常、取消、过期和成功共用释放路径，不漏释放、不重复释放。
- 缓存按整页记录实际解码尺寸和估算字节；容量上限是有限配置，不能把“LRU 条目数”误称为字节预算。

### 9.3 异步绘制和完整帧提交

- 权威身体/表情时间推进不能等待网络、图片解码或 Canvas 绘制 Promise。
- 每次父 data、活动 Clip、表情或实例生命周期变化都会使旧 paint epoch 失效。
- 资源返回时重新读取当前 retained 呈现状态，绘制当下帧；旧异步请求不得提交它最初捕获的过期帧。
- 一帧的全部可见 Layer 资源就绪后才提交完整合成；不得先画身体、再迟到补画武器/头发造成半套外观。
- 同一有效组合内的新帧像素尚未就绪时，可保留上一张完整提交帧，直到当前帧完整可画；若父子组合无效或外观/Clip 身份已变化，必须清除旧画面，不能把旧装备显示成新状态。
- 同一同步任务内的多次属性、data、Event 更新可合并为一次 paint request；合并不改变权威播放时间。
- Canvas 尺寸/DPR 未变化时复用画布并显式清理；避免重复赋相同 width/height 导致清空状态。设备像素尺寸变化时才重新分配。
- 初版使用 Shadow DOM 内部 Canvas；Canvas 不属于 RenderNode 公共输出 ABI。将来是否接入共享 Canvas、PixiJS 或 WebGL 由场景实现决定。

## 10. Validator、诊断与失败策略

验证分为：父级目录和呈现输入；单动作 Clip；当前父子组合；资源实际 MIME/尺寸与裁剪边界。M8 扩展需同步文档、Validator、投影和测试，不能只放宽任意字段。

| 诊断 | 处理 |
| --- | --- |
| `NOT_READY` / `PIXELS_PENDING` | 保留当前 retained 选择；资源就绪后取样当前阶段 |
| `INPUT_INVALID` / `ACTION_INVALID` | 拒绝非法输入或定义，报告字段路径 |
| `ACTION_MISSING` / `DUPLICATE_ACTION` | 当前动作不可用，不猜替代业务动作 |
| `EXPRESSION_MISSING` | 表情层不可用，保留有效身体并报告 |
| `APPEARANCE_INVALID` | 组合或几何关联不一致，拒绝混合像素 |
| `CONTENT_INVALID` / `CONTENT_CONFLICT` | 拒绝版本、尺寸、MIME 或引用不一致的资源 |
| `RESOURCE_LIMIT` | 停止超限工作，记录对应预算项 |
| `LAYER_ANCHOR_MISSING` | 跳过无可匹配锚点的 Layer，记录来源和所需锚点 |

诊断至少关联身体 key、动作/表情实例、组合、字段路径及资源身份。持续错误应去重。呈现失败不能重新随机伤害、增加受击计数或改变形态/技能/死亡业务状态。

## 11. CMS079 Adapter 责任

Renderer 不读取 WZ、不解析 UOL、不推导装备规则。Adapter 是唯一源格式边界。

- Adapter 解析 islot / vslot / zmap / smap，生成 Layer 的 priority/tag 和父级 zOrder。
- 参与遮挡的部件必须提供完整 slot metadata。缺少元数据、奇数长度 slot 字符串、缺失 zmap 槽位、非整数 zmap 值或缺失对应 smap 项时拒绝生成 Clip，不回退为全画。
- priority 由部件 islot 槽位在 zmap 中的最大整数顺序导出；tag 是部件 vslot 与当前 z 层 smap 槽位的有序交集，保持 vslot 原顺序。
- Adapter 负责解析 UOL/alias、源帧引用、repeat 和动作帧顺序，输出确定的 frames 和 durationMs。
- 负 delay、缺失 delay 或未知 repeat 的语义必须以真实 CMS079 样本为依据。不得对所有负 delay 直接取绝对值，不得把缺失值猜成固定时长；不能可靠转换就拒绝该动作并给出源路径诊断。
- 图集构建必须真正合并 PNG 像素并生成 page/item manifest。PWA installation bundle 把多个文件装进同一包不等于图集。
- Adapter 的输出不携带 WZ 私有路径、原始 slot metadata 字符串或 PNG 字节。

## 12. 容量与运行配置

设计要求所有可增长工作都有有限预算，但不把未经 CMS079 测量的数字伪装成 ABI 常量。

实施配置必须分别约束：

- 单个 Avatar data 与单个 Clip 的 compact JSON UTF-8 字节；
- 每 Avatar Action 数、每 Clip 帧数、每帧 Layer 数、每 Layer 锚点数；
- page 宽高、单页解码字节、全缓存解码预算、并发解码数和可取消等待队列；
- 合成 Canvas 的 DPR、设备像素边长和总像素；
- 字符串 UTF-8 长度、坐标绝对值及 source 矩形范围。

JSON 字节测量使用有界计数器，超过预算即停止，不先构造无界序列化字符串。缓存字节按解码页面估算，不把小图 source 尺寸误当整页内存。活动 pin 资源不可逐出；超出活动资源预算时明确报告 RESOURCE_LIMIT。

上述配置数值由真实 CMS079 数据、目标浏览器内存和首帧成本结合像素/性能验收确定。不得直接继承旧 cms-actor 的 32 Action / 256 KiB，也不得照搬 OpenMS GMS083 的动作数量。

## 13. M8 实施验收

| 范围 | 必须验证的行为 |
| --- | --- |
| 当前实现对齐 | 六属性、父数据/Clip 和 Subsystem 时间链与文档一致；旧本地 one-shot 不与新 retained 路径争夺动作 |
| 重复技能/受击 | 同名新动作或表情实例可重启；同一实例重复投影不重播 |
| 身体/表情独立 | 移动、跳跃或施法与受击表情协作；showFace 仅影响显示；无统一 hurt 动作覆盖 |
| MISS 与正伤害 | 两类结果都建立接纳保护；仅正伤害按条件启动闪灰／表情，MISS 不清掉已有独立状态 |
| 技能与物理反应 | 按技能专属打断规则执行；攻击姿态不自动提供保护，外力经 Simulation 改变世界位置 |
| 身体修饰 | opacity、tint、闪烁符合输入；名称和数字不随身体错误翻转/闪烁 |
| 内容与组合 | 正/零/负/缺失 timing、UOL、遮挡、父子代际和缺动作均有确定结果 |
| 换装/换形 | 同次提交、fresh key、当前普通外观恢复、失败保持旧业务状态、慢解码与过期结果隔离；不得顺带取消仍有效 queued shot |
| Snapshot/载体恢复 | 当前技能与表情阶段恢复，旧瞬时事件不补播，业务时间不随 DOM 暂停 |
| 像素与预算 | 锚点、zOrder、slot、rotate/flip、DPR、请求/解码/缓存/Canvas 有界，局部更新不重建全场景 |

实际通过项和版本写入新的实现 Evidence；不能由本次文档修订宣称实现、CMS079 parity 或性能通过。

## 14. 边界

- 技能成功、MISS/测试伤害、三次有效受击死亡和 FormState 到期由总体设计中的上游状态负责。
- Avatar 不拥有技能效果、伤害数字或 Morph 素材；它们有独立组件合同。
- `ms-action` 不持有时钟、网络请求、Canvas 或位图缓存。
- 不跨多个 Domain 拼接一次逻辑换装事务；不假定平台提供 ProjectionBatch 或共享解码缓存。
- 播放实例身份是 M8 所需应用状态，不作为组件 Schema 版本，也不关闭任何原版等价缺口。

## 15. 参考依据

- [M8 总体设计](../architecture/M8-RENDER-AND-SKILL-RUNTIME-DESIGN.md)
- [Field 投影管线](../architecture/FIELD-PROJECTION-PIPELINE.md)
- [受击、技能与变身源码证据](../references/M8-COMBAT-AND-FORM-SOURCE-EVIDENCE.md)
- [OpenMS 玩家受击](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/combat/offline-field.js)
- [062 受击原指令](https://github.com/colemancda/MapleStory-v62-Decomp/blob/e7e4ca75337fbb9581127614f7de8b6bfa83e4be/src/lifted/msmain/chunk_001eb.c#L1342-L2558)
- [062 保护与闪灰更新](https://github.com/colemancda/MapleStory-v62-Decomp/blob/e7e4ca75337fbb9581127614f7de8b6bfa83e4be/src/lifted/msmain/chunk_001e3.c#L4962-L5029)
- [当前 ms-avatar 实现](../../components/ms-avatar/src/ms-avatar.mjs)
- [当前呈现属性](../../components/ms-avatar/src/presentation-attrs.mjs)
- [当前 Avatar Plan 投影](../../components/ms-avatar/src/plan-projection.mjs)
- [当前 Avatar Adapter](../../components/cms-actor/src/adventure-adapter.mjs)
- [旧 cms-actor Avatar Model](../../components/cms-actor/src/avatar-model.mjs)
- [LoomRealm Render Update](https://github.com/lithdoo/loom-realm/blob/ab47fcb0b6b5ac9e20bf455a7efb55e201f7263e/doc/15-contracts/render-update-v1.md)
- [LoomRealm WebProjector](https://github.com/lithdoo/loom-realm/blob/ab47fcb0b6b5ac9e20bf455a7efb55e201f7263e/packages/renderer/src/internal/web-projector.ts)
- [OpenMS Avatar Composition](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/character/avatar-composition.js)
- [OpenMS EntityAnimation](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/rendering/animation.js)
- [OpenMS SkillForms](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/skills/skill-forms.js)
