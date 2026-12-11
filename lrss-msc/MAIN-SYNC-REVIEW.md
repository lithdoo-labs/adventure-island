# main 同步后的 lrss-msc 设计复核

日期：2026-12-11  
设计分支：design/lrss-msc  
同步来源：main HEAD 1864aa242c60e68051ee1c59b67bed1e4ae7c1f7  
同步合并：d03e7bc239403786fd141ae2e4c0a02e0c863a5e

## 1. 结论摘要

main 更新后，lrss-msc 的顶层方向仍成立，但若继续按 v0.12 的旧内容推进，会出现三类错误：

1. 把已经完成 M8.6 本地验收的 MobSkill 仍描述为“没有正例/只有来源引用”；
2. 把 M8.7 已经完成的 NPC 显示系统混同为 Actor 或普通 MapObject，或者完全漏掉地图显示实体；
3. 将 M8.6/M8.7 的 Adventure 专用派生计划、缓存和 Renderer 合同误当作 lrss-msc 通用模型。

因此，本次复核保留 Actor、Body、Movement、Handler、Map、双技能领域和外部属性边界，修正内容事实和能力分层，并增加 ADR-004/005。没有把 Adventure 的产品实现整体复制进 lrss-msc。

## 2. main 带来的已确认变化

### 2.1 M8.6 MobSkill 已从研究阶段进入项目运行验收

依据：
- design/architecture/M8.6-FINAL-ACCEPTANCE.md
- design/architecture/M8.6-REFERENCE-SKILL-IMPLEMENTATION.md
- design/architecture/M8.6-STATE-TIMING-AND-CACHE.md
- systems/adventure-map/mob-skill-content.mjs
- systems/adventure-map/mob-combat-state.mjs
- systems/adventure-map/mob-ordinary-attack-runtime.mjs
- systems/adventure-map/mob-skill-feedback.mjs
- systems/adventure-map/mob-skill-random.mjs

最终本地验收口径：
- 22 条等级定义：14 ADOPT、8 DISABLE。
- 24 条主动引用：15 ADOPT、9 DISABLE。
- 普通攻击附带的 125/1 另行禁用。
- 召唤 200/77 采用四帧、每帧 100ms 的项目出场规则；这不等于原版召唤效果映射完全证明。
- 最终计划为 struct.AdventureMobSkillPlan/m86.mob-skill.v2，formatVersion=2；Map/Mob snapshot v5、Player attack v3、Ordinary attack v1。
- M8.6 本地 DR-01 至 DR-08 全部 CLOSED，未部署、未 promotion 正式 FSDB。

对 lrss-msc 的影响：
- MobSkill 不能再作为“没有正例”的开放研究领域。
- 但 M8.6 的内容清单、家族、冷却、RNG、20ms 时钟和快照均属于 Adventure 产品合同，不是通用接口或原版 ABI。
- 现有运行链仍与 Mob Behavior、Mob combat state、Map runtime 紧密耦合，不等于已经抽出可独立发布的 MobSkill Runtime。

### 2.2 M8.7 NPC 显示已经完成本地端到端验收

依据：
- design/architecture/M8.7-FINAL-ACCEPTANCE.md
- design/architecture/M8.7-CONTENT-AND-PRODUCT-DECISIONS.md
- design/architecture/M8.7-DISPLAY-STATE-IMPLEMENTATION.md
- design/architecture/M8.7-FORMAL-INTEGRATION-AND-PUBLICATION-COSTS.md
- systems/adventure-map/npc-plan.mjs
- npc-runtime-state.mjs、npc-projection.mjs、npc-map-session.mjs
- components/ms-npc、components/ms-field/src/validate.mjs

最终本地验收口径：
- M8.7 DR-01 至 DR-08 全部 CLOSED。
- 122 张地图，176 个 NPC 放置，其中 175 可见、1 永久硬隐藏；132 个显示模板。
- 原始 3,071 条画布引用中，971 条采用、2,100 条 SOURCE_ONLY；90 条身体帧缺 delay 按产品规则采用 180ms。
- 新增 NPC plan v1、WorldDepthPlan v2 与 Field capability 的成套准入。
- M8.6 Map/Mob snapshot v5、MobSkill v2、PlayerAttack v3、OrdinaryAttack v1 保持。
- 最终本地包 6,084 条 Content、2 个 executable；安装计量 196,278,250 bytes。
- 本地真实安装、122 图准备、代表 PWA Controls 路线、返图、Retry、六图环和四种 TV 通过。
- 未部署、未 promotion 正式 FSDB；NPC 对话、任务、脚本、商店、交互热区和自主 AI 明确排除。

对 lrss-msc 的影响：
- 地图世界中必须区分 Actor、Gameplay MapObject 与纯 MapPresentationItem。
- NPC 不是 Actor，不进入碰撞、选敌、Mob population 或战斗。
- NPC 与 Obj flow 证明：世界深度排序可共享，但排序不赋予运动、碰撞或交互能力。
- NPC 显示状态与 Mob 快照可作为同一 Map cache entry 的不同 sidecar，不应互相覆盖或扩大缓存名额。

### 2.3 多地图 Content key 与测试枢纽

main 新增 field-plan-keys.mjs、portal-runtime-bridge.mjs 和 Free Market Test Hub：
- 初始地图可以使用兼容记录别名 bootstrap；
- 其他地图按 map<mapId> 读取独立记录；
- bootstrap alias 不应成为 Map 的逻辑身份，计划内部 mapId 才是身份。
- Free Market 测试枢纽新增地图 910000000，按 Portal 连接既有地图；其内容来源、地图计划和 NPC/Mob 计划各有版本/摘要。
- 该测试枢纽是多地图读取与跨图的集成证据，不意味着 lrss-msc 最小 profile 必须包含整个 123 地图集合。

