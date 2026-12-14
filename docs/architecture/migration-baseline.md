# LRSS-MSC 目录迁移基线（M1）

**状态：** M1 基线审计完成；未迁移源码、未改变运行行为。  
**审计分支：** `docs/core-architecture-and-layout`  
**基线提交：** `c7efe956ce2ce79f679a2162754052126eebd600`（main，2026-12-13）  
**提案提交：** `5ad008356c068cd4520ee413dc5cf3b942bb23bc`  
**适用范围：** 根共享工程、LRSS、MSC、World Travel、Boss Battle、LoomRealm、构建、测试与交付。

## 1. 审计边界与方法

本记录以基线提交的 Git 树和文件内容为准，不把工作区生成物、忽略目录或当前未核实的本地状态当作仓库事实。

已核对：
- 根 `package.json`、`.gitmodules`、README；
- `lrss/index.mjs`、`lrss/index.d.ts`、`lrss/PUBLIC-CONTRACT.md`；
- `msc/README.md`、`scripts/build-msc.mjs`；
- World Travel 的正式 Subsystem、公开逻辑 Host、source-build source-view；
- Boss Battle 的 Subsystem、构建器和内容采用脚本；
- `tests/migration.test.mjs`、`tests/lrss-boundaries.test.mjs`；
- `.github/workflows/pwa-ci.yml`；
- 提案文档列出的现有路径和消费者。

Git 树基线：main 树 SHA `c7efe956ce2ce79f679a2162754052126eebd600`，递归树 15,733 项；提案分支当前提交树 15,736 项。该差异来自一个文档提交，不是源码迁移。

**审计限制：** 本轮是路径、合同、关键构建入口和已知依赖边界的架构基线审计，不是对全部 15,733 个 Git 树条目逐文件执行 AST 级 import 图计算。动态导入、运行时内容键、生成器路径和 CI 命令仍须在各迁移批次做消费者级复核；不得把本文当作完整机器生成依赖图。

## 2. 仓库顶层现状

| 当前路径 | 当前职责（基线事实） | 目标方向 |
|---|---|---|
| `lrss/` | LRSS 实现、根包运行入口与类型 | `src/simulation/`，由稳定根入口转发 |
| `msc/` | 正式组件、地图适配、外观合同、兼容代码、legacy | 以表现、内容和投影职责拆分至 `src/presentation/`、`src/content/` |
| `projects/world-travel/` | Adventure Island 原产品：游戏规则、地图运行、内容、构建、PWA/TWA、LoomRealm 子模块 | 保留为独立产品；仅将确属共享的实现迁出 |
| `projects/boss-battle/` | 第二产品宿主、独立构建和运行时隔离 | 保留产品边界，消费明确的共享 API/内容产物 |
| `lrss-msc/` | 设计、决策、迁移和验收资料 | 逐步归档到 `docs/`、`examples/`、`docs/acceptance/` |
| `scripts/` | 根级构建、导出、测试编排和验证工具 | 按职责迁往 `tools/`，产品专用脚本仍留产品内 |
| `tests/` | 根级合同、迁移、集成和产品共存测试 | 按架构/集成/回归/内容/交付分类；组件测试继续就近 |
| `source-assets/` | CMS079 原始输入及 manifest，WZ 资源使用 Git LFS | 保留原始来源和摘要，不在目录迁移中改写 |
| `delivery/` | 双产品 Pages、APK 和发布工程 | 保持独立发布边界，内部可按交付职责整理 |
| `projects/world-travel/loom-realm/` | LoomRealm Git Submodule 工作树 | 计划迁至根 `frameworks/loom-realm/`，作为独立高风险批次 |
| `archive/rejected-lrss-pilot/` | 已否决实现的历史归档 | 保留，不接回运行链路 |

## 3. 产品入口与装配

### World Travel

- Game Entry：`projects/world-travel/game.json`
- PWA launch composition：`projects/world-travel/launch.pwa.json`
- Presentation 资源逻辑键：`projects/world-travel/presentation.json`
- 正式 Subsystem：`projects/world-travel/systems/adventure-map/subsystem.mjs`
- 公开逻辑 Host：`projects/world-travel/systems/adventure-map/public-host.mjs`
- 现有 workspace 名称：`adventure-island`
- 产品构建、内容准入和发布仍由 World Travel 自身脚本驱动。

