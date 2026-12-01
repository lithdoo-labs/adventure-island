# Adventure Island 实施路线图

> **状态：历史实施顺序 + 当前实现状态；2026-12-01 M8.2 Reconciliation 更新。路线图不批准 ABI。**
> 本文把现有产品目标、LoomRealm 运行时边界、FSDB 内容事实和 `ms-*` 组件候选组织为可验收的落地顺序。它记录实验结果与里程碑门，不因代码存在、测试通过或里程碑完成而自动批准组件 ABI、FieldPlan ABI、业务算法或阶段范围。
> M0–M7.7 的历史本机记录见本目录对应 Evidence 文档；当前实现已合入 `main`。除非有单独的批准记录并同步修改对应组件规范，所有新 `ms-*` 与 Field/Movement/Portal 数据形状仍按候选处理。

## 1. 路线原则

项目不按“先把所有组件写完，再接业务”的横向方式推进，而按一条可运行、可回放、可逐步扩展的纵向链路推进：

```text
FSDB 内容事实
  → Content capability
  → Field Adapter / Projection
  → Field Subsystem 权威状态
  → RenderDomain tree
  → Renderer Store replica
  → WebProjector
  → Custom Elements
  → DOM + local Canvas pixels
```

实施过程中保持以下不变量：

1. Field、Movement、Camera、Portal 和场景提交的业务权威只在 Subsystem 一侧；
2. Renderer 不读取原始 FSDB，不从 DOM 或像素反推业务状态；
3. WebProjector 机械投影 Renderer Store，不建立第二套场景树；
4. 世界画面由可排序 Paint Unit 和局部 Canvas 组成，不创建整张世界大 Canvas；
5. Simulation Clock 与 Renderer-local visual clock 分离；
6. 高频位置变化走 `update()`，拓扑和同级顺序变化才走 `replace()`；
7. 相同内容、初始状态、输入和业务时钟必须产生相同业务状态与投影结果；
8. CMS079 逆向证据、GMS v62 客户端重编译资料、OpenMS 和 FSDB 事实分别保留来源标签；跨版本参考不能替代 `CMS079-PROVEN`。统一使用规则见[实现对齐参考](../references/IMPLEMENTATION-ALIGNMENT-REFERENCE.md)。

### 1.1 三层状态口径

本路线图只使用以下三层状态，三者不可互相替代：

1. **实验验证通过（EXPERIMENT VALIDATED）**：限定 fixture、地图、浏览器、预算和提交上的假设已被测试证据支持。它允许继续推进，但不代表该阶段全部退出条件完成，也不产生兼容性承诺。
2. **路线图里程碑完成（MILESTONE COMPLETE）**：该里程碑声明范围内的退出条件均已取证，Evidence 文档记录提交、复现命令、测试结果、预算和剩余缺口。它冻结的是“验收结论”，不是 attrs/data/children、FieldPlan、FieldState 或算法形状。
3. **正式 ABI 批准（ABI APPROVED）**：必须有独立批准记录，明确字段闭集、所有权、更新语义、容量、失败和生命周期规则，并同步移除对应组件文档的 `NOT APPROVED` / `候选` 标记。实现存在、测试全绿、Evidence 完成或产品参数获批均不能替代这一步。

补充规则：

- `PRODUCT-DECISION` 只批准点名的产品参数或策略，不批准包含该参数的数据结构或组件 ABI；
- `FSDB-FACT`、`CMS079-PROVEN` 和 `LOOMREALM-CONTRACT` 是来源/证据标签，不是 Adventure Island ABI 批准状态；
- 旧 `cms-*` 冻结契约不自动传递给新 `ms-*`；本路线图范围内目前没有新 `ms-*`、FieldPlan 或 FieldState ABI 获得正式批准；
- 后续提交或 CI 回归不会改写历史 Evidence，但会阻止“当前 HEAD 可发布/可复现”的声明，直至重新通过当前门。

## 2. 当前实现基线（2026-11-29）

当前 `main` 的根 Game Entry 由 `base → adventure-map` 驱动，正式 PWA 使用 `ms-viewport-frame`、Field 组件和 `ms-avatar`；`cms-actor` 保留兼容回归。2026-11-30 核对的 LoomRealm gitlink 为 `ab47fcb0b6b5ac9e20bf455a7efb55e201f7263e`，现行呈现输入采用 Web Presentation v3。

`scripts/wz_fsdb/village-walk-map-ids.txt` 是发布地图清单，现含 122 个唯一 ID。构建器逐图生成 FieldPlan；M7.8 证据中的四图及 `resource.Map` 并集 397 是 2026-11-28 版本的历史切片，不是当前发布总量或当前 HEAD 全图预算。现有 Node 测试检查发布记录数，但 M7.8 逐图投影预算和 Chromium 旅行仍以原四图为重点。

Back type 0–7、纸娃娃、移动/Camera、Portal、局部 Canvas、全屏 PWA 和 Android TWA 构建配置均已进入主线。用户已对当前产品体验手动验证。Obj `flow=2/3` 仍由适配器标记不支持；当前内容有五条 `flow=2`，村庄地图发布门允许该明确诊断。`+0x98` 方法体及 CMS079 像素 parity 仍是来源/等价性缺口；逻辑 viewport 只支持 640×480…1280×720，原始屏幕由 frame 适配。

**验证层级：** M0–M7.8 Evidence 保留原提交、日期、地图和预算的历史结论。2026-11-28 的 229 项根测试与 30 分钟 soak 不代表当前 HEAD 已通过同样的门；本轮文档修订不新增自动化发布验收。用户手动验证与自动化、远端 CI、正式 ABI 审批分别记录。

