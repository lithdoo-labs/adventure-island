# MS 组件与 M8 呈现设计索引

> **状态：现有 `ms-*` 及 M8.2 Mob、技能、变身与测试受击已有有界产品实现；所有候选组件合同仍未冻结或批准。** 完整结果见 [M8.2 Evidence](../roadmap/M8.2-COMPLETE-RUNTIME-EVIDENCE.md)。
> M1–M7.8 是有日期的历史验收；本轮新文档不表示 Mob、Morph、技能、数字或死亡已经实现或通过验证。实际标签注册和 Validator 能力以代码为准。
> 单组件草案中旧 `9364819…` LoomRealm 链接属于历史来源；当前平台版本以仓库 `loom-realm` 固定引用为准。

## 1. 上游设计入口

1. [设计总入口](../README.md)
2. [产品目标与阶段范围](../product/PRODUCT-GOALS.md)
3. [M8 Render 与技能运行时总体设计](../architecture/M8-RENDER-AND-SKILL-RUNTIME-DESIGN.md)
4. [LoomRealm 运行时与渲染架构](../architecture/LOOMREALM-RUNTIME-AND-RENDERING.md)
5. [Field 内容到画面的投影管线](../architecture/FIELD-PROJECTION-PIPELINE.md)
6. [FSDB 内容模型](../content/FSDB-CONTENT-MODEL.md)
7. [怪物运行时三源分析](../references/MOB-RUNTIME-ALIGNMENT-ANALYSIS.md)

组件消费 render-ready presentation state。FSDB/WZ 解析、业务实例、移动、形态、技能准入、测试随机、逐行伤害接纳、保护/反应/物理、死亡、Camera、世界排序和 Paint Unit 规划由上游拥有。行为来源与版本边界集中见[受击、技能与形态来源证据](../references/M8-COMBAT-AND-FORM-SOURCE-EVIDENCE.md)。

## 2. 阅读顺序与文档地位

1. [组件树与遮挡关系](./FIELD-COMPONENT-TREE-DRAFT.md)：现有基线与 M8 目标结构。
2. [Field Paint Unit 共享定义](./FIELD-PAINT-UNIT-ABI-DRAFT.md)：平台边界、身份、时间、资源及候选共同字段。
3. 本文中的单组件文档。
4. [世界渲染架构草案](./WORLD-RENDERING-ARCHITECTURE-DRAFT.md)：已有 DOM／Multi-Canvas 原则；M8 增量以总体设计及本目录更新为准。

[RenderNode / Scene ABI v2 探索](./RENDERNODE-ARCHITECTURE.md) 和 [旧基线审计](./RENDERNODE-BASELINE-AUDIT.md) 只用于溯源，不覆盖现行方向。候选文档中的目标能力与代码现状分别标明，不能由文档存在推断注册、资源或测试已完成。

## 3. 现有组件与 M8 扩展

| 标签 | 实现基线 | 文档 | M8 职责 |
| --- | --- | --- | --- |
| `ms-scene-view` | 已有 | [场景](./ms-scene-view.md) | 共同 world-plane、Camera 变换与世界裁剪 |
| `ms-map-back` | 已有 | [背景](./ms-map-back.md) | ordinary/front Back 与局部视差／滚动 |
| `ms-map-batch` | 已有 | [静态批次](./ms-map-batch.md) | 安全连续排序区间的有限尺寸 Canvas |
| `ms-map-object` | 已有 | [独立物件](./ms-map-object.md) | 需要独立更新／排序的 Obj |
| `ms-portal-visual` | 已有 | [Portal 外观](./ms-portal-visual.md) | 可见 Portal 外观；不拥有传送业务 |
| `ms-world-item` | 当前只接 Avatar | [世界宿主](./ms-world-item.md) | 扩展有限视觉子类型、锚点和视觉实例身份 |
| `ms-avatar` | 已有纸娃娃 | [普通人物身体](./ms-avatar.md) | 技能动作、独立表情时间与身体受击修饰 |
| `ms-action` | 已有 Avatar Clip 数据 | [动作数据](./ms-action.md) | 纸娃娃基础／技能动作的预发布与取样 |

`ms-viewport-frame` 已注册，用于屏幕到合法逻辑 viewport 的适配；`ms-viewport` 是脚本／模块名。当前 Field 校验、注册和资源发布仍需随 M8 代码任务扩展。

## 4. M8 新增视觉组件

| 候选标签 | 一个实例代表什么 | 文档 | 不拥有 |
| --- | --- | --- | --- |
| `ms-mob` | 一只怪物的本体 | [怪物身体](./ms-mob.md) | 随机伤害、有效命中计数、死亡决定 |
| `ms-morph` | 同一人物的替代形态身体 | [变身身体](./ms-morph.md) | 装备、形态期限、技能准入 |
| `ms-combat-number` | 一条完整数字或 MISS | [战斗数字](./ms-combat-number.md) | 命中／随机生成、HP 差分、击杀 |
| `ms-effect` | 一个独立效果轨道实例 | [效果](./ms-effect.md) | 技能命中、变身开始／结束、业务轨迹决定 |
| `ms-nameplate` | 一个名称／测试血条信息块 | [主体信息](./ms-nameplate.md) | 生命值逻辑、显示期限决定 |

