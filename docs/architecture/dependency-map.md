# LRSS-MSC 核心与产品依赖图（M1）

**状态：** M1 静态架构依赖地图；不是完整 AST 自动生成图。  
**基线：** `c7efe956ce2ce79f679a2162754052126eebd600`。  
**详细迁移提案：** [core-layout.md](core-layout.md)。

## 1. 逻辑依赖总图

箭头表示“调用方/组合方依赖被调用方”。该图表达允许的目标边界；不是声称当前所有源码已完全符合目标边界。

```mermaid
flowchart TD
  WT[World Travel product] --> LRSS[LRSS simulation]
  WT --> MSC[MSC presentation]
  WT --> Content[Reviewed content and content model]
  WT --> Adapter[LoomRealm product adapter]
  BB[Boss Battle product] --> LRSS
  BB --> MSC
  BB --> Content
  BB --> Adapter
  Adapter --> Framework[LoomRealm submodule]
  Adapter --> LRSS
  Adapter --> MSC
  Tools[Build and verification tools] --> ContentTools[Node content readers and validators]
  Tools --> LRSS
  Tools --> MSC
  Delivery[Delivery and packaging] --> WTBuild[World Travel build output]
  Delivery --> BBBuild[Boss Battle build output]
```

## 2. 允许的依赖方向

| 调用方 | 允许依赖 | 不应依赖 |
|---|---|---|
| `projects/world-travel` | LRSS public/adapter API、MSC browser components、LoomRealm、产品内容和产品规则 | Boss Battle 私有实现；共享核心不应反向导入 World Travel 产品 |
| `projects/boss-battle` | LRSS、MSC、LoomRealm、经审核的共享内容产物和自身规则 | World Travel runtime、战斗/技能/地图会话私有模块；兄弟产品运行时 bundle |
| `src/simulation` | 纯数据合同、注入的产品规则/定义、标准运行时能力 | DOM、MSC components、FSDB Node I/O、产品命名空间和数值/地图白名单 |
| `src/presentation` | 浏览器数据模型、资源/投影合同、simulation 的只读公开状态 | 第二份权威世界状态、产品战斗规则、Node 文件系统读取 |
| `src/content` | 纯数据结构、校验与可版本化内容模型 | 活动世界状态、Renderer 发布、DOM 生命周期 |
| `src/adapters/loom-realm` | LoomRealm、LRSS/Preset Presentation contracts | 产品选择策略、技能准入和游戏数值政策 |
| `tools/` | Node FSDB readers、content model、products、simulation/presentation build entrypoints | 作为浏览器运行时依赖 |
| `delivery/` | 已验证构建产物、产品清单、签名与发布流程 | 源码私有模块作为线上运行依赖 |

## 3. 当前已确认的依赖耦合

### 3.1 World Travel → LRSS

- `systems/adventure-map/subsystem.mjs` 使用 `lrss/index.mjs` 的 Handler 等能力。
- `public-host.mjs` 直接组合 `lrss/host.mjs`、`definitions.mjs` 和 movement 实现。
- 产品保留地图内容准入、Portal 选择、伤害/随机数、技能、NPC、缓存和资源发布策略。
- 目标：产品经稳定根 API 或明确的可信 adapter entry 接入，不复制 simulation 状态所有者。

### 3.2 World Travel → MSC

World Travel 的 `presentation.json` 通过逻辑键注册 MSC browser scripts；产品 Subsystem 还直接使用 MSC 内部合同/工具文件，例如 Viewport scene gate、body presentation channel、viewport envelope 和资源投影函数。

迁移时必须区分：
1. 对外稳定组件标签与 Content 逻辑键；
2. 组件公开浏览器入口；
3. 当前被产品直接引用的内部模块。

内部相对路径不等于已承诺的公开 API。迁移前应盘点直接消费者，再决定 adapter/export map。

### 3.3 Boss Battle → World Travel（构建期）

当前 `projects/boss-battle/scripts/content.mjs` 在构建时直接导入：
- `projects/world-travel/systems/adventure-map/npc-runtime-state.mjs`
- `npc-projection.mjs`
- `npc-render-tree.mjs`
- 以及 `msc/components/ms-field/src/render-preparation.mjs`

