# Field 组件树、M8 身体类型与世界遮挡（Design Draft）

> **状态：2026-12-01 候选设计已有 M8.2 有界实现与浏览器验收；ABI 仍未冻结或批准。** 实现范围与来源边界见 [M8.2 Evidence](../roadmap/M8.2-COMPLETE-RUNTIME-EVIDENCE.md)。
> [M8 总体设计](../architecture/M8-RENDER-AND-SKILL-RUNTIME-DESIGN.md) 定义三项技能、变身及测试受击的范围。本文定义其与现有组件树的关系；历史 M1–M7.8 验收不自动覆盖这些增量。

## 1. 基线与本轮增量

现有 PWA 使用 `ms-viewport-frame`、`ms-scene-view`、地图 Paint Units，以及 `ms-world-item → ms-avatar → ms-action[]`。当前 `ms-world-item` 的校验只允许一个 Avatar；当前源码注册也不包含下列五类新组件。

M8 的目标增量：

| 主体／反馈 | 世界宿主中的局部视觉 | 状态 |
| --- | --- | --- |
| 普通人物 | [ms-avatar](./ms-avatar.md) 与 [ms-action](./ms-action.md) | 扩展动作、表情时间及受击修饰 |
| 变身人物 | [ms-morph](./ms-morph.md) | 新增；与普通人物使用同一业务身份 |
| 怪物 | [ms-mob](./ms-mob.md) | 新增 |
| MISS／伤害数字 | [ms-combat-number](./ms-combat-number.md) | 新增；一条完整反馈为一个逻辑实例 |
| 施放／命中／转换效果 | [ms-effect](./ms-effect.md) | 新增；每个独立轨道有自己的实例 |
| 名称／测试血条 | [ms-nameplate](./ms-nameplate.md) | 新增；独立归属、显隐与排序 |

这些类型都复用 [ms-world-item](./ms-world-item.md) 的定位和 rank。目标结构需同步 Validator、资源发布、注册、投影和浏览器验证；文档表格不能代替实现。

## 2. 目标树的类型关系

下图表示允许的类型关系，不表示每个宿主同时包含所有箭头指向的节点。`当前身体` 是投影选择，不是新增 RenderNode 标签；一个人物宿主只有一个活动身体子类型，独立反馈宿主也只含一种视觉主体。

```mermaid
flowchart TD
    V["ms-viewport-frame"] --> S["ms-scene-view"]
    S --> Map["既有地图 Paint Units"]
    S --> Player["玩家 ms-world-item"]
    S --> MobHost["怪物 ms-world-item × N"]
    S --> Feedback["独立反馈 ms-world-item × N"]
    Player --> Body{"当前身体"}
    Body --> Avatar["ms-avatar"]
    Body --> Morph["ms-morph"]
    Avatar --> Action["ms-action × N"]
    MobHost --> Mob["ms-mob"]
    Feedback --> Number["ms-combat-number"]
    Feedback --> Effect["ms-effect"]
    Feedback --> Label["ms-nameplate"]
```

地图 Paint Units 仍包括 ms-map-back、ms-map-batch、ms-map-object、ms-portal-visual。兄弟顺序来自权威投影的统一排序，不能按图中列举顺序固定前后。

屏幕 HUD 使用屏幕坐标与独立 UI 结构，不能把普通世界名称／数字一律挂到屏幕置顶层。

## 3. 身体替换与稳定身份

人物业务身份、世界宿主身份和身体 RenderNode key 分开：

1. 超级变身前为 Avatar 身体，普通外观状态由上游保留。
2. 资源和动作准入完成后，投影结构提交 Morph 身体，保持人物位置和世界 rank。
3. 解除时使用当前普通外观和当前姿态创建合法的新 Avatar 身体。
4. 同一 live key 不改变 tag，已删除身体 key 不在同一 Domain 身份空间复用。
5. 名称等关联主体的视觉使用业务 ownerRef，不依赖当前 Avatar/Morph 子节点 key。
6. 资源缓存身份按 ResourceRef 管理，不能以复用已删除 RenderNode key 达成缓存。

世界宿主的目标候选数据扩展 visualInstanceId、可选 ownerRef 及已解析锚点语义。原有 actorVisualId／feet 约束属于当前实现基线；如何编码完整候选字段在组件合同和 Validator 中一起落实。

