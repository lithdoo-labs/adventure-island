# M8 受击、技能与变身的源码证据

> **状态：2026-11-30 定向静态复核。** 本文记录 OpenMS 实现与 GMS v62 原指令可支持的结论，纠正此前把测试数值替代扩大为行为简化的设计。没有执行原客户端、运行外部测试或完成 CMS079 parity；候选状态与组件接口仍由 [M8 总体设计](../architecture/M8-RENDER-AND-SKILL-RUNTIME-DESIGN.md) 定义。

## 1. 固定来源与证据等级

| 来源 | 固定提交 | 本轮材料与边界 |
| --- | --- | --- |
| OpenMS | [`07994de02756356e3e025e3aca9e79433898d2c8`](https://github.com/tensorfish/openms/tree/07994de02756356e3e025e3aca9e79433898d2c8) | 直接读取运行时实现及相关测试断言；区分代码事实、文档声称的 GMS083 来源和 OpenMS 本地政策 |
| GMS v62 Decomp | [`e7e4ca75337fbb9581127614f7de8b6bfa83e4be`](https://github.com/colemancda/MapleStory-v62-Decomp/tree/e7e4ca75337fbb9581127614f7de8b6bfa83e4be) | 匿名 RAW 与 lifted 指令对照；对确定分支记录地址、立即数和调用关系，未宣称完整类语义恢复 |
| CMS079 | [现行 source-of-truth](../../research/source-of-truth/README.md) | 仍是目标版本声明的唯一权威；本次跨版本复核不自动关闭 G42–G49 或覆盖 FSDB 的显式缺失 |

本文使用以下标签：

- `OPENMS-CODE`：在固定提交实际读到的实现或测试断言，不自动等于原客户端行为。
- `GMS062-INSTRUCTION-CHECKED`：RAW 与 lifted 原指令交叉核对后，可以限定到具体分支的静态结论；不等于运行 parity。
- `OPENMS-POLICY`：OpenMS 明确自行选择的数值或产品行为，不因存在源码而自动采用。
- `PRODUCT-DECISION`：本项目明确选择的跨版本行为采纳、LoomRealm 适配或测试策略；与来源事实分别记录。
- `CMS079-OPEN`：目标版本尚未独立闭合，不能标成 `CMS079-PROVEN`。

v62 的 `RAW-src` 只表示可编译，不表示参数、对象布局和行为已经正确。本轮实际发现 RAW 中不同技能立即数可被别名为相同符号；金手指资格分支使用 lifted 的立即数消除了歧义。工程状态详见 [README](https://github.com/colemancda/MapleStory-v62-Decomp/blob/e7e4ca75337fbb9581127614f7de8b6bfa83e4be/README.md)。外部代码仅用于行为研究，项目保持独立实现；不把本文的地址、偏移或伪类型作为运行时 ABI。

## 2. 玩家受击证据

| ID | 直接观察 | 固定来源入口 | 对 M8 的约束与证据边界 |
| --- | --- | --- | --- |
| P1 | 接纳正伤害后写 `+1500 ms`；非正伤害写 `−1500 ms`；本地发起的普通后续受击在计时非零时被拒绝 | OpenMS `OfflineField.applyHitPresentation`、`rejectsHit`，见 [O1]；v62 `007ad367..377`、`007ae0c4..0ea`，见 [V1] | `OPENMS-CODE` + `GMS062-INSTRUCTION-CHECKED`。MISS 也产生保护，不能仅显示字样后保持全部状态不变；授权／外部结果路径不得与本地准入混同 |
| P2 | 保护计时正、负分别向零推进；普通闪灰只读取正计时。v62 更新体每次推进 `30`，默认色 `0xffffffff`，条件满足时为 `0xff808080` | OpenMS `advanceHitPresentation` [O1]；v62 `0078f80f..8be` [V2] | 保留保护种类及闪灰相位或等价语义，不能共用一个布尔受击动画开关。v62 外层 30 ms 调度链未完整追踪，单位映射见 T1 |
| P3 | 正伤害另外请求 hit 表情并更新 alert；普通受击不统一写身体 `hit` phase。OpenMS 正伤害显式调用 `interruptChakra` | OpenMS `commitHitOutcome`、`applyHitPresentation`、`advanceAlert` [O1]，`SkillChakra` [O2]；v62 `007ae0ef..236` [V1] | 身体动作、表情、alert、保护和技能专属取消分离。不得补入统一 `hurt > cast > walk` 或“所有施法不可被受击打断”；v62 的特定取消分支不证明 M8 三技能在其他路径下均不可打断 |
| P4 | 普通冲量由独立步骤决定。v62 来源参数非空的本地分支先清双冲量，正伤害才初始化 magnitude 270；另有 magnitude 200 和无方向分支；只有任一冲量非零才调用物理操作 | OpenMS `prepareHitImpulse`、`receiveHitImpulse` [O1]；v62 `007ad494..4bd`、`007ad7a2..7b4`、`007ad9b4`、`007ae096..0bf` [V1] | 物理反应在模拟中处理。不能把所有正伤害固定为同一击退，也不能推导“所有外部 MISS 都清空已传入冲量”：v62 来源为空的路径会直接消费传入冲量 |
| P5 | v62 表情函数外层要求 avatar `+0x468 == 0`；该字段经 Morph helper 链确认与 Morph ID 关联 | `FUN_0043f7b6` [V3]，Morph helper [V5] | 变身身体不强行组合普通人体的脸部受击资源；此抑制不取消保护、物理反应或其他身体修饰 |

OpenMS 的 [玩家受击测试][O3] 分别断言保护、动作、表情和 alert。测试文件是本轮阅读证据，本文不把“读到测试断言”写成“已运行测试通过”。

## 3. 怪物受击、动作与死亡证据

| ID | 直接观察 | 固定来源入口 | 对 M8 的约束与证据边界 |
| --- | --- | --- | --- |
| M1 | `damageMob` 先检查 alive/active、selected-skill、invincible；之后更新名称显示、lastDamage 并调用仇恨准入，零伤害才返回 | OpenMS `offline-mobs.js:684–729` [O4] | `OPENMS-CODE`。零伤害不扣生命、不启动反冲，但经过名称／仇恨路径；不能定义为所有运行时状态都不变化 |
| M2 | 非致死正伤害后，反应依次检查 `pushed`、`hitRemainingMs`、`hit1`；这些检查不会撤销已接受伤害 | `receiveMobReaction`，`offline-mobs.js:750–760` [O4] | 伤害接纳与反应启动分离；低于门槛、反应期限内或缺动作时仍能受伤。反应期限不能做成免伤期 |
| M3 | 攻击中可保留 attack pose、stateMs 和 pendingAttack，同时启动反冲；非攻击状态才切 `hit1` 并重置动作时间 | `beginMobHit`，`offline-mobs.js:763–795` [O4]；对应测试 [O5] | 不采用“受击必然覆盖攻击”。动作、待触发攻击、反应期限和物理位移独立；此项未在本轮 v62 怪物链独立闭合 |
| M4 | 致死时清 pendingAttack、反冲和反应期限，关闭 body/sweptBody，进入 dying 和 die1；后续伤害入口拒绝再次接纳 | `damageMob` 致死分支 [O4] | 保留死亡的业务取消和失活；三次受击测试只替换致死判据，不把死亡决定交给 Canvas 或特效完成回调 |

OpenMS 的 [怪物受击测试][O5] 覆盖 `pushed` 分离、反应期限不免伤、攻击姿态／impact 保留、缺 hit 资源和零伤害不反冲。它们可转为本项目验收场景，不能冒充 CMS079 运行验证。

接口适配须另外区分接纳和致死：`damageMob()` 返回 `true` 表示此次致死，非致死有效伤害也返回 `false`。本项目新增的逐行接纳回执不能直接把这个布尔值命名为 `accepted`，应分别表达接纳、正伤害、反应与致死。

随机 1–100 可能始终低于某个真实模板的 `pushed`。应选用能覆盖门槛两侧的测试夹具；不能隐式降低所有模板门槛或强制每次正伤害播放 hit1。

## 4. 技能伤害行与反馈证据

| ID | 直接观察 | 固定来源入口 | 对 M8 的约束与证据边界 |
| --- | --- | --- | --- |
| S1 | `SkillAttack.resolve` 遍历 `shot.count`，设置 `hit.line` 并逐次调用 `field.damageTarget` | `skill-attack.js:787–807` [O6] | `OPENMS-CODE`。业务接纳粒度可细到伤害行；“每次施放对同一目标最多一次有效命中”不是来源规则，应撤回 |
| S2 | `damageTarget` 将生命扣减交给 `damageMob`，随后仍发布生成的技能伤害线；同一批次前面的行致死后，剩余行可继续产生既有批次的数字反馈 | `offline-field.js:790–820` [O1]，配合 S1 | 分开生成值、被接受的伤害、致死结果与展示计划。拒绝死亡后的新伤害，不等于删除同一已生成批次的剩余数字 |
| S3 | 数值生成器逐步消耗随机样本并补充；当前 outgoing `SkillDamage.generate` 使用现代公式、免疫／固定值／暴击分支，incoming `receive` 另有 evades 路径 | `skill-damage.js:79–123` [O7]；`physical-damage.js:81–153` [O8] | 逐行处理不证明原版 MISS 逐行独立或整批共享。M8 的随机 MISS／1–100 是测试提供器；采样范围和概率需显式记录，强制逐行序列用于确定性验收 |
| S4 | 技能数字先带 target 和 delay 排队；每行激活时采样目标当前位置、当前帧几何与行间距，随后清 target 并固定世界锚点 | `onSkillDamageLine`、`show`、`activateNumber`，`combat-presentation.js:464–547` [O9] | 不能在整批结算时统一固定全部数字锚点，也不能让出现后的数字持续跟随。LoomRealm 由上游状态／投影解析锚点，不由组件读取旁边 DOM |
| S5 | 两个指定攻击使用 `line × 120 ms` 的普通行延迟分支；金手指行间距另设 15，其余普通行为 30；显示寿命 1000 ms，前 400 ms 不淡出，随后 600 ms 淡出 | `skillNumberDelay`（703–716）、`onSkillDamageLine`、`update`（600–614）[O9] | 这是固定 OpenMS 的呈现值，尚非 CMS079 已证常数；显示延迟不延迟或重复业务伤害 |

三次受击死亡是 `PRODUCT-DECISION`：按 S1 的实际调用粒度，每次目标接受的正伤害应用加一，第三次触发死亡；MISS、拒绝结果、传递重试和重绘不加一。反应被 M2 抑制不取消这次有效应用，因此同一次多段施放可以触发三次测试命中。真实伤害公式日后替换数值提供器和测试致死判据，不替换整套行为模型。

本项目候选去重身份须包含场景、`castId`／其他 `interactionId`、`impactId`、目标身份及 generation、`damageLineOrdinal`；最终字段形状见总体设计。展示用 `lineIndex`／重排顺序不能授权伤害。已生成反馈还需独立视觉身份和激活时间，目标退役后不能附着到复用位置的新一代实例。

## 5. 形态与三技能证据

| ID | 直接观察 | 固定来源入口 | 对 M8 的约束与证据边界 |
| --- | --- | --- | --- |
| F1 | OpenMS 将 `5121003` 归为 Morph，Morph 独立租用身体资源，普通 Avatar 保留装备所有权；形态描述进入 `simulation.worldMovement.form` | `skill-world-rules.js:8–10` [O10]；`SkillForms` [O11] | 稳定玩家身份与独立形态身体；不能提前规定形态只有外观。字段是否改变移动等行为须追踪消费者，不能仅按名称赋予无敌 |
| F2 | v62 金手指相关分支选中 `5121004/5121005`，要求 Morph helper 成功，另一个技能状态值等于 `5121003` 后才进入攻击路径 | `FUN_007b9df7`，`chunk_001ee.c:2349–2450` [V4] | `GMS062-INSTRUCTION-CHECKED`。技能资格读取形态能力与来源技能状态，不能只看 render 是否为 Morph 或身体有没有同名动作 |
| F3 | Morph helper 从 Morph ID 查 metadata row `+0x34`；该布尔值对应字符串池 ID `0xfea`，本轮未解出属性原名 | `FUN_0043f79a`、`FUN_005e297d`、`FUN_005e2551`、`FUN_005e2a21` [V5] | 不将该属性武断命名为 `superman`，更不能直接推导无敌。保留明确能力映射和目标版对账 |
| F4 | `SkillForms.cancel` 恢复普通身体、清形态及相关 effect，没有直接清 `SkillAttack.shots`；`resolve` 检查目标存活与 generation，未在该处重新检查施放者形态 | `skill-forms.js:125–137` [O11]；`skill-attack.js:787–807` [O6] | 新施放资格与已接纳攻击生命周期分离。撤回“形态结束统一取消所有未提交旧形态结果”；具体取消须有对应入口和范围 |
| F5 | OpenMS 不将 `5121001` 列入必须变身的攻击集合；攻击仍经过角色状态、武器、动作时长、几何和资源等准入检查 | `SkillAttack.actorError`、`weaponError`、`transformationError` [O6] | 不给潜龙出渊增加无来源的统一变身门槛，也不无条件开放普通／Morph 下全部动作。目标版内容能力单独验证 |

v62 `FUN_007a9287` 确有 `5121001→800`、`5121004→900` 等常量，但用途和单位未闭合；本轮不把它们命名为命中延迟、无敌时间、冷却或动作锁。见 [对应原指令][V6]。

## 6. 时间与本地政策

| ID | 观察／决定 | 处理要求 |
| --- | --- | --- |
| T1 | OpenMS `OfflineField.step` 要求 30 ms quantum；玩家保护／闪灰在该步进更新。v62 已核更新体常量 30，外层调度未闭合 | 引用 [O1] 与 [V2]；不能宣称本项目现有 20 ms 步进天然等价，也不能让浏览器帧率决定保护期 |
| T2 | `SkillSystem.step` 维护推进时间和 `wallTime`，后者用于部分 `expiresAt` 检查 | [O12]；统一 Subsystem 调度归属仍须区分动作、保护、攻击触发、数字延迟与 Buff／形态到期。暂停和跨图须分别规定，不默认丢弃积压就冻结全部时限 |
| L1 | 普通本地玩家反冲 90% 是显式本地常量；另有 stance／无方向分支 | [O13] 与 [O1]；保留条件分支，90% 不直接写成 062/CMS079 原版概率 |
| L2 | OpenMS 有意采用现代数值公式替代所恢复的 v83 公式 | [现代公式说明][O14]；M8 不导入其 DEF/IED/final damage/暴击/等级缩放，保留用户指定数值提供器 |
| L3 | OpenMS 的复活、冷却、恢复及部分 AI 数值是本地政策 | 沿用 [三源分析](./MOB-RUNTIME-ALIGNMENT-ANALYSIS.md) 的逐项分类，不借本轮受击采纳整体启用 AI、奖励或自动复活 |

## 7. 交付与未闭合项

本轮设计落实为以下独立状态职责：玩家保护／表情／alert／颜色，怪物反应期限／反冲／动作／待触发攻击，施放／impact／伤害行，形态资格／期限，延迟反馈激活及激活后的固定锚点。状态所有权在 Subsystem，Projection 输出 render-ready 状态，组件不决定伤害或死亡。

后续验收至少覆盖：玩家 MISS 保护；攻击中的玩家正伤害与技能专属取消；Morph 不显示普通脸部；怪物低于 `pushed`、反应期限内继续受伤、攻击中同时反冲；单次多段技能第三次正应用致死及剩余数字收尾；形态到期与排队攻击并存；移动目标的延迟数字激活。所有用例记录所采用版本及测试替代点。

仍未闭合：CMS079 对应入口和运行 parity、v62 完整怪物反应链、三技能所有路径的打断矩阵、v62 形态结束与排队 shot 处理、原版 MISS 跨行相关性、部分 Morph 字段名及消费者、完整原生调度链。未闭合项不允许由统一简化政策补成“原版事实”；按 [来源采用决策](../architecture/M8.2-MOB-RUNTIME-SOURCE-ADOPTION.md) 明确采用已读行为、配置边界和诊断。

本记录不修改 M8.0/M8.1/R1–R3 的历史 Evidence，也不把静态阅读计入本项目的运行时测试通过数。

## 8. 固定源码索引

| 索引 | 文件与复核入口 |
| --- | --- |
| [O1] | `offline-field.js`：`damageTarget`（790–820），玩家受击准备／提交（1182–1236）、冲量／准入／保护／alert（1269–1358），30 ms 步进检查（263–272） |
| [O2]、[O3] | `skill-chakra.js` 的专属取消与 `player-hit.test.js` 的受击断言 |
| [O4]、[O5] | `offline-mobs.js` 的伤害／反应／致死分支，以及 `offline-mobs.test.js` 对应组合场景 |
| [O6] | `skill-attack.js`：角色与武器准入（269–307）、形态资格（377–396）、逐行生成（673–702）、逐行结算（787–807） |
| [O7]、[O8] | `skill-damage.js` 与 `physical-damage.js` 的当前数值、随机样本和 incoming evades 路径 |
| [O9] | `combat-presentation.js`：排队／激活／固定锚点（464–547）、寿命与淡出（600–614）、技能行延迟（703–716） |
| [O10]、[O11] | `skill-world-rules.js` 的 Morph 分类，`skill-forms.js` 的身体租约、进入、推进与取消 |
| [O12]、[O13]、[O14] | `skill-system.js` 时间与到期，`combat-knockback.js` 本地反冲政策，`combat-formulas.md` 现代公式替代说明 |
| [V1]、[V2] | `chunk_001eb.c` 的受击入口及 `chunk_001e3.c` 的保护／闪灰原指令 |
| [V3] | `FUN_0043f7b6.c` 的普通表情入口条件 |
| [V4]、[V5] | `chunk_001ee.c` 的技能资格分支，`FUN_0043f79a.c` 的 Morph helper |
| [V6] | `chunk_001ea.c` 的技能特定常量；用途与单位尚未闭合 |

[O1]: https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/combat/offline-field.js
[O2]: https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/skills/skill-chakra.js
[O3]: https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/test/player-hit.test.js
[O4]: https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/combat/offline-mobs.js#L684-L795
[O5]: https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/test/offline-mobs.test.js
[O6]: https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/skills/skill-attack.js
[O7]: https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/skills/skill-damage.js#L79-L123
[O8]: https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/combat/physical-damage.js#L81-L153
[O9]: https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/combat/combat-presentation.js
[O10]: https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/skills/skill-world-rules.js
[O11]: https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/skills/skill-forms.js
[O12]: https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/skills/skill-system.js#L480-L538
[O13]: https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/combat/combat-knockback.js
[O14]: https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/docs/combat-formulas.md
[V1]: https://github.com/colemancda/MapleStory-v62-Decomp/blob/e7e4ca75337fbb9581127614f7de8b6bfa83e4be/src/lifted/msmain/chunk_001eb.c#L1342-L2558
[V2]: https://github.com/colemancda/MapleStory-v62-Decomp/blob/e7e4ca75337fbb9581127614f7de8b6bfa83e4be/src/lifted/msmain/chunk_001e3.c#L4962-L5029
[V3]: https://github.com/colemancda/MapleStory-v62-Decomp/blob/e7e4ca75337fbb9581127614f7de8b6bfa83e4be/src/c/gmsv62/FUN_0043f7b6.c
[V4]: https://github.com/colemancda/MapleStory-v62-Decomp/blob/e7e4ca75337fbb9581127614f7de8b6bfa83e4be/src/lifted/msmain/chunk_001ee.c#L2349-L2450
[V5]: https://github.com/colemancda/MapleStory-v62-Decomp/blob/e7e4ca75337fbb9581127614f7de8b6bfa83e4be/src/c/gmsv62/FUN_0043f79a.c
[V6]: https://github.com/colemancda/MapleStory-v62-Decomp/blob/e7e4ca75337fbb9581127614f7de8b6bfa83e4be/src/lifted/msmain/chunk_001ea.c#L181-L229

V5 的 metadata 后续调用还需并读 [`FUN_005e297d`](https://github.com/colemancda/MapleStory-v62-Decomp/blob/e7e4ca75337fbb9581127614f7de8b6bfa83e4be/src/c/gmsv62/FUN_005e297d.c)、[`FUN_005e2551`](https://github.com/colemancda/MapleStory-v62-Decomp/blob/e7e4ca75337fbb9581127614f7de8b6bfa83e4be/src/c/gmsv62/FUN_005e2551.c) 和 [`FUN_005e2a21`](https://github.com/colemancda/MapleStory-v62-Decomp/blob/e7e4ca75337fbb9581127614f7de8b6bfa83e4be/src/c/gmsv62/FUN_005e2a21.c)。
