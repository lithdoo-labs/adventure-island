# 产品目标与阶段范围

> **状态：基础客户端闭环已有实现；2026-11-30 已确定 M8 的三技能、变身与测试受击范围，见 §3 的 M8 小节。实现设计和组件 ABI 仍为候选，新增范围尚未完成实现验收。** 当前实现与验收范围见 [设计入口](../README.md) 和 [路线图](../roadmap/IMPLEMENTATION-ROADMAP.md)。
> 本文把当前讨论中的产品意图收敛成可审查范围，不恢复 `docs/product-first/` 中 65 项需求卡的规范地位，也不批准历史 R0–R4 路线图。

## 1. 产品愿景

在 LoomRealm 平台上建立一个可重复验证的冒险岛基础客户端切片。目标不是一次性复制完整 CMS079，而是先贯通以下闭环：

```text
进入地图
→ 地图与人物正确呈现
→ 输入驱动权威 Movement
→ Camera 跟随并保持世界对齐
→ Portal 选择目标并原子切换场景
→ 目标地图恢复人物、Camera 与画面
```

产品以 CMS079 逆向事实为行为约束，以 OpenMS 为公开开发参考，以 `[FSDB]adventure` 为只读内容来源，以 LoomRealm Subsystem / Renderer 分离为运行时边界。

## 2. 基础功能目标

### 2.1 人物纸娃娃

目标：

- 身体、头、脸、头发和装备按动作帧组合；
- 使用 CMS079 anchor、origin、zmap、smap、islot/vslot 规则；
- 支持朝向、表情、基础 locomotion 与一次性动作；
- 世界位置更新不重绘人物局部 Canvas；
- 装备或动作计划变化不重建世界实体宿主。

业务边界：外观选择、动作实例和逻辑时间是 Subsystem/Adapter 状态；Renderer 负责按投影状态取样、位图缓存和局部 Canvas，不用绘制完成推进业务状态。

### 2.2 动作系统

候选首阶段动作集合来自现有内容与旧实现能力，包括：

- stand / walk / jump；
- prone / fly / rope / sit 等持续姿态，只有在 Movement 权威状态和素材闭包成立时启用；
- attack、技能动作以及需要恢复的受击状态使用 retained 实例与时间；玩家保护、表情、闪灰和物理外力不合并成统一身体 `hurt` 动作。瞬态 Render Event 仅用于允许丢失、不需要恢复的纯视觉冲量。

业务动作时间与 Renderer 局部绘制调度必须分离。身体动作、独立表情和变身状态由 Subsystem 决定；Renderer 可以取样视觉帧，但不能根据“动画播完”提交移动、传送、命中或变身解除。

### 2.3 地图场景

目标场景至少表达：

- ordinary Back 与 front Back；
- Tile；
- 静态 Obj；
- Foothold；
- 可见 Portal 外观；
- Player Avatar；
- Camera 和 viewport。

世界画面使用统一深度序列与多个独立 Paint Unit，不使用整张世界大 Canvas，也不使用固定的“地图层 Canvas 在下、Avatar 在上”结构。

### 2.4 人物移动

首阶段候选范围：

- 地面行走、空中和落地；
- 跳跃与向下穿越，取决于已闭合的 Foothold 行为和产品范围；
- 水图的游泳/水中跳；
- Rope 与 Seat，只有目标地图存在对应内容记录时启用；
- position、velocity、mode、contact、Foothold layer/group 由 Subsystem 权威维护。

Renderer 只接收最终世界位置、朝向、视觉姿态和世界排序，不运行碰撞或状态转换。

### 2.5 Camera

已知 CMS079 世界到屏幕关系为 `screen = world - camera`，Camera 写入和对象身份已有静态证据。首阶段仍需产品批准：

- follow cadence；
- 是否采用 deadzone、平滑或立即跟随；
- viewport resize 行为；
- 地图边界 clamp；
- 同图重定位和跨图到达后的 Camera 行为。

OpenMS Camera 参数只能作为候选，不是 CMS079 证明。

### 2.6 Portal 与场景跳转

目标：

- 从 Portal 内容记录建立稳定查找索引；
- 区分输入触发、自动触发和纯视觉 Portal；
- 支持同图重定位和跨图切换；
- 跨图先准备目标内容，再原子提交业务状态；
- 失败时保留源地图 last-good 状态；
- 到达位置、速度清零和首次 Movement 重建遵循 CMS079 已闭合证据；
- 视觉过场不拥有业务提交权威。

## 3. 候选阶段

### 阶段 A：合同与证据收敛

目标不是可玩，而是让实现输入没有歧义：

- 更新 CMS079 Claims/Evidence/Gaps 映射；
- 固定 FSDB → Projection 的字段来源与缺失语义；
- 验证 LoomRealm WebProjector 下的真实 DOM/Shadow DOM；
- 批准世界排序、Paint Unit、资源失败和节点身份规则；
- 建立无授权素材的 synthetic/golden harness。

