# ms-mob — 怪物本体呈现（M8 候选）

> **状态：2026-12-01 M8.2 有界实现已通过全图、Chromium 与 PWA 验收；组件 ABI 仍未批准或冻结。** 本文由 [M8 总体设计](../architecture/M8-RENDER-AND-SKILL-RUNTIME-DESIGN.md) 导出；实现结果见 [M8.2 Evidence](../roadmap/M8.2-COMPLETE-RUNTIME-EVIDENCE.md)。

## 1. 职责与结构

`ms-mob` 消费已解析的怪物动作与呈现状态，在局部画布中绘制一只怪物的本体。外层 [ms-world-item](./ms-world-item.md) 负责世界坐标、显隐和唯一 `stack-rank`；本体组件不重新计算 Foothold、AI、命中、HP 或死亡。

候选结构为一个世界宿主包含一个 `ms-mob`，本体没有受管 Light DOM 子节点。它与 [ms-morph](./ms-morph.md) 可以共享 Sprite Clip 取样、ResourceRef 和资源管理工具；Avatar 的 [ms-action](./ms-action.md) 仍是纸娃娃动作数据，不能直接假定为单 Sprite 动作合同。

| 所有者 | 持有内容 |
| --- | --- |
| Content / Adapter | 模板、放置源事实；解析好的动作目录、帧、origin、资源身份和可用能力 |
| Mob Runtime | 运行实例、generation、逐行伤害接纳、反应期限、反冲与当前攻击、测试死亡与移除 |
| Render Projection | 身体播放状态、世界锚点、排序、视觉实例身份 |
| ms-mob | 当前输入的资源租用、解码、局部像素与非权威取样缓存 |

## 2. 候选输入

下表是逻辑字段合同，尚未冻结完整 attrs/data 闭集；现有 Validator 不因此自动支持这些输入。

| 逻辑字段 | 语义 |
| --- | --- |
| `visualInstanceId` / `ownerRef` | 世界视觉实例与业务 Mob 的关联；模板 ID、业务实例 ID 和 RenderNode key 分开 |
| 场景隔离身份 | 通过 key、ownerRef 或 retained data 关联 `sceneEpoch` 与目标 generation；不是 LoomRealm 顶层字段 |
| `action`、`actionInstanceId` | 已选择的源动作与本次播放身份；重复播放同名动作使用新的播放身份 |
| `elapsedMs`、`frameIndex` | 来自同一权威动作时间的相位；两者同时提供时必须一致 |
| `facing` | 已决定的朝向；只影响本体 |
| `opacity`、`tint` | 本体透明度 0..255 与 RGB 三通道 0..255；默认值由投影明确给出 |
| 动作目录 / Sprite Clip | 已验证的源帧顺序、时间、局部 origin、图片区域及 ResourceRef |
| 能力与诊断 | timing、源矩形或动作缺失的明确结果，组件不得补造源事实 |

输入不包含原始 WZ 查询、FSDB 表查询、DOM 节点、私有 URL 或业务控制器。来源 provenance 可用于诊断，但不能成为 Renderer 自行解析内容的入口。

## 3. 动作与局部绘制

- 站立、移动、攻击、受击和死亡使用同一个本体实例的已选动作。Runtime 分开维护当前攻击、反应期限和反冲；接纳正伤害不自动切换身体动作。
- 动作帧按源 origin 对齐到已解析的主体锚点；不能以图片中心代替脚底语义。
- 完整正 delay 动作按来源采用决策取样；M8.1 的缺 delay 动作保持冻结首帧并诊断，不使用 OpenMS 的默认时间补齐。
- source-absent 的身体框保留缺失。局部图片边界只能用于视觉布局／裁剪，不能生成碰撞体。
- 身体颜色与透明度只作用于本体。独立名称、数字和特效不随本体 tint 或 flip 自动改变。
- `visible` 与资源驻留不同：业务隐藏由投影给出；离屏释放资源不停止或重置权威动作时间。

## 4. 受击与死亡

本体不接收“随机伤害生成”命令。Subsystem 依次处理受击准入、实际伤害应用、死亡判定和非致死反应，再投影身体、数字及效果。来源与适用边界见 [受击、技能与变身证据](../references/M8-COMBAT-AND-FORM-SOURCE-EVIDENCE.md)。

### 4.1 伤害接纳与反应分开

OpenMS 的 `damageMob → receiveMobReaction → beginMobHit` 为当前采用依据；这些行为没有由本草案宣称为 CMS079 已运行验证。

| 业务条件 | 上游结果 | 本体呈现 |
| --- | --- | --- |
| 非活动、已死亡、技能不被接纳或无敌 | 拒绝伤害应用 | 消费当前状态，不自行补反应 |
| MISS／零伤害通过前置准入 | 名称期限和仇恨路径仍可被处理；不增加正伤害计数 | 不新启动普通 `hit1`／反冲 |
| 正伤害低于 `pushed` | 接受伤害；未致死则不启动反应 | 保持上游已有动作 |
| 正伤害在 `hitRemainingMs` 内 | 接受伤害；不重启反应期限 | 保持当前动作和相位，不能把期限当免伤 |
| 正伤害但缺少 `hit1` | 接受伤害；记录缺反应动作 | 不猜造替代动作 |
| 满足反应条件，当前未攻击 | 上游可选 `hit1` 并启动符合条件的反冲 | 按新播放身份取样 |
| 满足反应条件，当前正在攻击 | 保留攻击姿态、进度及 pending attack，同时可启动反冲 | 攻击相位继续，世界位置由物理结果更新 |
| 达到测试致死条件 | 进入 dying，停止目标接纳及其待触发攻击，清理反冲／反应状态 | 呈现死亡动作；不先强制播完整 `hit1` |

