# LRSS-MSC 目录迁移进度

**集成分支**　`integrate/m1-m8-acceptance`

**代码基线**　`main@c7efe956ce2ce79f679a2162754052126eebd600`

**已验收代码**　`refactor/m8-cleanup@851bfd04be0a6bcbc087f60ea8753a834eaae21f`。M3–M8 的最终布局已通过 [WZ 双产品、Chromium 与 Android Debug 验收](https://github.com/lithdoo-labs/lrss-msc/actions/runs/49133941400)。本集成分支补回文档分支的历史预审，并记录最终证据。

[最终验收记录](../acceptance/m1-m8-acceptance.md)列出实际检出提交、Git tree、测试统计、跳过项补验和产物摘要。[集成说明](../acceptance/m1-m8-integration.md)说明分支冲突与主线发布影响。M2 的 Presentation 公共入口仍未交付，Content 与 LoomRealm 公共子路径继续保留为后续候选。

## 阶段状态

| 阶段 | 已交付内容 | 当前结论 |
| --- | --- | --- |
| M1 基线审计 | 基线、依赖边界、兼容合同和迁移计划 | 已记录，当前结论以本表为准 |
| M2 稳定入口 | 根包及 Simulation 的运行时、类型、对象身份与边界测试 | 部分完成。Presentation 公共入口尚未实现，其他候选子路径也未发布 |
| M3 Simulation | Movement、Actor、Contracts、Map、Skills、Orchestration 迁入 `src/simulation/` | 代码迁移完成。原独立分支 L1 通过，最终布局的运行时、宿主与双产品回归在 M8 通过 |
| M4 Presentation | 七个组件及共享资源、绘制与投影职责迁入 `src/presentation/` | 已完成目录迁移，原 M4 和最终 M8 的组件及浏览器验收通过 |
| M5 Content | 浏览器内容模型、Node 读取、地图装配和跨产品构建输入 | 内部入口与构建隔离完成，M5 及最终 M8 双产品 CI 通过 |
| M6 World Travel | Portal、Map、Avatar、Combat、NPC、Presentation 和离线装配按领域分组 | 已完成，M8 的真实数据、逻辑宿主、原版差分和 Chromium 回归通过 |
| M7 工程目录 | tools、tests、docs、examples、Android 壳和 LoomRealm 子模块位置 | 已完成，清理前干净检出与最终两款 Android Debug 构建通过 |
| M8 兼容清理 | 41 个旧路径、旧命令及隔离视图兼容副本清理 | 已完成，最终快速检查和完整 PR CI 通过。仍使用的公开入口与地图兼容层保留 |

本表记录集成代码的验收范围。M3 独立分支未新增一次单独的 L2 运行，M8 的通过结果对应其最终集成布局。签名发布、正式部署、Android 真机和长时 soak 均不包含在此次 PR 验收中。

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

根包 `lrss-msc` 与 `lrss-msc/simulation` 均使用 `src/simulation/index.mjs` 和 `src/simulation/index.d.ts`，历史 `lrss/index.mjs` 与 `lrss/index.d.ts` 转发到同一实现。产品仍使用经过验证的相对导入，产品工作区尚未声明核心包依赖，不能把根包的自引用测试当作产品裸包解析验收。

| 候选子路径 | 实际状态 | 继续实施的内容 |
| --- | --- | --- |
| `lrss-msc/presentation` | 原 M2 计划中的表现入口尚未实现 | 选定真实导出、定义类型与副作用边界，验证浏览器依赖闭包、两个产品工作区和隔离源码目录的解析 |
| `lrss-msc/content` | 已有浏览器可用的内部 `src/content/index.mjs`，未加入 package exports | 明确公共数据合同、类型与兼容范围后公开 |
| `lrss-msc/content/node` | 已有 Node 专用 `src/content/node.mjs`，未加入 package exports | 为读取和摘要能力定义公共类型，并验证 Node 与浏览器入口隔离 |
| `lrss-msc/loom-realm` | 共享适配层尚未从产品装配中提取 | 有实际共用行为时提取并验证，保留产品规则归属 |

暂缓公开上述子路径是实施中的范围选择。后续仍需完成相应的合同设计、消费者解析与运行环境测试。目录迁移和真实产品验收的通过，不会自动扩大公开 API。

## 历史批次记录的阅读方式

以下 M3–M6 记录保留当时的路径、阶段状态和命令，以便复核历史提交。其中的旧入口和“待验证”描述不代表最终集成状态。当前命令见根 `package.json`，当前状态见上表，M7、M8 的最终执行结果见[验收记录](../acceptance/m1-m8-acceptance.md)。

[补回的 M4 预审](m4-presentation-plan.md)来自文档分支 `245b41fd` 的两个后续提交，其组件盘点保留，最终进度使用本表。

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

M8 已执行源码图和路径消费者复核、源码迁移及完整产品 CI。公开子路径仍按本文件 M2 表列明，原始审计清单保留供追溯。