### 阶段 B：三图垂直切片

历史提案使用以下三图作为代表性闭环；本轮仍把它们作为**候选验证集**，不是已批准路线图：

| Map ID | 代表能力 |
| --- | --- |
| `222000000` | 陆地图、完整 VR、Tile/Back/Foothold/Obj/Portal、多个出生 Portal |
| `222000001` | 陆地图、相邻 Portal、内容存在性边界 |
| `230030200` | 水图、无 VR 时的 bounds fallback、游泳与跨环境跳转 |

候选退出条件：

- 三图资源闭包和 group presence 可审计；
- 人物能在陆地和水图使用对应 Movement；
- Camera 在多个 viewport 尺寸下保持地图/人物对齐；
- Portal 目标唯一，准备失败不离开源图；
- 同一输入和时钟重放产生相同业务状态；
- DOM/Canvas 数量、像素、CPU 与内存有真实测量。

### 阶段 C：13 图内容闭包

当前 `[FSDB]adventure` 在此历史阶段选取的 13 图候选验证集（当前发布清单已扩展为 122 图）：

```text
222000000  222000001
230000000  230000001  230000002  230000003
230020000  230020100  230020200  230020300
230030000  230030100  230030200
```

该阶段关注内容闭包、Portal graph、存在性分类、资源预算和全图重放，不自动引入 NPC、Mob、Quest 或 Combat。

### 阶段 D：完整呈现能力

只有在静态场景闭环稳定后才审查：

- Back repeat/parallax/auto-scroll；
- Obj flow 与复杂动画；
- Portal `pv/ph/psh` phase；
- Renderer-local scene transition；
- Avatar 更完整的动作与视觉 polish。

这些能力目前受到 CMS079 动态方法体和时间语义缺口约束。

### M8：怪物、三技能、变身与测试受击闭环