## 3. 里程碑总览

```text
M0  可复现开发基线
 ↓
M1  真实 WebProjector + DOM/Multi-Canvas 架构验证
 ↓
M2  单图 FSDB 内容闭包与纯 Adapter/Projection
 ↓
M3  静态 Field 场景与统一世界排序
 ↓
M4  新纸娃娃组件接入世界
 ↓
M5  权威 Movement 与 Camera
 ↓
M6  Portal 原子场景事务
 ↓
M7  三图闭环、13 图扩展与动态呈现
 ↓
M8  全部已发布地图的怪物、三技能、人物变身与测试受击／死亡
```

M8.0 是全量内容与证据审计，不是单图原型：当前 122 张发布地图、87 张有怪物放置、68 种 Mob ID 的逐图对账和资源审计见 [M8.0 证据](./M8.0-MOB-CONTENT-AUDIT-EVIDENCE.md)。其已发现的身体框缺口与尚未发布的 Mob/Skill 资源属于 M8.1/M8.2 的输入，不将 M8.0 审计完成误写为怪物业务闭环或正式 ABI 批准。

M8.1 怪物源内容切片已完成导入、验证和独立归档提交（`ce7699a1`）：122 图放置、68 种模板、动作帧和 PNG 的来源与内容闭包见 [M8.1 证据](./M8.1-MOB-CONTENT-IMPORT-EVIDENCE.md)。原始 39 帧身体框缺失保持显式；这一切片尚未接入怪物运行时或 PWA 发布白名单。

M8.2 及后续运行时以 CMS079 台账为目标版本权威，同时使用固定 OpenMS 实现和 GMS v62 原指令核对已可达行为。两项跨版本资料不能回填 CMS079 缺失身体框或把未闭合行为标为目标版本事实；但已核对的受击保护、逐行结算、反应与形态资格应进入设计，不再把它们统称为结构导航。逐功能记录格式和升级门见[实现对齐参考](../references/IMPLEMENTATION-ALIGNMENT-REFERENCE.md)，本轮事实、采纳决定和缺口见[受击、技能与形态来源证据](../references/M8-COMBAT-AND-FORM-SOURCE-EVIDENCE.md)。R1–R3 的历史研究记录保留，G42–G49 不因产品实施而关闭。

2026-11-30 的现行 M8 范围在 R3 无战斗首片上扩展超级变身、金手指、潜龙出渊、双方 MISS／随机 1–100 和怪物三次有效受击死亡。只替代数值提供器与测试致死判据；受击接纳、保护、动作、反冲、技能条件与反馈时序按 [来源采用决策](../architecture/M8.2-MOB-RUNTIME-SOURCE-ADOPTION.md) 落实。真实公式、通用 MobSkill/status/DOT、完整 AI、CMS079 网络协议与源缺失碰撞不由该测试范围自动补齐。整体设计见 [M8 Render 与技能运行时总体设计](../architecture/M8-RENDER-AND-SKILL-RUNTIME-DESIGN.md)，实施增量由下文 §3.2 唯一维护。

每个里程碑都必须独立形成可审查提交，保留前一阶段的回归入口。不得用后续阶段的临时实现掩盖当前阶段的验收失败。

### 3.1 当前状态总表

| 范围 | 已有证据 | 当前解释 | 正式 ABI |
| --- | --- | --- | --- |
| M0–M6 | 对应 Evidence 的 Node/浏览器切片 | 历史里程碑完成 | 新 `ms-*` 未批准 |
| M7.1–M7.8 | 各编号切片按当日范围完成；M7.8 为四图发布验证 | 证据有效但不自动覆盖后续提交 | 未批准 |
| M7.8 后 | 122 图 FieldPlan 发布构建、Back type 0–7、PWA 安装、TWA 配置；用户已手动验证产品体验 | 新增实现和人工验证；需要按当前 HEAD 另记自动化结果 | 未批准 |
| M8.0／M8.1 | 全图 Mob 审计与四表内容导入已分别形成历史 Evidence | 内容供应完成；不等于怪物或三技能运行时已接入 | 未批准 |
| M8.2 现行范围 | R1–R3 来源研究、A1 Evidence、[Reconciliation Matrix](./M8.2-RUNTIME-RECONCILIATION-MATRIX.md) 与 [最终 Reconciliation Evidence](./M8.2-RUNTIME-RECONCILIATION-EVIDENCE.md) | 单一 Field Authority、确定性时间线、全图 Mob、三技能、Morph、双方受击／反馈／死亡、跨图和 PWA 生命周期已实现并完成 Node、Chromium、Service Worker 与 soak 验收；不等于原版 parity | 未批准 |
| 已知降级 | Obj `flow=2/3`，当前五条 `flow=2` 有明确诊断 | 可发布地图不等于完整视觉等价 | 未批准 |
| 原版等价性 | CMS079 `+0x98` 方法体与逐像素 parity 未取证 | 不把产品实现升级为原版证明 | 不适用 |

“完成”必须附带切片范围、验证方式和版本。产品人工验收不等于全部旧路线图条目逐项取证；也不冻结 FieldPlan、Movement 或组件字段。

### 3.2 M8 的现行实施切片

本节取代研究文档中的旧 a–e 实施清单。M8.0、M8.1 和 R1–R3 的历史 Evidence 不改写；M8.2a1 在前置提交完成，a2–e 随后于 2026-12-01 在同一实现分支连续完成，没有另建场景权威或按组件拆 PR。最终 Architecture Reconciliation 结果见 [Matrix](./M8.2-RUNTIME-RECONCILIATION-MATRIX.md) 与 [Evidence](./M8.2-RUNTIME-RECONCILIATION-EVIDENCE.md)。

