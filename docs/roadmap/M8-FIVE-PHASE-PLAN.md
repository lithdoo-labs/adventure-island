> **2026-12-11 M8.7 本地 CLOSED，DR-01 至 08 全部 CLOSED。** 同一 final-v2 包完成正式 PWA 四态/覆盖清除、返图/缓存驱逐、六图特殊 NPC/四 TV、Retry及真实技能驱逐；持续排除 NPC 交互，未提交/推送/部署。最新结论见[最终验收](../../design/architecture/M8.7-FINAL-ACCEPTANCE.md)；下文保留历史时点。

> **2026-12-11 M8.7 DR-01 至 07 CLOSED，DR-08 OPEN。** [DR-06/07 正式接线与最终成本](../../design/architecture/M8.7-FORMAL-INTEGRATION-AND-PUBLICATION-COSTS.md)完成同拍 NPC 状态/输入/Render、Portal/同图/技能驱逐、共享 Mob/NPC LRU/TTL；最终 final-v2 包 6,084 条 Content、2 个 executable，122 图/7,503 组合、真实安装和全部地图字体准备通过。下一项 DR-08 复用同一包做正式 Controls 收尾；持续排除 NPC 交互，未部署。下方通知保留历史时点。

> **2026-12-10 M8.7 第三步设计已记录。** 基线 `4cb3a261`，分支 `codex/m8.7-design-implementation`。[采用](../../design/architecture/M8.7-CONTENT-AND-PRODUCT-DECISIONS.md)、[状态/缓存](../../design/architecture/M8.7-STATE-TIMING-AND-CACHE.md)、[Render/实施](../../design/architecture/M8.7-RENDER-AND-IMPLEMENTATION-CONTRACT.md)及[逐项清单](../../design/references/M8.7-ADOPTION-REGISTRY.json)明确 175 可见/1 硬隐藏、971 采用画布引用/2,100 SOURCE_ONLY、特殊 NPC/缺失数据/正式灯泡演示的完整处理。九项 DQ 为 DESIGN-RECORDED，八项 DR 全部 OPEN；无 NPC 交互，未改运行代码。M8.6 本地 CLOSED、未发布，旧段落保留历史时点。

> **2026-12-10 M8.6 本地 CLOSED，未发布。** DR-07、DR-08 已在同一安装包验收。 122/122 张地图已正式准入，最终本地包的 7,503 个组合全部通过预算。召唤采用四帧、每帧 100 ms 的项目规则。各阶段正文保留当时结论，最新状态、回归和同包 PWA 证据见 [M8.6 最终验收](../../design/architecture/M8.6-FINAL-ACCEPTANCE.md)。

