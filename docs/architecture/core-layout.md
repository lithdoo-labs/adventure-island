# LRSS-MSC 核心架构与目录迁移方案

**状态**　分阶段实施中。Simulation、Presentation 和 Content 已迁入 `src/`，World Travel 已按领域整理。各批次的实际范围和检查结果见[迁移进度](migration-progress.md)。

**基线**　[main · c7efe956](https://github.com/lithdoo-labs/lrss-msc/commit/c7efe956ce2ce79f679a2162754052126eebd600)（2026-12-13）

**适用范围**　共享核心、World Travel、Boss Battle 及其构建、测试与交付工程。

**LRSS-MSC** 是 **LoomRealm Subsystem MapleStory Core** 的完整简称。仓库名与 npm 包名统一使用 `lrss-msc`。内部模块按职责命名，开发者可以从路径判断代码处理的是世界状态、视觉表现、内容数据，还是 LoomRealm 接入。

基线代码使用 `lrss/`、`msc/` 等历史路径。下文把现有路径和提议路径分开列出。文中的源码链接固定在基线提交，便于目录变更后继续核对原实现。当前可用命令以根 [package.json](https://github.com/lithdoo-labs/lrss-msc/blob/c7efe956ce2ce79f679a2162754052126eebd600/package.json) 与 [PWA CI](https://github.com/lithdoo-labs/lrss-msc/blob/c7efe956ce2ce79f679a2162754052126eebd600/.github/workflows/pwa-ci.yml) 为准。

## 阅读导航

- [为什么调整](#为什么调整)
- [目标目录](#目标目录)
- [共享核心的边界](#共享核心的边界)
- [现有文件如何迁移](#现有文件如何迁移)
- [产品与共享构建](#产品与共享构建)
- [公开接口和命令](#公开接口和命令)
- [迁移顺序](#迁移顺序)
- [验证与回滚](#验证与回滚)

## 为什么调整

现在的顶层目录同时使用 `lrss/`、`msc/` 和 `lrss-msc/`。前两个名称容易让读者误以为仓库维护两套独立框架，最后一个目录实际存放设计、决策和验收记录。这套命名还掩盖了几个会直接影响改动范围的事实。

| 在基线中看到的行为 | 对目录设计的影响 |
| --- | --- |
| [游戏入口](https://github.com/lithdoo-labs/lrss-msc/blob/c7efe956ce2ce79f679a2162754052126eebd600/projects/world-travel/systems/adventure-map/subsystem.mjs) 与 [无绘制宿主](https://github.com/lithdoo-labs/lrss-msc/blob/c7efe956ce2ce79f679a2162754052126eebd600/projects/world-travel/systems/adventure-map/logical-host.mjs) 都使用 Handler、`prepareActorTicks` 和 `createMapCombatRuntime` | 共享的状态推进保留一份。两个宿主分别处理输入和发布，无需复制游戏规则。 |
| [World Travel](https://github.com/lithdoo-labs/lrss-msc/blob/c7efe956ce2ce79f679a2162754052126eebd600/projects/world-travel/systems/adventure-map/subsystem.mjs) 和 [Boss Battle](https://github.com/lithdoo-labs/lrss-msc/blob/c7efe956ce2ce79f679a2162754052126eebd600/projects/boss-battle/systems/boss-map/subsystem.mjs) 各自调用 `defineSubsystem` | 具体游戏的装配入口归产品。只有两端一致的框架接入行为才适合提取。 |
| [地图适配器](https://github.com/lithdoo-labs/lrss-msc/blob/c7efe956ce2ce79f679a2162754052126eebd600/msc/components/ms-map-adapter/src/index.mjs) 同时导出地图读取、场景解析和绘制计划，[FSDB 读取器](https://github.com/lithdoo-labs/lrss-msc/blob/c7efe956ce2ce79f679a2162754052126eebd600/msc/components/ms-map-adapter/src/fsdb-reader.mjs) 依赖 Node 文件系统 | 原 `msc/` 内的代码需要按数据处理和显示职责拆分。浏览器入口必须与 Node 读取器隔离。 |
| [Boss Battle 构建脚本](https://github.com/lithdoo-labs/lrss-msc/blob/c7efe956ce2ce79f679a2162754052126eebd600/projects/boss-battle/scripts/build.mjs) 检查运行时依赖图，但[内容脚本](https://github.com/lithdoo-labs/lrss-msc/blob/c7efe956ce2ce79f679a2162754052126eebd600/projects/boss-battle/scripts/content.mjs) 直接导入 World Travel 的三个 NPC 文件 | 运行时隔离已经有保障。还需要稳定的构建输入，避免移动一个 NPC 文件就破坏另一个产品。 |

本次设计保留现有游戏规则、公开 v1 语义、组件标签、内容逻辑键、发布地址和产品身份。独立发包、引入新框架、改写玩法或重做内容基线均不在此次目录迁移范围内。

## 目标目录

仓库本身代表一个完整核心项目。`src/` 存放它的共享实现，`projects/` 存放使用它的游戏。下面是目标布局，尚无共享实现的目录按需创建。

```text
lrss-msc/
├── src/
│   ├── simulation/                  世界状态与时间推进
│   │   ├── actor/
│   │   ├── map/
│   │   ├── movement/
│   │   ├── skill/
│   │   ├── execution/
│   │   ├── definitions/
│   │   ├── host/
│   │   └── index.mjs
│   ├── presentation/                可视化与资源生命周期
│   │   ├── components/
│   │   ├── rendering/
│   │   ├── resources/
│   │   ├── projection/
│   │   ├── appearance/
│   │   └── index.mjs
│   ├── content/                     内容模型、读取与校验
│   │   ├── map/
│   │   ├── fsdb/
│   │   ├── validation/
│   │   └── index.mjs
│   ├── adapters/
│   │   └── loom-realm/              共享的框架接入代码
│   ├── index.mjs                    根包公开入口
│   └── index.d.ts
├── projects/
│   ├── world-travel/
│   └── boss-battle/
├── frameworks/
│   └── loom-realm/                  保持现有 Git 子模块提交
├── source-assets/
│   └── cms079/                      Git LFS 原始输入
├── tools/                           构建、导出、测试和校验工具
├── delivery/                        发布工程与产品清单
├── tests/                           架构、集成、差分和交付测试
├── docs/                            设计、决策、合同和验收
├── examples/                        可运行的最小用例
├── research/                        独立研究资料
├── archive/                         历史实现
├── .github/
├── .gitmodules
├── package.json
├── package-lock.json
└── README.md
```

选择 `simulation` 是因为这里的代码决定每个 Tick 后世界处于什么状态，即使没有画面也能运行。`presentation` 决定如何显示该状态。`content` 负责把外部记录变成可验证的数据。`adapters/loom-realm` 处理框架与核心之间的调用约定。每层内部再按角色、地图、技能等领域划分。

## 共享核心的边界

### 依赖方向

下图的箭头从调用方指向其依赖。图中显示目标依赖范围，具体产品可以只取其中一部分。构建工具与运行时分开加载。

```mermaid
flowchart TD
    Product["具体产品的装配入口"] --> Adapter["LoomRealm 适配"]
    Product --> Sim["Simulation"]
    Product --> View["Presentation"]
    Adapter --> Framework["LoomRealm"]
    Adapter --> Sim
    Adapter --> View
    View --> Data["浏览器可用的内容模型"]
    Product --> Data
    Build["离线构建工具"] --> Reader["Node 内容读取器"]
    Reader --> Data
```

| 模块 | 负责的状态或行为 | 需要隔离的依赖 |
| --- | --- | --- |
| `simulation/` | 逻辑状态、运动、授权、候选准备、提交与失效 | 不加载产品代码、画面组件、DOM、FSDB 文件或特定地图白名单。通过参数接收已验证的定义与规则。 |
| `presentation/` | 资源读取、绘制准备、镜头、投影、动画和组件显示 | 不持有第二份权威坐标、战斗状态或技能时钟。可依赖浏览器可用的数据模型。 |
| `content/` | 数据形状、地图事实、内容闭包和来源校验 | Node 文件读取单独导出。解析过程不创建活动世界，不向 Renderer 发布。 |
| `adapters/loom-realm/` | 输入格式转换、生命周期对接、场景发布和失败回传 | 只封装经验证可以复用的接入行为。地图选择、技能准入和数值策略归产品。 |
| `projects/<game>/` | 产品定义、规则、内容选择、宿主和最终装配 | 运行时代码不导入兄弟产品。跨产品构建复用通过有版本的输入清单或稳定的构建入口完成。 |

### 判断新代码应该放在哪里

以跨地图传送为例。一次传送可能同时涉及四层，文件归属取决于它能够决定的行为。

1. **内容层**读取地图和传送点数据，校验目标记录与资源引用。
2. **产品层**决定按键是否触发、哪些目标合法、到达偏移、缓存策略以及控制状态如何携带。
3. **模拟层**管理准备代次、取消信号、地图参与关系和交接候选，拒绝过期提交。
4. **表现层与适配层**分别准备场景、相机及 NPC 资源，并通过 LoomRealm 执行发布。产品协调原有的安装顺序。发布被拒绝时保留原已提交状态。

另一项判断标准是能否独立验证。修改运动碰撞后应能在无绘制宿主中验证轨迹。修改画面资源缓存后应能在真实浏览器中验证资源释放。调整某款游戏的伤害公式应只改变该产品的规则测试。

## 现有文件如何迁移

### 游戏模拟

[M3.7 当前公开入口](https://github.com/lithdoo-labs/lrss-msc/blob/refactor/m3-simulation/src/simulation/index.mjs) 由 `src/simulation/` 域模块直接聚合；历史 `lrss/index.mjs` 仅转发到该入口。先按下表移动实现，再考虑缩短文件名。每次移动只保留一份实现，旧路径在兼容期显式转导出同一对象。

| 现有文件（相对 `lrss/`） | 目标目录 | 职责与约束 |
| --- | --- | --- |
| `actor.mjs`、`actor-capabilities.mjs`、`actor-queries.mjs`、`actor-writes.mjs`、`avatar-residency.mjs`、`action-state.mjs` | `src/simulation/actor/` | 角色身份、身体与动作、入图关系、阶段内有效的读写授权。 |
| `map-runtime.mjs`、`map-lifecycle.mjs`、`population.mjs`、`handoff.mjs` | `src/simulation/map/` | 管理地图候选、人口、Slot 和交接。保留旧候选失效与同步安装语义。 |
| `movement/*.mjs` | `src/simulation/movement/` | 保留现有地面、绳梯、水域、碰撞与调度算法。优先整体搬迁。 |
| `skill-execution.mjs`、`skill-registry.mjs` | `src/simulation/skill/` | 保留玩家与怪物两个注册表、各自的校验规则及已绑定版本。 |
| `tick-driver.mjs`、`phase-driver.mjs`、`committed-state.mjs`、`preparation-lifetime.mjs`、`business-result.mjs` | `src/simulation/execution/` | 统一阶段推进、取消、结果与提交机制。产品注入 RNG、数值和阶段策略。 |
| `definitions.mjs` | `src/simulation/definitions/` | Map、MobTemplate、Body、Action 和几何定义的版本与不可变性。 |
| `handler.mjs`、`host.mjs` | `src/simulation/host/` | 装配一次运行，维护唯一的角色和地图状态所有者。 |
| `index.mjs`、`index.d.ts` | `src/simulation/index.mjs`、`src/simulation/index.d.ts` | M3.7 已将根包与 Simulation 子路径收敛到同一 v1 实现和类型合同。 |

例如 `lrss/actor-queries.mjs` 先迁入 `src/simulation/actor/actor-queries.mjs`。等调用方都通过稳定入口使用它后，可单独改名为 `queries.mjs`。这样可以区分文件搬迁、命名调整与行为变化。

### 表现组件和内容处理

当前[八个正式组件](https://github.com/lithdoo-labs/lrss-msc/blob/c7efe956ce2ce79f679a2162754052126eebd600/msc/README.md)中，[七个生成浏览器脚本](https://github.com/lithdoo-labs/lrss-msc/blob/c7efe956ce2ce79f679a2162754052126eebd600/scripts/build-msc.mjs)。目录迁移不改变 `ms-avatar`、`ms-field` 等 Custom Element 标签，也不改变 `presentation.json` 所使用的逻辑键。

| 当前归属 | 目标归属 | 迁移方法 |
| --- | --- | --- |
| `msc/components/` 下的 `cms-actor`、`ms-avatar`、`ms-field`、`ms-mob`、`ms-npc`、`ms-skill-visual`、`ms-viewport` | `src/presentation/components/<name>/` | 整体保留各自的 `src/`、`test/`、`scripts/` 与 `browser/` 相对关系。先修正物理路径，再拆内部实现。 |
| `ms-field/src/resource-read-pool.mjs`、`render-resource-service.mjs`，以及 `ms-avatar/src/decoded-resource-owner.mjs` | `src/presentation/resources/` | 提取共用的读取、解码与资源释放能力。产品和组件保留各自的资源选择规则。 |
| `ms-field/src/render-preparation.mjs`、`ms-avatar/src/paint-coordinator.mjs` | `src/presentation/rendering/` | 保留准备、绘制和失败清理顺序，消除其他组件对具体组件内部服务的依赖。 |
| `msc/appearance.mjs` | `src/presentation/appearance/` | 维护 Body、Action 与显示资源之间的绑定。 |
| `msc/components/ms-map-adapter/` | `src/content/map/`、`src/content/fsdb/`、`src/content/validation/` 和 `src/presentation/projection/` | 先分出口，再移文件。地图事实、读取和校验归内容层，绘制排序与 RenderNode 投影归表现层。 |
| `msc/compat/content-database.mjs` | 过渡期保留兼容路径 | 先查清 Adventure 命名空间的消费者。将产品默认值逐步改为装配参数，保持已发行内容的读取能力。 |

[Field 的角色投影](https://github.com/lithdoo-labs/lrss-msc/blob/c7efe956ce2ce79f679a2162754052126eebd600/msc/components/ms-field/src/avatar-field-projection.mjs) 使用 Avatar，反过来 [Avatar 元素](https://github.com/lithdoo-labs/lrss-msc/blob/c7efe956ce2ce79f679a2162754052126eebd600/msc/components/ms-avatar/src/ms-avatar.mjs) 又使用 Field 的资源服务。先提取这部分共享服务，可以让两者分别使用同一套资源能力，保留 Field 对角色显示的组合关系。

#### 浏览器构建的特殊约束

[Field 构建器](https://github.com/lithdoo-labs/lrss-msc/blob/c7efe956ce2ce79f679a2162754052126eebd600/msc/components/ms-field/scripts/build.mjs) 和 [技能表现构建器](https://github.com/lithdoo-labs/lrss-msc/blob/c7efe956ce2ce79f679a2162754052126eebd600/msc/components/ms-skill-visual/scripts/build.mjs) 按手工清单读取源码，去除模块语法后依次拼接为 classic script。若只在旧路径保留转导出，构建器将读不到真实实现。

迁移每个共享文件时，同一个提交要更新有序源码清单、[World Travel 的资源绑定](https://github.com/lithdoo-labs/lrss-msc/blob/c7efe956ce2ce79f679a2162754052126eebd600/projects/world-travel/scripts/pwa/build-installation-bundle.mjs) 和 [Boss Battle 的文件解析](https://github.com/lithdoo-labs/lrss-msc/blob/c7efe956ce2ce79f679a2162754052126eebd600/projects/boss-battle/scripts/build.mjs)。先基于现有产物跑 `npm run check:msc`，再重建并核对差异。路径调整若改变了生成字节，逐项解释来源并重新校验内容版本、安装预算和浏览器行为。

## 产品与共享构建

### 保留两款游戏的装配入口

World Travel 保留 `game.json`、`launch.*.json`、`presentation.json` 及 `systems/adventure-map/subsystem.mjs`。安装时使用的逻辑模块 `subsystems/adventure-map.mjs` 和实际实现路径各有用途，见[安装绑定说明](https://github.com/lithdoo-labs/lrss-msc/blob/c7efe956ce2ce79f679a2162754052126eebd600/projects/world-travel/subsystems/adventure-map.mjs)。[公开逻辑宿主](https://github.com/lithdoo-labs/lrss-msc/blob/c7efe956ce2ce79f679a2162754052126eebd600/projects/world-travel/systems/adventure-map/public-host.mjs) 继续从产品已准入的内容建立定义。

Boss Battle 保留 `systems/boss-map/` 下的运行时与装配入口。它只消费所选地图、基础动作和 NPC 数据。不要为了方便复用把 World Travel 的完整战斗或地图会话系统引入它的运行时。

### World Travel 内部按领域拆分

基线的 `projects/world-travel/systems/adventure-map/` 直属目录包含 120 个 `.mjs` 文件。M6 保留 `subsystem.mjs` 与 `public-host.mjs` 两个稳定入口，生成文件 `test-hub-admission.mjs` 仍在原址。其余 117 个模块的去向和验收范围见 [M6 迁移记录](m6-world-travel.md)。

| 子目录 | 代表文件或职责 |
| --- | --- |
| `hosts/` | `logical-host.mjs`、`logical-map-input.mjs`、`logical-map-lifecycle.mjs`，集中无绘制宿主装配。 |
| `avatar/` | `actor-tick.mjs`、`avatar-body-action.mjs`、`avatar-skill-admission.mjs`，保留产品的身体、技能和输入规则。 |
| `map/` | `map-session.mjs`、`map-runtime-state.mjs`、`map-lifecycle-policy.mjs`、`map-state-cache.mjs`。 |
| `portal/logic/` | 触发、目标解析、到达计划与自动传送规则。 |
| `portal/host/` | 输入事件、异步准备、地图切换、带相机与画面发布的最终交接。 |
| `combat/` | 保留战斗阶段编排，按 `player/`、`mob/`、`contact/` 拆开攻击、怪物模拟和接触伤害。 |
| `npc/` | NPC 计划、状态、地图会话和投影。移文件前先处理跨产品构建依赖。 |
| `presentation/` | 产品独有的视口、场景、战斗反馈和资源协调，按 `field/` 与 `combat/` 细分。 |
| `content-build/`、`validation/` | 碰撞计划、地图模拟计划等离线生成逻辑，以及预算和回放校验。 |

**M6.1 试点**先移动了 `portal-constants.mjs`、`portal-trigger.mjs`、`portal-target-resolve.mjs`、`portal-decision.mjs`、`portal-arrival.mjs`、`portal-logical-transaction.mjs`。这六个文件向组外的静态依赖集中在运动内核。同步检查 [命令行宿主](https://github.com/lithdoo-labs/lrss-msc/blob/c7efe956ce2ce79f679a2162754052126eebd600/projects/world-travel/scripts/lrss/run-logical-host.mjs) 与相关测试的导入。

[逻辑到达计划](https://github.com/lithdoo-labs/lrss-msc/blob/c7efe956ce2ce79f679a2162754052126eebd600/projects/world-travel/systems/adventure-map/portal-logical-transaction.mjs) 不加载画面资源，[画面提交](https://github.com/lithdoo-labs/lrss-msc/blob/c7efe956ce2ce79f679a2162754052126eebd600/projects/world-travel/systems/adventure-map/portal-transaction.mjs) 需要场景和相机，[最终交接](https://github.com/lithdoo-labs/lrss-msc/blob/c7efe956ce2ce79f679a2162754052126eebd600/projects/world-travel/systems/adventure-map/portal-handoff.mjs) 还会协调战斗及角色资源。这三类行为分别验证。`test-hub-admission.mjs` 由[生成器](https://github.com/lithdoo-labs/lrss-msc/blob/c7efe956ce2ce79f679a2162754052126eebd600/projects/world-travel/scripts/test-hub/derive-mob.mjs)按固定路径写出，保持原址直至生成器与消费者一起调整。

### 明确构建输入与输出

1. `source-assets/cms079/` 保存原始输入。`tools/content/` 放离线转换命令，`src/content/` 放可复用的读取和校验代码，`projects/<game>/content/` 保存产品采用的内容与配置。
2. 优先扩展 World Travel 现有的 [source-build.json 生成逻辑](https://github.com/lithdoo-labs/lrss-msc/blob/c7efe956ce2ce79f679a2162754052126eebd600/projects/world-travel/scripts/source-build/build.mjs)。在 `steps.product` 中增加明确的包路径及其相对基准，沿用 `payloadSha256`，为新的可复用内容清单标注格式版本。Boss Battle 应直接读取声明的路径，停止从 `stagingDir` 向上回溯猜测文件名。
3. 为 NPC 初始显示数据提供稳定的产品构建导出或经过校验的产物，替换 Boss Battle 对 `npc-runtime-state.mjs`、`npc-projection.mjs` 和 `npc-render-tree.mjs` 的直接引用。保留来源、准入差异、确定性、摘要和安装预算检查。缺失产物或摘要不符时让构建明确失败。
4. 通用 PWA 预算与图标生成工具可移至 `tools/pwa/`。共享 Android 壳可移至 `delivery/android/twa/`，[Gradle](https://github.com/lithdoo-labs/lrss-msc/blob/c7efe956ce2ce79f679a2162754052126eebd600/projects/world-travel/android/twa/app/build.gradle) 继续从 [products.json](https://github.com/lithdoo-labs/lrss-msc/blob/c7efe956ce2ce79f679a2162754052126eebd600/delivery/products.json) 读取每款产品的包名和地址。迁移时同时调整图标、Gradle 相对路径、CI 工作目录及产品测试。保留原签名身份、应用作用域与升级路径。
5. LoomRealm 最后独立迁至 `frameworks/loom-realm/`。同步修改 [.gitmodules](https://github.com/lithdoo-labs/lrss-msc/blob/c7efe956ce2ce79f679a2162754052126eebd600/.gitmodules)、根 workspaces、两个产品依赖、锁文件、Git 子模块提交校验、隔离构建和 CI。验证迁移前后 gitlink 指向同一提交，在干净检出中初始化子模块并完成两款产品构建。

## 公开接口和命令

### 保留一个包名

根包当前是 private 包；M3.7 后 `.` 与 `./simulation` 的运行入口和类型入口均指向 `src/simulation/`。[类型用例](https://github.com/lithdoo-labs/lrss-msc/blob/c7efe956ce2ce79f679a2162754052126eebd600/tests/delivery-types.mts) 已经按 `lrss-msc` 导入。迁移期间保留 [v1 公开合同](https://github.com/lithdoo-labs/lrss-msc/blob/c7efe956ce2ce79f679a2162754052126eebd600/lrss/PUBLIC-CONTRACT.md) 的现有名称和语义。根入口可以通过显式转导出逐步指向新实现。

| 拟议入口 | 主要使用者与能力 |
| --- | --- |
| `lrss-msc` | 保持现有 v1 导出。新应用优先使用 `createHost`、定义、注册表和数据查询。 |
| `lrss-msc/simulation` | 可信适配器使用的 Handler、TickDriver、MapLifecycle、运动内核等。 |
| `lrss-msc/presentation` | 浏览器可用的相机、投影和场景准备能力。组件注册按需加载。 |
| `lrss-msc/content` | 后续候选入口；M2 不发布，待 M5 定义可复用内容模型与纯校验合同。 |
| `lrss-msc/content/node` | 后续候选入口；M2 不发布，待 M5 明确 Node-only FSDB reader 合同。 |
| `lrss-msc/loom-realm` | 后续候选入口；M2 不发布，待 LoomRealm adapter 从产品装配中提取。 |

目前仅 `lrss-msc/simulation` 启用，并提供匹配的 `import` 和 `types`。其他子路径不得创建空壳占位；待其职责、消费者、运行环境和合同明确后再加入 exports。根入口不聚合会注册 DOM 元素或读取文件系统的模块。应用调用方只通过公开查询与候选提交操作状态，适配器的授权、运行时对象和内部写入能力不作为应用参数。

下例中 `lrss-msc/simulation` 已在 M2 启用；Presentation、Content 与 LoomRealm 子路径仍是后续阶段提案，不能提前假定已发布。

```js
import { createHost } from 'lrss-msc'
import { Handler, TickDriver } from 'lrss-msc/simulation'
// Presentation/Content 子路径将在其合同获批后启用。
```

根包的自引用测试只覆盖根包作用域。两个产品各有自己的 `package.json`。先使用相对路径指向稳定入口，再分别验证产品 workspace、Node、浏览器打包和隔离源码目录下的模块解析。根据验证结果配置实际的包依赖或构建解析方式，最后再迁移产品的裸包导入。

### 术语和脚本迁移

新文档使用完整项目名和职责名。现有命令先作为别名保留，等 CI、开发入口及调用脚本迁移完毕再清理。历史提交、证据文件、快照和已发行的逻辑键保留原值。

| 当前名称 | 建议名称 | 保留的行为 |
| --- | --- | --- |
| `LRSS v1` | `LRSS-MSC Simulation API v1` | 保持现有定义、时序、候选和关闭语义。 |
| `build:msc`、`check:msc` | `build:components`、`check:components` | 构建或检查有浏览器产物的组件。 |
| `test:msc` | `test:presentation` | 保留现有组件覆盖。地图内容测试迁出时接入对应套件。 |
| `test:lrss` | `test:simulation` | 保留原迁移验证和运行时回归，列明其产品夹具依赖。 |
| `lrss:host` 及 `:roundtrip`、`:portals` | `simulation:host` 及相同后缀 | 继续运行 World Travel 的无绘制场景。 |
| `tools/components/build.mjs` | `tools/components/build.mjs` | 保留 `--check` 选项和非零失败退出码。 |

三个脚本当前会解析 World Travel 的 `scripts.test` 字符串，分别是[源码测试](https://github.com/lithdoo-labs/lrss-msc/blob/c7efe956ce2ce79f679a2162754052126eebd600/scripts/test-source.mjs)、[原运行时回归](https://github.com/lithdoo-labs/lrss-msc/blob/c7efe956ce2ce79f679a2162754052126eebd600/scripts/verify-original-runtime.mjs)和[历史交付验证](https://github.com/lithdoo-labs/lrss-msc/blob/c7efe956ce2ce79f679a2162754052126eebd600/scripts/verify-delivery.mjs)。先让这些消费者读取统一的套件清单，再移动测试或改写命令。对比迁移前后的实际测试文件集合、去重结果与跳过条件，避免遗漏通过通配符发现的用例。

## 迁移顺序

每个批次独立提交，允许在兼容入口仍然可用的状态停下。目录重排与游戏规则调整分开审查。

| 顺序 | 修改范围 | 完成条件 |
| --- | --- | --- |
| 1. 记录现状 | 完整项目名、目录职责、公开导出与源码依赖 | 确认两个产品的入口、工作区、测试集合和构建来源，保存迁移前的对照结果。 |
| 2. 建立稳定入口 | 新增模拟与表现入口，统一测试清单。构建过渡期同时包含新旧路径 | 旧入口与新入口使用同一实现，类型与导出一致，两个产品都能完成隔离构建。 |
| 3. 迁移模拟 | 按领域移动 `lrss/`，保留必要的旧路径转导出 | 运动轨迹、逻辑宿主、地图往返、授权失效与战斗差分通过。 |
| 4. 迁移表现 | 移动组件，更新有序源码和双产品资源映射 | 七个浏览器产物可重建，标签与内容逻辑键稳定，真实浏览器场景通过。 |
| 5. 拆分内容与资源 | 分离 Node 和浏览器入口，提取资源服务，稳定 Boss Battle 的构建输入 | 浏览器依赖图无 Node 文件系统模块，Boss Battle 不再引用 World Travel 私有 NPC 实现。 |
| 6. 整理产品内部 | 用六个 Portal 文件试点，分批搬迁地图、角色、战斗和 NPC，按需提取 LoomRealm 适配 | 双宿主行为一致，产品专属规则留在产品端，两个产品无运行时交叉导入。 |
| 7. 整理工程目录 | 工具、发布、文档、子模块分别提交 | 干净检出可安装与构建，CI 工作目录、历史链接和发布身份正确。 |
| 8. 清理兼容路径 | 删除已无消费者的旧内部路径和命令别名 | 搜索源码、配置、生成器和 CI 无未处理引用。现有 v1 公开 API 仍可用。 |

### 工具、测试与资料的目标位置

| 基线位置 | 目标位置与归属 |
| --- | --- |
| 根 `scripts/` 中的内容导出、组件构建、PWA、测试编排及回归验证 | 分到 `tools/content/`、`tools/components/`、`tools/pwa/`、`tools/testing/` 和 `tools/verification/`。产品专用的构建选择留在各产品的 `scripts/`。 |
| 根 `tests/` | 按 `architecture/`、`integration/`、`regression/`、`content/`、`delivery/` 组织。共用夹具和辅助函数留在 `fixtures/`、`helpers/`。组件及子系统单元测试仍就近维护。 |
| `delivery/pages-site/` 与 `projects/world-travel/android/twa/` | 发布器与 Android 壳由 `delivery/` 管理。若重命名为 `delivery/pages/`，同步修改工作流、测试和发布器引用。 |
| `lrss-msc/decisions/`、`lrss-msc/examples/` 与 `lrss-msc/evidence/` | 分别迁往 `docs/decisions/`、`examples/` 和 `docs/acceptance/evidence/`。对需要冻结的历史记录可以只在新位置提供索引。 |

### 迁移中的路径约束

- **隔离源码构建。** [source-view.mjs](https://github.com/lithdoo-labs/lrss-msc/blob/c7efe956ce2ce79f679a2162754052126eebd600/projects/world-travel/scripts/source-build/source-view.mjs) 明确收集 `msc` 和 `lrss`，按相对路径与文件内容计算摘要，并拒绝符号链接。引入 `src/` 时同步收集实际使用的新目录和入口，保留仍被引用的旧目录。若引入裸包导入，还要让隔离环境能看到必要的包元数据。冷缓存重建后区分预期的路径摘要变化与意外的内容变化。
- **边界测试。** [迁移测试](https://github.com/lithdoo-labs/lrss-msc/blob/c7efe956ce2ce79f679a2162754052126eebd600/tests/migration.test.mjs) 通过旧路径检查依赖，并排除已否决的 `src/runtime` 试验。新增基于新入口的依赖图测试，覆盖两个产品和传递依赖。旧转导出仍在时要验证真实实现，防止扫描到空目录就通过。清理旧路径前先将历史复验与当前 CI 分开。
- **文档与研究资料。** 现有 `lrss-msc/` 中的设计、决策和验收记录逐步归入 `docs/architecture/`、`docs/decisions/` 和 `docs/acceptance/`。先建立索引，再联动更新相对链接、证据路径和忽略规则。`design/references/`、`research/scripts/audit_m87_npc.py` 等仍被构建读取的文件继续留在产品目录，直到对应消费者迁移。
- **原始内容与历史实现。** 保留 `source-assets/cms079/`、已审核 FSDB、`tests/fixtures/` 及 `archive/rejected-lrss-pilot/` 的证据属性。移动源代码时不要同步刷新审核数据或将归档实现接回当前产品。

## 验证与回滚

以下为后续实施各批次的验收方法。本提案仅记录验证要求，未宣称迁移后的测试已经通过。

### 依赖与构建环境

按 [PWA CI 的安装与构建步骤](https://github.com/lithdoo-labs/lrss-msc/blob/c7efe956ce2ce79f679a2162754052126eebd600/.github/workflows/pwa-ci.yml) 准备完整 Git 历史、固定的 LoomRealm 子模块、LFS 输入、根与框架 npm 依赖、固定的 WZ 解析器及 Python 和图像压缩环境。涉及浏览器时安装相同版本的 Chromium、系统依赖和字体。保留 CI 中传递给源码测试的真实夹具路径。

以下表格列出基线的检查入口。按改动选择相关项，在合并前执行完整的双产品 CI。源码生成、夹具准备、浏览器安装及其环境变量以工作流中的顺序为准。

| 检查范围 | 当前入口 | 通过标准 |
| --- | --- | --- |
| 公开合同与类型 | `node --test tests/delivery-contracts.test.mjs`，按 [交付脚本](https://github.com/lithdoo-labs/lrss-msc/blob/c7efe956ce2ce79f679a2162754052126eebd600/scripts/verify-delivery.mjs) 的 `tsc --noEmit` 参数检查 `tests/delivery-types.mts` | 原有导出和类型样例通过，新子路径的示例也能在各自使用环境中解析。 |
| 模拟边界与行为 | `npm run test:migration`、`npm run test:runtime`、`npm run test:host` | 运行时无反向依赖，固定基线差分、取消、过期候选和发布失败用例通过。 |
| 无绘制场景 | `npm run lrss:host`、`npm run lrss:host:roundtrip`、`npm run lrss:host:portals` | 角色推进、跨图返回、自动传送与按键触发保持原语义。 |
| 表现与内容 | `npm run check:msc`、`npm run test:msc`、`npm run test:content` | 产物检查、组件回归和内容导出校验通过，无新增跳过项。 |
| 源码构建 | World Travel 的 `scripts/source-build/build.mjs --no-cache`，随后执行 `npm run pwa:verify`、构建 Boss Battle 并运行 `npm run test:source` | 重新准入内容，核对来源、确定性、资源预算与测试夹具。 |
| 双产品与浏览器 | `npm run test:products`、`npm run test:comparison`、`node tools/testing/test-pwa.mjs` | 两个产品独立安装与刷新，比较原游戏的场景、角色输入、NPC、传送及失败恢复。 |

**历史复验单列。** 现有 `npm run test:delivery` 会先断言当前分支名为 `design/lrss-msc`，还会与固定提交比较部分文件。普通开发分支使用上面的分项检查及 CI，历史复验保留原基线与条件。不要为通过当前迁移而删除原始差分断言。

### 合并前核对

- [ ] 这批改动能明确列出旧路径、新路径、兼容入口和直接消费者。
- [ ] 公开符号、类型、组件标签、逻辑键、产品包名和安装作用域保持兼容。
- [ ] 已覆盖字符串路径、动态导入、脚本生成文件、隔离构建和 CI 工作目录。
- [ ] 所有受影响的测试已执行，已解释新增、移除或跳过的用例。
- [ ] 已区分源文件路径导致的摘要变化和实际游戏内容的变化，未重写冻结基线。
- [ ] 两款产品通过各自的回归，运行时依赖图继续隔离。

### 回滚

某批次出现行为差异时，先保留失败输入、构建报告、依赖图和测试日志。按相反顺序回退该批及依赖它的提交，一起恢复源码路径、入口映射、生成清单和测试发现规则。使用原固定提交和空生成缓存重新构建，复跑失败项及双产品验证。若变更已发布，按交付工程的版本回退流程处理，保留用户存储、签名身份与安装作用域。