| 阶段 | 依赖与实现增量 | 退出条件 |
| --- | --- | --- |
| 总体设计与三技能定向审计 | 核对 `5121003/5121004/5121001` 的目标版名称、引用、动作、效果及反馈；建立玩家/怪物接纳与反应矩阵、技能资格/impact/伤害行/取消表，以及时钟、投影和场景事务合同 | 固定来源与版本差异可追溯；测试替代点仅为数值和三次致死；平台 v3/资源合同与当前实现缺口明确；未核对素材不冒充已发布内容 |
| **M8.2a1：Field 呈现发布一致性（已完成）** | 已统一已有位置、深度、Avatar、Camera、viewport、Back/Obj 与隐藏 Portal 的完整发布基线和成功提交边界；详见[任务卡](./tasks/M8.2a1-FIELD-RENDER-PUBLISHER.md)与 [Evidence](./M8.2a1-FIELD-RENDER-PUBLISHER-EVIDENCE.md) | update 后同图 replace 不回退；root/嵌套节点及 set/remove 一致；失败不推进发布缓存或新 authority；切图后旧工作失效。未增加 Mob/技能状态机 |
| **M8.2a2：Mob 与主体基础（已完成）** | 复用 M8.1 内容；已建立本地实例 identity/generation、动作时钟、统一世界投影、地图池、MobPack 发布和资源生命周期 | 122 图/2,133 放置闭包、缺 timing 诊断、断连恢复、地图替换和旧回调隔离通过 |
| **M8.2b：三技能内容与超级变身（已完成）** | 已接入 FormState、Morph 身体和 `west`/C 的 `5121003` 切换；源素材缺失处使用明确程序化产品视觉而非冒充 CMS079 内容 | 进入、移动、解除、到期、跨图和普通身体恢复通过；Morph 不投影普通脸部反应，退出不清 accepted shot |
| **M8.2c：金手指与潜龙出渊（已完成）** | 已接入 `east`/X 金手指 `5121004`、`north`/V 潜龙 `5121001`、资格、impact/shot、逐行结果和效果轨道 | 非重复 down、金手指来源/能力门、潜龙产品门、目标 generation、旧 shot 和技能专属取消通过 |
| **M8.2d：双向受击、物理反应与数字（已完成）** | 已接入 MISS/1–100、玩家保护/表情/alert、怪物 pushed/反应期限、物理反冲、数字与命中反馈 | MISS 保护、正伤害差异、期限内继续受伤、攻击中保留 pending attack、逐行固定锚点和不重复结算通过 |
| **M8.2e：三次死亡与场景完整性（已完成）** | 已接入第三次正伤害死亡/移除、跨图、完整发布树、异步资源退役、PWA 集成与预算 | 单次多段三次、死亡一次、剩余反馈收尾、跨图 FormState、旧 epoch 隔离、全图/Chromium/PWA Evidence 通过 |

M8.2a1 的发布一致性与 a2–e 共用一个 Field authority 和发布器；Renderer 没有战斗权威。Movement 20ms 调度、受击/形态到期和丢 backlog 的适配已显式实现，反冲不是 CSS 视觉替代。完整巡逻/追逐 AI、真实公式、自动复活、奖励、掉落和一般化状态系统仍是独立增量，未因 M8.2 完成而开启。

#### M8 固定技能键位与输入验收

- Controls v1 固定映射不变：`west` = C / 标准手柄西键，`east` = X / 标准手柄东键，`north` = V / 标准手柄北键。Xbox/PlayStation 面键丝印按 Controls v1 的位置命名，不按厂商字母混淆。
- West 按下请求切换 `5121003`：当前未处于该超级变身时请求进入，已处于时请求解除；Subsystem 在处理时读取权威 FormState。East 请求 `5121004`，受超级变身来源技能状态/Morph 能力准入约束；North 请求 `5121001`，仅超级变身状态可施放是产品决定而非来源证明。
- 动作占用时可保留一个已完成资格检查的攻击请求；第二个等待请求明确拒绝。排队攻击不提前选择目标或取随机数，Form 解除保留已接纳 shot，scene retirement 清除旧 epoch 的等待与 impact。
- 一次性动作只由 `controls.event` 的 `action=down, repeat=false` 触发；不由 `controls.state` 的持续 held/refresh、key up、重复 down 或 Frame 重建触发。Movement 继续消费 `controls.state`。
- 不提供玩家改键，不修改 `@loomrealm-game/common-controls` Controls v1 ABI，不新增 DOM 键盘监听。A1 不实现技能绑定；b/c 各自完成后验证键盘与标准手柄的同一逻辑输入路径。

#### M8 测试结果与生命周期合同