> **2026-12-09 当前：M8.5 CLOSED；M8.6 DR-01/02 隔离子工作已核对、两项仍 OPEN；M8.7 PLANNED。** 基线 `9841bfea`，分支 `codex/m8.6-design-implementation`，见[源 staging](../../design/architecture/M8.6-SOURCE-CONTENT-IMPLEMENTATION.md)及[派生/兼容/闭包](../../design/architecture/M8.6-DERIVED-PLAN-AND-CLOSURE-IMPLEMENTATION.md)。[九条技能已完成隔离实现](../../design/architecture/M8.6-REFERENCE-SKILL-IMPLEMENTATION.md)，v2 为 14 采用、8 禁用。完整隔离候选已合并 15 条绑定，122 图均通过每图源图像预算。DR-01 仍待召唤效果原版映射，[DR-03 隔离选技、控制和返图快照已验证](../../design/architecture/M8.6-STATE-TIMING-AND-CACHE.md#dr03-implementation)，[DR-04 已验证控制移动和三类入伤仲裁](../../design/architecture/M8.6-STATE-TIMING-AND-CACHE.md#dr04-implementation)，[DR-05 已验证技能 Canvas 绘制与资源准备](../../design/architecture/M8.6-RENDER-AND-IMPLEMENTATION-CONTRACT.md#dr05-implementation)，DR-06 已在正式 Controls 验证 [126/1 减速](../../design/architecture/M8.6-STATE-TIMING-AND-CACHE.md#dr06-slow)、[123/1 眩晕](../../design/architecture/M8.6-STATE-TIMING-AND-CACHE.md#dr06-stun)和 [120/1 封印、起手特效与移动](../../design/architecture/M8.6-STATE-TIMING-AND-CACHE.md#dr06-seal)。[126/2 水中减速与 123/8 眩晕](../../design/architecture/M8.6-STATE-TIMING-AND-CACHE.md#dr06-water-controls)也已验证，五条控制绑定全部通过正式 Controls，[水图 140/4 物理免疫和 127/3 驱散](../../design/architecture/M8.6-STATE-TIMING-AND-CACHE.md#dr06-water-support)已通过正式 Controls，[其余八条主动绑定](../../design/architecture/M8.6-STATE-TIMING-AND-CACHE.md#dr06-remaining-bindings)也已验证，DR-06 主动绑定进度为 15/15，[跨状态组合总验收](../../design/architecture/M8.6-STATE-TIMING-AND-CACHE.md#dr06-combinations)已完成，DR-06 正式主循环与地图事务 CLOSED。2026-12-10 已推进 [DR-07 安装包与本地 staging 回归](../../design/architecture/M8.6-STATE-TIMING-AND-CACHE.md#dr07-installation-regression)。 [v5 全图成本核算](../../design/architecture/M8.6-DR07-PUBLICATION-COSTS.md)已完成，[320 张交接候选](../../design/architecture/M8.6-DR07-PUBLICATION-COSTS.md#handoff-320)已验证双向提交与回滚，7,503 组共享技能缓存均在限额内，DR-07 仍 OPEN。M8.7 只显示、不含 NPC 交互；以下旧通知保留历史时点。

> **2026-12-07 当前：M8.5 DR-01至08 CLOSED。** 最终包同拍普通/接触仲裁与共享保护已补齐真实PWA证据，合并此前分项和追击修复验证完成范围内验收；历史OPEN/失败段落保留当时状态。怪物技能MobSkill排除，未部署。见[最终验收](../../design/architecture/M8.5-DR08-FINAL-ACCEPTANCE.md)。

> **2026-12-07 最新：追击接线已修复，新包安装成功，DR-08 OPEN。** 45项定向回归通过，真实追击/脱战行为补证；正式PWA同拍仲裁保护画面仍未取得。怪物技能排除。见[修复与发布记录](../../design/architecture/M8.5-PURSUIT-FIX-AND-RELEASE.md)。

> **2026-12-07 最新：DR-08 OPEN，DR-06 追击接线待修。** 已排除攻击占用和地图边界；同包正式 owner 未把追击意图传给运动，怪物有目标后停步。零构建；追击/脱战与正式同拍仲裁保护尚未通过，MobSkill排除。见[定位与证据](../../design/architecture/M8.5-DR08-PURSUIT-GATES.md)。

> **2026-12-07 最新：DR-08 OPEN。** 身份/入口/Morph前提修复后，0型入伤、攻击中受击、死亡取消与保留伤亡的完整返图已补证；追击/脱战及正式同拍仲裁保护仍缺证据。零构建，MobSkill排除。见[脚本修复与验收](../../design/architecture/M8.5-DR08-SCRIPT-REPAIR.md)。

> **2026-12-06 DR-08 续验：OPEN。** 本轮补齐 2 型普通 hit/入伤事件关联（60），结合上轮已确认 1/2 型；0 型及 AI/仲裁/取消/脱战/完整返图等仍缺证据。零构建，怪物技能排除。见[续验记录](../../design/architecture/M8.5-DR08-CONTINUATION.md)。

> **2026-12-06 最新：安装阻塞已修复，DR-08 仍 OPEN。** 保留完整 5,076 条 Content，PWA 条目上限有界调整为 8,192，单对象/总字节预算不变；新包真实安装成功、1 型普通入伤及两次 Portal/Retry 已取证，0/2 型归因与完整返图等仍待验收。怪物技能持续排除。见 [安装修复与本轮验收](../../design/architecture/M8.5-PWA-INSTALLATION-LIMIT-FIX.md)。

# M8 分阶段功能实施计划（M8.1–M8.7）

保留原文件名 `M8-FIVE-PHASE-PLAN.md` 以兼容已有链接；2026-12-07 从原五阶段扩展至七阶段，原阶段的范围与历史验收结论不追改。

> **2026-12-06当前：M8.5 DR-01至07 CLOSED，DR-08 OPEN。** [DR-07正式发布/成本](../../design/architecture/M8.5-PUBLICATION-AND-BUDGET-IMPLEMENTATION.md)已切换地图v4/普通v1/玩家v2，最终包5,076条Content、1,768张Mob图，122图/7,503双图预算及拒绝核对、41项检查通过。正式本地staging与归档已生成，DR-08复用同一包；尚未安装/部署。**怪物技能MobSkill持续排除。**

> 状态（2026-12-06）：M8.1、M8.2已完成；**M8.3已实现人物接触受击与数字，并按用户决定标记完成、结束验收，DR-10关闭**，见[最终收尾记录](../../design/architecture/M8.3-RELEASE-VALIDATION.md#20-m83已完成并结束用户决定)。未取得的技能遮挡证据和UA-01反馈保留为不阻塞本阶段的遗留，不改写为通过。**M8.4旧规则已完成验收；2026-12-06手动验证后采用[CR-01技能次数修订](../../design/architecture/M8.4-CAST-HIT-COUNT-REVISION.md)，当前DR-01至05受影响部分已实现并定向验证，DR-06已完成新包复核，DR-07代表路径已完成。** 原M8实现分支已放弃，本计划仍是分阶段实施的基线。

## 目标

将人物技能展示、怪物行为与战斗、怪物技能和 NPC 地图渲染拆分为七个依次交付、独立验收的功能阶段。前一阶段完成验收后，再进入下一阶段的正式实施。M8.6/M8.7 沿用 M8.5 的范围、三源研究、采用合同、分项实现、发布和有限验收流程。

## 还原资料与访问规则

七个阶段统一遵循[实现对齐参考](../../design/references/IMPLEMENTATION-ALIGNMENT-REFERENCE.md)：CMS079 `research/source-of-truth` 是目标版本结论权威；固定 GMS v62 重编译研究工程用于定位候选原客户端调用链；固定 OpenMS 用于比较公开实现和工程结构。跨版本资料一致也不能自动替代 CMS079 证据。

当前工作站的只读入口为 `.work/references/openms`、`.work/references/maplestory-v62-decomp`、`.work/task-001/extracted/冒险岛online` 和 `.work/m8-wz/冒险岛online`。这些路径均不进入运行时、不提交 Git；原始 EXE/DLL/WZ 不执行、不修改。历史 Linux `/shared/CMS079` 和不可用的 `E:\...` 路径不作为当前访问入口。

已删除的 `feat/m8.2-complete-runtime` 及其代码、测试、文档和派生输出不作为任何阶段的参考。所有功能从当前计划、当前组件合同和上述三类固定来源重新取证与实现。

## 阶段划分

### M8.1 人物技能释放展示

本阶段实现三个指定技能：

以下表格及展示描述保留初版规划。当前正式技能为C超级变身`5121003`、X金手指`5121004`、V索命`5121005`；V已由潜龙替换为索命，采用规则见[M8.1后续对齐记录](../../design/architecture/M8.1-SNATCH-DEMOLITION-ALIGNMENT.md)。M8.4以当前技能为准。

| 技能 | Skill ID | 按键 | 展示内容 |
| --- | --- | --- | --- |
| 超级变身 | `5121003` | C | 进入/解除变身，普通人物与 Morph 身体切换 |
| 金手指 | `5121004` | X | 人物技能动作及金手指特效 |
| 潜龙出渊 | `5121001` | V | 人物技能动作及潜龙出渊特效 |

本计划把以下 Controls v1 映射定义为新的 `PRODUCT-DECISION`，实现时接入当前 Controls 逻辑事件，不读取或迁移废弃 M8 分支的输入代码：

| 逻辑按键 | 键盘 | Xbox 手柄 | PlayStation 手柄 |
| --- | --- | --- | --- |
| `west` | C | X | □ |
| `east` | X | B | ○ |
| `north` | V | Y | △ |

输入处理要求：

- 只响应首次按下事件（`action="down"` 且 `repeat=false`）；松开和长按重复不再次触发。
- 键盘与手柄通过同一逻辑按键入口处理。
- 按键只提交技能/形态请求；由 Subsystem 检查当前状态并决定是否接受。
- 不在 `ms-avatar`、`ms-morph` 或 `ms-effect` 中直接监听 DOM 键盘事件。
- C 在普通形态与超级变身形态之间切换；X、V 分别请求金手指和潜龙出渊展示。

展示范围：

- 超级变身：普通人物与 Morph 身体切换，以及必要的转换表现。
- 金手指、潜龙出渊：人物动作、特效、朝向、锚点、层级和动画时序。
- 处理技能资源加载、取消、失败及视觉实例生命周期。

本阶段只实现技能释放展示和形态视觉切换，不实现攻击判定、目标选择、伤害、命中反馈或怪物受击。

废弃分支中的动作时长、命中延迟、伤害行数等 Combat Runtime 参数不作为本阶段需求，也不得作为取值参考。动画帧、origin、delay、Morph 关联和显式缺失必须从当前 CMS079 原始只读输入重新提取并形成新的 Evidence。

M8.1 的第一步是完成并验证 WZ → Adventure FSDB 源转换闭包，再进入 Adapter 和运行时。所需表、精确节点/帧计数、运行时白名单与失败门见 [M8.1 技能 WZ → FSDB 数据范围](../../design/content/M8.1-SKILL-FSDB-DATA-SCOPE.md)。源表会保留战斗字段和未使用视觉分支，但第一阶段投影不得消费它们。

### M8.2 怪物地图巡逻（已完成）

实现怪物在地图中的基础活动：

- 根据地图内容生成怪物；
- 怪物待机、巡逻、移动和转向；
- 结合地图地形进行移动；
- 地图切换时正确管理怪物实例。
- 切图后在子系统进程内缓存旧地图相关业务数据，缓存地图数量和保留时间可配置；返图命中恢复，过期/淘汰后重新初始化，独立于渲染图片缓存，见 [地图状态缓存设计](../../design/architecture/M8.2-MAP-STATE-CACHE.md)。
- 怪物首次呈现前预加载并解码全部准入动作资源，复用现有全局资源服务；动作切换和同模板多实例共享图片。切图对齐当前“目标树发布后隐藏准备、资源与首帧完成后显示”的机制，业务提交不等待渲染 ready；发布前预加载与失败保留旧画面属于额外协调能力。分别验收冷加载等待与持续帧率。

本阶段不实现仇恨、追击和主动攻击。

Render 侧细化见 [M8.2 怪物巡逻组件与 ABI](../../design/architecture/M8.2-MOB-RENDER-ABI.md)：`ms-mob`、场景准备与全局资源服务、世界宿主、多实体排序、静态批次切分和资源生命周期均已接入正式 PWA。活动地图巡逻与独立业务缓存已经实现。`ms-mob-resources` 仅为可选扩展；各运动与深度规则保留产品决策和原版证据的明确区分。

剩余五项问题按“能力与数据合同确认 → 业务计划/快照与兼容性 → 视觉身份绑定 → 完整深度排序与批次 → 怪物组件资源准备 → Portal 业务缓存事务 → 联合验收”推进，具体交付边界见 [设计问题记录 §6](../../design/architecture/M8.2-DESIGN-REVIEW-ISSUES.md#6-实现顺序与每步交付边界)。首版明确包含普通地面、静止、空气飞行和水中巡游；飞行/水中不得降为后续可选项。可以分步开发，但只完成地面切片不能作为 M8.2 完成。方案已补充不表示问题已关闭，数值预算与实现证据仍为发布门。

### M8.3 人物与怪物碰撞、人物受击（已完成）

2026-12-05按用户决定结束本阶段，不再追加验收或夹具工作。以下为本阶段范围和历史要求；完成标记不代表所有计划测试通过，遗留边界见最终收尾记录。

实现人物与怪物接触后的交互：

- 人物与怪物碰撞检测；
- 接触受击触发；
- 人物受击动作与反馈；
- 击退及受击保护，避免连续重复触发。

本阶段不实现人物技能攻击怪物。

2026-12-04 用户最新范围：不加HP，暂不做伤害公式；接触通过后随机显示MISS或1–200，保留受击反馈/击退与保护期。当前默认201种结果等概率；不增加角色基础战斗数值、HP扣减、死亡或复活。

第一步的范围与基线记录见 [M8.3 基线与人物接触受击需求范围](../../design/architecture/M8.3-REQUIREMENTS-AND-BASELINE.md)。M8.3 已快进同步 M8.2 收尾提交 `ba482bf4`（`M83-BL-01` CLOSED）。需求覆盖普通人物与 Morph、各类怪物、接触准入、受击保护、击退与技能优先级、地图切换和隐藏加载期间的受击规则。

第二步见 [M8.3 人物接触受击三源研究](../../design/references/M8.3-PLAYER-CONTACT-RESEARCH.md)：明确包含用户指定的 GMS062 公开重编译项目 `colemancda/MapleStory-v62-Decomp@e7e4ca7`，与 CMS079 台账、固定 OpenMS 分别标注来源。已定位受击/计时/击退参考链及内容缺口；后续做原始内容复核、产品决策与详细设计，不把研究完成当作 G47 原版等价闭合。

第三步的[内容复核与参考依据采用记录](../../design/architecture/M8.3-CONTENT-AND-PRODUCT-DECISIONS.md)已更新：239 个 Morph 帧的元数据/像素、68 个怪物模板及 759 个巡逻帧的已检查lt/rb字段与原始 WZ 一致，6 份 hit 表情图集可用。追加 GMS062 空矩形装载链，金手指三个缺框帧采用空身体框，撤回站立框兜底；普通保护采用参考1500ms，区别于 X/V 再施放期限。其余当前范围的行为与工程时序已在[状态与时序](../../design/architecture/M8.3-HIT-STATE-AND-TIMING.md)补齐：C/X/V不取消序列、20ms保护轨迹、绳梯/水中冲量与场景代次过滤。新增3模板56帧rect列表导入修正和5000ms alert动作发布任务；无HP/死亡范围不变，尚未实施。

[随机伤害、数字表现与 Render ABI](../../design/architecture/M8.3-DAMAGE-NUMBERS-AND-RENDER-ABI.md)明确随机/去重合同、GMS062数字参考、CMS079的21张紫色字形发布闭包和最多3字形/128×64的Render节点。实际技能manifest合并后133张，现有预算可容纳；历史防御表审计保留，公式与角色数值不再是前置条件。

[Render结构与类型ABI检查](../../design/architecture/M8.3-RENDER-ABI-REVIEW.md)：保留人物身体树和平台协议；三项游戏侧扩展为身体调色、场景状态合同、独立ms-damage-number，另修正已有表情/透明度链。只读探针已复现旧链缺口，新增合同尚未实施。

第一步历史记录：按M8.2方式完成“实施前复核”，见[实施问题清单](../../design/architecture/M8.3-DESIGN-REVIEW-ISSUES.md)：当时10项问题均OPEN，已明确代码入口、依赖和关闭条件。复核确认源帧映射/接触字段、一次积分、数字视觉锚点与前景排序、场景绑定和发布闭包仍需实施；特别是组件context不暴露domainId/targetKey，资源客户端重建后的业务重绑定须先验证。当时安排DR-01内容导入→DR-02派生计划，再做纯业务、组件与准备、主循环/Portal接线、一次新包联合验收。该步仅更新文档，不代表运行功能或PWA验收完成。

第二步已完成，见[内容与派生计划实施记录](../../design/architecture/M8.3-CONTENT-AND-PLAN-IMPLEMENTATION.md)：DR-01/02 CLOSED，修复6文件109源帧rect（巡逻56帧）、导入21字形及hit/alert计划，MapSimulationPlan v2纳入接触与源帧映射。122图/2,133实例成对计划、定向与源闭包测试、新包PWA的C/X/V及缓存返图通过。

第三步DR-03/04已CLOSED：[纯接触与状态](../../design/architecture/M8.3-CONTACT-STATE-IMPLEMENTATION.md)完成几何、随机结果/独立jitter、原子提交、20ms保护/alert/闪色/数字寿命；[冲量与技能边界](../../design/architecture/M8.3-CONTACT-IMPULSE-IMPLEMENTATION.md)完成不重复积分的水陆冲量、支撑/绳梯/座位清理及真实C/X/V保留，后者15项新增与76项回归共91项通过。DR-03/04本步未重复构建/运行PWA。

第四步中的[DR-05人物反馈](../../design/architecture/M8.3-CONTACT-FEEDBACK-IMPLEMENTATION.md)也已完成：122图合并default/hit/alert，expression重组、纯反馈属性投影、宿主sRGB body-tint和opacity校验贯通；34项纯检查、6项浏览器和1条新包PWA回归全部通过。后续[DR-06数字实施](../../design/architecture/M8.3-DAMAGE-NUMBER-IMPLEMENTATION.md)也已完成：完整身体锚点、独立数字Paint Unit、前景分区和133张预加载贯通，68项检查及新包PWA通过；[DR-07可信准备](../../design/architecture/M8.3-SCENE-PREPARATION-IMPLEMENTATION.md)现也已完成：owner-only请求/确认、旧状态/资源回调隔离与重建路径共29项检查及新包PWA通过。[DR-08正式接触](../../design/architecture/M8.3-CONTACT-RUNTIME-IMPLEMENTATION.md)现也已完成：玩家会话、一次结果/冲量、数字/反馈与地图事务正式接通，76项检查及新包PWA通过。[DR-09资源预算](../../design/architecture/M8.3-RESOURCE-BUDGET-IMPLEMENTATION.md)也已完成：122图/7,503种双图并集、独立Canvas核算、超限拒绝及Retry，51项检查通过。仅DR-10 OPEN，下一步完整联合验收；保留高绘制倍率触发单面上限的边界。

### M8.4 人物释放技能、怪物受击（CR-01实现及代表路径验收完成）

基线为M8.3的`1a2e119969e337e76f9df4c40e9438c7f3332c66`，工作分支`codex/m8.4-design-implementation`，含水中绳梯/pt3自动传送及背景平铺/Canvas修复。第一步见[M8.4基线与完整需求范围](../../design/architecture/M8.4-REQUIREMENTS-AND-BASELINE.md)：十项行为需求、状态覆盖、七项研究/工程问题及后续实施顺序已整理；第一步为文档范围整理；当前采用合同与内容交付状态见下文。

实现人物主动攻击怪物的基础闭环：

- 技能攻击范围与目标判定；
- 技能命中时机；
- 怪物受击动作和伤害反馈；
- 怪物死亡及实例退役。

本阶段不实现复杂怪物 AI。

当前攻击技能限定X金手指与V索命，C仍用于变身。按2026-12-06修订：每节点随机MISS或1–200，>100击退；同一技能对同一目标至少一段非MISS才计一次，累计第三次技能在最后业务节点处理完后死亡（X1800ms、V实际280ms），不是三段伤害，也不等待身体/尾效结束。全MISS不计且不清零；伤害总和、真实命中率/公式和HP仍不在范围。取消、Portal成功提交、Retry、剩余击退及快照v3按CR-01；旧快照v1/v2显式失效。运行代码已按CR-01实施，DR-06/07复核和代表路径完成；本地PWA已切换新包，人工验证待反馈。

以下保留CR-01前的研究与交付证据，CLOSED只适用于原逐段计数规则；新关闭条件见CR-01 §5。第二步[三源行为研究与内容核对](../../design/references/M8.4-PLAYER-ATTACK-RESEARCH.md)已形成：当前122图/2,133放置/68模板，1,211怪物帧、43技能帧和22Morph帧源属性/像素一致；五个动物园模板缺框、3210450死亡帧缺delay、20模板info嵌套差异及NoRed原始输入限制单列。GMS062目标事件队列和运动分支已继续追踪；金手指八段精确时间、索命专属轨迹仍未闭合。第三步[采用规则](../../design/architecture/M8.4-CONTENT-AND-PRODUCT-DECISIONS.md)、[状态/时序/缓存](../../design/architecture/M8.4-STATE-TIMING-AND-CACHE.md)及[Render/实施合同](../../design/architecture/M8.4-RENDER-AND-IMPLEMENTATION-CONTRACT.md)已落定：X使用540–1800ms的八个产品节点，V270ms节点/六目标单段，专属牵引与眩晕关闭；3210450缺delay派生采用120ms；快照v2保留伤亡、Render复用既有组件。第四步[DR-01内容与计划](../../design/architecture/M8.4-CONTENT-AND-PLAN-IMPLEMENTATION.md)已CLOSED：固定Effect来源恢复、NoRed21张核验导入、地图计划v3与独立攻击内容计划/最终字节校验已交付。原版缺口不写成已还原；[DR-02纯攻击结算](../../design/architecture/M8.4-ATTACK-SETTLEMENT-IMPLEMENTATION.md)现已CLOSED，命中节点/冻结选敌/独立随机/三次计数与原子提交通过58项定向验证。[DR-03怪物反应与快照v2](../../design/architecture/M8.4-MOB-REACTION-AND-SNAPSHOT-IMPLEMENTATION.md)现已CLOSED，hit/die、普通与终末击退、退役/返图状态通过119项定向验证。[DR-04 Render与反馈](../../design/architecture/M8.4-RENDER-AND-FEEDBACK-IMPLEMENTATION.md)已CLOSED，源alpha、目标效果、NoRed数字和退役释放通过82项定向验证。[DR-05正式时序与地图事务](../../design/architecture/M8.4-TIMING-AND-MAP-TRANSACTIONS-IMPLEMENTATION.md)已CLOSED：唯一20ms循环、共享事件序列、攻击反馈原子提交、Morph同拍取消与Portal最终快照/成功后清理已接通。[DR-06发布资源与成本](../../design/architecture/M8.4-RESOURCE-BUDGET-IMPLEMENTATION.md)已CLOSED：当前正式载荷逐字节重装配一致，122图/7,503双图与独立Canvas核算通过47项定向验证，倍率2/4既有拒绝边界保留。[DR-07正式PWA代表路径](../../design/architecture/M8.4-RELEASE-VALIDATION.md)第三次验收已定位Portal超时为接触击退离区，确认触发区后四次跳转成功，返图伤亡、Retry和V通过，复用X证据，DR-07 CLOSED。复用既有证据、控制整个收尾预算，不重复M8.3多轮夹具与验收扩张，也不重开其已结束阶段。

M8.4原规则最终状态、变更/证据和剩余边界见[最终收尾核对](../../design/architecture/M8.4-RELEASE-VALIDATION.md)§7；原阶段验收已结束。CR-01当前也已完成实现、代表路径与[最终收尾](../../design/architecture/M8.4-CR01-FINAL-CLOSEOUT.md)，新包已在本地PWA提供手动验证、待用户反馈；后续已随 `1cab69ab` 提交推送，历史报告保留提交前时点。

### M8.5 怪物受击后的逻辑（DR-01至08 CLOSED）

分支 `codex/m8.5-design-implementation`，基线为 M8.4/CR-01 提交 `1cab69ab7adba481d1dad9af18ec93e25eb65468`。详见[M8.5基线与完整需求范围](../../design/architecture/M8.5-REQUIREMENTS-AND-BASELINE.md)：十项行为需求与七项DQ，覆盖地面、静止、空气及水中；前三步需求、研究和详细合同已完成，当前分项实施进度见下文。

第二步[三源行为研究与普通攻击内容核对](../../design/references/M8.5-MOB-COMBAT-RESEARCH.md)已完成：固定CMS079 Mob.wz重新读取，68模板中34个有35组attackN候选，0/1/2型分别12/17/6组；461个身体帧元数据/像素一致，另160条hit/effect/ball画布引用未发布，8个身体帧及32条附属引用缺delay。已实际读取GMS062候选/PROGRESS与固定OpenMS，Cosmic仇恨、2400ms冷却和仅执行0型等差异及原版未决项分开记录。上述为第二步交接输入，当前设计处理见下文第三步，原版缺口不因产品采用而关闭。

第三步已完成：[采用规则](../../design/architecture/M8.5-CONTENT-AND-PRODUCT-DECISIONS.md)明确三家族均支持的设计目标、40条缺delay逐路径派生100ms（源值不改）、正节点仇恨/受限追击/当前位置恢复巡逻与身体后1000ms恢复间隔；[状态/时序/缓存](../../design/architecture/M8.5-STATE-TIMING-AND-CACHE.md)固定独立反应/普通攻击、统一入伤和75拍保护、死亡先取消、快照v4与Portal事务；[Render/实施合同](../../design/architecture/M8.5-RENDER-AND-IMPLEMENTATION-CONTRACT.md)明确源表/闭包、游戏侧最小组件扩展、资源成本与M85-DR-01至08。七项DQ设计处理完成，原版缺口保留。

第四步[DR-01普通源内容](../../design/architecture/M8.5-ORDINARY-CONTENT-IMPLEMENTATION.md)已CLOSED：ordinary-only模式新增35定义、160附属引用和144 PNG，共216新文件；461既有身体及附属源字段/RGBA核对、两次独立staging字节一致、7项Python及1项FSDB实读通过。原有6,094个源文件保持原字节，40条缺delay未填入采用值，MobSkill不读取/导出，未改游戏运行代码或构建PWA。见[机器证据](../../design/references/M8.5-DR01-VALIDATION.json)。以上保留DR-01交付时点。

[DR-02派生计划/兼容/准备内容](../../design/architecture/M8.5-DERIVED-PLAN-AND-PREPARATION-IMPLEMENTATION.md)现已CLOSED：35定义、40条源缺delay的派生100ms覆盖、地图v4/普通v1/玩家v2及完整获准资源闭包完成，122图从最终序列化Content候选字节重建一致，11项新增及67项既有定向回归通过。候选身体源组和PNG排除skill1/skill2及其他未获准动作；源FSDB6,310文件与既有50份JSON报告保持原字节。v4快照兼容元数据/旧版拒绝门完成，完整状态仍属DR-03，真实资源准备/Render属DR-05；正式入口保持旧版，未接入主循环或构建正式PWA。见[机器证据](../../design/references/M8.5-DR02-VALIDATION.json)。以上保留DR-02交付时点。

[DR-03 AI/独立反应/快照纯状态](../../design/architecture/M8.5-AI-REACTION-AND-SNAPSHOT-IMPLEMENTATION.md)现已CLOSED：正节点仇恨刷新、地面/水中地面/空气与水中free/静止目标行为、受限追击和脱战、hit/recoil与普通身体独立计时、死亡取消，以及完整种群快照v4和目标记忆重绑均已实现。21项状态专项、11项内容与63项既有回归共95项通过，122图/2,133实例往返一致。源FSDB6,310文件、51份既有JSON、DR-02候选与正式集成入口原字节保留，MobSkill排除。见[机器证据](../../design/references/M8.5-DR03-VALIDATION.json)。以上保留DR-03交付时点。

[DR-04普通几何/统一入伤](../../design/architecture/M8.5-ORDINARY-GEOMETRY-AND-INCOMING-IMPLEMENTATION.md)现已CLOSED：35条普通定义按采用拍实际释放，严格矩形/圆域、相对点弹道与末段到期、普通优先的256候选同拍仲裁及75拍保护完成；新owner将源标记、随机/反馈及冲量结果放入私人候选，拒绝迟到/重复/失败预检的提交。32项新增和124项既有检查共156项通过，旧接触分布/数字/保护与C/X/V保持。源FSDB6,310文件、52份旧JSON、DR-02候选与正式集成入口保留，MobSkill排除。见[机器证据](../../design/references/M8.5-DR04-VALIDATION.json)。以上保留DR-04交付时点。

[DR-05 Render/资源准备](../../design/architecture/M8.5-RENDER-AND-PREPARATION-IMPLEMENTATION.md)现已CLOSED：ms-mob完整资源声明、effect-only Mob窄路径与opacity、普通有界反馈/稳定投影、显式源/玩家owner排序及reaction-active兼容完成，三个classic产物同步。155项合并检查通过，含14项新增纯检查及3项真实PNG浏览器；122图/68模板通过完整组件限额，代表地图43图无effect时准备、热绘制无新增读/解码。6,310个FSDB文件、53份历史JSON、DR-02候选及五个正式入口原字节保留，map-session只扩展owner排序。见[机器证据](../../design/references/M8.5-DR05-VALIDATION.json)。以上保留DR-05交付时点。

[DR-06正式主循环/地图事务](../../design/architecture/M8.5-FORMAL-LOOP-AND-MAP-TRANSACTIONS-IMPLEMENTATION.md)现已CLOSED：正式Subsystem按v4内容激活唯一20ms候选、玩家攻击先结算、普通/一次incoming和既有反馈；Frame token/revision、同图/跨图成功清理、返图记忆/伤亡/冷却及关闭迟到拒绝完成。6项新增owner/事务、7项正式Controls/握手/调度和207项既有检查共220项通过，覆盖八拍等价、V第三次致死先于普通释放、内容/Render拒绝后来源保留和可重试。见[机器证据](../../design/references/M8.5-DR06-VALIDATION.json)。6,310个FSDB文件、54份历史JSON、DR-02候选及DR-05组件原字节保留。DR-07/08 OPEN；默认发布内容和正式安装包尚未切换，怪物技能排除。

实现怪物进入战斗后的行为：

- 仇恨建立、目标选择与清除；
- 怪物追击；
- 普通主动攻击的条件、冷却与结算；
- 失去目标后的行为及返回巡逻。

2026-12-06 用户范围约束：**怪物技能（MobSkill）不在 M8.5 范围内。** 本阶段主动攻击仅指普通攻击，不包含怪物技能施放、技能效果或技能状态系统；后续研究、内容导入、设计、实施与验收均遵守此边界。

继续保留玩家无HP、既有随机入伤/保护，以及CR-01按三次合格技能收束死亡的规则。后续按三源研究与内容核对 → 采用规则/状态时序/缓存及Render合同 → 分项实施 → 有限代表路径验收推进；普通攻击与接触伤害仲裁、受击中断、脱战和返图目标有效性必须先设计，MobSkill不作为前置依赖。复用前阶段有效证据，准备、执行与记录共享总收尾预算，不重开已结束阶段。

### M8.6 怪物技能（本地 CLOSED，未发布）

2026-12-10 收尾提交为 `4cb3a261`，八项 DR 本地关闭，最终包完成 122 图正式准入、7,503 组合预算及同包 PWA 验收。最终采用为 14/22 定义、15/24 主动绑定；召唤出场按四帧各 100ms 的项目规则，原版溯源缺口保留。正式 FSDB 与线上未更新，常规 v4 staging 底包和已组装 v5 最终候选的区别见[M8.6 最终验收](../../design/architecture/M8.6-FINAL-ACCEPTANCE.md)及[M8.7 继承基线](../../design/architecture/M8.7-REQUIREMENTS-AND-BASELINE.md#11-本地验收内容与常规发布内容须分开继承)。以下前三步和隔离子工作段落保留 12 月 7 日的历史状态，不作为当前 OPEN 结论。

实际开发基线为 M8.5 提交 `9841bfea1598db0d93dbadaf43e3fff6c1981246`，包含验收源码 `ba7980f1`、接续规划及变身梯子动作/接触帧修复；LoomRealm 为 `2967d434`。已创建 `codex/m8.6-design-implementation`，完成[第一步需求](../../design/architecture/M8.6-REQUIREMENTS-AND-BASELINE.md)、[第二步研究](../../design/references/M8.6-MOB-SKILL-RESEARCH.md)及[第三步采用合同](../../design/architecture/M8.6-CONTENT-AND-PRODUCT-DECISIONS.md)。九项 DQ 设计处理已记录，含未解锁能力；旧验收包未包含梯子修复，不提升为当前 HEAD 的发布验证。

目标为获准 MobSkill 的选择、施放、实际效果/状态、到期/取消及资源生命周期。[第二步机器审计](../../design/references/M8.6-CONTENT-AUDIT.json)重核当前 122 图/68 模板：16 模板含 24 主动引用、16 ID/21 等级，加普通副作用 125/1 共 22 定义，17 组身体/172 帧匹配，202 定义画布已解码。第三步[采用清单](../../design/references/M8.6-ADOPTION-REGISTRY.json)明确 5 条封印/眩晕/减速采用、8 条攻防/经验/DOT 禁用、9 条特殊/区域/HP 门/召唤阻塞；不把素材数量或采用数量当已实现数量。普通与技能独立分类，历史 M8.5 排除边界保持。

[DR-01 源导入](../../design/architecture/M8.6-SOURCE-CONTENT-IMPLEMENTATION.md)已核对 22 定义/202 PNG、172 身体帧及 16 个 info.skill staging 修复；[DR-02 隔离派生](../../design/architecture/M8.6-DERIVED-PLAN-AND-CLOSURE-IMPLEMENTATION.md)重建 122 图/68 模板的 v5、技能 v1/玩家 v3，普通 v1 原字节保留，34 获准 MobSkill 图进入准备声明。完整 22/24 去向和九条阻塞、DR-01 外部映射均在候选保留；两项 DR 仍 OPEN，DR-03 至 08 未开始。未 promotion、接循环或发布。

保留无 HP/MP、随机入伤与 CR-01；仅五条控制明文采用不检查/扣减 MP 的成本策略，带 HP 门与未明特殊能力不执行、不偷换原条件。[状态/时序/缓存](../../design/architecture/M8.6-STATE-TIMING-AND-CACHE.md)和[Render/实施合同](../../design/architecture/M8.6-RENDER-AND-IMPLEMENTATION-CONTRACT.md)明确输入实际作用、唯一 20ms 候选、切图/Retry、资源与版本；九条 BLOCK 未解除时正式包发布/阶段关闭均失败，可推进不依赖它们的实施子工作。

### M8.7 NPC 地图渲染（DR-01 至 05 CLOSED，仅渲染、无 NPC 交互）

实际基线为 M8.6 收尾提交 `4cb3a261fb4a05f92edbf7eda8f10c44c7047db0`，分支 `codex/m8.7-design-implementation`、LoomRealm `2967d434`。[需求](../../design/architecture/M8.7-REQUIREMENTS-AND-BASELINE.md)与[研究](../../design/references/M8.7-NPC-RESEARCH.md)覆盖 122 图、176 放置、133 模板、3,071 源引用；第三步[采用清单](../../design/references/M8.7-ADOPTION-REGISTRY.json)明确 175 放置采用自身 stand、1 源隐藏放置硬隐藏，132 模板显示；971 条实际采用引用包括 815 身体、20 标记、135 MapleTV 媒体及 1 静态横幅。其余源分支保留不执行，90 条身体缺 delay 逐路径采用 180ms，源值不改。

NPC 状态由显式显示输入提供，不计算真实任务资格。available/in-progress/ready 对应 QuestIcon 0/1/2，优先级 ready > available > in-progress；none 不画。正式配置 `m87-marker-demo-v1` 位于 222000000/life/12 的 NPC 2071000（东），名称附 ` · 状态演示`，24 秒四段演示并按地图缓存恢复，不伪造任务/等级/背包。

**不包括对话、商店、任务接取/提交、奖励、NPC 脚本、传送交互、交互热区及自主移动 AI。** NPC 不进入怪物攻击、接触伤害或玩家技能目标。三份合同明确坐标/镜像、float/default/MapleTV、名称/字体、唯一 20ms、快照/输入幂等、depth v2/Field capability/ms-npc、资源与同包验收。九项 DQ 为 DESIGN-RECORDED；M87-DR-01 至 05 已 CLOSED，DR-06 至 08 OPEN。源 staging、派生和纯显示证据保留；[DR-04/05 实施](../../design/architecture/M8.7-NPC-RENDER-AND-PREPARATION-IMPLEMENTATION.md)补齐局部绘制、真实像素/遮挡、Field/注册、共享图片/字体/任务、失败/迟到/Retry 及有界门，见[DR-04](../../design/references/M8.7-DR04-NPC-RENDER-VERIFICATION.json)/[DR-05](../../design/references/M8.7-DR05-NPC-PREPARATION-VERIFICATION.json)机器证据。完整继承 M8.6 v5，预算从最终候选累加；下一项为 DR-06 正式地图事务。

## 统一实施要求

- 游戏业务状态由 Subsystem 管理，Renderer 负责视觉呈现。
- 技能动画和特效不决定业务命中结果。
- 每个阶段独立测试和验收，并保留前序阶段回归。
- 正确处理地图切换、实体销毁和异步资源生命周期。
- 不提前实现后续阶段功能，不因阶段规划而过度抽象。

## 实施顺序

M8.1 人物技能释放展示 → M8.2 怪物地图巡逻 → M8.3 人物与怪物碰撞、人物受击 → M8.4 人物技能攻击怪物 → M8.5 怪物仇恨与普通战斗 → M8.6 怪物技能 → M8.7 NPC 地图渲染（含头顶状态，无 NPC 交互）。

M8.6 本地阶段已关闭，线上发布与正式内容晋升独立处理；M8.7 DR-01 至 05 已关闭。继承的技能内容实际为 v2，历史概述勘误已记录；本轮 9 项 NPC 合同、10 项注册/Field、7 项浏览器检查通过，另有前序 20 项和打包注册 3 项通过。下一项为 DR-06 正式主循环/旅行/共享缓存，DR-06 至 08 OPEN；组件准备成功不替代正式接线和最终成本/PWA 证据。正式内容、前阶段包及 LoomRealm 未改，原版未证行为与项目采用继续分开。

### M8.2 实施阶段历史（2026-12-03）

已完成 [122 图内容核对](../../design/architecture/M8.2-CONTENT-PREFLIGHT.md)：2,133 条怪物候选放置、三类运动及 air/water 资源清单；修正业务 worldBounds 与镜头 effectiveBounds 混用的问题。运动/缓存参数已有开发值，并用于隔离业务模块。DR-03 的纯内容计划、三类快照和有限缓存模块已完成，新增专项 21 项与既有移动/切图/内容闭包回归 11 项通过，详见 [实施记录](../../design/architecture/M8.2-MAP-STATE-CACHE.md#7-dr-03-纯模块实施记录2026-12-03)。DR-04 视觉身份、纯投影及宿主/身体校验也已完成，新增专项 14 项通过，见 [ABI 实施记录](../../design/architecture/M8.2-MOB-RENDER-ABI.md#10-dr-04-视觉身份与纯投影实施记录2026-12-03)。DR-05 深度合同、静态拆批、稀疏 rank 和稳定节点顺序已完成，专项 15 项通过，见 [ABI §11](../../design/architecture/M8.2-MOB-RENDER-ABI.md#11-dr-05-深度与静态拆批实施记录2026-12-03)。DR-01 怪物组件/资源准备、场景所有者挂起和显式重试已实现，六张真实地图的全部怪物通过浏览器绘制；18 张地图的既有 Back 平铺参数问题已修复，122 图均通过全树校验，见 [ABI §12](../../design/architecture/M8.2-MOB-RENDER-ABI.md#12-dr-01-怪物绘制与场景准备实施记录2026-12-03)。DR-02 已接入活动地图 20 ms 巡逻、正式成对计划/PNG 闭包和 Portal 有限缓存，运行回归 25 项、深度回归 15 项及新包 PWA 技能回归通过；见 [缓存 §8](../../design/architecture/M8.2-MAP-STATE-CACHE.md#8-dr-02-正式运行接线2026-12-03)。已新增完整 PWA 核心联合回归，覆盖四种缓存组合、TTL、同图传送、C/X/V、air/water、失败重试与 29 次跨图，见 [问题记录 §14](../../design/architecture/M8.2-DESIGN-REVIEW-ISSUES.md#14-pwa-联合回归与剩余关闭条件2026-12-03)。下一步聚焦长期身份元数据/worker 堆、冷加载与持续卡顿、代表性视觉和发布视口回归；五项问题尚未全部关闭。


[M8.5 DR-07正式发布、资源和成本](../../design/architecture/M8.5-PUBLICATION-AND-BUDGET-IMPLEMENTATION.md)：最终字节重装配、完整普通闭包、122图/7,503双图的共享图片/Canvas/rank/data/缓存及超限拒绝完成，41项检查通过；见[机器证据](../../design/references/M8.5-DR07-VALIDATION.json)。下一项DR-08，同一最终包不重建，怪物技能继续排除。