三个指定技能为超级变身、金手指、潜龙出渊；参考入口分别为 `5121003`、`5121004`、`5121001`，目标版内容仍需核对。技能通过身体、效果和数字的组合表达，不为每项技能创建独立标签。

Morph 与 Mob 可共享单 Sprite Clip 工具，Avatar 保留纸娃娃合成。名称、数字和效果按照独立锚点、排序与生命周期建模；一个实例不要求永久对应一张 Canvas。

## 5. 身份、时间与测试结果

- 玩家世界宿主身份稳定，活动身体是 Avatar 或 Morph 的单个子类型。改变 tag 要结构提交并使用合法的新身体 key。
- `visualInstanceId`、业务 ownerRef、RenderNode key、ResourceRef、动作／施放／结果身份各有用途，不能互相替代。
- `sceneEpoch` 是应用运行时隔离身份，可通过 key、ownerRef 或 data 关联；它不是组件 schemaVersion，也不是新增 LoomRealm 顶层字段。
- 身体动作、形态期限与生命状态由上游时间推进。效果／数字可以做纯视觉局部取样，快照恢复以当前相位为准。
- M8 只替换数值提供器与怪物致死判据：结果为 MISS 或 hit(1–100)，由 Subsystem 记录 seed/采样策略或脚本序列，不能冒充原版 MISS 相关性。
- 技能按 cast/impact/目标 generation/`damageLineOrdinal` 接纳并去重；第三次被接纳的正伤害使怪物死亡，同一多段施放可以达到三次。MISS、重复应用和视觉重绘不计。
- 玩家 MISS 有保护，怪物反应期限不免伤；身体动作、表情、保护、反冲与当前攻击独立，组件不执行这些业务判定。
- 真实伤害行与数字显示行有明确关联，数字、效果和 Clip 的创建/重绘/完成不再次触发伤害。反馈在各行激活时采样原代际锚点，激活后独立收尾；死亡后同批剩余反馈不等于新攻击。
- 超级变身不产生攻击结果；形态结束、新施放资格、已排队 shot 和场景退役分别处理，旧身体资源失效不自动使仍有效攻击失效。

## 6. 画面与 Canvas 原则

WebProjector 管理 Light DOM、attrs、data、children 和顺序。组件只管理自己的 Shadow DOM、局部画布、资源等待和非权威视觉状态。

所有需要相互遮挡的世界宿主进入共同 world-plane 和统一 rank 序列。静态批次只合并安全连续区间；玩家、Mob、效果与信息块的可达深度都应进入批次规划。身体局部换帧不重画整张地图，世界移动也不要求重发完整外观。

数字和效果合批需要排序依据与实际预算。组件类型数量不决定 Canvas 数量，世界不使用一张无限画布，也不按地图 layer 数量预设画布数量。

## 7. 组件合同的完成要求

每份合同逐步明确：

1. 当前能力、目标职责、来源与产品选择；
2. 上游数据、身份、坐标、锚点和排序；
3. retained 输入、播放身份、时间与恢复；
4. children、更新类型和资源生命周期；
5. 缺失、失败、取消与旧回调隔离；
6. 容量指标与对应的浏览器、像素、故障验收。

M8 新文档先定义可共同实施的逻辑合同；实现前再与 Validator、投影和示例一起收敛完整 attrs/data/children 闭集。文档示例不是已可绘制素材包，候选合同不构成公开 ABI 批准。

## 8. Schema 与平台边界

组件 data 不添加 `formatVersion`、`schemaVersion` 或兼容协商分支。合同变化同步修改文档、Validator、投影和测试。`ResourceRef.contentVersion` 必须保留，它代表 Content 身份与完整性。

当前平台提供五字段 RenderNode、RenderDomain、Registry/Snapshot/Patch/Event、Renderer Store、WebProjector 和资源 client。它不自动提供 Adventure Island 世界规划、Canvas 合批、RenderClockProvider、ProjectionBatch、跨组件像素 ready transaction 或全局 decoded image cache。若实现需要其中某项，必须明确作为新增内部能力验证。

M8 首版技能／形态及当前有效的数字／效果使用 retained 状态恢复。RenderEvent 仅适用于另行明确允许丢失的视觉脉冲，不能同时作为同一技能的第二个默认入口。

## 9. 历史验证范围

当前正式 PWA 已使用 Field、viewport 与 Avatar 主路径；`cms-actor` 保留 Legacy 兼容切片。[M7.8 记录](../roadmap/M7.8-RELEASE-VALIDATION-EVIDENCE.md) 和此前 Evidence 只证明当时范围。

| 内容 | 历史或当前基线 | M8 新能力状态 |
| --- | --- | --- |
| viewport、场景与静态地图组件 | 已有有界实现和历史验证 | 新主体接入后继续回归 |
| Avatar / Action | 已有人物外观与 locomotion 投影 | 技能、受击和时钟合同需扩展 |
| Mob / Morph / 数字 / 效果 / 信息块 | M8.2 有界实现 | 全图、Chromium 与 PWA 已验证；ABI 未批准，程序化视觉不等于 CMS079 原素材闭包 |

一般化 NPC、掉落、召唤、完整 HUD 或整个职业技能体系不由这五个候选标签自动获得。后续需求继续从明确的视觉身份、排序与生命周期推导。
