# 新对话接续

## 版本提交

用户已要求将现有已验收成果提交为一个本地版本，包含 D1–D8、原地址启动修复及对应证据。以下各验收记录中的“未提交”描述保留为当时状态。固定原实现基线仍为 `84d6b873cb6504afe65f15163bbeb595d68fb889`；验收入口允许该基线的后续提交，并始终相对原基线检查受保护内容和跳过条件。证据文件按原字节入库；测试临时目录及框架子模块内的临时文件不纳入本版本。不推送或远程部署。

## 最新补充：原地址启动空白已修复

原 `127.0.0.1:4174` 会话已查明为完整安装等待期间缺少 UI 反馈；安装与清理随后正常完成。没有清缓存、换来源或改变安装器。产品壳现有启动/失败说明与同地址 Retry；九项专项、同源升级中断/恢复/热刷新、系统 544 项（含 DR-07 补跑）及原新各七流程通过，游戏包与四份运行脚本字节不变。右侧恢复原地址，现场两次刷新通过。详见 [启动修复验收](PWA-STARTUP-20261212.md)。

## 当前交付状态：D1–D8 本地工程验收完成

2026-12-12 已按 [DELIVERY-PLAN.md](DELIVERY-PLAN.md) 连续完成四阶段实施及 D1–D8 本地验收。当前结论与唯一最终清单见 [DELIVERY-ACCEPTANCE.md](DELIVERY-ACCEPTANCE.md)，机器结果和证据位于 `evidence/delivery-20261212/`。不要把下面历史批次的“下一阶段”、未完成接口或百分比重新当作当前待办。

公共定义/双 Registry、Body/Action/持续执行、事实/业务候选、Slot/生命/快照、Transfer/sidecar、PWA 与公开独立宿主均已接入并验收。完整历史套件 680 项跑完：首次 674 通过、3 输入/路径失败、3 Windows 原跳过；三个失败精确恢复重跑全部通过。去重剩余 MSC 175 通过 / 3 原素材跳过。新主链无新增跳过。原新 Chromium 各 7 流程通过，6,249 条非表现内容一致。worker 1,054,385 字节，比原实现减少 358,414 字节；原 +16,384 预算不变。

仍未覆盖六项既有检查：三项缺真实 CMS079 资料，三项 Windows EPERM 符号链接测试；远程 CI、真机、长期 soak、全图/全技能像素认证未执行。不能把这些计为通过，或宣称全量零跳过。原快照/规则/时序/提交顺序未改变；未恢复封存试验。

统一复现命令 `npm run test:delivery`；历史交接原输入与有严格哈希约束的恢复重跑方式见最终报告。全部成果仍在 `design/lrss-msc` 未提交工作树，固定 HEAD 不变；没有推送或远程部署，原工作区和 4173 服务未改，本地预览仍用 4174。

## 历史批次记录（以下均非当前待办）

## 最新批次：逻辑 Portal、独立地图输入与宿主调度

连续完成数值属性转换去重、原逻辑到达与 Camera/Render 投影分离、Up/自动 Portal 决策及原目标解析共用。独立宿主可用不含 Render 树的 `logicalMapInput`，通过 `preparePortalTicks`、`portalOnUp`、`preparePortal` 运行原触发/异步准备/同步发布；旧 Tick 不得覆盖新的 preparing 状态。`npm run lrss:host:portals` 使用明确的原 anchor 场景演示自动离图与 Up 返回，原出生点和默认游戏未改。

122 图 488 个到达/完整表现规划、5,148 次 Up 决策、15 类宿主组合场景、七份原数值转换 84 检查通过。系统 542 / 1 历史跳过，迁移 24，MSC 246 / 3 历史跳过，内容 20，宿主专项 6 通过。构建/原预算/原新浏览器各 7 流程通过，右侧 PWA 显示自由市场。worker 增长 16,010 / 16,384 字节，余量 374 字节。完整范围与证据见 [逻辑 Portal 验收](PORTAL-LOGIC-20261212.md)。十一批仍未提交，没有推送或远程部署。