- 数值提供器输出 MISS 或 hit(1–100)，显式记录 seed、MISS 概率和采样策略；脚本可覆盖逐行混合结果。原版 MISS 相关性尚未闭合，不能把整批共享或逐行独立写成来源事实。
- 技能按 `castId + impactId + targetId + generation + damageLineOrdinal` 接纳和去重；每个被接纳的正伤害应用计一次，第三次进入 dying，同一 cast 可完成三次。MISS、重复投递和数字重绘不计；没有新受击动画不代表没有接受伤害。随机值不再驱动第二套真实 HP 致死规则。
- 玩家 MISS 同样建立保护；怪物反应期限只抑制新反应，不阻止继续接受伤害。身体动作、表情、alert、冲量及技能专属打断分开处理。
- 超级变身不产生伤害结果。形态到期重新影响新施放资格，已接纳 shot 按其生命周期推进；技能明确取消、目标失效和场景退役分别处理。
- 数字按已生成批次调度，每行激活时采样目标当时位置/帧几何，激活后固定锚点。同批剩余反馈不因业务死亡被统一删除，也不转交给新 generation。
- 玩家 FormState 及剩余时间跨图保留；旧场景的 cast、数字和效果清理，新场景投影当前形态。怪物池按地图退役，旧 generation 的结果不得进入新池。
- 源缺失矩形保留缺失。脚本指定目标可验证呈现和三次死亡，不作为真实碰撞或 CMS079 parity 证据。

#### M8 必须覆盖的验收样例

1. 普通人物进入／解除超级变身，保持身份/位置并恢复对应当前动作；准备失败不提交错误形态。Morph 不使用普通人体脸部受击层。
2. 金手指拒绝普通形态和不满足超级变身来源/能力的形态；连续合法施放具有不同 cast/action identity。潜龙逐身体、左右方向核对动作、效果和资源缺口。
3. 玩家 MISS 与正伤害均建立保护，只有正伤害启动相应闪灰/表情；保护中拒绝下一次普通本地受击，到期恢复。攻击中受击不被统一 hurt 规则替代。
4. 怪物正伤害覆盖低于/达到 `pushed`、反应期限内重复伤害及缺 `hit1`；反应有无与伤害接纳分别断言。攻击中可以保留姿态/待攻击并反冲，致死则清理待攻击。
5. 同一多段 cast 注入 `MISS → hit(37) → hit(100) → hit(1)`，计数为 `0 → 1 → 2 → 3`；不同伤害行被正常接纳，相同行重投不重复计数，死亡仅发生一次。
6. dying 后的新伤害被拒绝，同一已生成批次剩余数字按计划收尾；旧 scene epoch/target generation 不影响新实例。
7. 数字激活前怪物移动，取激活时的原代际位置/帧几何；激活后不继续跟随。数字延迟、恢复和重绘不触发业务伤害。
8. 形态到期与已排队 shot 并存，新施放资格重新检查；旧攻击按明确生命周期推进。地图退役和技能特定取消独立覆盖。
9. 离屏、Snapshot、后台恢复和跨图不重抽数值或重置期限；异步跨图提交采用提交前最新的形态/动作状态。
10. 位置/动作标量更新后插入数字或替换身体，结构提交不得回滚旧状态；同载体复用和未变 data 不成为隐式重播入口。
11. 按当前发布清单测量业务/视觉实例、Paint Unit、Canvas 像素、资源与异步预算；全图合计放置数不能当作单图或单批并发上限。以上验收已在 [最终 Reconciliation Evidence](./M8.2-RUNTIME-RECONCILIATION-EVIDENCE.md) 中记录 Node、真实 Chromium、canonical Service Worker PWA 与 soak 结果；来源静态阅读仍不单独记为运行时通过。

新增 Skill／Morph／字形内容的导入 Evidence 与各实现切片 Evidence 分别建立，不改写 M8.1 四表哈希或 R3 当时的后续入口。

## 4. M0：可复现开发基线

> **状态：实验验证通过；M0 里程碑完成；不批准任何新组件或数据 ABI。** 历史复现记录见 [M0-BASELINE-EVIDENCE.md](./M0-BASELINE-EVIDENCE.md)。

### 4.1 目标

证明固定 LoomRealm 提交、锁定依赖、旧兼容运行路径、PWA staging 和真实 Chromium 验证在当前仓库中可复现。

M0 不设计或实现新的 Field、Map 或 `ms-*` 组件。

### 4.2 工作项

1. 确认根仓库与 `loom-realm` checkout 都位于记录的 Gitlink `93648192323bf5f57996b7b54cbae641d8a53fdb`；
2. 使用 lockfile 安装根仓库和 LoomRealm 依赖；
3. 构建 LoomRealm packages 和 common-controls 浏览器产物；
4. 校验 `cms-actor` classic browser artifact 未漂移；
5. 运行根测试，禁止真实 LoomRealm 集成测试被跳过；
6. 生成并复验 installation bundle；
7. 生成真实 generic PWA staging；
8. 运行 `cms-actor` Chromium 集成测试；
9. 在真实 Service Worker scope 下运行 canonical PWA E2E；
10. 把 Windows/CI 可复现命令、前置依赖和失败诊断写回开发文档或根脚本。

### 4.3 候选命令

PowerShell 下使用 `npm.cmd`，避免本机执行策略拦截 `npm.ps1`：

```powershell
git submodule update --init
npm.cmd ci --no-audit --no-fund
npm.cmd ci --prefix loom-realm --no-audit --no-fund
npm.cmd --prefix loom-realm run build:packages
npm.cmd test
npm.cmd run pwa:bundle
npm.cmd run pwa:staging
```

浏览器验收应与 `.github/workflows/pwa-ci.yml` 使用相同测试集合：

```text
components/cms-actor/test/integration.chromium.test.mjs
components/cms-actor/test/adventure-chromium.test.mjs
test/pwa-browser.e2e.test.mjs
```

如果本地缺少 Playwright Chromium，应按固定 LoomRealm PWA workspace 的 Playwright 版本安装浏览器，而不是额外引入另一套浏览器依赖。

### 4.4 退出条件

