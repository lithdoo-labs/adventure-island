# Map/Combat 的 Avatar 受控查询

日期：2026-12-12。沿用隔离工作区 `C:/Users/lithd/.codex/worktrees/isolated-20261211/adventure-island`、分支 `design/lrss-msc`；原新对照固定为 `84d6b873cb6504afe65f15163bbeb595d68fb889`，不刷新原实现或内容快照。

## 本批范围

在基础 residency 上接入正式整 Tick Combat 路径。依据 ADR-003/006 的唯一移动权威和设计第 28 节的取值时点约束，Map/Combat 只查询当前 Avatar 私有 Tick 的必要事实，不把阶段执行权变成对整个 Avatar/表现状态的持有权。

- 根 `createActorQueries` 持有创建时确定的查询集合及目标 Map。授权只能同步使用一次；调用未知查询、外图使用、阶段退出后继续调用、重复执行均拒绝。异常也关闭可执行查询视图。
- Handler 的 `prepareAvatarQueries` 将授权关联到当前 residency。离图、关闭或离图后返回使旧授权失效；发布前仍可单独检查绑定有效性，不需要重新执行已经消费的查询。
- 产品 `avatar-combat-queries.mjs` 定义四个窄查询：出伤所需的场景/身体种类/变身计时与当前位置、接触帧/数字锚点/扫掠运动事实、当前私有移动候选、身体种类。完整 presentation、FieldState、技能资源和 Avatar 模板保留在产品投影适配器中。
- 正式宿主在每个 playerStep 已计算运动和身体相位后，以原输入创建授权。Combat 阶段只接收 readiness/bodyChanged 等 gate 与查询视图；不再直接读取原 presentation、fieldState、avatar、skillPlan 或 visuals。
- 已有 residency 的 Combat map 必须有 Avatar 查询授权。MapCombatRuntime 在原输入 fingerprint 位置校验绑定，发布前再次校验；原 movement/presentation/fieldState fingerprint 内容仍保留。
- 未绑定 Handler 的独立旧测试/适配器走同一产品查询投影的兼容入口，不伪造 residency。历史 ContactRuntime 和低层独立入口未在本批统一成强制公共能力 API。

## Actor 与执行阶段的边界

最重要的取值时点保持原样：查询的是本 Tick 私有候选，不能把 `Map.avatar.movement` 的已提交值替换进去。一个批次的后续 Tick 仍使用前一私有 Tick 的结果，未发布的接触/击退/控制决策不会泄漏为已提交状态。

出伤阶段只拿原 PlayerAttackRuntime 实际读取的标量；接触阶段调用产品原身体帧选择，再把几何事实交给 Map 构造原怪物候选；完成阶段读取身体种类决定原驱散逻辑。原阶段顺序、20ms、攻击节点、RNG、控制时长和效果序号不变。根查询模块不认识这些产品字段或规则。

`selectAvatarContactInput` 与 `buildMapContactTickInput` 仅将原 buildContactTickInput 拆成玩家几何与地图候选两部分；旧入口保留调用顺序和返回结构。接触选择计算语句、玩家扫掠值、怪物候选计算及控制处理函数已核对固定基线。

查询不拥有 cast、不会推进技能、不会提交 movement，也不提供伤害/取消/资源释放权限。原 SkillExecution/cast 仍由既有产品状态持有；本批收敛的是读取界面，不声称完整 Actor/SkillExecution 能力或阶段业务许可已经完成。

本接口仍供受信任的同步适配器使用，不是针对恶意调用方的安全沙箱；查询结果的不可变/身份合同由产品投影及原状态模块保证。创建授权不是异步业务批准，不能跨 await 使用它替代最终提交校验。

## 验收范围

新增中性用例：私有投影与已提交位置不同、查询集合固定、外图/未授予查询拒绝、一次使用、异常后失效、发布时可检查绑定、离图/返回/关闭使旧授权失效。

新增产品用例：绑定地图拒绝缺少授权、查询中途抛错不安装、重复使用拒绝、外部发布拒绝后同一已准备候选可按原规则重试、原输入编辑 stale 检查、离图后发布拒绝和窄出伤字段。既有固定基线四图/v5 三图对照的当前侧全部改为真实 Handler residency 授权，原侧继续执行固定原代码；未改对照的玩法、数值或状态断言。

本批完整验证结果：

- `npm run test:runtime`：534 通过、0 失败、1 历史夹具跳过。正式宿主先独立运行 88 通过 / 1 跳过；针对性 Combat/Contact 为 29 通过，二者均包含在全系统结果中，不重复累计。
- `npm run test:migration`：18 通过；122 图 78,080 步运动、生产依赖及原 worker +16 KiB 门禁通过，未放宽预算。
- 当前侧使用 residency 查询授权的四图 1,280 Tick、v5 三图 1,920 Tick 对照通过；已有生命周期三图 14 检查点、异步准备 15 场景、最终交接 17 场景重新通过。
- `npm run build`、`npm run check:msc`、`npm run pwa:verify` 通过；123 图 / 7,626 资源交接组合、框架 pin 与 MSC 产物保持原合同。
- `npm run test:comparison`：原版与当前版在 Chromium 153.0.8010.12 各通过 7 项真实流程：安装/11 NPC、三条城市往返、Retry、旧出口、C/X/V 后方向保持。6,249 条非 Presentation Content 一致；未替换时钟或使用运行时定位钩子。
- 右侧 PWA 已重载并显示自由市场；product/presentation 为 ready，renderer 为 installed。
- 原接触帧选择、扫掠几何、怪物候选及控制函数源码核对通过，阶段执行器不读取完整 Avatar 状态；原快照、内容、MSC、玩家出伤算法和预算门禁未改写。`git diff --check` 通过。

证据：[本批目录](evidence/avatar-queries-20261212/)、[绑定查询的战斗对照](evidence/avatar-queries-20261212/combat-comparison.json)、[控制技能对照](evidence/avatar-queries-20261212/control-comparison.json)、[浏览器对照](evidence/avatar-queries-20261212/comparison.json)、[验证清单与摘要](evidence/avatar-queries-20261212/verification.json)。CI 仅追加本批 JSON 收集路径，未执行远程 CI。

## 剩余边界

下一步仍需收敛 Actor/SkillExecution 的受控操作、准入/取消及写入能力；基础查询授权不代替这些机制。完整公共 Handler/Map/Slot API、未绑定历史入口、表现查询与显式再次出生仍未全部完成或启用。

四项历史夹具缺口保留；完整历史 npm test、MSC 全套、远程 CI、123 图逐图浏览器、全技能像素、长期 soak、Android 真机不由本批有限验收替代。

本地 PWA 继续使用 `http://127.0.0.1:4174/`。六批修改均未提交，没有推送或远程部署，未修改原工作区和原 4173 服务。