下一阶段可处理原内容的纯逻辑准入与资源/NPC sidecar 的宿主适配合同，维持原准备失败清理和发布后安装次序。公共 Map/Body/Appearance 定义、双 Registry、完整 MobSkill 能力、动态 Slot、通用业务结果和 Transfer API 仍未闭合。逻辑字段投影不等于独立内容验证或公共定义已完成。

## 前一批：独立宿主跨图、缓存与控制携带

独立宿主接入现有 MapLifecycle/产品缓存策略、Handler residency/准备代次和原 Portal planner；支持异步内容准备、最新源状态交接、拒绝发布与取消、原地图往返及控制携带。生产与独立宿主共用原控制携带函数，数值/时序/提交顺序不变。`npm run lrss:host:roundtrip` 运行原地图往返；`npm run test:host` 覆盖全部四个宿主测试。

新增跨图差分 1,245 Tick / 1,272 检查点、10 异步故障场景和 v5 四类控制携带通过；系统 539 通过 / 1 历史跳过，迁移 24、MSC 246 / 3 历史跳过、内容 20 通过。构建/预算/原新浏览器各 7 流程通过，右侧 PWA ready。worker 增长 16,323 / 16,384 字节，余量 61 字节。完整边界与证据见 [跨图宿主验收](TRANSFER-HOST-20261212.md)。十批修改仍未提交，没有推送或远程部署。

该批提出的纯逻辑到达与 renderRoot 分离、独立宿主自动 Portal 调度已由文首最新批次推进；产品资源发布适配仍待验收，不改原目标选择、移动配置或安装顺序。独立定义/双 Registry、完整 MobSkill 公共能力、动态 Slot、通用业务结果与 Transfer 公共 API 仍未完成。当前宿主不承接 NPC sidecar，不能把逻辑跨图通过写成全迁移接口冻结。

## 前一批：逻辑 Body/Action、持续执行与独立最小宿主

本批连续完成预算/结构重复处理、逻辑身体动作与表现副作用分离、DR-02 resolver 分离和独立宿主主链。`npm run lrss:host` 可运行原规则无渲染宿主；六类 900 Tick 原新差分覆盖 X/V、到期、传送取消、驱散、拒绝发布及重试。宿主不依赖 AdventureSubsystem 或 MapSession，原 PWA 入口不变。

系统 536 通过 / 1 历史跳过，迁移 24 通过，MSC 246 通过 / 3 历史跳过，内容 20 通过。构建/原预算/原新浏览器各 7 项通过，右侧 PWA 已 ready。worker 增长 16,308 / 16,384 字节，余量 76 字节。具体系统/MSC/浏览器验收、证据和完整剩余项见 [主链验收](MAINCHAIN-20261212.md)。不宣称公共 BodyDefinition、双 Skill Registry、动态 Slot 或完整独立 Transfer 已完成。九批修改仍未提交，未推送或远程部署；只使用现有隔离工作区和本地 4174。


工作区：`C:/Users/lithd/.codex/worktrees/isolated-20261211/adventure-island`。分支：`design/lrss-msc`。请在该隔离工作区继续，不要修改 `C:/Users/lithd/Documents/GitHub/adventure-island` 中的其他任务，也不要回到已否决的双图试验。

先阅读 `PORTAL-LOGIC-20261212.md`（最新完整验收批次）、`TRANSFER-HOST-20261212.md`、`MAINCHAIN-20261212.md`、`EXECUTION-WRITES-20261212.md`、`ACTOR-WRITES-20261212.md`、`AVATAR-QUERIES-20261212.md`、`AVATAR-RESIDENCY-20261212.md`、`PORTAL-PREPARATION-20261212.md`、`COMBAT-STATE-20261212.md`、`MAP-LIFECYCLE-20261212.md`、`MAP-EXTRACTION-20261212.md`、`REPAIR-20261212.md`、`AUDIT-20261212.md`，再看 `DESIGN.md`、根目录 `lrss/README.md`、`msc/README.md`。设计文档的旧试验段落已标明失效；用户要求与原游戏实现优先，不能把试验文档中的“产品采用”当作改变玩法的授权。

