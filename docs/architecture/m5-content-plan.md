# M5 内容模块拆分

基线为 [M4 的 a825f096](https://github.com/lithdoo-labs/lrss-msc/commit/a825f09629b057e2e1ba5c8f9a95cbfee5df5e9b)。M5 从 `refactor/m4-presentation` 单独分支实施。M4 的 [双产品验收](https://github.com/lithdoo-labs/lrss-msc/actions/runs/49114691514) 仅作为对照。

## M5.0 依赖核对

`msc/components/ms-map-adapter/src/` 下有 17 个模块。五个投影模块在 M4 已转发到 Presentation。保留原有 11 个地图测试文件和夹具。以下按运行环境划分实现，旧路径继续转导出同一份绑定。

| 批次 | 模块或任务 | 主要消费者和验证 |
| --- | --- | --- |
| M5.1 | `status`、`bounds`、`canonical-json`、`validate` | World Travel 的相机、NPC 计划、技能数据及构建校验。这些纯模块是浏览器入口的第一批导出。 |
| M5.2 | `fsdb-reader`、`hash` | 地图资源构建、碰撞计划、M8.6/M8.7 编译器及离线投影摘要。文件访问、路径解析和同步 SHA-256 仅供 Node 使用。 |
| M5.3 | `resolve`、`depth`、`world-order`、`order`、`batch-planner` 和原 `index` | 解析器依赖 Back 布局和 Obj 动画规则。保留两产品的世界排序语义，区分地图事实、绘制排序及场景装配。 |
| M5.4 | 共享读取、解码、缓存和渲染准备 | 检查手写构建清单、资源所有权、失败回收和旧组件脚本的字节变化。 |
| M5.5 | 双产品构建输入 | 将 Boss Battle 读取的包路径、摘要及 NPC 初始显示数据变成显式输入，消除对 World Travel 私有 NPC 源文件的依赖。 |
| M5.6 | 阶段验收 | 冷构建、双产品隔离、原版对照、Chromium、安装预算及内容准入。 |

## 入口与兼容

- `src/content/index.mjs` 是内部浏览器入口，提供状态、边界、规范 JSON、内容闭包校验、场景解析与世界排序。它不依赖产品、渲染器、Node 内置模块或文件系统。
- `src/content/node.mjs` 提供文件读取和摘要函数。原地图适配器的 `buildMapProjection` 同时读取 FSDB 并生成绘制计划，由 [build.node.mjs](../../src/presentation/projection/map-adapter/build.node.mjs) 提供。M4 的 `project.mjs` 计算同步投影摘要，同样只在离线构建中使用。
- 先通过相对路径使用内部模块。根包的 `exports` 和类型合同保持原样。公开 Content 子路径需要单独审核。
- World Travel 的隔离视图需要同时收集 `msc`、`src/presentation` 和 `src/content`。受限子进程显式列出新目录。冻结版本差分继续从历史提交读取旧文件。

## M5.3 地图与 M5.4 资源

地图解析通过 `resolveMapSceneWithLayout(facts, layout)` 接收 Back 和 Obj 规则。Presentation 的 `resolveMapScene(facts)` 绑定既有规则，`batch-planner.mjs` 根据世界排序键生成绘制批次。两个产品的 Worker 直接导入 Content 的排序实现。旧地图模块仅保留转导出。

`src/presentation/resources/` 管理共享读取、解码和位图租用，`src/presentation/rendering/` 负责渲染准备和绘制协调。旧模块和新入口共享同一对象。手写构建清单从新路径读取实现，Mob 和 NPC 构建仅恢复原脚本的来源注释。七份脚本均须通过 `--check`。

## M5.5 双产品构建输入

World Travel 的完整 WZ 构建在内容准入、安装验证和两次 payload 摘要比对后写出 `source-build.json`。默认目录为 `projects/world-travel/.work/source-build/out/`。自定义 `--out` 只改变报告和夹具位置。产物路径均以 `projects/world-travel/` 为基准。

| `steps.product` 字段 | 用途 |
| --- | --- |
| `pathBase` | 固定为 `world-travel-root` |
| `payloadPath`、`payloadSha256` | 原始安装包 `dist/adventure-island-installation-bundle.json` 及其字节摘要 |
| `freeMarket.formatVersion`、`freeMarket.path` | 版本 1，文件为 `dist/free-market-input.json` |
| `freeMarket.sha256`、`freeMarket.fieldSha256` | 整份输入和内含的已准入地图原文分别计算 SHA-256 |

自由市场输入包含源视图戳、安装包摘要、原始字段和由 World Travel 生成的初始 NPC 节点与排序键。Boss Battle 在[读取输入](../../projects/boss-battle/scripts/product-input.mjs)时复查路径边界、版本、来源、准入、确定性、摘要和显示数据。缺失或发生漂移时终止构建。旧报告及 `--payload-only` 输出不具备这些字段。切换分支后须重新生成完整输入。运行时和站点只使用各自的安装产物。

## M5.6 验收

- [快速检查](../../.github/workflows/presentation-fast.yml)执行七份脚本字节检查、地图回归和 `npm run test:migration`。小型替代包配合真实自由市场地图可独立验证路径、输入损坏与 11 个 NPC 的初始状态。
- [双产品工作流](../../.github/workflows/pwa-ci.yml)在全新工作区执行 World Travel 的 `node --max-old-space-size=6144 scripts/source-build/build.mjs --no-cache --parser-checkout "$WZ_PYTHON_CHECKOUT"`，按工作流设置已固定的解析器、压缩库及 LoomRealm 环境。随后从仓库根执行 `node projects/boss-battle/scripts/build.mjs`，复验构建报告、历史夹具、原版对照、真实 Chromium、安装预算和双产品共存。
- [PR #88](https://github.com/lithdoo-labs/lrss-msc/pull/88) 记录每个提交的验收结果。按提交核对 `product-evidence` 中两份报告、自由市场输入、成本与浏览器对照结果。`qualified-products` 保存已验收的 staging 和报告。重新构建需要原始安装包。分支验收不签名或发布。

## 迁移对照与回滚

`tests/content/content-compat.test.mjs` 的期望值取自 M4 的合成 FSDB。逐项比较投影摘要与校验结论，避免把投影相同的损坏行和空组误判为同一种结果。保留来源行序、资源版本、缺失和空组语义。不得因迁移刷新 WZ、FSDB 或历史快照。

每个批次保留独立提交。若结果出现偏差，按逆序回退受影响批次及其后续依赖，连同源码视图、入口和权限路径一起还原。使用同一组合成夹具复验，再执行阶段集成检查。
