# M6 · World Travel 地图子系统

分支 `refactor/m6-world-travel` 从 [M5 的 PR #88](https://github.com/lithdoo-labs/lrss-msc/pull/88) 的 [0ce2aa8d](https://github.com/lithdoo-labs/lrss-msc/commit/0ce2aa8dd69558b5eebbb751c127d9413e1dcdae) 开始。源码和定向检查截至 [23fda566](https://github.com/lithdoo-labs/lrss-msc/commit/23fda566f103d37ec12bac8e31f12b2d3f168cfe)。完整集成验收留到 M8。

## 入口与职责

[地图子系统](../../projects/world-travel/systems/adventure-map/)原有 120 个直属模块。保留的三个文件各有固定调用方。

| 原址 | 调用方与用途 |
| --- | --- |
| [subsystem.mjs](../../projects/world-travel/systems/adventure-map/subsystem.mjs) | PWA 构建器把它绑定到 `subsystems/adventure-map.mjs`，保留发布、相机与输入处理。 |
| [public-host.mjs](../../projects/world-travel/systems/adventure-map/public-host.mjs) | [命令行宿主](../../projects/world-travel/scripts/lrss/run-logical-host.mjs)通过此入口从已准入内容构造定义。 |
| [test-hub-admission.mjs](../../projects/world-travel/systems/adventure-map/test-hub-admission.mjs) | [生成器](../../projects/world-travel/scripts/test-hub/derive-mob.mjs)仍按原路径写入。 |

两个宿主共用角色推进、地图状态、战斗运行时和传送决策。传送的准备、画面提交和最终交接留给绘制宿主。场景键处理也被怪物投影调用，放在 `presentation/field/`，避免无绘制宿主间接依赖 `portal/host/`。两个产品已共用视口和场景发布相关组件，输入处理和关闭顺序各有产品规则，本批保留各自的 LoomRealm 装配入口。未增加包导出或共享适配层。

## 可独立回退的提交

| 批次 | 提交 | 变更 |
| --- | --- | --- |
| M6.0 | [4d55d8e9](https://github.com/lithdoo-labs/lrss-msc/commit/4d55d8e965c40d37b6c7b335b6e5d9eb9badbddb) | 让冻结基线从原提交解析历史模块，不依赖当前检出仍有同名文件。 |
| M6.1 | [61276e44](https://github.com/lithdoo-labs/lrss-msc/commit/61276e445a1a698002b3af009b2e4ace94571a57) | 先迁入六个 Portal 决策及到达模块。 |
| M6.2 | [5ded4de8](https://github.com/lithdoo-labs/lrss-msc/commit/5ded4de8dc04bc26bd2bbd343a4a76f4eb781e01) | 拆开共享传送规则、画面发布和无绘制宿主。 |
| M6.3 | [7f1e801a](https://github.com/lithdoo-labs/lrss-msc/commit/7f1e801aa042bf8d10e1d57f546de688e16e2742) | 归集地图会话与角色规则，更新玩家内容锁的读取映射。 |
| M6.4 | [348b27d8](https://github.com/lithdoo-labs/lrss-msc/commit/348b27d8b3e91ee1dce9679a6984bf7313aaaf7e) | 独立组织战斗编排、玩家攻击、怪物模拟与接触处理。 |
| M6.5 | [3bb1a672](https://github.com/lithdoo-labs/lrss-msc/commit/3bb1a672134ca0046050bece27d289896bb14fd1) | 迁移 NPC 和产品表现，同步修改初始显示数据的构建导出与测试。 |
| M6.6 | [f5cbdcf5](https://github.com/lithdoo-labs/lrss-msc/commit/f5cbdcf5d978f6c49374f1ef283713a6749d1d36) | 分别放置离线生成、回放和发布条件校验，修正默认游戏根路径。 |
| M6.7 | [23fda566](https://github.com/lithdoo-labs/lrss-msc/commit/23fda566f103d37ec12bac8e31f12b2d3f168cfe) | 把两端投影都会读取的场景键处理移入表现层，补充宿主与传送检查。 |

## 117 个文件的路径对照

以下路径均相对 `projects/world-travel/systems/adventure-map/`。每个文件从直属的 `<文件名>.mjs` 迁到 `<目录>/<文件名>.mjs`。内部调用方直接使用新路径。旧的 Simulation、Presentation、Content 兼容入口不在本批清理范围。

| 新目录 | 数量 | 原文件名（省略 .mjs） |
| --- | ---: | --- |
| [avatar/](../../projects/world-travel/systems/adventure-map/avatar/) | 10 | `actor-tick`、`avatar-body-action`、`avatar-combat-queries`、`avatar-execution-writes`、`avatar-locomotion`、`avatar-skill-admission`、`body-carrier`、`movement-config`、`movement-field-projection`、`skill-handoff-config` |
| [combat/](../../projects/world-travel/systems/adventure-map/combat/) | 4 | `map-attack-runtime`、`map-combat-phases`、`map-combat-runtime`、`map-combat-state` |
| [combat/contact/](../../projects/world-travel/systems/adventure-map/combat/contact/) | 9 | `contact-frame-selection`、`contact-geometry`、`contact-impulse`、`contact-plan`、`contact-random`、`contact-random-defaults`、`contact-runtime`、`contact-state`、`incoming-hit-state` |
| [combat/mob/](../../projects/world-travel/systems/adventure-map/combat/mob/) | 11 | `mob-attack-plan`、`mob-combat-state`、`mob-contract`、`mob-ordinary-attack-plan`、`mob-ordinary-attack-policy`、`mob-ordinary-attack-runtime`、`mob-ordinary-feedback`、`mob-placement`、`mob-simulation`、`mob-skill-content`、`mob-skill-random` |
| [combat/player/](../../projects/world-travel/systems/adventure-map/combat/player/) | 7 | `attack-feedback`、`player-attack-content-plan`、`player-attack-policy`、`player-attack-random`、`player-attack-resolver`、`player-attack-runtime`、`player-attack-state` |
| [content-build/](../../projects/world-travel/systems/adventure-map/content-build/) | 8 | `field-static-projection`、`foothold-collision-plan-build`、`map-simulation-plan-build`、`mob-ordinary-attack-adoption`、`mob-ordinary-attack-plan-build`、`resolve-game-root`、`rope-collision-plan-build`、`world-depth-plan-build` |
| [hosts/](../../projects/world-travel/systems/adventure-map/hosts/) | 4 | `logical-definitions`、`logical-host`、`logical-map-input`、`logical-map-lifecycle` |
| [map/](../../projects/world-travel/systems/adventure-map/map/) | 10 | `content-database`、`field-plan-keys`、`field-plan-model`、`lrss-map-runtime`、`map-lifecycle-policy`、`map-runtime-state`、`map-session`、`map-simulation-plan`、`map-state-cache`、`prepare-field-content` |
| [npc/](../../projects/world-travel/systems/adventure-map/npc/) | 8 | `npc-field-plan`、`npc-map-session`、`npc-plan`、`npc-preparation-owner`、`npc-projection`、`npc-render-tree`、`npc-runtime-state`、`npc-visual-identity` |
| [portal/host/](../../projects/world-travel/systems/adventure-map/portal/host/) | 6 | `portal-controls`、`portal-cross-map-commit`、`portal-handoff`、`portal-preparation`、`portal-runtime-bridge`、`portal-transaction` |
| [portal/logic/](../../projects/world-travel/systems/adventure-map/portal/logic/) | 10 | `portal-arrival`、`portal-automatic`、`portal-constants`、`portal-control-carry`、`portal-decision`、`portal-execution-writes`、`portal-logical-index`、`portal-logical-transaction`、`portal-target-resolve`、`portal-trigger` |
| [presentation/](../../projects/world-travel/systems/adventure-map/presentation/) | 5 | `appearance-definitions`、`render-attribute`、`render-node-patches`、`scene-presentation-gate`、`visual-allocation` |
| [presentation/combat/](../../projects/world-travel/systems/adventure-map/presentation/combat/) | 8 | `attack-feedback-projection`、`body-visual-plan`、`contact-feedback-projection`、`damage-glyph-plan`、`damage-number-projection`、`mob-ordinary-feedback-projection`、`mob-skill-feedback`、`skill-presentation` |
| [presentation/field/](../../projects/world-travel/systems/adventure-map/presentation/field/) | 13 | `back-view-projection`、`camera-state`、`field-scene-runtime`、`map-session-presentation`、`mob-render-projection`、`mob-visual-identity`、`movement-render-projection`、`obj-flow-view-projection`、`portal-scene-epoch`、`viewport-frame`、`viewport-view-projection`、`world-depth-plan`、`world-rank-plan` |
| [validation/](../../projects/world-travel/systems/adventure-map/validation/) | 4 | `field-state-hash`、`map-m6-publishability`、`map-m7-publishability`、`portal-budgets` |

## 消费者与历史路径

- 两个入口、产品测试、PWA 构建和校验、研究脚本、组件测试与根测试都更新了引用。对 M5 样本的相对导入、转导出和字面量动态导入做反向追踪，117 个文件合计有 236 个直接消费者，含传递调用方共 301 个模块，按路径去重。该统计包括模块之间的引用，不包括任意字符串拼接。
- [入口测试](../../projects/world-travel/test/game-entry.test.mjs)列出的 54 条直接依赖与真实入口一致。另查了 Worker 测试插桩、浏览器测试内嵌的打包源、路径指纹数组、源码读取、[NPC 初始数据导出](../../projects/world-travel/scripts/source-build/product-input.mjs)及[跨产品对照](../../tests/helpers/free-market-reference.mjs)。
- [历史对照加载器](../../tests/helpers/baseline-map-runtime.mjs)在 esbuild 检查磁盘前解析历史地图模块，仍从 `84d6b873cb6504afe65f15163bbeb595d68fb889` 读取源码。保留 `git show` 字符串、历史夹具、内容锁及其原始路径。[玩家导出器](../../tools/content/export-player-content.py)从新位置读取 `content-database.mjs`，SHA-256 仍为 `d824f4a10af0a939c0a6d0b40c483a5d8e21fbf074ef144843b364b87efa27ee`。
- [隔离源码视图](../../projects/world-travel/scripts/source-build/source-view.mjs)递归采集 `systems/`，受限测试已允许该目录。相对路径参与摘要，重新生成源码视图时应重算。未修改内容准入、FSDB、LFS、浏览器产物、产品身份、框架提交和工作流。

## 本地定向检查

Node 24.24.0。下列命令从仓库根目录在 Bash 执行。第一条在 M5 和 M6 各通过 90 项，名称一致。过滤的 5 项依赖完整角色或地图数据。第二条在 M6 通过 2 项，使用已准入的自由市场地图和独立 NPC 计划，对比同图与跨图到达、两个朝向、拒绝发布的错误回传及原址合同。

```bash
node --test --test-concurrency=3 --test-skip-pattern='all admitted real-map|122 paired FieldPlans|all 122 maps project|base epoch/player fix|canonical complete Avatar bounds' tests/integration/product-build-input.test.mjs projects/world-travel/systems/adventure-map/test/{avatar-climb-projection,avatar-swim-projection,portal-controls,portal-logical-index,contact-random,contact-geometry,mob-visual-identity,mob-simulation,mob-render-projection,player-attack-random,contact-state,map-runtime-state,map-state-cache,world-placement,world-depth,scene-presentation,damage-number,simulation-scheduler}.test.mjs
node --test tests/architecture/world-travel-layout.test.mjs
```

- 原有 `systems/adventure-map/test/*.test.mjs` 仍发现 68 个文件。未删除用例或增加仓库级跳过条件。新增 [2 个直接测试](../../tests/architecture/world-travel-layout.test.mjs)和 [1 个浏览器依赖图测试](../../tests/content/content-browser.test.mjs)，均纳入 `npm run test:migration`。
- 使用 Node 的 `vm.SourceTextModule` 比较 692 个 M5 模块与迁移后对应文件的 3,504 条静态请求，按路径映射核对顺序和目标，另复核 114 条相对字面量动态导入，其中 57 条指向迁移文件。四个 LoomRealm 源码或构建路径在本地样本外，前后均有 18 条相同引用。未发现新增缺失路径。
- 只沿本仓库相对依赖遍历，World Travel Worker 和无绘制入口分别可达 203、144 个模块，共用 137 个。Boss Battle Worker 可达 41 个模块。两个产品的运行时没有互相导入。Portal 决策入口仅依赖六个试点模块及运动内核相关模块。定向用例也校验了 11 个自由市场 NPC 与 Boss Battle 采用后的字段摘要。

## M8 验收和回滚

本地样本没有安装完整 LoomRealm 和 esbuild。上述依赖对照未执行 esbuild 打包。M8 在带完整历史、子模块、LFS 和固定工具链的干净检出中，按[验收顺序](core-layout.md#验证与回滚)执行完整迁移套件、WZ 冷构建、两宿主差分、双产品安装与 Chromium 检查。核对源码视图、安装包、内容摘要和预算，记录 M8 实际提交和运行结果。

旧 [M8.3 接触测试插桩](../../projects/world-travel/test/m83-contact-fixture-build.mjs)的文件匹配和注入路径已迁移。M5 已没有它查找的 `import { createContactRandom }` 等源码片段，且历史打包选项与现行构建器不同。该历史测试未运行，未移除其精确匹配断言，复跑前需另行适配。

若出现偏差，先保存输入、日志和原提交，再从最新批次按表倒序回退至受影响批次之前。连同对应导入、测试读路径和导出器映射一起恢复，删除临时生成缓存后重跑对应检查。回到 M5 时以 `0ce2aa8d` 为对照，保留原有证据和内容锁。
