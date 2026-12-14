# ADR-005：MobSkill 内容绑定、执行状态与 M8.6 参考边界

状态：PROPOSED — 根据 main 的 M8.6 本地验收更新  
适用范围：MobTemplate、Mob Behavior、MobSkill Runtime、MapSnapshot  
依据：main 的 M8.6-FINAL-ACCEPTANCE、M8.6-REFERENCE-SKILL-IMPLEMENTATION、M8.6-STATE-TIMING-AND-CACHE、mob-skill-content、mob-combat-state、mob-ordinary-attack-runtime

## 决策

**MobSkill 现在有真实可核对的项目正例，不再是只有 ID 引用的研究占位；但 M8.6 的运行计划是 Adventure 专用的派生/采用合同，不是可直接复制成 lrss-msc 通用 MobSkill schema。**

继续保留玩家与怪物技能完全独立的既定决策：
- PlayerSkillDefinition / PlayerSkillRegistry 与 MobSkillDefinition / MobSkillRegistry 不共享基础定义或等级 schema。
- MobTemplate 持有有序 MobSkillSet/Binding；Binding 将某条 MobSkill 定义/等级与该模板的动作槽、sourceIndex、朝向/目标几何和能力采用关联。
- Mob Behavior 负责选择已准入的绑定；一次施放在该 Mob 的运行状态中取得自己的 serial、目标上下文、阶段年龄和占用。
- 普通攻击与 MobSkill 是两个定义领域，但可以竞争同一个 Mob 身体动作占用，并共享地图模拟、目标会话校验和必要的 Combat 几何能力。
- MobSkill 产生的玩家控制效果、区域、召唤和表现对象分别有独立状态/生命周期；不能将所有结果压入 Mob 的一个 cast 计时器。

## main 中已经有的实际证据

M8.6 最终本地验收明确：
- 22 条等级定义：14 条 ADOPT、8 条 DISABLE。
- 24 条主动 MobSkill 引用：15 条 ADOPT、9 条 DISABLE。
- 普通攻击附带的 125/1 另行禁用。
- 召唤 200/77 已有项目采用规则：四帧出场表现，每帧 100ms；这不等于 CMS079 原版召唤效果映射已经被完整证明。
- 最终 Adventure 内容合同使用 struct.AdventureMobSkillPlan / m86.mob-skill.v2，formatVersion=2；Map/Mob snapshot v5、Player attack plan v3、Ordinary attack plan v1。
- M8.6 本地里程碑 DR-01 至 DR-08 CLOSED；未部署、未 promotion 正式 FSDB。

这组版本号是 Adventure 的内容/运行兼容合同，不应变成 lrss-msc 的公共版本号。

## Binding 与 Definition 的关系

M8.6 的最终采用计划将每个 MobTemplate 的技能使用关系表示为有序绑定；其能力字段包括：
- sourceIndex、skillId、level；
- family、action、facingRule、geometry；
- probabilityPercent、durationMs、activeMotionScale；
- releaseAgeMs、bodyDurationMs、bodyExitAgeMs、cooldownMs；
- clips 与 sourceStamp。

这些字段体现了一个重要设计：**技能定义的身份/等级、模板如何使用它、运行时这只 Mob 当前的施放状态是三个不同层次。**

但这组字段是 M8.6 具体能力闭包，不应直接作为所有 MobSkill 的强制字段集合。召唤、雾区、驱散、免疫、封印、眩晕、减速的生命周期并不相同；未来新能力可能需要不同的内容和运行状态。

## Mob 实例状态的可借鉴关系

M8.6 每只 Mob 的运行状态包含或派生出：
- 有序绑定对应的冷却状态；
- 技能选择游标、下次施放 serial、普通/技能行动偏好；
- 当前施放的 binding index、serial、目标会话、朝向和年龄；
- 独立技能随机流；
- 按能力需要存在的免疫、雾区、召唤实例及其来源关系。

