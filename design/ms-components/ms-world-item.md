# ms-world-item — 世界视觉定位与深度宿主

> **状态：2026-11-30 M8 候选合同，未冻结。** 当前代码仍是 Avatar-only 的有界实现；本文根据 [M8 总体设计](../architecture/M8-RENDER-AND-SKILL-RUNTIME-DESIGN.md) 扩展有限视觉子类型、锚点和身份。文档更新不代表 Validator、投影或组件扩展已实现。
> **契约维护：** 同步修订文档、Validator、投影和测试，不引入组件 Schema 版本或兼容协商。Content `contentVersion` 仍只标识资源内容。

## 1. 职责与当前实现

宿主负责世界位置、显隐和共同世界排序，内部视觉负责局部画面。宿主没有 Canvas，不读取 Foothold/FSDB，也不判断技能、受击、形态或死亡。

当前 [MsWorldItem](../../components/ms-field/src/elements.mjs) 的输入是：

| 部分 | `8a25922` 当前约束 |
| --- | --- |
| attrs | `world-x / world-y / stack-rank / visible` |
| data | `actorVisualId` 和 `anchor: "feet"` |
| children | [Field Validator](../../components/ms-field/src/validate.mjs) 要求恰好一个 `ms-avatar` |
| 局部 DOM | Shadow DOM 样式与 slot；不自建业务场景 registry |

M8 沿用这套定位能力，将 Avatar-only 约束扩展为明确的视觉子类型联合。当前单玩家 rank planner 也必须在投影侧扩展，不能认为增加几个合法 tag 就已经支持多实体排序。

## 2. M8 视觉主体与树形

每个世界宿主只有一个活动视觉主体；主体候选为：

| 子类型 | 一次宿主实例代表什么 |
| --- | --- |
| `ms-avatar` | 人物当前普通纸娃娃身体，内部保留 `ms-action` 数据子树 |
| `ms-morph` | 同一人物当前的替代形态身体 |
| `ms-mob` | 一只怪物的身体呈现 |
| `ms-combat-number` | 一条完整数值或 MISS 反馈 |
| `ms-effect` | 一个有明确锚点、排序和寿命的效果 |
| `ms-nameplate` | 一个名称/血条等信息块 |

这些是 M8 目标允许集，不是当前 Validator 已接受的集合。类型自己的 attrs/data/children 由各自文档约束，宿主不把任意内容都解释成 Avatar。

### 2.1 同一人物的身体替换

玩家业务身份和世界宿主保持稳定，身体在 `ms-avatar` 与 `ms-morph` 之间选择。替换由 Subsystem 的结构提交完成：

1. 先准备并验证目标形态的内容、动作与资源。
2. 保持宿主位置、rank 和人物逻辑身份。
3. 用新的身体子 key 发布新 tag；不在一个 live key 上改 tag。
4. 解除时依据当前普通外观与当前姿态生成身体；已删除的 Avatar/Action key 不能在同一身份空间重新使用。

普通外观、装备选择和 FormState 不依赖身体 DOM 存续。资源准备失败时不提前安装新形态。局部像素就绪是独立验收边界，不把 Domain 结构成功等同无缝像素切换。

形态到期改变身体和后续技能资格，不隐含取消已经接纳的攻击或排队 shot。身体替换前投影须使用最新的玩家位置、深度、动作与形态状态；宿主不会借换形回退已有标量 update，也不根据自己是否显示 Morph 决定金手指准入。

### 2.2 身体与附属反馈

M8 中名称/血条信息块、技能效果和数字使用独立世界宿主，各自按投影提供的关联、位置、排序和寿命呈现。旧“名称必须与 Actor 合成一个外部单元”的首阶段约束在 M8 由这里的明确排序关系替代。