## 前一批：Tick 到期、驱散与传送取消

- 正式 Tick 的身体/动作写入与 Map-owned 持续攻击作用域已接入；驱散仍保留已接受攻击节点，自然到期仍按原算法取消。传送仅先准备取消候选，跨图发布前复查源授权，原提交/回滚与安装顺序保留。
- 系统回归 535 通过 / 1 历史跳过，迁移 23 通过；新增 330 Tick 原新执行对照、22 场景同图取消顺序对照及跨图授权失效检查。构建/MSC/PWA 成本检查通过，worker 增长 16,376 / 16,384 字节。原新浏览器各 7 项通过，6,249 条非表现内容一致；右侧本地 PWA 已刷新并显示自由市场。
- 本批范围、剩余接口、证据及整体估算见 [执行写入记录](EXECUTION-WRITES-20261212.md)。按设计七类职责加 MSC 迁移的等权粗粒度模型，整体约 50%；不是工时或验收通过率，独立 LRSS 发布条件仍未满足。
- 八批改动仍未提交，没有推送或远程部署；原工作区和原 4173 服务不动，本地预览沿用 4174。

该批提出的 Body/Action、持续执行/业务结果和最小宿主主链已由最新批次推进，见文首。旧非 Combat 入口、完整 Mob 能力、公共定义/Registry、动态 Slot 和通用 Transfer 仍有缺口；预算以最新批次数据为准。

## 前一批：Actor / SkillExecution 准入与受控写入

- 根同步能力生命周期由查询/写入共用；Handler 绑定 residency 与关闭状态，写操作退出或异常后不可重用。无逻辑 Map 的旧地图保留 Handler 约束下的兼容授权，首次 residency 变更后旧授权不可复活。
- 产品 `avatar-skill-admission.mjs` 保留原准入、攻击接入、身体变化取消和表现发布顺序；原 activeCast/攻击状态仍是权威。这里不是整体事务，后续失败不撤销原已完成写入。
- 32 场景固定基线协调对照及授权边界通过；系统回归 534 通过 / 1 历史跳过，迁移 21 通过，构建/MSC/PWA 成本检查通过。原新浏览器各 7 项通过、6,249 条非表现内容一致；右侧 PWA 已显示自由市场。原 worker +16 KiB 门禁未放宽，最终增长 16,326 字节。
- 七批改动未提交、未推送或远程部署。只修改现有隔离工作区，4174 本地 PWA 保留，原工作区及原 4173 服务未修改。详细边界见 [本批记录](ACTOR-WRITES-20261212.md)。

下一批可继续收敛 Tick 到期/驱散及传送取消的受控写入、持续 SkillExecution 与 Actor 状态关联。不要重写原取消传播或提交/回滚次序；原 MapCombatRuntime 低层兼容入口还未统一为强制能力 API。完整公共 API、历史入口统一、显式再次出生仍待处理，四项历史夹具及远程 CI 等未覆盖项保持公开。

## 前一批：Map/Combat 的 Avatar 受控查询

