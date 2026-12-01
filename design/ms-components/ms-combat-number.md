# ms-combat-number — 战斗数字与 MISS 呈现（M8 候选）

> **状态：2026-12-01 MISS 与 1..100 数字已有 M8.2 有界实现；组件 ABI 仍未批准或冻结。** 回复／暴击样式并未因此自动实现；测试结果合同与验收见 [M8 总体设计](../architecture/M8-RENDER-AND-SKILL-RUNTIME-DESIGN.md)及 [M8.2 Evidence](../roadmap/M8.2-COMPLETE-RUNTIME-EVIDENCE.md)。

## 1. 实例粒度与职责

一个实例表示一条完整的可见反馈，例如 `37` 或 `MISS`。数字内部的各个字形、阴影和装饰由组件局部绘制，不为每个十进制字符创建 RenderNode。

每个独立数字反馈由自己的 [ms-world-item](./ms-world-item.md) 提供世界锚点和排序。本体人物或怪物随后移动、换形或死亡时，已经激活的普通数字保持其固定世界锚点，并按自己的视觉轨迹结束。

组件不生成随机数、不判断命中、不从 HP 差分推断数值，不增加怪物有效命中计数。

## 2. 候选逻辑输入

| 输入 | 语义 |
| --- | --- |
| visualInstanceId | 本次反馈行的身份，可由反馈计划身份与视觉行号派生；不是目标身体节点 key，也不是伤害执行指令 |
| 结果关联与视觉行号 | 可关联 interactionId、outcomeId、castId、impactId、damageLineOrdinal；lineIndex 只用于显示布局，组件不分配或执行业务伤害 |
| ownerRef / 目标 generation / sceneEpoch | 归属与旧结果隔离；可经身份引用表达，无需复制到每个顶层字段 |
| kind、amount | `miss` 不携带伤害值；`damage` 在 M8 为 1..100 的整数 |
| 字形与布局 | 已解析 glyph 图片、origin、宽度、间距和样式；ResourceRef 带内容版本 |
| 时间 | 开始／结束或等价的当前 elapsed、延迟、视觉轨迹参数；时间基准明确 |
| 世界锚点 | 激活时投影确定的坐标；组件不查询目标 DOM 的 bounds |

上述逻辑字段已由 M8.2 收敛为严格 attrs/data 闭集并进入 Field Validator；仍属于未冻结的有界实现合同。

## 3. 多段反馈与三次死亡

OpenMS 的多段攻击逐伤害行调用目标受击入口。M8 的三次死亡计数按**被目标接纳的正伤害应用**累计，同一次施放可达到三次；数字组件创建、显示、重绘或解码完成都不执行伤害。业务幂等身份需区分 `castId / impactId / targetId / targetGeneration / damageLineOrdinal`，不能用整个 cast-target 去重吞掉后续合法伤害行。

Subsystem 的测试提供器生成并保存 MISS 或 1..100 的结果，支持 seed 和脚本结果序列，明确配置 MISS 概率及采样作用域。不能从现有证据推定原版“逐行独立 MISS”或“整批同为 MISS”；一批多行反馈的内容由上游确定，组件不禁止不同结果类型共存，也不重抽数值。单条反馈为 MISS 时只绘制 MISS，该条的 damage amount 不参与伤害显示。

金手指的身体动作、伤害行、命中特效和数字计划各有语义。同一已生成批次中，第三次有效伤害使目标死亡，剩余已排定数字仍可按计划收尾；这些数字不代表死亡后又接受了伤害。死亡后到来的新攻击应被 Runtime 拒绝，不能与同批已生成反馈混淆。跨图或目标新 generation 不得使反馈重新关联或再次结算。

## 4. 时间与更新

M8 首版使用 retained 数字实例描述。创建、删除和重排走 RenderDomain.replace，已有节点样式或数据变化走 update；到期移除由上游呈现实例清单负责。

