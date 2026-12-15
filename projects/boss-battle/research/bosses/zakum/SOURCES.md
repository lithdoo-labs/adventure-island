# BB4.0 · 证据链与版本差异

[主报告](BB4.0-RESEARCH.md) · [空间分析](GEOMETRY.md) · [数据表](MEASUREMENTS.md)

## 如何读这些资料

以项目的[对齐约定](../../../../world-travel/design/references/IMPLEMENTATION-ALIGNMENT-REFERENCE.md)和[怪物三源分析](../../../../world-travel/design/references/MOB-RUNTIME-ALIGNMENT-ANALYSIS.md)为准。复核时项目 HEAD 为 `40001a51391deacb5f5cb24880d1bec0013158c0`。共享资源服务、World Travel 等有未提交工作，本文预算是当时工作树的读数。两份主参考的本地检出与固定版本一致。文中没有引入外部源代码、二进制或运行时依赖。

| 证据 | 可以采信 | 不足以推出 |
|---|---|---|
| CMS079 WZ | [六包 SHA-256](archives.json)与[源清单](../../../../../source-assets/cms079/manifest.json)核对。字段、层级、帧、引用、音频和像素摘要 | 客户端如何解释符号、服务器何时施法、状态结算顺序 |
| CMS079 研究台账 | [C-099](../../../../world-travel/research/source-of-truth/claims.csv#L100) 的 Avatar 及同族排序线索、[G42–G49](../../../../world-travel/research/source-of-truth/gaps.csv) 的开放边界 | 将普通 Mob 公式、扎昆特例或怪物技能宣称为 CMS079-PROVEN |
| GMS062 原客户端重编译资料 | `e7e4ca75337fbb9581127614f7de8b6bfa83e4be` 的显式模板分支、数值和调用关系 | 同地址、同平台、同调度，或完整原服逻辑 |
| OpenMS | `07994de02756356e3e025e3aca9e79433898d2c8` 的任务定义、普通攻击策略、GMS083 客户端研究 | 固定版真的能跑通该副本，或服务器脚本就是 079 官服脚本 |
| 补充参考 HeavenMS | `d5d775f184854018d3b36b10d134dd2b639212a5` 的服务端例子，用来追踪同名 API 的一种具体语义 | OpenMS 的运行时依赖，或独立证明 079 行为。两边脚本非常相似，不能当两份独立样本计票 |
| BB 产品建议 | 当前 20 ms 宿主、单人可玩规则及验证步骤 | 还原度结论或已经完成的功能 |

## 079 的证据边界

- [field.json](field.json) 直接读取 `Map/Map2/280030000.img`，只有 NPC，没有固定 Boss life。祭台事件和画面来自 `Reactor.wz/2111001.img`。`String.wz/Etc.img/Etc/4001017` 给出名称。`Sound.wz/Bgm06.img` 两支曲目都存在，只有 WelcomeToTheHell 写在地图信息里。
- [079 服务端文件清单](../../../../world-travel/research/result/server-file-manifest.csv#L39133) 记有 `ZakumBattle.js`，另有[反应堆脚本](../../../../world-travel/research/result/server-file-manifest.csv#L40473)。清单只记录路径、字节和摘要。本次没有该 079V5 服务端脚本正文和原服执行记录。项目台账列出的外部反编译目录本次不可用。不能用 OpenMS 内容补写 079 脚本。
- [079 怪物技能路径](../../../../world-travel/research/result/atlas/MOBSKILL-PIPELINE.md)和[两个字符串锚点](../../../../world-travel/research/result/atlas/FUNCTION-STRING-ANCHORS.csv#L503-L505)支持继续查 `affected` 和 `tile`。另有 [showZakumShrine 记录](../../../../world-travel/research/result/atlas/WAVE16-S2C-WRITE-SEQ.csv#L261) 提示存在 spawned 与 time 两个字段，无法单凭它定出倒计时时长、胜利条件或献祭窗口。
- [M8.2 R1](../../../../world-travel/design/roadmap/M8.2-MOB-RUNTIME-RESEARCH-R1-EVIDENCE.md)及[R2](../../../../world-travel/design/roadmap/M8.2-MOB-RUNTIME-RESEARCH-R2-EVIDENCE.md)把实例身份、动作、战斗、状态、生命周期列为开放项。本研究将资源与建议分栏，不改变原台账。

## OpenMS 的事件链

| 环节 | 固定文件 | 发现与采用范围 |
|---|---|---|
| 入场前置 | [Zakum05.js](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/infra/gameplay-definitions/portal/Zakum05.js#L26-L52) | 检查任务 100200、100201、火焰的眼和外门 2118002，送往 211042400。外门和战斗祭台 2111001 属于不同对象。持有要求和地图内投放是两个步骤 |
| 副本 | [ZakumBattle.js](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/infra/gameplay-definitions/event/ZakumBattle.js#L26-L40) 与[实例建立](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/infra/gameplay-definitions/event/ZakumBattle.js#L92-L119) | 脚本声明 6–30 人、50–255 级、120 分钟、单大厅。建立实例时重置地图并启动计时。Boss Battle 现有自由市场直达，无需照搬远征队限制 |
| 献祭成功 | [2111001.js](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/infra/gameplay-definitions/reactor/2111001.js#L22-L34) | 若有事件实例则记 summoned、关闭 canEnter，切 FinalFight，先创建 fake 8800000，再按 ID 递增创建八臂，注册 ps00 监视并通知。没有额外坐标参数、5 秒等待或开臂顺序动画。setup 写 canJoin，不能擅自把它等同 canEnter |
| 退场 | [NPC 2030010](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/infra/gameplay-definitions/npc/2030010.js#L33-L52)、[副本事件](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/infra/gameplay-definitions/event/ZakumBattle.js#L115-L186) | NPC 确认后送往 211042300，事件退出使用 211042400。退图、复活、掉线有队伍人数判定。BB 继续按 st00 回自由市场 |
| 胜利 | [最终击杀](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/infra/gameplay-definitions/event/ZakumBattle.js#L191-L221) | 仅 8800002 触发标记、通关表现、清除计时及胜利通知。allMonstersDead 为空。因此召唤物不必成为通关目标 |
| 战斗 | [普通 AI](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/combat/offline-field.js#L894-L970)、[离开动作](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/combat/offline-mobs.js#L395-L407)、[共享结算](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/server/src/field-combat.js#L300-L326) | 先检查存活、状态、支持标记、MP 和区域，再轮选。起手扣 MP，命中点重新查矩形，attackFired 防重。离开攻击态取身体时长和 attackAfter+30 的较大者。可以借鉴两条时间线，不可直接据此解释 type 3 |

在该提交的 `client`、`server` 下搜索 JS 中的 `spawnFakeMonster|Zakum|880000[0-9]` 未找到直接匹配。固定版[客户端研究](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/docs/client-evidence.md#L55-L62)也明确保留特殊 Boss 排序分支、未提供完整控制器。因此本文引用的是事件**定义**和普通战斗示例，未将其当作执行过的整场录像。

## GMS062 的扎昆专属证据

1. [地图专用循环](https://github.com/colemancda/MapleStory-v62-Decomp/blob/e7e4ca75337fbb9581127614f7de8b6bfa83e4be/src/lifted/msmain/chunk_00139.c#L3650-L3696)在 `0x10B0EB30 = 280030000` 下遍历 0 到 10，跳过 1、2，模板基数 `0x864700 = 8800000`，内部编号范围 0 到 26。这个集合恰好是第一本体加八臂。它支持“开场准备九种模板”的假设，不足以认定已生成九个可攻击实体或所有动画都会驻留。
2. [模板覆盖分支](https://github.com/colemancda/MapleStory-v62-Decomp/blob/e7e4ca75337fbb9581127614f7de8b6bfa83e4be/src/lifted/msmain/chunk_00171.c#L2473-L2718)在同一函数中初算普通深度后按 11 个 ID 分组覆盖，详见[五档对照](GEOMETRY.md)。这是本次定位中最直接的 062 依据。
3. [8800000 特判](https://github.com/colemancda/MapleStory-v62-Decomp/blob/e7e4ca75337fbb9581127614f7de8b6bfa83e4be/src/lifted/msmain/chunk_00170.c#L6511-L6534)和[8800002 特判](https://github.com/colemancda/MapleStory-v62-Decomp/blob/e7e4ca75337fbb9581127614f7de8b6bfa83e4be/src/lifted/msmain/chunk_00171.c#L793-L812)都调用同一个目标。没有确认该调用语义，不能据此断言切歌、震屏、掉落或胜利。
4. [另一处余数分支](https://github.com/colemancda/MapleStory-v62-Decomp/blob/e7e4ca75337fbb9581127614f7de8b6bfa83e4be/src/lifted/msmain/chunk_00173.c#L4234-L4298)在本组 ID 中区分余数 0–2 和 3–10，后者走提前退出路径。只能说明本体与手臂存在行为分流，不能直接据此屏蔽名称或血条。

## 补足服务器行为假设

OpenMS 的[祭台定义](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/infra/gameplay-definitions/reactor/2111001.js#L22-L34)与 HeavenMS [同名脚本](https://github.com/ronancpl/HeavenMS/blob/d5d775f184854018d3b36b10d134dd2b639212a5/scripts/reactor/2111001.js#L22-L33)有相同的 fake 本体及八臂调用模式。下面只用后者说明一种可运行的设计来源。

- [伤害过滤](https://github.com/ronancpl/HeavenMS/blob/d5d775f184854018d3b36b10d134dd2b639212a5/src/server/maps/MapleMap.java#L1354-L1366)遍历地图对象，只要还有 8800003–8800010 就提前返回，不对第一本体扣血。[手臂死亡处理](https://github.com/ronancpl/HeavenMS/blob/d5d775f184854018d3b36b10d134dd2b639212a5/src/server/maps/MapleMap.java#L1466-L1491)重新查找残臂，清空后找到 8800000 并转为真实怪物。这支持保留同一第一本体身份。并不能由此推出第一本体的碰撞、技能和 HP 条都关闭。
- [复活链](https://github.com/ronancpl/HeavenMS/blob/d5d775f184854018d3b36b10d134dd2b639212a5/src/server/life/MapleMonster.java#L778-L842)以 die1 时长延迟创建子模板，沿用坐标和 foothold，登记父对象。它与 079 的 revive 列表吻合，可用于设计阶段转换。BB 上的退图取消和提交失败回滚仍需自己保证。
- [技能加载](https://github.com/ronancpl/HeavenMS/blob/d5d775f184854018d3b36b10d134dd2b639212a5/src/server/life/MobSkillFactory.java#L78-L106)将 time 和 interval 乘 1000，prop 除 100。[效果分派](https://github.com/ronancpl/HeavenMS/blob/d5d775f184854018d3b36b10d134dd2b639212a5/src/server/life/MobSkill.java#L124-L221)给出 110–114、120–124、131、140/141 的语义候选。[冷却检查](https://github.com/ronancpl/HeavenMS/blob/d5d775f184854018d3b36b10d134dd2b639212a5/src/server/life/MapleMonster.java#L1477-L1515)按技能和等级查重并检查 MP。[召唤](https://github.com/ronancpl/HeavenMS/blob/d5d775f184854018d3b36b10d134dd2b639212a5/src/server/life/MobSkill.java#L247-L262)还检查地图容量。BB 不能只看 limit=5000 就创建 5000 个实例。
- 召唤定位要包含[脚本取点修正](https://github.com/ronancpl/HeavenMS/blob/d5d775f184854018d3b36b10d134dd2b639212a5/src/scripting/reactor/ReactorActionManager.java#L254-L280)与[fake 路径](https://github.com/ronancpl/HeavenMS/blob/d5d775f184854018d3b36b10d134dd2b639212a5/src/scripting/reactor/ReactorActionManager.java#L313-L315)，再核对[地图落脚](https://github.com/ronancpl/HeavenMS/blob/d5d775f184854018d3b36b10d134dd2b639212a5/src/server/maps/MapleMap.java#L1875-L1911)。这组调用在 079 地形上的数值推演见[空间分析](GEOMETRY.md)。

## 后续提升证据的最短路径

| 未决问题 | 最小可证伪观测 |
|---|---|
| 原版召唤偏移和层序 | 祭品生效前后固定镜头逐帧记录脚底、前景平台、手臂根部和本体轮廓。若多帧均有固定偏差，则排除共同原点候选 |
| fake 可否攻击、碰撞或被治疗 | 保持一臂存活，单独穿过本体，观察受击、攻击起手、治疗指示和 HP 条。再比较最后一臂死亡帧与本体首次扣血帧 |
| 负半径、震地、分区 | 对称站位、空中/落地、上下平台、警告区内外分别取样，记录起手、警告、命中、离场时间 |
| 技能优先级和免疫 | 分别在每道 HP 阈值两侧重复观察，区分技能冷却共享、治疗与自然恢复、物理和魔法输出 |
| 过图清理与胜利 | 带残余召唤物击杀第三本体，确认胜利、转场、重入各发生几次，单独记录死后音乐和退出路径 |