- 根测试 `fail 0` 且集成层 `skipped 0`；
- `cms-actor` Node 与 Chromium 测试全部通过；
- `pwa:bundle` 连续生成的 bundle 内容身份稳定；
- `pwa:staging` 生成 generic builder 的完整产物；
- canonical PWA 在 `/pwa/adventure-island/` 的 Service Worker scope 进入 active/ready；
- trusted keyboard 输入可驱动 stand/walk/jump/facing，viewport resize 可重新投影 Actor；
- 没有修改 LoomRealm Gitlink，没有把游戏代码写入 Submodule；
- 工作区只保留明确属于 M0 的脚本、文档或兼容修复。

## 5. M1：DOM + Multi-Canvas 架构验证

> **状态：实验验证通过；M1 里程碑完成；组件标签、字段闭集和预算 ABI 未批准。** 证据见 [M1-SPIKE-EVIDENCE.md](./M1-SPIKE-EVIDENCE.md)。

### 5.1 目标

先用 synthetic fixture 验证候选组件树能通过真实 WebProjector 正确投影，解决当前最大的架构风险：跨类型遮挡、HTMLElement identity、Shadow DOM 边界和局部 Canvas 更新策略。

### 5.2 最小树

```text
ms-scene-view
├─ ms-map-batch       background/static paint unit
├─ ms-world-item
│  └─ synthetic visual marker
└─ ms-map-batch       foreground/static paint unit
```

首轮只实现或构造：

- `ms-scene-view`；
- `ms-map-batch`；
- `ms-world-item`；
- synthetic pixels，不读取 Map FSDB。

### 5.3 必须证明

- WebProjector 管理 Light DOM 节点、属性、数据和同级顺序；
- `ms-scene-view` 只用一个共同 world-plane 承载可比较的 Paint Unit；
- Camera transform 在共同 world-plane 应用一次；
- Actor/marker 能插在两个静态 Canvas Paint Unit 之间；
- 每个 batch 使用有限 bounds 的独立 Canvas；
- Actor 位置 `update()` 不重绘静态 Canvas；
- `replace()` 的 reparent/reorder 保留未改变 identity 的 HTMLElement；
- 组件只管理自己的 Shadow DOM，不修改 LoomRealm managed Light DOM；
- 不按 Map layer 数量创建固定 Canvas，不创建世界尺寸 Canvas。

### 5.4 退出条件

- RenderNode snapshot 测试通过；
- 真实 WebProjector DOM identity/reorder 测试通过；
- Chromium 像素遮挡测试证明前后 batch 与 Actor 顺序正确；
- Camera 移动不触发静态 batch 重规划或重绘；
- DOM 数、Canvas 数、Canvas 像素面积和 paint 次数有首份测量；
- 基于实测结果批准或修订 Field 组件树与 Paint Unit 原则。

## 6. M2：单图内容闭包与投影

> **状态：实验验证通过；M2 里程碑完成；Adapter/Projection 生产 schema 与组件 ABI 未批准。** 证据见 [M2-ADAPTER-EVIDENCE.md](./M2-ADAPTER-EVIDENCE.md)。

### 6.1 目标地图

首图候选固定为 `222000000`。本阶段只建立静态内容闭包和纯数据投影，不实现完整 Movement。

### 6.2 数据流水线

```text
Content Map records/groups/resources
  → MapFacts
  → ResolvedMapScene
  → OrderedDrawable[]
  → PaintUnitPlan[]
  → RenderNode candidate
```

### 6.3 工作项

- 读取 `struct.map.Map`；
- 读取 Back、Tile、Obj、Foothold、Portal group；
- 关联 BackFrame、TileFrame、ObjFrame、HelperFrame；
- 审计 resource closure、group presence 和缺失语义；
- 在 Adapter 读取 JSONL 时捕获行号作为 `sourceOrder`；
- 为 placement、Portal 和 Paint Unit 生成稳定 identity；
- 计算 CMS079 已证明的 Tile/Obj depth key；
- 使用确定性 tie key 完成同键次序；
- 按动态插入点和资源/像素预算生成静态 batch；
- 输出 render-ready resource ref、origin、bounds、rank 和 placement，不把 WZ/FSDB 路径传给 Renderer。

首轮不因 DOM key 的便利修改 FSDB schema。只有在多图内容审计证明长期需要后，才单独评审显式 `sourceOrder` 字段。

### 6.4 退出条件

- Content validator 可区分缺失 group、空 group、缺资源和无画面 Portal；
- 相同内容输入生成稳定的 scene/projection hash；
- 所有 drawable 的来源可回溯到 mapId、group 和 source index；
- 排序、identity、resource closure 和 batch planner 具有 golden tests；
- 纯 Adapter/Projection 测试不依赖 DOM 或 Canvas。

## 7. M3：静态 Field 场景

> **状态：实验验证通过；M3 里程碑完成；Field/paint-unit/组件 ABI 未批准。** M3 的 Avatar slot 只属于当时的验收 fixture，证据见 [M3-FIELD-EVIDENCE.md](./M3-FIELD-EVIDENCE.md)。

### 7.1 目标

将 `adventure-map` 从“单个 viewport-centered Actor 演示”升级为一张真实地图的 Field Subsystem，并保持旧兼容入口可回归。

### 7.2 最小权威状态

```text
FieldState
├─ scene/map identity
├─ PlayerState
├─ MovementState
├─ CameraState
└─ PortalTravelState
```

### 7.3 首阶段能力