- 跟随主体的信息块由投影解析当前锚点，不查询邻居 DOM。
- 延迟数字先由上游保存待激活计划；每行激活时采样该目标代际当时的位置与当前帧几何，之后固定世界锚点，依自身视觉轨迹取样。不能把所有行在结算时一次性固定，也不能重新附着到重生目标。
- 附身效果、命中点效果、投射物分别使用已解析的跟随位置、固定位置或运动位置。
- 独立单元仍处于共同 world-plane，不按“全部 Mob/数字/特效”建立隔离的类别 stacking 容器。

## 3. 输入合同

### 3.1 保留的高频 attrs

`world-x`、`world-y`、`stack-rank`、`visible` 继续表达：

- 有限世界锚点坐标；
- 同一场景中确定、可比较的整数排名；
- 当前视觉是否应显示。

Camera 只在 `ms-scene-view` 的共同 world-plane 应用一次。宿主不再减 Camera，也不按屏幕 y 排序。`visible` 不等于业务实例存在；离屏资源回收也不能擅自修改业务显隐。

### 3.2 M8 data 概念扩展

现有 `actorVisualId / feet` 是已实现输入。M8 的目标数据需要支持下列概念；具体字段闭集在实现时与 Validator 同步，不引入运行时 V1/V2 分支。

| 概念 | 候选名称 | 约束 |
| --- | --- | --- |
| 当前世界视觉实例身份 | `visualInstanceId` | 场景内唯一；数字/效果各有独立身份，不能全部使用同一个 actor ID |
| 可选业务归属 | `ownerRef` | 关联人物、怪物 generation、技能或命中结果；只用于已解析关联和诊断 |
| 锚点约定 | `anchor` | 明确脚底、Clip 原点、文字基线等到局部绘制的映射；不能猜测居中 |
| 当前主体类型 | 由合法子 tag 表达 | 人物身体只能是当前选择的 Avatar 或 Morph；其余视觉类型按自身合同 |

业务 entity identity、world visual identity、RenderNode key、资源 Content identity 分别独立。`sceneEpoch` 等应用关联可以体现在 key 与受控应用数据中，不要求每个节点重复保存完整业务状态，也不增加 LoomRealm 顶层字段。

技能反馈可关联 castId、impactId、damageLineOrdinal 和 outcomeId 供诊断，但宿主不执行伤害接纳或去重。一次施放的多条实际伤害应用各自可能计入三次测试死亡；一条数字的创建、重连和重绘均不能产生新的应用。

### 3.3 锚点与身体修饰

坐标表示投影选定的锚点。局部内容按 source origin/解析布局对齐该点；不能以图片尺寸或非透明像素推导游戏身体框。

身体镜像、opacity（0–255）、RGB tint 和闪烁由 `ms-avatar`/`ms-morph`/`ms-mob` 接收。它们不放在人物宿主上连带影响名称、血条和数字。技能效果和信息块若需要独立修饰，由对应投影明确给出。

## 4. 世界排序与 Canvas 边界

宿主与地图批次、独立 Obj、Back、Portal 等进入同一确定性序列。上游根据源深度、产品策略和稳定 tie key 产生 `stack-rank`；Renderer 不读取原始 layer/group 或自己重算 Foothold 深度。

M8 必须扩展现有 [单玩家插入计划](../../systems/adventure-map/movement-render-projection.mjs)，覆盖多个怪物、人物身体、效果和信息块。普通 Avatar 与替代 Morph 使用同一人物世界排序位置；不同局部身体不新增业务深度。

静态 Canvas batch 的区间要在这些独立单元的所有已启用深度下保持安全连续。需要拆批时由投影规划新 batch 和 fresh key，宿主不自行拆 Canvas。数字/效果后续可以合批，但必须先证明排序区间和预算，视觉实例身份不能随合批丢失。

宿主内部的 Shadow DOM/Canvas 不能跨越外部 Paint Unit 的遮挡关系。纸娃娃装备也不能被提升成世界独立层来绕过宿主排序。

## 5. 更新、恢复与清理