普通攻击与技能身体占用互斥；公共 recovery 与每条技能 interval 冷却分开。施放结束不意味着其生成的召唤物/区域/已提交反馈必然结束。离图快照只保存被明确允许的地图状态；玩家控制状态属于玩家会话，不应复制到每张 MapSnapshot。

这些是能力分域的证据，不意味着 lrss-msc 首版必须照搬 M8.6 的全部状态字段、RNG 算法或 20ms 时钟。

## 业务边界

M8.6 的项目采用明确没有建立真实 HP/MP 账本。源 MP 消耗、HP、攻防和其他 RPG 属性不能因为进入 MobSkillPlan 就自动成为模块属性系统。

但技能可以有直接影响模块运行的控制能力，例如：
- 封印/眩晕对输入或动作准入的限制；
- 减速只影响主动运动控制通道，不整体缩放重力、惯性、既有冲量或地图力；
- 免疫、驱散、驱逐、雾区和召唤具有各自的状态或对象生命周期。

lrss-msc 应将“业务资格/效果是否应用”与“模块如何执行已获准的运动、动作、身体、碰撞和地图能力”分开。对外部属性来源仍不建通用 Modifier；对模块确实要执行的控制效果，需要明确是由外部提交最终控制状态，还是由已支持的 MobSkill Runtime 产生并维护。此所有权在 lrss-msc 具体 MobSkill 接入前仍须结合用户既定边界确认。

## 证据等级

- CMS079 的源字段、MobSkill 内容和缺失证据按目标版本台账分别记录。
- GMS062 的反编译/服务器实现用于追踪编号、资源和调用候选；RAW-draft 不能升级成已验证原版行为。
- OpenMS 用于行为与工程交叉参考，不等同 CMS079。
- M8.6 的 ADOPT/DISABLE、时序、目标、概率、视觉、召唤出场等是 Adventure 产品采用；不能写成原版已证明规则。
- M8.6 本地 CLOSED 只证明该产品候选在其验收范围内通过，不代表已发布、正式 FSDB 已晋升或 lrss-msc 已实现。

## 首批对 lrss-msc 的影响

1. 不再把 MobSkill 领域列为“没有正例”；M8.6 已有正式运行链与多个能力正例可供映射。
2. 但不建议将 MobSkill 放进 lrss-msc 第一条基础 Actor/Movement 验收链。先用 2230108 普通攻击完成基础 Map/Actor，再选择 M8.6 中最小的一个控制技能作为 MobSkill 专项样例。
3. 第一条 MobSkill 专项应优先选择单一控制能力（例如封印或眩晕），避免一开始引入召唤、雾区、免疫、驱逐等不同生命周期。
4. 内容适配应先建立 MobSkill 源定义、模板绑定、adoption 和资源依赖的独立层；运行状态按能力分域，不从一个大而全 SkillDefinition 反推。
5. 不将 M8.6 的 Adventure-specific MapSnapshot v5、玩家会话槽、缓存上限、技能 RNG 或固定技能清单直接搬入核心。

## 首批验收条件

1. 玩家技能和 MobSkill 的 Registry、Definition、绑定和校验相互独立；相同数值 ID 不跨域解析。
2. MobTemplate 的多个绑定可以共享一个怪物定义，但各自保留 sourceIndex/action 用法。
3. Behavior 只能从已准入绑定中选择；DISABLE/缺失定义/缺资源的绑定明确拒绝，不静默改普通攻击。
4. MobSkill 的执行状态与普通攻击占用协调，但技能效果对象具有独立身份和生命周期。
5. 业务 HP/MP/攻防不进入核心；模块只执行已获准的控制/运动/身体/Map 能力。
6. 快照/返图只恢复声明可恢复的 Mob 运行状态，不复制玩家会话状态，也不复活已取消施放。

## 后续待定

- lrss-msc 是否首版纳入 MobSkill，首个控制技能的具体选取。
- 不同 MobSkill 家族需要哪些专有运行状态与资源能力。
- 控制效果最终由外部业务提交，还是由模块内置 Skill Runtime 管理其生命周期。
- 召唤、雾区和驱逐的 Map 级对象生命周期与跨图策略。