- 加载 `222000000`；
- 输出 Back、Tile、Obj 的 Paint Units；
- Player 使用世界坐标和世界 rank，不再固定在 viewport 中心；
- Actor 与 Tile/Obj 使用同一确定性深度序列；
- Camera 值由 Subsystem 投影给 `ms-scene-view`；
- viewport resize 只改变必要的 Camera/scene presentation；
- 静态 batch 不因 Player 或 Camera 高频变化重建。

可以短暂使用 synthetic marker 验证世界位置，但 M3 退出前必须把正式 Avatar 接入路径明确交给 M4，不能把 marker 当作产品完成。

### 7.4 退出条件

- 一张真实地图在真实 PWA/WebProjector 中正确显示；
- RenderNode children 顺序与 Adapter 排序一致；
- Player 能在至少两个静态 Paint Unit 之间正确遮挡；
- Camera transform 与 world coordinates 对齐；
- 内容失败、资源失败和 carrier replacement 有明确 last-good/失败行为；
- 静态场景具备 Node、Chromium、像素和性能基线。

## 8. M4：新纸娃娃接入世界

> **状态：实验验证通过；M4 路线图里程碑于 2026-11-19 完成；`ms-avatar` / `ms-action` ABI 未批准。** 复现命令、实测预算与剩余风险见 [M4-AVATAR-EVIDENCE.md](./M4-AVATAR-EVIDENCE.md)。

### 8.1 目标

实现 `ms-avatar` 与 `ms-action`，以 render-ready appearance/action 数据驱动局部纸娃娃 Canvas，并由 `ms-world-item` 承担世界位置。

### 8.2 迁移边界

可以复用旧 `cms-actor` 已验证的纯算法、测试思想和错误场景，但不得：

- 直接把 `cms-actor` 改名成 `ms-avatar`；
- 默认继承旧 AvatarPlan 为新 ABI；
- 让组件直接遍历 FSDB；
- 让 Avatar Canvas 处理世界坐标或 Camera；
- 让“动画播放完成”提交 Movement、Portal 或其他业务结果。

### 8.3 退出条件

- body/head/face/hair/装备按 origin、anchor、zmap 和 slot 规则组合；
- 世界位置更新只改变外层宿主，不重绘 Avatar 局部 Canvas；
- appearance/action 变化只更新必要的局部数据；
- facing、stand、walk、jump 具有真实 FSDB 像素测试；
- 缺资源、旧 epoch、断连和 teardown 不留下旧像素或未释放缓存。

## 9. M5：权威 Movement 与 Camera

> **状态：实验验证通过；M5 路线图里程碑于 2026-11-19 完成；简化积分模型、FieldState/MovementConfig 形状与组件 ABI 未批准。** 20ms tick、Camera 策略和 backlog 上限仅作为点名的 `PRODUCT-DECISION` 获准，不构成 ABI 批准。复现命令、来源边界、实测预算和剩余风险见 [M5-MOVEMENT-EVIDENCE.md](./M5-MOVEMENT-EVIDENCE.md)。

### 9.1 目标

把输入从视觉动作选择升级为 Subsystem 中的确定性 Movement intent 和 Simulation。

### 9.2 工作项

- 建立与 `requestAnimationFrame` 分离的固定业务 tick；
- 输入只更新 intent，不直接写 DOM；
- 实现 position、velocity、facing、mode、contact；
- 接入 Foothold layer/group 和基本落地/行走/跳跃；
- 按目标内容启用 Rope、Seat、水域；
- Camera follow、bounds clamp 和 viewport intent 由 Subsystem 维护；
- 将 position/rank 与 facing/locomotion 分成最小 Render updates。

具体 tick 数值、Camera deadzone 和平滑策略必须由 CMS079 证据或明确 `PRODUCT-DECISION` 批准，不能从 OpenMS 参数直接复制。

### 9.3 退出条件

- 相同初始状态、内容版本、输入序列和 tick 序列产生相同 FieldState hash；
- 相同业务结果产生相同 RenderNode snapshot；
- Renderer 暂停、丢帧或动画帧率变化不改变 Movement 结果；
- Actor、Camera、地图在多个 viewport 尺寸下保持对齐；
- 高频更新不重发完整 Avatar plan 或重绘静态地图 batch。

## 10. M6：Portal 原子场景事务

> **状态：实验验证通过；M6 两图事务里程碑于 2026-11-20 完成；组件、Portal data 与 FieldPlan ABI 未批准。** Node、Subsystem、bundle、staging、真实 Chromium 单向旅行与预算证据见 [M6-PORTAL-EVIDENCE.md](./M6-PORTAL-EVIDENCE.md)。

### 10.1 首个闭环

先支持候选相邻图：

```text
222000000 ↔ 222000001
```

### 10.2 业务顺序

```text
validate trigger
  → resolve unique target
  → prepare target content/resource closure
  → build target projection candidate
  → precompute complete FieldState + Player + Camera candidate
  → replace authoritative Render tree（失败则不提交 authority）
  → synchronously install the prepared authority snapshot
  → renderer prepares local pixels asynchronously
```

### 10.3 退出条件

- 同图 Portal 只更新 Player/Movement/Camera 必要状态；
- 跨图准备失败保留源地图 last-good state；
- 不出现新 mapId 配旧 Player、Camera 或 Portal token 的半提交状态；
- 无画面 Portal 可以正常触发业务；
- `ms-portal-visual` 只负责画面，不拥有 target、cooldown 或 travel；
- Renderer-local transition 不决定业务是否已经换图；
- Portal 选择、到达位置、速度清零和首帧 Movement 可回放。

## 11. M7：三图闭环与内容扩展

