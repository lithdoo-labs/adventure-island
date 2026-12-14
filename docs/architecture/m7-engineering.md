# M7 工程目录

基于 [M6 9a85701d](https://github.com/lithdoo-labs/lrss-msc/commit/9a85701d271991d179fef6a7db351b3817f3fa7c)。产品的系统、组件与测试仍可就近维护。根目录的工具和测试按用途组织。

| 批次 | 迁移 | 直接消费者与后续影响 |
| --- | --- | --- |
| [M7.0](https://github.com/lithdoo-labs/lrss-msc/commit/64bc0164deeab00e0eaf081ff56b62ea395a47da) | World Travel 命令行参数移入 [test-suites.mjs](../../projects/world-travel/scripts/test-suites.mjs) | 产品测试、源码构建回归、冻结运行时、历史交付验证从同一目录展开清单 |
| [M7.1](https://github.com/lithdoo-labs/lrss-msc/commit/c9a51614ea11c2ad8d4c8519ca48cc3f8aa20e6c) | 根 `scripts/` 移入 `tools/{components,content,testing,verification,pwa,pages}/`，根 `tests/` 中的用例归入 `architecture`、`integration`、`regression`、`content`、`delivery` | npm、工作流、Python 发现、动态导入、类型样例和发布装配。保留 `tests/fixtures` 与 `tests/helpers` |
| [M7.2](https://github.com/lithdoo-labs/lrss-msc/commit/508bf17d62b3910e6e7452b51ea7788dd48a5eb4) | World Travel 的 `android/twa/` 移至 [delivery/android/twa](../../delivery/android/twa/)，图标生成器移至 `tools/pwa/` | Android CI、Gradle 与壳测试继续使用相同的两个产品配置、应用 ID、作用域和图标输入。Pages 发布器仍位于 `delivery/pages-site/` |
| [M7.3](https://github.com/lithdoo-labs/lrss-msc/commit/f9000b59c99bd05c3d3010337476a39e2c5662d5) | `lrss-msc/decisions` → [决策](../decisions/)，`lrss-msc/examples` → [示例](../../examples/) | 三个导出器使用新样例目录。[验收索引](../acceptance/evidence/)指向原始记录，历史快照、证据、源锁和 Git 对象保持原状 |
| [M7.4](https://github.com/lithdoo-labs/lrss-msc/commit/b313d507cef61e6c624b2b4da2f958ce83e44694) | `projects/world-travel/loom-realm` → `frameworks/loom-realm` | 两款产品、npm 工作区和锁文件、源码隔离视图、浏览器测试和 CI 使用同一 gitlink `26856377f72d6fd6725e630294ef42616318a2c3`。新位置会改变路径摘要，不调整内容锁和预算 |

## 复验

- Node 24 在 M6 和 M7 的产品目录展开清单。26 个游戏文件名或模式均命中，共 94 个不同文件。11 个历史里程碑文件均保留。两组分别与 M6 对照，无遗漏、重复或新增跳过。Python 使用 `npm run test:content`，发现 20 项。
- 在有完整历史的干净仓库执行 `git submodule update --init --recursive`、`npm ci`、`npm ci --prefix frameworks/loom-realm` 和 `npm run build:framework`。对比 `git rev-parse HEAD:frameworks/loom-realm` 与 `git -C frameworks/loom-realm rev-parse HEAD`。
- 本地定向核对涵盖 43 项入口、表现、内容、来源证明与壳测试，以及 90 项地图、战斗与产品输入测试。依赖完整 WZ、冻结 Git 数据、Gradle 与 Chromium 的检查由 M8 执行。合并前按[验收顺序](core-layout.md#验证与回滚)复核对应提交的运行记录。

## 回滚

先回退依赖 M7 的清理，再按上表从后向前回退。子模块迁移连同工作区、锁文件、路径校验和构建流程一起回退。在干净工作区重新初始化子模块和两层 npm 依赖，核对 gitlink、两款产品的安装身份和测试发现。保留原始证据。