- Handler 将一次同步阶段内有效的查询授权绑定到当前 residency；未知查询、外图、重复使用、阶段退出、离图/返回/关闭均有明确拒绝边界。发布前仍检查绑定和原输入 fingerprint。
- 正式 Combat 的阶段只读取出伤标量、接触几何、私有移动候选及身体种类；产品 `avatar-combat-queries.mjs` 保留原身体/资源/技能选择。输入来自每个私有 Tick，不能改用已提交移动状态。
- 系统回归 534 通过 / 1 历史跳过，迁移 18 通过；针对性战斗 29 通过。四图 1,280 Tick 和 v5 三图 1,920 Tick 当前侧均使用真实 residency 查询授权，与固定原实现一致。构建、MSC 产物和 PWA 成本检查通过；原新真实浏览器各 7 项通过，6,249 条非表现内容一致。右侧本地 PWA 已刷新并显示自由市场；本批最终浏览器证据见 [Avatar 受控查询](AVATAR-QUERIES-20261212.md)。
- 已绑定 Combat map 必须提供查询授权；未绑定的历史低层入口仍有产品兼容适配。接口面向受信任同步宿主，不是安全沙箱或异步业务许可。
- 六批修改仍未提交，没有推送或远程部署，未修改原工作区或原 4173 服务。本地预览继续使用 `http://127.0.0.1:4174/`。

控制事件准入及身体变化取消已由上方最新批次接入受控写入；其余取消与执行阶段能力仍待收敛，保持原 cast/RNG/提交时序，不要把授权当作业务技能批准。完整公共 API、历史入口统一和显式再次出生仍未完成。四项历史夹具缺口、完整历史 npm test、MSC 全套、远程 CI、全图/全技能像素/长期 soak/Android 真机仍未覆盖。

## 前一批：Avatar residency 与最终跨图交接

- Handler 持有 `AvatarResidency`，`avatar.residency` 与 Map 的只读 `avatar` 访问关联同一移动权威；成功离图/关闭使旧访问失效，同图移动不更换参与身份，返回旧 Map 不复活旧访问。绑定不进入地图 runtime/缓存/Slot。
- 根 `prepareHandoff` 协调当前性检查、外部发布和产品有序安装。产品 `portal-handoff.mjs` 保留所有目标、身体、控制、Combat、资源与表现策略；Subsystem 在原 movement 安装位置安装到达记录，原地图/战斗/资源/表现顺序保持。
- 系统回归 533 通过 / 1 历史跳过，迁移 17 通过；新增 17 场景固定基线最终交接对照及 residency/拒绝发布/旧访问/关闭用例。构建、MSC 产物与 PWA 预算检查通过；原新真实浏览器各 7 项通过，6,249 条非表现内容一致。完整浏览器证据与边界见 [Avatar residency 与最终交接](AVATAR-RESIDENCY-20261212.md)。
- 右侧本地 PWA 已重载并显示自由市场，地址仍为 `http://127.0.0.1:4174/`。五批修改未提交，未推送或远程部署，未修改原工作区和原 4173 服务。

正式 Map/Combat 查询已由上方最新批次接入窄能力，Actor/SkillExecution 操作边界仍需继续收敛。现有 residency 只提供只读移动访问；完整公共 Handler/Map/Slot API 未冻结，显式再次出生未实现。四项历史夹具缺口、完整历史 npm test、MSC 全套、远程 CI、全图/全技能像素/长期 soak/Android 真机仍未覆盖。

## 前一批：跨图异步准备生命周期

- 根 `PreparationLifetime` 由 `Handler.transfers` 持有，负责准备代次、取消信号和父 signal 监听释放。产品 `portal-preparation.mjs` 保留内容、技能/NPC 资源、源状态校验、travel 失败与最终提交策略；Subsystem 使用 getter 提供最新权威状态。
- 15 个固定基线异步流程场景对照通过；迁移 13 通过、系统回归 533 通过 / 1 历史跳过。构建、MSC 产物和 PWA 成本检查通过。同图/跨图最终提交函数与固定基线逐字一致；原新真实浏览器各 7 项通过，6,249 条非表现内容一致。
- 本批完整浏览器证据和边界见 [跨图准备生命周期](PORTAL-PREPARATION-20261212.md)。本地 PWA 仍为 `http://127.0.0.1:4174/`；四批修改仍未提交，没有推送或远程部署，未修改原工作区及原 4173 服务。
- 保留各个 await 后原有校验差异，包括旧 NPC 准备迟到的 travel 清理。准备生命周期不是 Avatar residency；不要把它当作完整 Portal/Transfer 公共 API。