| 变化 | 发布/处理 |
| --- | --- |
| 位置、rank、显隐变化 | 已有节点 `update()`；只改宿主变换，不因移动重画局部 Canvas |
| 身体动作、表情或修饰变化 | 更新内层视觉的 retained 状态 |
| Avatar/Morph 身体替换 | `replace()`，稳定外层宿主与新的身体子 key |
| 数字/效果创建、删除或排序拓扑变化 | 投影维护实例清单，用结构提交表达 |
| 同一元素移动或重排 | 保留当前 live identity；组件不重建另一份 desired tree |
| 离屏释放资源 | 仅影响本地驻留；重新可见按当前上游时间恢复 |
| 跨图 | 旧地图实例清理并隔离旧结果；玩家 FormState 按总体设计保留剩余时间，在新场景重投影 |

一次 Domain retained commit 不保证各 Canvas 同帧 ready。组件在 attrs 分别到达时应只对合法组合请求绘制，不能向 managed attrs 写回本地插值。WebProjector 管理 Light DOM，宿主不能自行插入、删除、重排或 adopt 受管理节点。

同 generation 的 carrier replacement 可以复用宿主及其 live 子节点，结构相等的 data 不保证再次交付；局部资源恢复应使用保存的当前合法输入和当前取样时间，不等待一次额外 `receiveRenderData()` 来重建。待激活反馈所需的目标代际姿态由上游管理；业务目标提前退役时，以保留的同代最后姿态/几何完成该批次收尾，这是 Loom 适配决定，不查询新代目标。场景退役则按场景生命周期清理反馈。

宿主不接收技能业务事件，也不通过 DOM 冒泡替代 RenderEvent 路由。纯瞬时视觉事件只能投递到明确 live target；需 Snapshot 恢复的技能阶段、变身和反馈必须有 retained 描述。

## 6. 失败和资源边界

- 非法坐标、rank、重复视觉身份、不支持的锚点或子类型必须诊断，不能生成缺省业务几何。
- 当前输入非法时不得显示错误定位的像素；不因此移动、杀死或重建业务实例。
- 慢资源/失败解码不能使旧形态覆盖新形态，也不能使旧 sceneEpoch 的效果重新进入当前地图。
- 同一个命中结果不会因宿主重建再次随机、再次累计怪物受击次数或再次触发死亡。
- 本宿主不持有图片资源；各局部视觉拥有自己的租约，逻辑归属状态在 Subsystem。

## 7. 验收

1. 保留既有位置/Camera/DPR/遮挡测试，移动不会无故重画身体 Canvas。
2. 多个同模板 Mob 的身份、动作实例、rank 和资源驻留独立。
3. Avatar/Morph 往返保持人物身份、坐标和普通外观；身体 tag 替换遵守 fresh key。
4. 同深度 Actor/效果的 tie-order 稳定；没有第二个 DOM registry。
5. 名称跟随但不错误镜像或身体闪烁；延迟数字按每行激活时的目标代际姿态定位，之后固定，不随目标继续移动。
6. 离屏、重连、旧回调、身体替换与跨图均恢复当前状态，不依赖重复 data 回调，不复活已删除 key 或旧反馈；update 后 replace 不回退坐标、rank 或动作。
7. 静态 batch 与独立效果交错正确，新增视觉单元与解码/Canvas 成本分别计入预算。

## 8. 参考

- [M8 总体设计](../architecture/M8-RENDER-AND-SKILL-RUNTIME-DESIGN.md)
- [Field 投影管线](../architecture/FIELD-PROJECTION-PIPELINE.md)
- [共享 Paint Unit 合同](./FIELD-PAINT-UNIT-ABI-DRAFT.md)
- [当前世界宿主实现](../../components/ms-field/src/elements.mjs)
- [当前 Field Validator](../../components/ms-field/src/validate.mjs)
- [LoomRealm 运行时与身份规则](../architecture/LOOMREALM-RUNTIME-AND-RENDERING.md)
- [M8 受击、技能与形态来源核对](../references/M8-COMBAT-AND-FORM-SOURCE-EVIDENCE.md)
- [OpenMS SkillForms](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/skills/skill-forms.js)