> **历史状态：以下 §11.1–11.5 记录 M7.1–M7.8 的当时切片范围；2026-11-29 的 122 图发布实现与用户手动验证见 §2、§3.1。正式 ABI 仍未批准。** M7.7：13 图 scope 内 200 条 `ani=1` + `230030200` 21 宿主 → 全帧资源闭包 + renderer-local `delay` 循环；详见 [M7.7-BACK-ANIMATION-EVIDENCE.md](./M7.7-BACK-ANIMATION-EVIDENCE.md)。M7.6：`800×600`↔`1000×700` envelope → 12 Back + 11 flow Obj layout-only 失效；详见 [M7.6-VIEWPORT-RELAYOUT-EVIDENCE.md](./M7.6-VIEWPORT-RELAYOUT-EVIDENCE.md)。M7.5：`230030200` 11 条 `flow:1` 鱼 Obj → `ms-map-object` 多帧 `delay` + `rx` 滚动 + 有界水平平铺；详见 [M7.5-OBJ-FLOW-EVIDENCE.md](./M7.5-OBJ-FLOW-EVIDENCE.md)。M7.1–M7.4 证据链见同目录前述文档。

### 11.1 三图候选集

```text
222000000  陆地图、完整 VR、多出生日志
222000001  相邻陆地图和 Portal 边界
230030200  水图、无 VR fallback、跨环境跳转
```

### 11.2 工作项

- 水域 Movement、游泳和水中跳跃；
- RopePlan、抓绳、攀爬、离绳与真实 B→A 返回（M7.3 实验切片已完成）；
- 无完整 VR 时的 effective bounds fallback；
- 三图 Portal graph、资源闭包和存在性审计；
- Back repeat/parallax/auto-scroll/动画（M7.4：type1–4 有界产品切片已在 230030200 取证；M7.6：envelope 内 `800×600`↔`1000×700` relayout 已取证；M7.7：type0–4 `ani` 全帧 + `delay` 循环已在 13 图 scope 取证；`+0x98` 视差、envelope 外 relayout 与 type5–7 仍缺口）；
- 独立动态 Obj 与 Portal visual phase（M7.5：`flow=1` 有界切片已在 230030200 取证；`flow=2/3`、完整 0x66A8D5 子实例与 Portal phase 仍缺口）；
- Renderer-local transition；
- Canvas、DOM、decode、CPU、内存和 composite 性能预算；
- 三图稳定后扩展现有 13 图。

NPC、Mob、Quest、Combat 和完整 UI/HUD 不因 13 图扩展自动进入范围。

### 11.3 退出条件

- 三图从启动、移动、Camera、Portal 到返回形成可重复闭环；
- 陆地和水域状态切换可回放；
- 每张图的内容缺口和不支持行为显式诊断；
- 13 图扩展只增加内容覆盖或已批准能力，不改变既有权威边界；
- 性能优化不破坏跨 Tile/Obj/Actor 的遮挡正确性。

### 11.4 M7.7 之后的候选实现清单

下列能力已经进入当前 `main`，并在 M7.8 Evidence 中形成有界发布验证；它们仍是 **候选接口 / 已验证实现**，不是 M7 总里程碑完成或 ABI 批准：

- `ms-viewport` 的 640×480…1280×720 合法 frame 选择、范围内 1:1 呈现与极端宽高比 cover；
- Camera 以 player feet、hold zone、VR/foothold bounds 为输入的扩展跟随策略；
- 更完整的地面/空中加速、摩擦、落地、drop-through、prone、Seat、地图边界与未连接竖直边处理；
- 扩展游泳力、idle sink/rise、游泳 foothold、南边跳跃和第四图 `230030100` 往返；
- 单手装备闭包、宽地图 Canvas 分批、重复背景视口 Canvas、静态砖块一次绘制以及高频属性/宿主更新抑制；
- Content 通过 LoomRealm database path 装载及对应 PWA/CI 工程化。

M7.8 只升级了本清单的验收状态，没有升级接口批准状态。不得从提交标题或局部测试反推 ABI 稳定性；后续正式 ABI 仍需独立评审。

### 11.5 M7.8：发布验证切片（2026-11-28）

> **2026-11-28 历史验收：M7.8 四图限定实验通过；此处不是当前 HEAD 的完整发布证据或 ABI 批准。**
> 证据见 [M7.8-RELEASE-VALIDATION-EVIDENCE.md](./M7.8-RELEASE-VALIDATION-EVIDENCE.md)。

#### 范围

- 四份已发布 FieldPlan 与 PWA `resource.Map` 并集（397，不得低于 M7.7 门）；
- `ms-viewport` / `ms-viewport-frame` 合法尺寸选择与 relayout 稳定性；
- 四图 Portal graph 含 `230030100` aqua link 的 Node 事务闭包；
- 扩展 Movement（陆地/水域/Rope/Seat/drop-through/prone）沿用既有回归，不降低 M5–M7.3 断言；
- 单手装备与静态地图批次/砖块在高位移属性更新下的失效边界；
- 真实 Chromium：`230030100` ready 与静态 paint 不重读；
- Canonical PWA：默认 6 周期 release soak；发布前 30 分钟资格命令（`scripts/release/run-release-soak.mjs`）已于 2026-11-28 实测通过。

#### 退出条件

- `systems/adventure-map/test/map-m78-release-validation.test.mjs` 全绿且 M7.8 预算 ≥ 对应 M7.1–M7.7 Immutable 行；
- `components/ms-field/test/release-chromium.test.mjs` 全绿；
- Linux Chromium import-map 修复（`f3bc8116`）在 CI 复绿；本切片不修改 `loom-realm`；
- bounded PWA release soak 在 staging URL 下全绿；30 分钟发布资格门实测全绿，不替代 M7 总里程碑；
- 显式记录 M7 总里程碑剩余缺口，不得宣称 CMS079 像素 parity 或 ABI 批准。