Boss Battle 构建器通过 source report、payload SHA、admission 差异、content resource SHA 和 esbuild metafile 验证输入；运行时依赖图禁止 World Travel 产品代码。

这表示“运行时隔离已有检查”与“构建期产品解耦尚未完成”同时成立。M5 的任务应是用由源产品生成、版本化且带摘要的 NPC/场景构建产物替代对 World Travel 私有实现的导入，不能通过复制 NPC 算法或放宽 SHA 校验解决。

### 3.4 产品 → LoomRealm

两个产品运行时依赖 LoomRealm subsystem/common-controls；构建脚本也直接引用子模块下的 PWA bundle builder、框架包和 Playwright。当前 Submodule 在 World Travel 内部，但逻辑上是仓库级共享框架依赖。

目标：
- 原始 Submodule 放在 `frameworks/loom-realm/`；
- LRSS-MSC 的桥接/适配代码放在 `src/adapters/loom-realm/`；
- 迁移 gitlink path，但不改变 gitlink SHA。

## 4. 关键特殊耦合：MSC browser classic build

根 `scripts/build-msc.mjs` 以固定组件列表依次调用各组件脚本。部分组件构建器使用手工维护的有序源码清单，把模块源码拼接成 browser classic script。

因此移动组件源码时，不能只保留旧路径的 re-export：
- 构建器必须读取真实新路径；
- 顺序清单必须同步；
- 生成 browser 输出的资源逻辑键必须稳定；
- World Travel 与 Boss Battle 的资源绑定/内容映射必须同步；
- `check:msc` 应在移动前后验证生成物；
- 若字节发生变化，必须说明变化来源并重新验收预算与浏览器行为。

## 5. 关键特殊耦合：隔离 source view

World Travel source-view 不是简单复制目录。它有审核文件身份、LF/CRLF 规则、FSDB 文件 SHA、WZ 重建内容、内容范围和路径树摘要。

移动共享目录时要同步审计：
- source-view 采集哪些根级目录；
- 哪些文件是 root documents；
- 哪些路径参与 content bindings；
- 哪些文件通过 reviewed pins 固定；
- source view stamp 如何计算；
- 测试和构建如何定位隔离工作树。

目录迁移造成的 path digest 改变必须与内容 bytes 改变区分；不得刷新冻结内容身份以消除差异。

## 6. 迁移批次与风险排序

| 领域 | 风险 | 原因 | 推荐批次 |
|---|---|---|---|
| 稳定入口与合同 | 中 | 需保证导出和类型同一实现 | M2 |
| LRSS Simulation | 高 | 状态所有权、授权、Tick、候选和运动语义 | M3 |
| MSC Presentation | 高 | classic build 清单、资源逻辑键、产品内部引用 | M4 |
| Content/FSDB | 高 | 审核 SHA、Node/Browser 边界、内容准入 | M5 |
| World Travel 内部 | 高 | 120 个直属模块、动态/相对路径和多种宿主 | M6 |
| tools/tests/docs/delivery | 中高 | glob、cwd、source-view、CI 和发布白名单 | M7 |
| LoomRealm Submodule path | 高 | gitlink、workspaces、lockfile、CI 和隔离构建 | M7 后段 |
| 旧路径清理 | 高 | 隐藏消费者、历史验证和兼容导出 | M8 |

## 7. M1 后续必须补齐的机器化审计

本文件不声称完整枚举所有 import。进入 M2/M3 前应增加可重复的依赖审计工具或脚本，至少覆盖：
- 静态 ESM import/export；
- 动态 import 和 import.meta.url 路径；
- `readFile/resolve/join` 中的路径常量；
- JSON/YAML workflow 中的 cwd、glob 和 artifact paths；
- npm scripts/workspaces/exports；
- 生成器源码清单；
- presentation content logical keys；
- source-view include roots 与 reviewed pins；
- Boss Battle runtime metafile 与 build-only import；
- 测试命令解析的测试文件集合。

该审计结果应作为每个迁移 PR 的附件/证据，而不是一次性静态图后长期沿用。