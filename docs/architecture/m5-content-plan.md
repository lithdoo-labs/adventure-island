# M5 内容模块拆分

基线为 [M4 的 a825f096](https://github.com/lithdoo-labs/lrss-msc/commit/a825f09629b057e2e1ba5c8f9a95cbfee5df5e9b)。M5 从 `refactor/m4-presentation` 单独分支实施。M4 的 [双产品验收](https://github.com/lithdoo-labs/lrss-msc/actions/runs/49114691514) 仅作为对照。

## M5.0 依赖核对

`msc/components/ms-map-adapter/src/` 下有 17 个模块。五个投影模块在 M4 已转发到 Presentation。保留原有 11 个地图测试文件和夹具。以下按运行环境划分实现，旧路径继续转导出同一份绑定。

| 批次 | 模块或任务 | 主要消费者和验证 |
| --- | --- | --- |
| M5.1 | `status`、`bounds`、`canonical-json`、`validate` | World Travel 的相机、NPC 计划、技能数据及构建校验。浏览器入口只组合这些纯模块。 |
| M5.2 | `fsdb-reader`、`hash` | 地图资源构建、碰撞计划、M8.6/M8.7 编译器及离线投影摘要。文件访问、路径解析和同步 SHA-256 仅供 Node 使用。 |
| M5.3 | `resolve`、`depth`、`world-order`、`order`、`batch-planner` 和原 `index` | 解析器依赖 Back 布局和 Obj 动画规则。保留两产品的世界排序语义，区分地图事实、绘制排序及场景装配。 |
| M5.4 | 共享读取、解码、缓存和渲染准备 | 检查手写构建清单、资源所有权、失败回收和旧组件脚本的字节变化。 |
| M5.5 | 双产品构建输入 | 将 Boss Battle 读取的包路径、摘要及 NPC 初始显示数据变成显式输入，消除对 World Travel 私有 NPC 源文件的依赖。 |
| M5.6 | 阶段验收 | 冷构建、双产品隔离、原版对照、Chromium、安装预算及内容准入。 |

## 入口与兼容

- `src/content/index.mjs` 是内部浏览器入口，提供状态、边界、规范 JSON 和内容闭包校验。它不依赖产品、渲染器、Node 内置模块或文件系统。
- `src/content/node.mjs` 提供文件读取和摘要函数。原地图适配器的 `buildMapProjection` 同时读取 FSDB 并生成绘制计划，仍由离线装配层提供。M4 的 `project.mjs` 计算同步投影摘要，同样只在离线构建中使用。
- 先通过相对路径使用内部模块。根包的 `exports` 和类型合同保持原样。公开 Content 子路径需要单独审核。
- World Travel 的隔离视图需要同时收集 `msc`、`src/presentation` 和 `src/content`。受限子进程显式列出新目录。冻结版本差分继续从历史提交读取旧文件。

## 迁移对照与回滚

`tests/content-compat.test.mjs` 的期望值取自 M4 的合成 FSDB。逐项比较投影摘要与校验结论，避免把投影相同的损坏行和空组误判为同一种结果。保留来源行序、资源版本、缺失和空组语义。不得因迁移刷新 WZ、FSDB 或历史快照。

每个批次保留独立提交。若结果出现偏差，按逆序回退受影响批次及其后续依赖，连同源码视图、入口和权限路径一起还原。使用同一组合成夹具复验，再执行阶段集成检查。