## 4. 视觉树与浏览器层叠

`ms-scene-view` 的私有 world-plane 通过 slot 呈现受管 Light DOM 直属 Paint Units，Camera 只在共同坐标路径应用一次。每个世界宿主的私有画布只能在自己的排序范围内绘制，不能跨越父宿主与其它世界对象交错。

- WebProjector 管理受管节点的创建、删除、移动、重排、attrs 和 data。
- 组件管理自己的 Shadow DOM、局部 Canvas 与资源等待，不建立第二份 desired tree。
- 不为“所有怪物”“所有人物”建立隔离的类型 stacking 容器。
- Avatar 内部部件仍按纸娃娃 zOrder／slot occlusion 合成，不能与地图物件在身体部件层级交错。
- 独立名称与效果的世界宿主需有明确 rank；身体 flip、opacity、tint 不自动传播给它们。
- slot、绝对定位 containing block、局部变换与 CSS 层叠必须通过真实 WebProjector 和 Chromium 验证。

## 5. 统一排序与静态批次

### 5.1 排序输入

World Render Projection 结合源地图深度、主体权威 Foothold／形态关系、产品确定的效果排序和稳定 tie-order，为所有独立宿主生成唯一安全整数 rank。Renderer 不从屏幕 y、资源就绪顺序或 DOM 邻居推导 rank。

Mob 相对公式、现有绝对世界键和 CSS rank 是不同层次。公式必须在同一坐标空间中解释；当前来源边界与可替换策略见 [M8 来源采用决策](../architecture/M8.2-MOB-RUNTIME-SOURCE-ADOPTION.md)。

当前代码围绕一个玩家的插入点组织 rank。M8 必须扩展为多个主体与独立反馈的共同计划，不能把新增节点当成未分析的静态项。

### 5.2 Batch 安全条件

一个静态 Canvas 中的记录必须在本阶段所有可达独立 Paint Unit 深度下保持连续。玩家、Mob、效果、信息块的插入需求都进入规划。

| 情况 | 处理 |
| --- | --- |
| 连续静态记录之间不存在可达动态插入点 | 可以在预算内合批 |
| 主体或效果可插入一组静态记录内部 | 拆分批次或将相关记录提升为独立单元 |
| 多条数字／效果共享安全排序区间且有性能需求 | 可以另行设计有界合批，保留逐实例身份和时间 |
| 一张 Canvas 内含需要分处主体前后的像素记录 | 单改 CSS z-index 无法解决，必须重新划分 Paint Unit |

一个 placement 只归属一个绘制单元；不重复画在 batch 和独立物件中。画布数量由实际排序、空间与像素预算确定，不按组件类型或地图 layer 数量固定。

## 6. 时间、结果和呈现所有权

| 变化 | 上游所有者 | 对应投影 |
| --- | --- | --- |
| 人物／怪物位置与深度 | Field Runtime | world-item 坐标及 rank |
| 身体动作、相位、表情、颜色 | 来源条件下的动作选择及独立呈现状态 | Avatar、Morph 或 Mob 身体 |
| 玩家保护、怪物反应期限／反冲 | Subsystem 受击状态与物理模块 | 适用的身体修饰及权威世界位置；不强制统一 hurt 动作 |
| 形态进入／期限／退出 | 人物 FormState | 活动身体结构与当前动作 |
| 技能施放及轨道 | SkillCastState／技能呈现定义 | 身体、效果及目标反馈实例 |
| MISS／1..100 测试结果 | Subsystem 的可替换数值提供器 | 已记录的逐行结果与反馈计划；不重定义技能触发时序 |
| 有效受击计数与死亡 | Mob Runtime 按被接纳的正伤害应用计数 | 第三次进入 dying；死亡动作、显隐和移除 |
| 延迟反馈激活 | Subsystem／Projection | 同一目标代际的激活时锚点，随后固定 |
| 资源解码与局部视觉取样 | Renderer 组件 | 只更新自身像素，不回写业务 |

业务接纳区分 interaction、cast、impact、目标 generation 与真实 damageLineOrdinal；同一伤害应用重复传递不重做，同一次施放中的不同伤害行不会被吞掉。每次被接纳的正伤害应用增加一次测试计数，MISS 不计，因此一次多段施放可以触发三次死亡阈值。视觉行号、特效帧数和重复绘制不执行伤害。