正式 Subsystem 直接组合 LRSS、MSC、LoomRealm Controls 和产品内地图/战斗/Portal/NPC 规则。它是产品装配层，不应整体迁入共享核心。

### Boss Battle

- Game Entry、launch 与 presentation 文件位于 `projects/boss-battle/`。
- 正式 Subsystem：`projects/boss-battle/systems/boss-map/subsystem.mjs`
- 产品构建入口：`projects/boss-battle/scripts/build.mjs`
- 构建时通过 `projects/boss-battle/scripts/content.mjs` 采用 World Travel 已审核的场景、NPC 与资源输入。
- 构建器检查 esbuild runtime metafile，禁止运行时导入 World Travel 产品代码；允许明确的 LoomRealm 框架依赖。
- 当前构建时仍直接导入 World Travel 的 NPC runtime/projection/render-tree 私有模块。这是构建耦合，不等同于运行时依赖；M5 应以版本化、摘要验证的构建产物替代。

## 4. 共享核心现状

### LRSS

根包当前为 private npm package `lrss-msc@0.1.0`，根 `exports["."]` 指向 `lrss/index.mjs`，类型指向 `lrss/index.d.ts`。

当前根入口导出 Handler/Avatar、Map Runtime Registry、TickDriver、MapLifecycle、CommittedState、PhaseDriver、PreparationLifetime、AvatarResidency、Handoff、Actor Query/Write、Movement、Action/Skill Execution、Definitions、双 Skill Registry、Population、Host、Actor 和 Business Result 等接口。

合同文件：`lrss/PUBLIC-CONTRACT.md`。应用入口与可信适配接口在合同中有明确区分；内部 runtime/executionOwner/prepare 等不应自动升级为普通应用 API。

### MSC

正式组件目录：`msc/components/`，包含：
- `cms-actor`
- `ms-avatar`
- `ms-field`
- `ms-map-adapter`
- `ms-mob`
- `ms-npc`
- `ms-skill-visual`
- `ms-viewport`

组件测试、构建脚本和浏览器 classic 产物均与组件相邻。根 `scripts/build-msc.mjs` 按固定顺序调用七个组件构建器（不包含没有该构建入口的 map-adapter）。`msc/README.md` 是当前组件归属说明。

## 5. 构建、测试与交付基线

根 npm workspaces 当前包括：
- `projects/world-travel`
- `projects/boss-battle`
- `projects/world-travel/loom-realm/packages/*`
- `projects/world-travel/loom-realm/game-libs/*`

根命令直接引用旧目录路径和 workspace 名称，包括 `build:msc`、`check:msc`、`test:msc`、`test:migration`、`test:lrss`、`test:source`、`test:products`、PWA staging/verify、host roundtrip/portals、Pages assemble 等。迁移时必须检查脚本字符串、glob、cwd、相对路径和 workflow 工作目录，不能只改 import。

World Travel source-build 的 `source-view.mjs` 构建隔离视图：它显式定义内容范围、根文档、源树、跳过目录、审核文件身份和摘要规则；拒绝符号链接；为构建创建仓库内 `.work/` 隔离视图。源码迁移必须同步调整其输入收集与相对路径身份规则，否则可能导致构建遗漏、摘要变化或隔离边界失效。

PWA CI 使用完整 Git 历史、Git LFS WZ 输入、固定 LoomRealm gitlink、Node/Python/解析器/zlib 环境，先构建框架和 MSC，再从 WZ 重建并准入 World Travel 内容，验证 PWA，随后构建 Boss Battle，执行测试、浏览器对照、APK 构建与 Pages Release。迁移批次必须保持该顺序和输入约束。

## 6. 当前 Submodule 身份

`.gitmodules` 当前：
- submodule 名称：`loom-realm`
- path：`projects/world-travel/loom-realm`
- URL：`https://github.com/lithdoo/loom-realm.git`

本次迁移前后必须保持同一个 gitlink commit SHA。路径变更不代表升级 LoomRealm，也不允许把子模块源码复制进共享核心。

## 7. M1 输出与非目标

本次 M1 只记录基线、依赖边界、兼容合同和后续阶段状态。

**没有做：**
- 移动、重命名或删除任何运行时代码；
- 修改 package exports、workspace 或 lockfile；
- 修改 Submodule 路径或 gitlink；
- 修改游戏逻辑、内容、资源、安装标识或发布配置；
- 删除历史兼容路径。

后续任何迁移必须引用本基线，并在每个批次重新核对实际消费者。