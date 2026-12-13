# LRSS-MSC 目录迁移进度

**当前分支**　`refactor/m8-cleanup`

**代码基线：** `main@c7efe956ce2ce79f679a2162754052126eebd600`  
**当前阶段**　[M8 兼容清理](m8-cleanup.md)。清理前的双产品干净检出已通过。清理后以 [PR #91 最新提交的检查](https://github.com/lithdoo-labs/lrss-msc/pull/91/checks)为准。
**总原则：** 先审计、再建立稳定入口、再按责任域迁移；不把目录移动与行为重构合并。

## 阶段状态

| 阶段 | 目标 | 状态 | 允许修改范围 | 完成门槛 |
|---|---|---|---|---|
| M1 基线审计 | 记录仓库结构、依赖边界、公开合同和迁移不变项 | **完成** | 仅架构文档 | 基线 SHA、关键入口、构建/测试约束、兼容合同和依赖风险有记录 |
| M2 稳定入口 | 新增已验证的 Simulation 子路径；Presentation/Content 在 ABI 未批准前不公开空壳入口 | **部分完成** | 仅入口、exports、类型和边界测试；不移动实现 | Simulation 新旧入口同一实现；类型与产品自引用解析正确；Presentation/Content 有正式合同后另行启用 |
| M3 Simulation | 将 LRSS 实现按领域迁入 `src/simulation/` | **代码迁移完成（M3.1–M3.7）；L1 通过，L2 待阶段验收** | 已完成领域迁移、兼容转导出、source-view 与入口测试 | 各批次 L1 已通过；阶段 L2 尚待执行 |
| M4 Presentation | 将正式组件迁入 `src/presentation/` | **M4.1–M4.6 完成，[L1](https://github.com/lithdoo-labs/lrss-msc/actions/runs/49114691518) 与 [L2](https://github.com/lithdoo-labs/lrss-msc/actions/runs/49114691514) 通过** | 按组件批次迁移，逐项更新 builder、test glob、source-view | 标签、逻辑键、classic artifacts、双产品回归保持 |
| M5 Content | 拆分内容模型、Node FSDB reader、验证及共享构建产物 | **M5.0–M5.5 已实施，[M5.6 双产品 CI 通过](https://github.com/lithdoo-labs/lrss-msc/actions/runs/49123194879)** | content/tools/build contracts | Browser/Node 边界通过；Boss Battle 不再导入 World Travel 私有 NPC runtime 实现 |
| M6 World Travel | 以 Portal 试点后按领域整理产品内部 120 个直属模块 | **M6.0–M6.7 已实施，92 项定向检查通过，完整回归由 M8 覆盖** | 产品源码、脚本和测试引用 | 无绘制宿主、Portal/地图/战斗/NPC/浏览器行为不变 |
| M7 工程目录 | 整理 tools/tests/docs/delivery，最后迁 LoomRealm Submodule | [已迁移](m7-engineering.md)，M8 清理前干净检出已通过 | 工程路径、CI、Submodule path | 干净检出构建；gitlink SHA 不变；发布链路和测试集合不变 |
| M8 兼容清理 | 移除无消费者的旧内部路径和命令别名 | [清理与保留项](m8-cleanup.md)，合并前复核最终 CI | 旧路径/别名清理 | 全消费者搜索、双产品 CI、公开 v1 API 兼容 |

## 批次执行模板

每个实施 PR 必须填写：

- 阶段/批次：
- 起始基线 SHA：
- 变更提交 SHA：
- 旧路径与新路径：
- 直接消费者：
- 动态路径/字符串路径消费者：
- 生成器、glob、CI、workspace 更新：
- 行为不变证据：
- 执行命令与结果：
- 新增/删除/跳过测试：
- 产品身份/内容摘要/构建预算影响：
- 回滚提交或步骤：
- 未解决风险：

## M1 交付物

- [迁移基线](migration-baseline.md)
- [依赖地图](dependency-map.md)
- [兼容合同](compatibility-contract.md)
- [核心架构与目录迁移提案](core-layout.md)

## M2 决策与当前状态

- 已启用 `lrss-msc/simulation`，运行时与类型均转发到现有 `lrss/` 实现，不复制代码。
- 根 `lrss-msc` 导出保持不变，现有产品 import 不迁移。
- `lrss-msc/presentation` 暂不启用：MSC README 明确当前组件为候选实现/NOT APPROVED/不是冻结 ABI，且组件内部模块不是一致的稳定组件入口。先完成 M4 的组件合同与入口盘点，再公开子路径。
- `lrss-msc/content` 与 `lrss-msc/content/node` 暂不启用：目前没有独立于产品构建流程的完整、稳定、纯浏览器内容模型 API；FSDB reader 也不应被误暴露为 browser-safe。M5 已建立内部入口。公开子路径仍需单独审核。
- `lrss-msc/loom-realm` 暂不启用：框架适配尚未从产品装配中提取，避免把产品内部路径伪装成稳定公共 API。
- 不创建空模块或虚假类型声明来满足目录形状；未启用的子路径应当解析失败，而不是返回没有能力的空对象。

## M3.1 Movement 迁移记录

- 已将 10 个 Movement 实现文件从 `lrss/movement/` 移至 `src/simulation/movement/`，保留原路径为 `export *` 兼容转导出。
- M3.2 已将 Actor/Residency 领域的 7 个模块移至 `src/simulation/actor/`：Actor、能力授权、Queries、Writes、AvatarResidency、CommittedState、PreparationLifetime；旧路径保留兼容转导出。
- 新旧 Movement 路径应导出同一函数对象；`tests/entrypoints.test.mjs` 增加对象身份检查。
- World Travel 隔离 Source View 已加入 `src/simulation/` 共享源码树，确保构建隔离视图不会漏掉新实现。
- 文件内容未改写，Movement 算法和内部同目录相对导入保持原样。
- M3.1 快速 CI 首次失败，原因是测试导入 World Travel 构建预算模块时需要 LoomRealm 子模块文件，而快速工作流原先未 checkout submodules。工作流已修正为 `submodules: true`，并增加 migration 分支 push 触发；第二次运行已确认子模块 checkout 正常，Actor/Movement 兼容身份测试及 122 地图逐 Tick 差分通过；但迁移 worker bundle 测试需要 LoomRealm workspace 的构建产物（`@loomrealm/subsystem`、`@loomrealm-game/common-controls` 等 dist）。快速工作流已补上固定子模块 npm install 和与正式 CI 相同的框架包构建步骤；第三次运行待确认。
- M3.2 已追加到同一 M3 分支，尚未通过 L1 验证。source-view stamp 会因纳入新路径而变化，这是路径集合变化，不代表 FSDB 内容变化。

## M3.3 Contracts / Execution 迁移记录

- 已将 `definitions.mjs`、`business-result.mjs`、`population.mjs`、`skill-registry.mjs` 迁至 `src/simulation/contracts/`。
- 已将 `skill-execution.mjs`、`action-state.mjs` 迁至 `src/simulation/execution/`。
- 原 `lrss/` 路径保留兼容转导出，现有根入口及产品导入不变。
- `tests/entrypoints.test.mjs` 已增加新旧六个模块的导出名称和对象身份断言。
- 未改变定义校验、Population 生命周期、Skill 注册/执行、Action 时钟语义。
- 本批待 L1 快速 CI 验证；完整 M3 阶段门禁仍需在 M3.7 执行。

## M3.4–M3.6 迁移记录

### M3.4 Map / Tick
- `map-runtime.mjs`、`map-lifecycle.mjs`、`phase-driver.mjs`、`tick-driver.mjs` 已迁入 `src/simulation/map/`。
- 原 `lrss/` 路径保留转导出；未改变候选准备/提交、生命周期、Tick 时钟或阶段顺序。

### M3.5 Skill domain
- Skill Registry 从 contracts 进一步归类到 `src/simulation/skills/skill-registry.mjs`。
- Skill Execution 从 execution 归类到 `src/simulation/skills/skill-execution.mjs`。
- `src/simulation/contracts/skill-registry.mjs` 与 `src/simulation/execution/skill-execution.mjs` 保留过渡转导出；原 `lrss/` 路径亦保留兼容转导出。
- Action state 继续位于 `src/simulation/execution/`，因为它是通用 Action 时间状态，不是 Skill Registry。

### M3.6 Orchestration
- `handler.mjs`、`host.mjs`、`handoff.mjs` 已迁入 `src/simulation/orchestration/`。
- Handler 的内部导入已指向新的 Actor、Movement 目录；Host 指向 contracts 定义。
- 原 `lrss/` 路径保留兼容转导出，根入口暂时继续通过旧路径，避免一次性改变公共解析。

### M3.4–M3.6 验证
- `tests/entrypoints.test.mjs` 增加 Map/Tick、Skill 和 Orchestration 新旧模块导出身份断言。
- M3.3 对应的 Simulation fast checks 已通过（Run `49094341412`）。
- M3.4–M3.6 的最新代码尚待新一轮 L1 fast checks；M3 完成前仍需 L2 阶段回归。

## M3.7 稳定入口收敛记录

- `src/simulation/index.mjs` 已从转发旧根入口改为直接聚合 `actor`、`contracts`、`execution`、`map`、`movement`、`orchestration`、`skills` 的唯一实现。
- `src/simulation/index.d.ts` 已承载完整 LRSS v1 类型合同。
- 根包 `lrss-msc` 的 `.` 与 `./simulation` exports 现在都指向同一份 `src/simulation/index.mjs` 和 `src/simulation/index.d.ts`。
- `lrss/index.mjs` 与 `lrss/index.d.ts` 降为历史兼容转导出；其他旧 `lrss/` 模块路径同样只保留兼容转导出，不再保留第二份实现。
- `tests/entrypoints.test.mjs` 增加根包、simulation 子路径、canonical source entry 与 legacy entry 的导出集合及对象身份断言。
- `lrss/README.md` 已说明旧目录只用于兼容；公共合同仍保留原文档路径，避免断开历史链接。
- 本批没有删除兼容路径，没有改变 v1 API 名称、类型语义、Tick/Movement/Map/Actor/Skill 行为或产品 import。
- L1 已通过：Run `49096147511`，`npm run test:migration` 与 `npm run test:entrypoints:types` 均成功；该运行包含 122 张地图逐 Tick 差分和新旧入口身份测试。
- M3.7 代码迁移与入口收敛完成；M3 整体仍需 L2 原运行时/双产品集成验收。

## M4.1–M4.6 Presentation 迁移与验收

- 分支 `refactor/m4-presentation` 从 M3 的 `704cba17` 开始。[M4.1 记录](m4.1-migration-record.md) 只描述第一批。七个浏览器产物在 [947dbc88 的 L1](https://github.com/lithdoo-labs/lrss-msc/actions/runs/49104245708) 通过检查，与 M3 的 Git 文件内容相同。
- 七个组件及各自的测试、构建器和浏览器脚本移到 `src/presentation/components/`。Field 与 Avatar 的资源和渲染辅助模块仍随组件维护。五个地图投影模块移到 `src/presentation/projection/map-adapter/`，原模块转导出相同对象。FSDB 读取、地图事实和内容校验留给 M5。
- 两个产品都从新目录读取浏览器脚本。未改动两个 `presentation.json` 的键及顺序、标签、WZ / FSDB、冻结基线或 LoomRealm 提交。旧组件目录为 Git 符号链接，仍有消费者依赖它们。检出时需支持符号链接。隔离构建只校验这些链接的目标，写入普通脚本和转导出模块，避免复制一份有不同相对路径的实现。
- `npm run test:msc` 分别发现新组件和原地图适配器的测试，避免通过目录链接重复运行。新增 `tests/presentation-layout.test.mjs`，检查隔离视图中的产品脚本、对象身份和链接处理。未删减既有用例。
- M4 的 L2 使用 [双产品工作流](../../.github/workflows/pwa-ci.yml) 的 `products` 作业。它在 PR 中从 WZ 重建并检查 World Travel 和 Boss Battle，执行原版对照、Chromium、安装预算和共存回归。结果随提交记录在 [PR 检查页](https://github.com/lithdoo-labs/lrss-msc/pull/87/checks)。Android 签名和发布不属于本次检查。M3 独立分支的验收仍单列。
- 若需回滚，按相反顺序还原 PR #87 的路径、脚本和兼容入口，回到 M3 起点，再用空缓存复验。保留冻结基线、内容准入记录与失败日志。

## M5.0–M5.2 内容模型与 Node 读取

- 迁移起点为 [M4 a825f096](https://github.com/lithdoo-labs/lrss-msc/commit/a825f09629b057e2e1ba5c8f9a95cbfee5df5e9b)。[依赖盘点与批次计划](m5-content-plan.md) 记录 17 个原地图适配模块的职责。
- 浏览器通过 [内部内容入口](../../src/content/index.mjs) 使用地图状态、边界、规范 JSON 与内容闭包校验。[Node 入口](../../src/content/node.mjs) 提供 FSDB 文件读取与同步摘要。保留六个历史模块的导出，没有增加 npm 子路径。
- World Travel 的隔离源码视图和受限测试进程已纳入 `src/content`。原合成夹具的八组结果锁定在 `tests/content-compat.test.mjs`。通过 `npm run test:migration` 验证新旧对象身份、两个产品的浏览器依赖图及隔离构建。地图适配器回归使用 `node --test --test-concurrency=2 msc/components/ms-map-adapter/test/*.test.mjs`。

## M5.3–M5.6 地图装配、资源与双产品验收

- [M5.3 地图解析与排序](https://github.com/lithdoo-labs/lrss-msc/commit/9680db47a386756fe51fadfc6408124704b6d773) 把世界排序和场景解析移到 Content。Presentation 提供 Back 与 Obj 布局规则并负责分批绘制。旧适配器的 17 个文件全部转导出，保留原测试及八组 M4 对照。
- [M5.4 共享资源](https://github.com/lithdoo-labs/lrss-msc/commit/9241b6eed4deb2825dc795b1b5cf8ad5f72754f9) 将读取池、解码所有权、渲染资源服务、绘制协调和渲染准备移出组件目录。组件入口仍指向同一份对象。七份浏览器脚本按字节检查。
- [M5.5 双产品输入](https://github.com/lithdoo-labs/lrss-msc/commit/cdd3affb39876cc4bb0f1483aa159f8584bb6877) 明确包路径、版本与摘要。World Travel 导出已准入的自由市场地图和 NPC 初始显示。Boss Battle 独立校验，跨产品逐 Tick 对照放在测试层。
- M5.6 执行 [PR #88 检查](https://github.com/lithdoo-labs/lrss-msc/pull/88/checks)。快速检查覆盖组件、地图和构建合同。双产品作业覆盖 WZ 冷构建、历史夹具、原版对照、Chromium、共存和安装预算。验收结果以该 PR 最新提交的两个工作流为准。此分支不触发 Android 或上线发布。

## M6.0–M6.7 World Travel 产品内部目录

- 两个宿主入口和生成的准入文件留在地图子系统根目录，117 个内部文件保留文件名并按领域迁移。两款产品继续各自装配，公开 API、LoomRealm gitlink 和内容锁未变。
- [M6 记录](m6-world-travel.md)列出分批提交、依赖和直接读文件的消费者。90 个基线用例与两个新用例已在本地通过。浏览器打包依赖图已加入 `test:migration`，连同整套 WZ、双宿主、双产品和浏览器回归在 M8 运行。

## M1 审计时尚未完成的事项（历史记录）

- 未生成完整 AST/动态 import 机器依赖图；
- M2 已启用 Simulation 子路径；Presentation/Content/loom-realm 子路径仍待合同审查；
- 未对全仓库每个路径字符串做消费者闭包证明；
- 未执行任何源码目录迁移；
- 未运行本轮完整产品 CI。

以上事项必须在对应实施阶段前完成或纳入该阶段的验收证据。