对最小 FSDB 的影响：
- Profile 可以选择地图子集，但每份 MapDefinition 必须由稳定 mapId 标识。
- bootstrap 只属于启动/兼容层的记录选择，不得写进 MapDefinition identity。
- 地图、NPC、Mob、深度计划的兼容戳需分开并建立明确组合校验。

### 2.4 地图视觉流动与世界深度

main 新增 Obj flow 视觉几何与深度/渲染合同：
- Obj flow 依据源 flow/rx/ry 和地图范围生成有界视觉复制。
- 该运动是绘制投影，不是 Actor Movement，不改变 Foothold、碰撞或 Map 逻辑状态。
- NPC、Actor、Mob、静态 Obj 可以参与同一个 WorldDepth 顺序，但不同对象仍有不同的能力与生命周期。

对 lrss-msc 的影响：WorldDepth 应是呈现/排序关系，不能成为 Actor Registry 或 Gameplay Object Registry。

## 3. 对现有设计的逐项复核

| 当前设计 | 复核结论 | 需要的修正 |
| --- | --- | --- |
| Handler 持有 Avatar | 保留 | M8.7 显示 owner 不取代 Handler 的 Avatar 所有权 |
| Actor 是共同能力契约，不强制继承 | 保留 | NPC 明确排除 Actor；只有满足独立运动/碰撞/动作能力的对象才进入 Actor |
| Body / Appearance / Action / Geometry 分离 | 保留 | NPC display body clip 只是呈现，不自动成为 Actor BodyDefinition/Hurtbox |
| MovementState 与 ActionState 正交 | 保留 | M8.6 slow 证明主动控制通道要与基础物理参数分开 |
| Map / MobSlot / MobTemplate / Mob | 保留 | Map 需另有 presentation collection 与 gameplay object collection |
| PlayerSkill / MobSkill 完全独立 | 保留 | M8.6 提供 MobSkill 正例，模板绑定/运行状态可按能力扩展 |
| 统一 Skill Runtime | 保留为 lrss-msc 目标 | M8.6 现有代码不是通用 Dispatcher；需抽取能力执行协调，而不是照搬产品单体运行 |
| 外部业务属性 | 保留 | 控制效果的准入/期限/最终值归属仍需明确；不把 HP/MP/攻防带回核心 |
| 最小 FSDB | 扩展 | 增加 MobSkill 派生计划和可选 NPC display profile；不要求首批 Actor/Movement 测试加载 NPC |
| MapSnapshot | 保留 | Mob、NPC display、Avatar session 状态分别管理；NPC sidecar 不复制 Mob schema |

## 4. 需要纠正的旧文档结论

同步前文档中以下结论已过期，不能继续作为当前事实：
- “真正 MobSkill 尚无完整正例/等待第一条完整 MobSkill”；
- “MobSkill 的正式定义与执行链全部缺失”；
- “NPC 是否成为 Actor 仍未知”——M8.7 纯显示合同已明确其不属于 Actor；
- “两张地图没有 NPC 显示/地图显示实体模型”——当前主线已有 122 图 NPC 计划与正式渲染实现；
- “地图计划只围绕 bootstrap/固定两图”——main 已支持 bootstrap alias + mapId 独立记录；
- “M8.6/M8.7 仍为未验收的开放阶段”——二者均有最终本地 CLOSED 记录，但未部署/未 promotion 正式 FSDB。

历史章节保留研究时点与原始证据，不应删除历史；应在对应章节增加“后续 main 更新”说明并以本复核和 ADR-004/005 为当前解释。

## 5. 仍然成立的证据边界

- CMS079 原版事实、GMS062 反编译候选、OpenMS 参考和 Adventure 产品采用继续分级。
- M8.6/M8.7 本地 CLOSED 只表示各自验收范围通过，不代表已部署、正式 FSDB 已晋升或 lrss-msc 已实现。
- M8.6 的技能概率、状态时长、主动减速通道、召唤四帧、技能轮换和快照策略均是 Adventure 产品合同，不得写成 CMS079 原版结论。
- M8.7 的 180ms 缺省、NPC 硬隐藏、显示标记语义、MapleTV、字体、Foothold 投影和 depth v2 均是项目采用。
- main 分支的实现与文档是当前代码事实；未跟踪的 .work 安装包/源 staging 不能因为 main 合并就当作随 Git 一起发布或存在于所有构建环境。

## 6. 复核后的推进建议

不需要重做 Actor/Body/Movement 顶层设计。下一步建议：

1. 修正文档和最小 FSDB：将 M8.6 MobSkill v2、M8.7 NPC plan/depth v2、mapId content key 和本地验收边界纳入当前基线。
2. 完成 Map 的三类世界对象关系：Actor、Gameplay MapObject、MapPresentationItem；WorldDepth 只负责排序。
3. 用 M8.6 的一个 MobSkill 控制样例校验独立技能领域：先选封印/眩晕或主动减速之一，暂不引入召唤/雾区/驱逐全部能力。
4. 保持首批核心运行切片最小：普通 Avatar + Morph + Movement + Map + Mob ordinary attack；NPC 和 MobSkill 作为可选能力包，不阻塞基础 Actor/Movement。
5. 之后再收敛接口：用稳定内容输入、Actor/Movement 状态和真实 MobSkill/NPC profile 反推接口，而不是复制 Adventure 组件 ABI。

本复核不修改运行代码、不 promotion FSDB、不部署，也不宣称 lrss-msc 已实现上述能力。