反冲由 Subsystem 内的物理模块推进，普通／强反冲、移动类型、地形约束和动作时间来自已采纳规则；`ms-mob` 不使用局部 CSS 偏移模拟权威位移。测试数值 1..100 可能全部低于某模板的 `pushed`，验收应选择覆盖门槛两侧的明确夹具，不得为显示受击而改成每次命中都播放 `hit1`。

### 4.2 测试死亡与多段技能

M8 只替换数值结果提供器与致死判据：结果为 MISS 或 1..100；每次**被目标接纳的正伤害应用**使测试计数增加一次，第三次进入死亡。OpenMS 多段技能逐 damage line 调用受击入口，因此同一次施放可以完成三次有效受击。低于 `pushed` 或反应期限内未重播 `hit1` 不影响有效伤害计数。

技能的业务去重身份区分 `castId / impactId / targetId / targetGeneration / damageLineOrdinal`；其它交互使用对应 interaction 身份。数字的视觉行号、Clip 帧数、重复投影及命中特效数量都不是业务触发器。MISS 采样相关性属于明确测试配置，不伪称原版逐行独立或整批共享规则。

同一已生成伤害批次的剩余数字与死亡后到来的新伤害分开处理；目标死亡不要求组件清掉已经排定的反馈。`ms-mob` 只显示已投影的死亡动作和相位。进入不可命中状态、死亡开始时间、业务移除由 Runtime 持有；Canvas 播放结束不触发击杀、复活或奖励。

## 5. 更新与生命周期

| 变化 | 提交方式与行为 |
| --- | --- |
| 位置、rank、显隐 | 更新外层世界宿主；不重发完整动作目录 |
| 身体动作、播放身份、相位、色调 | 已有节点的 retained attrs/data 更新 |
| 动作资源定义变化 | 更新相关顶层 data；校验新输入与资源版本后绘制 |
| 创建／移除／更换身体类型 | `RenderDomain.replace()`；遵守 key 单次使用与 live tag 不变约束 |
| 离屏后恢复 | 使用当前权威相位 seek；不从组件重建时刻重新计时 |
| 断连与场景替换 | 取消本组件等待，拒绝旧输入 revision、sceneEpoch 或 generation 的迟到结果 |

模板资源身份可在多只 Mob 间共享，动作时间和局部呈现身份分别保持。业务实例存续、RenderNode 存续和图片驻留是三个不同生命周期。若离屏策略选择删除 RenderNode，恢复时使用新 key，业务实例及其 generation 不改变。

## 6. 资源、失败与预算

ResourceRef 使用 `namespace/key/contentVersion`；遵守 [共享定义](./FIELD-PAINT-UNIT-ABI-DRAFT.md)。已有共享读取池可复用，不能宣称已经存在全局 decoded bitmap 缓存。

新动作或资源组合无效时，不把旧动作冒充为新状态。构建／场景准备闭包失败、运行中读取失败和解码失败分别诊断；是否允许呈现降级由总体设计决定，组件不擅自把缺失怪物跳过为成功。

预算按单图活跃实例、驻留模板、局部画布像素和解码量分别测量。M8.1 跨地图总放置数不能与静态 batch 的 placement 上限直接比较。

## 7. 验收

1. 两只同模板 Mob 共用内容身份，但动作实例、相位、色调和生命周期独立。
2. 只有 Runtime 决定启动新的受击动作时才更换 actionInstanceId；反应期限内的后续伤害和位置更新不重启动作。
3. 离屏释放／恢复及 Renderer 重建后，从当前相位呈现。
4. MISS 不增加正伤害计数，但可更新名称／仇恨；逐伤害行累计到第三次只产生一次死亡迁移，同一多段施放可达阈值。
5. 死亡动作结束不能自行删除业务实例；重复和旧 generation 结果不复活或重杀。
6. 缺 delay、缺动作、缺图片和源身体框缺失各有可区分的诊断。
7. 低于 pushed、反应期限内和缺 hit1 均可继续接受正伤害；正在攻击时可保留动作与 pending attack 并反冲，致死会终止待触发攻击。
8. Mob 与玩家、Obj、静态批次、效果的遮挡通过真实 WebProjector 验证。

## 8. 来源

- [M8 来源采用决策](../architecture/M8.2-MOB-RUNTIME-SOURCE-ADOPTION.md)
- [M8.1 内容导入记录](../roadmap/M8.1-MOB-CONTENT-IMPORT-EVIDENCE.md)
- [受击、技能与变身源码证据](../references/M8-COMBAT-AND-FORM-SOURCE-EVIDENCE.md)
- [OpenMS damageMob 与反应](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/combat/offline-mobs.js)
- [OpenMS 技能逐行结算](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/skills/skill-attack.js)
- [OpenMS 怪物反应测试](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/test/offline-mobs.test.js)
- [OpenMS OfflineMobRenderer，固定提交](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/combat/offline-mob-renderer.js)

OpenMS 提供实例、资源与呈现分离的工程参考；具体数值、排序特例和行为不得自动升级为 CMS079 事实。