基础 Avatar Map 参与关系及同步交接执行器已由上方最新批次提取；受控能力及产品表现安装边界仍需继续收敛。独立公共 API、Actor/SkillExecution 能力及显式再次出生仍未完成。四项历史夹具缺口、完整历史 npm test、MSC 全套、远程 CI、全图/全技能像素/长期 soak/Android 真机仍未覆盖。

## 前一批：已提交战斗状态与阶段驱动

- 根 `CommittedState` 提供预先准备、提交边界安装的状态记录；`createPhaseDriver` 同步运行每 Tick 的私有阶段 frame。产品 `map-combat-state.mjs` 定义原持久字段，`map-combat-phases.mjs` 保留原顺序、时序、随机与技能规则。`MapCombatRuntime` 保留宿主协调接口。
- 原系统回归 533 通过 / 1 历史跳过，迁移 11 通过；构建、MSC 产物及 PWA 成本检查通过。新增原 v5 三图 1,920 Tick 控制技能对照通过；旧四图 1,280 Tick、生命周期三图 14 检查点及 122 图运动对照重新通过；原新真实浏览器各 7 项通过，6,249 条非表现内容一致。
- 本地 PWA 服务 `http://127.0.0.1:4174/` 已在右侧打开；原 4173 服务未动。三批修改仍未提交，没有推送或远程部署。详细范围和本批最终浏览器证据见 [战斗状态与阶段分离](COMBAT-STATE-20261212.md)。
- 仍未验收完整历史 npm test、MSC 全套、远程 CI、123 图逐图浏览器、全技能像素、长期 soak/Android 真机；四项历史夹具缺口保留。

Portal 准备生命周期已由上方最新批次提取；Avatar residency 与细粒度 Actor/SkillExecution 能力边界仍待继续。独立公共 Handler/Map/Slot API 和显式再次出生尚未完成；不要把本次通用状态持有原语当作完整 Combat 领域 API。

## 前一批：逻辑生命周期、缓存交接与表现 sidecar

- 新增根 `MapLifecycle`，持有活动逻辑记录、缓存、修订/关闭及交接候选；产品 `map-lifecycle-policy.mjs` 保留原 Plan/种子/快照/缓存策略，`map-session-presentation.mjs` 管理场景、NPC sidecar 和待处理显示批次。原 MapSession 接口及提交顺序保留。
- 系统回归 532 通过 / 1 历史跳过；迁移 10 通过；构建、MSC 产物和 PWA 成本检查通过。新增原 M8.7 三图 14 个检查点对照；既有四图战斗/122 图运动差分重新通过；原新真实浏览器各 7 项通过。
- 仍未重跑完整历史 `npm test`、MSC 全套、远程 CI、123 图逐图浏览器、全技能像素、长期 soak/真机。四项历史夹具缺口保持未验收。
- 两批改动均仍未提交；未推送、未部署，未修改原工作区。完整范围和证据见 [本批记录](MAP-LIFECYCLE-20261212.md)。

战斗会话的状态持有与私有阶段执行已由上方最新批次分离；Avatar residency/Portal 准备及领域能力仍待继续收敛。当前缓存策略与 NPC schema 保留产品归属；独立公共 Handler/Map/Slot API、显式再次出生仍未完成。

## 上一批：地图候选与 Tick 驱动

在用户指定基线 `84d6b873cb6504afe65f15163bbeb595d68fb889` 后继续实施，当前改动未提交、未推送、未部署。

- 根 LRSS 新增地图候选/执行所有权协调与 TickDriver，原 MapSession、MapCombatRuntime 已接入；原游戏提供 schema、阶段 reducer、规则、缓存和表现发布。
- `Handler.currentMap` 跟随已发布逻辑地图，`slots` 为原 placement/已提交生命的不可变查询；dying 占位、retired 保留原记录。没有实现或启用再生。
- 本批原系统 530 通过 / 1 历史跳过，迁移 8 通过，构建/MSC 产物检查/PWA 资源成本检查通过。固定基线四图共 1,280 战斗 Tick 对照通过；122 图 78,080 步运动对照通过；原新各 7 项真实浏览器流程通过。
- 未重跑完整历史 `npm test` 或 MSC 全套；四项历史夹具缺口、远程 CI、全技能像素、逐图浏览器及长期 soak/真机仍未验收。完整证据与范围见 [本批记录](MAP-EXTRACTION-20261212.md)。