玩家 MISS 同样建立普通本地受击保护，正伤害的表情、alert、闪灰及冲量分别判断。怪物的伤害接纳与 pushed、hit1、反应期限及当前攻击独立；反应期限不免伤，攻击姿态可与反冲并存。组件树无需为这些状态分别创建业务控制组件。

形态资格依赖上游能力和来源技能；金手指不能仅因 ms-morph 节点存在而放行。删除旧身体节点不自动取消仍有效的 queued shot。数字待激活计划由上游维护，各行在激活时解析同一目标代际的位置与帧几何，随后按固定世界锚点收尾；该代目标提前退役时，Loom 适配层保留计划所需的最后姿态／几何，场景退役则清理计划。组件不查找目标 DOM。完整证据与未闭合项见 [源码核对](../references/M8-COMBAT-AND-FORM-SOURCE-EVIDENCE.md)。

身体动作时间与业务迁移由上游拥有；统一调度归属不意味着将保护步进、攻击触发、数字延迟和形态到期改为同一种时间政策。无业务含义的效果／数字可在 Renderer 局部取样，但 Snapshot 恢复从当前投影相位开始，不能重新随机或重播已过期反馈。不能假定已有 RenderClockProvider。

## 7. 更新、资源与场景边界

- 现有节点位置、rank、相位、样式：retained update。
- 节点增删、活动身体替换、批次拆分与重排：RenderDomain.replace。
- 短命反馈首版也保留有效实例描述；RenderEvent 仅用于另外明确允许丢失的纯视觉脉冲。
- 普通地图切换清理旧场景技能、数字和效果；人物形态及剩余时间按总体设计重投影，怪物池按地图事务管理。
- 离屏资源释放不销毁业务主体，不停止权威动作，不使三次受击计数归零。
- `sceneEpoch`／generation／输入 revision 拒绝迟到资源与旧结果；这些应用身份不是组件 Schema 版本。
- retained commit 与像素 ready 分开验证，不能假定全组件同帧完成或现成 ProjectionBatch。

Skill／Morph／字形及效果内容需要独立的目标版闭包。M8.1 已完成的 Mob 导入不证明这些资源已可用。

## 8. 验收增量

1. 现有地图、Avatar、Movement、Camera、Portal 的行为与预算回归。
2. 多个 Mob、玩家、效果、名称／数字在同一 world-plane 正确遮挡。
3. 单个玩家宿主从 Avatar 切换 Morph 再恢复，身份、坐标和子 key 生命周期正确。
4. 普通形态及不满足来源技能／能力的其它 Morph 均不能放行金手指；当前身体支持且已准备的动作才进入呈现。
5. 连续同名施放、受击、动作与独立表情不会被移动更新错误重置。
6. 玩家 MISS 保护、怪物反应期限内继续受伤、攻击中反冲均不被简化为统一 hurt 动作；逐伤害行计数和视觉反馈分离。
7. 离屏、慢资源、断连、快照重建和跨图后不补播旧反馈。
8. 形态到期不清空仍有效的已接纳攻击；同批剩余数字在死亡后按各自计划收尾，激活锚点不附着到新 generation。
9. 大效果局部 bounds 正确，静态批次安全，画布／资源／拓扑预算可测。

## 9. 历史与来源

[M1 场景 spike](../roadmap/M1-SPIKE-EVIDENCE.md) 和 [M2 Adapter](../roadmap/M2-ADAPTER-EVIDENCE.md) 提供最初共同世界排序、局部 Canvas 与身份验证；M3–M7.8 后续 Evidence 证明各自切片。旧三图／13 图范围保留在历史记录，不作为 M8 新组件已完成的证据。

- [现行 Field 投影管线](../architecture/FIELD-PROJECTION-PIPELINE.md)
- [共享定义](./FIELD-PAINT-UNIT-ABI-DRAFT.md)
- [受击、技能与变身源码证据](../references/M8-COMBAT-AND-FORM-SOURCE-EVIDENCE.md)
- [OpenMS StreamScene 固定参考](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/rendering/stream-scene.js)
- [OpenMS SkillForms 固定参考](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/skills/skill-forms.js)

外部工程提供职责与结构参考，不自动提供 CMS079 事实、公开 ABI 或本项目测试通过状态。