2026-11-30 的产品范围在已有基础客户端上增加以下能力；这是范围与测试策略决定，不代表已经实现、完成资源导入或批准 ABI。整体运行时关系见 [M8 Render 与技能运行时总体设计](../architecture/M8-RENDER-AND-SKILL-RUNTIME-DESIGN.md)，实施顺序由 [路线图 §3.2](../roadmap/IMPLEMENTATION-ROADMAP.md#32-m8-的现行实施切片) 统一维护。

| 能力 | M8 目标 |
| --- | --- |
| 怪物呈现 | 使用全部已发布地图的 Mob 内容，统一实例、动作时间、世界排序和离屏资源生命周期。 |
| 超级变身 | 接入参考技能 `5121003`，持续形态使用独立 Morph 身体；保留人物身份、位置与普通外观，支持进入、解除和恢复。 |
| 金手指 | 接入参考技能 `5121004` 的身体动作、超级变身来源/能力准入、逐行攻击与独立效果。 |
| 潜龙出渊 | 接入参考技能 `5121001` 的身体动作、效果和目标反馈；核对普通／Morph 动作支持与完整资源分支。 |
| 双向受击反馈 | 数值结果为 MISS 或 1–100；保留来源中的接纳、保护、动作/表情、反冲和反馈时序，按当前身体能力呈现。 |
| 怪物死亡 | 第三次被接纳的正伤害应用进入死亡，随后按权威时间移除；同一多段施放可以达到三次，MISS 和视觉重绘不计。 |

#### M8 固定技能键位

M8 沿用当前 Controls v1 固定映射，不提供玩家自定义键位：

| 逻辑按键 | 键盘 | 标准手柄 | 功能 |
| --- | --- | --- | --- |
| `west` | C（`KeyC`） | Xbox X / PlayStation □ | 超级变身 `5121003` 状态切换：未变身时请求进入，已处于该形态时请求解除 |
| `east` | X（`KeyX`） | Xbox B / PlayStation ○ | 金手指 `5121004`，仅超级变身来源状态及能力准入满足时可施放 |
| `north` | V（`KeyV`） | Xbox Y / PlayStation △ | 潜龙出渊 `5121001`，本项目决定仅超级变身状态下可施放 |

这些是 Adventure Island 的固定产品绑定，不是 OpenMS、GMS062 或 CMS079 的键位事实。一次性请求只响应 `controls.event` 中非重复的按下边沿；Movement 继续消费 `controls.state`。按键只提交请求，资格与状态切换由 Subsystem 根据处理时的权威 FormState 和技能规则决定。Controls v1、手柄映射和 LoomRealm 不修改；M8.2a1 不实现这些绑定，超级变身绑定进入 M8.2b，两个攻击技能绑定进入 M8.2c。

上述技能 ID 是固定 OpenMS／邻近版本资料中的核对入口，CMS079 中文名称、Skill／Morph 引用、动作和视觉分支仍需定向源审计。超级变身本身不产生攻击结果，也不预设一定存在独立的 Skill/effect 施放素材。

用户采用的测试替代仅为数值提供器和怪物致死判据。Subsystem 按 `castId/impactId/targetId/generation/damageLineOrdinal` 记录真实伤害应用，同一应用重投不重复计数，不同伤害行不能被合并成一次施放。固定 seed、MISS 概率及采样策略显式记录，脚本序列可覆盖边界；这不证明原版 MISS 的逐行或整批相关性。怪物第三次被接纳正伤害致死，随机数值不再驱动另一套真实 HP 致死规则；测试血条表达剩余有效受击次数。

受击逻辑按[来源证据](../references/M8-COMBAT-AND-FORM-SOURCE-EVIDENCE.md)分别实现：玩家 MISS 也建立保护，身体动作/表情/alert/冲量独立；怪物反应受 `pushed`、反应期限、当前攻击和动作资源约束，没有新反应仍可接受伤害。技能专属打断不能被统一优先级替代。

玩家形态及剩余时间跨图保留，异步提交前重取最新状态；旧场景的攻击与反馈退役。形态到期改变新施放资格，但不统一取消已接纳 shot；技能明确取消、目标失效与场景退役各自处理。同一已生成批次剩余数字可在目标死亡后收尾，延迟行在激活时采样原代际锚点，呈现不重复结算。依赖身体碰撞的能力仍受源矩形完整性约束，指定目标注入不等于原版碰撞恢复。

## 4. 阶段非目标

以下是首轮基础闭环的历史范围，不限制 §3 已明确扩展的 M8 测试受击与死亡能力：

- 服务端权威战斗；
- damage、knockback、death；
- NPC/Mob AI、Quest、Reactor；
- 完整 UI/HUD、聊天和商城；
- 复制 OpenMS Pixi 运行时；
- 把旧 `cms-*` ABI 直接改名为 `ms-*`；
- 为了通过演示而绕过 LoomRealm 的 Subsystem/Renderer 权威边界。

M8 当前不以真实伤害公式、职业数值平衡、通用 MobSkill/status/DOT、完整怪物 AI、CMS079 网络协议、自动复活、奖励或掉落作为上述呈现闭环的组成部分。特定能力以后独立扩展；测试规则始终标为 `PRODUCT-DECISION`，不关闭 CMS079 parity gap。

## 5. 产品不变量

1. 业务状态只在 Subsystem/Shared State 等明确权威中更新。
2. Renderer 不读取原始 WZ，不直接遍历 FSDB 业务关系。
3. 场景切换失败不得半提交新 mapId、Actor、Camera 或 Portal token。
4. 同一输入、内容版本、时钟和初始状态应能重放出相同业务结果。
5. 资源缺失、来源缺失、空 group 和不支持行为必须产生可定位差异。
6. 世界排序不依赖异步资源到达顺序。
7. Renderer-local 视觉动画不反向决定业务结果。
8. 性能优化不得破坏跨 Tile/Obj/Actor 的遮挡正确性。

## 6. 从产品目标到组件

| 产品能力 | Subsystem 权威 | Renderer 候选组件 |
| --- | --- | --- |
| 场景/Camera | mapId、scene identity、Camera state | `ms-scene-view` |
| Back | 已解析布局、世界排序、视差输入 | `ms-map-back` |
| 静态 Tile/Obj | placement 排序、batch 计划 | `ms-map-batch` |
| 独立 Obj | 世界位置、深度、动画选择 | `ms-map-object` |
| Player 世界实体 | position、facing、depth、visible | `ms-world-item` |
| 纸娃娃 | appearance、pose/action selection | `ms-avatar`、`ms-action` |
| Portal | trigger、target、travel、commit | `ms-portal-visual` 仅画面 |
| 怪物主体 | identity、generation、action time、life phase | `ms-world-item`、`ms-mob` |
| 人物变身 | FormState、动作映射、进入／解除 | 稳定 `ms-world-item` 内的 `ms-avatar`／`ms-morph` 活动身体 |
| 技能视觉 | cast identity、效果时间线与锚点 | `ms-effect`；当前身体播放实际动作 |
| 受击与测试反馈 | 逐行接纳、玩家保护、怪物反应/物理、测试计数与独立反馈计划 | `ms-combat-number`、各身体的呈现状态、`ms-nameplate` |

组件存在不等于业务能力存在。例如地图可以有不可见 Portal，Portal 业务也不能依赖 `ms-portal-visual` 是否挂载。

## 7. 产品批准清单

M8 的点名产品范围和测试规则已由本轮用户要求确定。以下清单用于把候选设计转成具体实施合同并补齐证据，不重新要求确认已授权范围：

- 阶段地图和退出条件；
- CMS079 parity 与产品自定义行为的边界；
- Camera 与 Simulation Clock 选择；
- Portal 失败、冷却和过场策略；
- 动态 Back/Obj/Portal 是否进入首阶段；
- 内容、Canvas、资源缓存和 CPU 预算；
- OpenMS GPL-3.0 研究记录和独立实现流程；
- legacy `cms-*` 的迁移与回归覆盖。