组件可以根据明确的当前相位做局部上移、淡出和字形动画，不修改受管世界宿主 attrs 或 Light DOM。不得以不同进程绝对时钟相减；恢复时使用上游重新投影的当前 age／elapsed。纯视觉局部 RAF 不推进业务时间、随机结果或死亡计数。

过期实例无需从头补播。若组件先看到当前实例已到视觉终点，可以不画并释放自身画布资源，但不能自行删除受管 RenderNode 或宣告结果已结算。

一条数值短暂显示并不意味着可以只依赖不可重放的 RenderEvent。若未来选择允许丢失的纯视觉脉冲，需另行明确丢失和恢复策略，不能混用两条默认入口重复显示。

## 5. 坐标、排序与资源

- 采用所查 OpenMS 的技能数字路径：伤害结果先产生，反馈按行排队；**各行激活时**由 Subsystem／Projection 从同一目标 generation 的当时位置及当前动作帧几何解析锚点，然后解除跟随并固定世界坐标。显示延迟不延后或重新执行伤害。
- 待激活计划由上游持有。目标进入 dying 后仍使用该代际的呈现状态；若其业务实例提前移除，上游需保留解析该计划所需的最后有效姿态与帧几何，不能回查新生同模板怪物。这是保持激活时序与代际隔离的 Loom 适配决定，不宣称 OpenMS 已有相同快照对象。场景退役清理旧场景计划；组件不持有可变业务目标或邻近 DOM 引用。
- OpenMS 此路径中普通行的延迟为 line × 120 ms，金手指的行距为 15、其它普通行为 30；这些是固定版本实现证据。目标内容／版本采用参数需在技能呈现定义中记录，不能静默把它们宣称为 CMS079 已验证常量。
- 数字不继承目标朝向、身体透明度或受击 tint。其局部位移由自己的视觉输入决定。
- 普通世界数字与其它世界 Paint Units 共同排序。不会因为属于伤害类别就自动成为始终置顶 HUD。
- 数字合批必须先证明排序区间安全，再测量实例数、画布像素和拓扑更新成本；一个逻辑实例不必永久对应一个 Canvas。
- M8.1 未完成伤害／MISS 字形闭包。目标版字形和布局需单独审计；程序化字体方案若采用，标为明确产品样式，不能冒称源字形。

## 6. 失败与验收

复用 [共享资源与诊断规则](./FIELD-PAINT-UNIT-ABI-DRAFT.md)。非法金额、重复行身份、负时间、未知字形、资源版本冲突分别诊断。表现失败不反向撤销或重新执行已接纳的命中结果。

验收至少包含：

1. 固定 MISS、1、100 以及多行结果；字形内部组合无逐字 RenderNode。
2. 相同反馈实例不重复创建；同一 cast-target 的不同 damageLineOrdinal 不被错误去重，显示恢复不重复结算。
3. 两条延迟行之间目标移动时，各自在激活时取当前代际锚点；激活后不再跟随。目标死亡及业务移除不使已生成反馈附着到新 generation。
4. Renderer 重建后显示当前相位；过期数字不补播，数值不重抽。
5. 旧 sceneEpoch／generation 的迟到数字不能进入当前地图。
6. 同一施放的三条被接纳正伤害可触发一次死亡；数字重绘不计数，同批剩余数字不重复伤害或死亡。
7. 慢字形资源就绪后 seek 当前相位；世界相机只变换一次。

## 7. 参考

- [OpenMS CombatPresentation](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/combat/combat-presentation.js)：数字槽、字形组合、延迟激活与固定世界锚点。
- [OpenMS SkillAttack.resolve](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/skills/skill-attack.js)：逐行伤害调用及同批反馈。
- [受击、技能与变身源码证据](../references/M8-COMBAT-AND-FORM-SOURCE-EVIDENCE.md)：版本、测试替代点和未闭合项。

上述数值族、时长、位移、行距和容量不自动成为 CMS079 常量；采纳时须保留参数来源和目标验证状态。