## 12. 组件实施顺序

组件按风险和依赖排序，而不是按画面从后到前排序：

1. `ms-scene-view`：确认 viewport、world-plane 和 Camera transform；
2. `ms-map-batch`：确认静态局部 Canvas 与 Paint Unit；
3. `ms-world-item`：确认世界位置与跨类型插入；
4. `ms-map-back`：接入 Back 特有布局和 Camera-relative 呈现；
5. `ms-avatar` / `ms-action`：接入局部纸娃娃；
6. `ms-map-object`：只服务需要独立更新或深度身份的 Obj；
7. `ms-portal-visual`：只服务确有画面资源的 Portal。

Foothold、Rope、Seat、Camera 和 Portal travel 是业务能力，不因存在逻辑记录就新增视觉组件。

M8 的组件增量按 §3.2 的垂直切片集成：先扩展世界宿主与多主体投影，接入 `ms-mob`；再接入 `ms-morph`、当前身体动作选择、`ms-effect`、`ms-combat-number` 和 `ms-nameplate`。每个组件同时绑定来源、实例生命周期和上游状态，不另建一份按标签排队、与技能闭环脱节的实施路线。

## 13. 文档冻结顺序

组件文档不应脱离上游合同独立冻结。建议先评审：

1. `FieldState` 权威状态模型；
2. `ResolvedMapScene` / `PaintUnitPlan` 投影模型；
3. world order、stable identity 和 batch planner；
4. RenderNode tree 与真实 WebProjector 行为；
5. 各 `ms-*` 组件的 attrs/data/children 闭集。

每份组件文档进入批准前，至少要绑定：

- 上游字段来源；
- Light DOM/Shadow DOM/Canvas 结构；
- 坐标空间和排序语义；
- `replace/update/emit` 更新分类；
- Content resource 与取消语义；
- last-good、旧 epoch、断连和 teardown；
- Node、WebProjector、Chromium、像素、故障和性能测试。

## 14. 每个里程碑的交付纪律

每个实施提交或 PR 都应说明：

1. 本次只完成哪个里程碑的哪些退出条件；
2. 使用了哪些 `FSDB-FACT`、`CMS079-PROVEN`、`OPENMS-REFERENCE` 和 `LOOMREALM-CONTRACT`；
3. 新增了哪些 `PRODUCT-DECISION`；
4. 哪些缺口仍未解决；
5. 如何复现 Node、浏览器和像素验证；
6. 是否修改 Content schema、RenderNode schema 或 LoomRealm 集成；
7. 是否影响旧 `cms-*` 兼容路径。

禁止以演示可见为由跳过：确定性、失败原子性、资源取消、旧回调隔离、真实 WebProjector 和 Service Worker 验证。

## 15. 下一阶段交接

**2026-12-01 实施状态：**[M8.2a1](./M8.2a1-FIELD-RENDER-PUBLISHER-EVIDENCE.md)与其后的 M8.2a2–e 已连续完成，统一结果见 [M8.2 完整实施 Evidence](./M8.2-COMPLETE-RUNTIME-EVIDENCE.md)。[本地 Codex 交接](./M8-LOCAL-CODEX-HANDOFF.md)作为 A1 启动时的历史操作记录保留，不再是下一开发入口。

当前产品体验已由用户手动验证；现行实现与历史验收的差异见 §2、§3.1。结束此阶段前，应把当前 HEAD 的 CI/浏览器结果作为独立记录补上，并明确五条 `flow=2` 视觉降级是否进入下一阶段范围。`+0x98`/像素 parity 是原版证据边界，不可从手动游玩直接推断已证明。

如需正式批准 `ms-*`、FieldPlan、FieldState、Movement 等 ABI，应按 §13 单独审查并同步具体组件规范；历史 Evidence 或用户验收都不能代替该流程。既有 M3–M7.8 回归门不应降低。

2026-11-18–21 的历史本机记录见 [M0-BASELINE-EVIDENCE.md](M0-BASELINE-EVIDENCE.md) 至 [M7.7-BACK-ANIMATION-EVIDENCE.md](./M7.7-BACK-ANIMATION-EVIDENCE.md)。M7.8 记录见 [M7.8-RELEASE-VALIDATION-EVIDENCE.md](./M7.8-RELEASE-VALIDATION-EVIDENCE.md)。既有 M3–M7.7 验收门保持不变；后续实现不得降低其预算断言，也不得宣称未取证的 CMS079 像素 parity。


### 15.1 M8.2 Runtime Architecture Reconciliation

**下一执行入口：** [M8.2 Runtime Architecture Reconciliation & Completion Contract](./M8.2-RUNTIME-ARCHITECTURE-RECONCILIATION.md)。

M8.2 当前实现已建立产品级运行闭环，但需要按既有 M8 总体设计完成一次整体架构校准：统一技能准入、Cast/Impact、目标几何、逐行结果、Mob/Player 受击与物理、权威时间线、反馈锚点、统一世界排序及场景生命周期。此工作必须作为一个完整实施任务执行，不拆成反复的单点补丁核查循环；保留 A1 Publisher、Controls v1、RenderNode v1、现有 PWA 和 M3–M7.8 验收门。ABI 仍未批准，CMS079 Morph/Skill 原素材与像素 parity 仍不得宣称完成。
