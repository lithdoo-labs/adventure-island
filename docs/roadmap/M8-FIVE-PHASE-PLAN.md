# M8 五阶段功能实施计划

> 2026-12-06最新：M8.4 CR-01[最终收尾](../../design/architecture/M8.4-CR01-FINAL-CLOSEOUT.md)完成，DR-01至07受影响部分CLOSED-CR01。同目标X/X/V、返图伤亡及Retry通过，三次完整X采用分层证据；旧失败保留。本地PWA已切换新包，人工验证待反馈；M8.5未启动。

> 状态（2026-12-06）：M8.1、M8.2已完成；**M8.3已实现人物接触受击与数字，并按用户决定标记完成、结束验收，DR-10关闭**，见[最终收尾记录](../../design/architecture/M8.3-RELEASE-VALIDATION.md#20-m83已完成并结束用户决定)。未取得的技能遮挡证据和UA-01反馈保留为不阻塞本阶段的遗留，不改写为通过。**M8.4旧规则已完成验收；2026-12-06手动验证后采用[CR-01技能次数修订](../../design/architecture/M8.4-CAST-HIT-COUNT-REVISION.md)，当前DR-01至05受影响部分已实现并定向验证，DR-06已完成新包复核，DR-07代表路径已完成。** 原M8实现分支已放弃，本计划仍是分阶段实施的基线。

## 目标

将人物技能展示、怪物行为和战斗能力拆分为五个依次交付、独立验收的功能阶段。前一阶段完成验收后，再进入下一阶段。

## 还原资料与访问规则

五个阶段统一遵循[实现对齐参考](../../design/references/IMPLEMENTATION-ALIGNMENT-REFERENCE.md)：CMS079 `research/source-of-truth` 是目标版本结论权威；固定 GMS v62 重编译研究工程用于定位候选原客户端调用链；固定 OpenMS 用于比较公开实现和工程结构。跨版本资料一致也不能自动替代 CMS079 证据。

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

M8.4原规则最终状态、变更/证据和剩余边界见[最终收尾核对](../../design/architecture/M8.4-RELEASE-VALIDATION.md)§7；原阶段验收已结束。CR-01当前也已完成实现、代表路径与[最终收尾](../../design/architecture/M8.4-CR01-FINAL-CLOSEOUT.md)，新包已在本地PWA提供手动验证、待用户反馈；未提交或推送。

### M8.5 怪物受击后的逻辑（尚未启动）

实现怪物进入战斗后的行为：

- 仇恨建立、目标选择与清除；
- 怪物追击；
- 攻击条件、攻击冷却和技能释放；
- 失去目标后的行为及返回巡逻。

## 统一实施要求

- 游戏业务状态由 Subsystem 管理，Renderer 负责视觉呈现。
- 技能动画和特效不决定业务命中结果。
- 每个阶段独立测试和验收，并保留前序阶段回归。
- 正确处理地图切换、实体销毁和异步资源生命周期。
- 不提前实现后续阶段功能，不因阶段规划而过度抽象。

## 实施顺序

M8.1 人物技能释放展示 → M8.2 怪物地图巡逻 → M8.3 人物与怪物碰撞、人物受击 → M8.4 人物技能攻击怪物 → M8.5 怪物仇恨与战斗逻辑。

### M8.2 实施阶段历史（2026-12-03）

已完成 [122 图内容核对](../../design/architecture/M8.2-CONTENT-PREFLIGHT.md)：2,133 条怪物候选放置、三类运动及 air/water 资源清单；修正业务 worldBounds 与镜头 effectiveBounds 混用的问题。运动/缓存参数已有开发值，并用于隔离业务模块。DR-03 的纯内容计划、三类快照和有限缓存模块已完成，新增专项 21 项与既有移动/切图/内容闭包回归 11 项通过，详见 [实施记录](../../design/architecture/M8.2-MAP-STATE-CACHE.md#7-dr-03-纯模块实施记录2026-12-03)。DR-04 视觉身份、纯投影及宿主/身体校验也已完成，新增专项 14 项通过，见 [ABI 实施记录](../../design/architecture/M8.2-MOB-RENDER-ABI.md#10-dr-04-视觉身份与纯投影实施记录2026-12-03)。DR-05 深度合同、静态拆批、稀疏 rank 和稳定节点顺序已完成，专项 15 项通过，见 [ABI §11](../../design/architecture/M8.2-MOB-RENDER-ABI.md#11-dr-05-深度与静态拆批实施记录2026-12-03)。DR-01 怪物组件/资源准备、场景所有者挂起和显式重试已实现，六张真实地图的全部怪物通过浏览器绘制；18 张地图的既有 Back 平铺参数问题已修复，122 图均通过全树校验，见 [ABI §12](../../design/architecture/M8.2-MOB-RENDER-ABI.md#12-dr-01-怪物绘制与场景准备实施记录2026-12-03)。DR-02 已接入活动地图 20 ms 巡逻、正式成对计划/PNG 闭包和 Portal 有限缓存，运行回归 25 项、深度回归 15 项及新包 PWA 技能回归通过；见 [缓存 §8](../../design/architecture/M8.2-MAP-STATE-CACHE.md#8-dr-02-正式运行接线2026-12-03)。已新增完整 PWA 核心联合回归，覆盖四种缓存组合、TTL、同图传送、C/X/V、air/water、失败重试与 29 次跨图，见 [问题记录 §14](../../design/architecture/M8.2-DESIGN-REVIEW-ISSUES.md#14-pwa-联合回归与剩余关闭条件2026-12-03)。下一步聚焦长期身份元数据/worker 堆、冷加载与持续卡顿、代表性视觉和发布视口回归；五项问题尚未全部关闭。