这批提出的逻辑地图/缓存交接与表现 sidecar 分离已由上方最新批次推进。完整公共 Handler/Map/Slot API 尚未冻结；现有适配器接口仍可直接操作兼容 runtime。

## 前一批已完成

- 游戏整体迁入 `projects/world-travel/`；包名、appId、发布地址仍为 Adventure Island。
- 默认 `/` 恢复原 PWA，自由市场、11 NPC、123 图内容保留；旧 `/play`、`/lrss` 返回 410。
- 8 个正式组件模块、9 个历史组件模块迁入根级 `msc/components/`、`msc/legacy/`，包括源码、测试和生成产物。
- 原宿主使用根级 `lrss/Handler`，持有 Avatar 移动状态及原地图/战斗驱动；10 个原运动/调度模块已提取。
- 原随机伤害、CR-01、1500ms 保护、技能时序、NPC、地图缓存及提交回滚保留。自编 HP、固定伤害、替代怪物和复活规则已撤销；试验只封存在 `archive/rejected-lrss-pilot/`。
- 构建输入改为可校验的原 M8.7 Content 快照及现有 FSDB；恢复 120 份地图源文件的原 CRLF 字节合同。框架 pin 为 `069ae58ec8ce11bbbc15a10ad9919d8c0d395d59`。

## 前一批验证（本批增量见上文）

原系统 528 通过/1 跳过；MSC 246 通过/3 跳过；内容 20、入口 14、迁移专项 6、包契约 1、staging 保护 3、渲染浏览器专项 3 均通过。122 张原地图的 78,080 步运动状态与冻结原实现一致，169 份组件/业务模块除导入位置外代码一致。

原新版本各完成 7 项真实浏览器操作：初始安装与 NPC、三条城市往返、Retry、移除旧出口、C/X/V 后保留方向键。未使用定位钩子或修改时钟。证据在 `lrss-msc/evidence/repair-20261212/`，完整本地输出在 `.work/lrss-repair-20261212/`、`.work/original-new-comparison/`。

4 个跳过项需要独立历史夹具或本地转换素材。没有重跑完整历史 `npm test` 到结束，没有宣称 123 图逐图浏览器、全部技能像素等价、长期 soak、Android 真机或远程 CI 已通过。

## 下一阶段

1. 核对 Git 状态与已提交目录，复核当前 LRSS/MSC 设计边界，列出 MapSession/MapCombatRuntime 中可提取的通用能力和必须留在游戏的策略。
2. 继续从原实现逐项提取通用地图/战斗状态与驱动职责，推进独立 Handler/Map/Slot 接口；不要另写游戏、怪物、属性、战斗数值或业务规则。
3. 每次提取都复用原内容和回归，维持候选准备/提交/回滚边界，补充原新对照后再宣称完成。不要为了通过测试刷新原实现快照、修改原摘要或放宽预算。
4. 检查提交后的 CI 路径、框架 pin 和干净构建；修复实际发现的问题。推送、部署和新玩法均未获本次交接授权。

常用命令（仓库根目录）：`npm run build`、`npm run dev`、`npm run check:msc`、`npm run test:migration`、`npm run test:runtime`、`npm run test:msc`、`npm run pwa:verify`、`npm run test:comparison`。完整 `npm test` 包含较慢的历史构建套件，按改动范围选择必要验证，不能把分项通过写成全量通过。

旧“三批完成 / 80%”结论已撤回。报告应明确已完成、待完成、已验证和未覆盖范围，不给无依据的整体百分比。
