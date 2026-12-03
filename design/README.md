# Adventure Island 设计文档

> **当前状态（2026-12-03）：M7 已发布 122 图与 PWA/TWA；M8.1 已接通变身、烟雾、金手指/索命展示及技能预加载，变身持续卡顿仍未解决。M8.2 按五阶段计划进入怪物地图巡逻设计，新增 Render 组件与 ABI 候选，尚未实现、批准或冻结；历史静态呈现切片不代表巡逻阶段完成。**
> 本目录是 Adventure Island 产品、架构与验收状态的统一入口。实现存在和里程碑完成不等于 ABI 批准；除非单独批准记录明确标记，否则这里的标签、字段、阶段范围和算法形状仍是候选设计。

## 1. 设计目标

本项目参考 CMS079 逆向证据与 OpenMS 的公开开发资料，在 LoomRealm 的 Subsystem / Renderer 架构上复刻冒险岛基础客户端能力：

1. 人物纸娃娃、装备遮挡和动作播放；
2. Back、Tile、Obj 组成的地图场景；
3. 人物移动、Foothold、Rope、Seat 与水陆状态；
4. Camera 与世界到屏幕坐标转换；
5. Portal 同图移动、跨图准备、提交和场景跳转；
6. 从历史三图、13 图验收集扩展到当前 122 图发布清单。

这些条目描述产品目标；其中基础闭环已有实现，完整 CMS079 等价性和正式 ABI 批准是不同的验收层级。当前 canonical 运行路径已有 M0–M6 与 M7.1–M7.8 的分阶段证据，并在其后扩展了村庄行走（见 [实施路线图](./roadmap/IMPLEMENTATION-ROADMAP.md)）；旧 `cms-*` 仍保留兼容用例，但任何 `ms-*` 组件 ABI 都尚未正式批准。

## 2. 阅读路径

### 2.1 先理解产品范围

- [产品目标与阶段范围](./product/PRODUCT-GOALS.md)：基础功能、阶段切片、非目标和批准门。

### 2.2 再理解平台约束

- [LoomRealm 运行时与渲染架构](./architecture/LOOMREALM-RUNTIME-AND-RENDERING.md)：Subsystem 权威、Renderer 副本、进程/Worker 组合和通信协议。
- [Field 内容到画面的投影管线](./architecture/FIELD-PROJECTION-PIPELINE.md)：FSDB 如何经过 Adapter 与 Subsystem 变成 RenderNode、DOM 和局部 Canvas。
- [M8.1 第二阶段视觉组件扩展](./architecture/M8.1-VISUAL-COMPONENT-EXTENSION.md)：`ms-morph`、`ms-effect`、Validator、资源/异步生命周期、RenderNode key 和浏览器注册的实现前设计。
- **[M8.1 视觉运行时修订合同](./architecture/M8.1-VISUAL-RUNTIME-CONTRACT.md)**：组件资源、提交、交接与错误合同；2026-12-03修订§7，区分身体占用、效果和再次施放。当前已有C/变身烟雾及X金手指、V索命施放表现；目标战斗仍关闭。
- [M8.1 视觉素材与动作动画对齐复核](./architecture/M8.1-VISUAL-ASSET-AND-ACTION-AUDIT.md)：固定 WZ 重转换、全部图片闭包、33 个 Morph 动作、技能视觉分支用途和逐帧运行时门禁。
- [M8.1 Active Body 缺口修复](./architecture/M8.1-ACTIVE-BODY-GAP-REPAIR.md)：结合 OpenMS 生命周期、LoomRealm key 规则和当前 Avatar 专用代码，给出 Morph locomotion 的事务、时钟、Validator 与文件级改造顺序。
- **M8.1 早期阶段二/三/四失败并撤销（2026-12-02历史事件）**：静态帧闭包曾被错误提升为运行时完成证据；不代表后续恢复的C/烟雾实现也被撤销。原因、架构矛盾和重做门见 [M8.1 视觉设计失败复核](./architecture/M8.1-VISUAL-DESIGN-FAILURE-REVIEW.md)。
- [M8.1 视觉重做详细设计报告](./architecture/M8.1-VISUAL-REBUILD-DESIGN-REPORT.md)：结合现场问题和当前源码，分析复用、属性快照、资源所有权、冷切换、完整动作、技能双阶段与事务缺口，给出最小扩展及必要验证；本轮只修订文档，未恢复实现或运行测试。
- **[M8.1 索命与金手指重新调研](./architecture/M8.1-SNATCH-DEMOLITION-ALIGNMENT.md)**：2026-12-03将V改为索命5121005；079源提取、062指令分支、OpenMS差异、内容增量和业务/Render适配边界。索命已正式增量导入，X/V施放表现已接通；§9记录产品采用规则。
- [M8.1 第三阶段视觉技能 Subsystem / Projection](./architecture/M8.1-SKILL-PRESENTATION-SUBSYSTEM-PROJECTION.md)：C变身、X金手指、V索命；身体占用、再施放、效果与未来命中分离的设计和实施边界。
- [M8.2 怪物运行时来源采用决策](./architecture/M8.2-MOB-RUNTIME-SOURCE-ADOPTION.md)：批准以 OpenMS 工程边界、GMS062 结构核对、显式产品决策和能力门开始实现；保留 CMS079 parity 缺口，但不再让其整体阻塞 M8.2a。
- [M8.2 怪物巡逻 Render 组件与 ABI 候选](./architecture/M8.2-MOB-RENDER-ABI.md)：新增 `ms-mob`、`ms-mob-resources`，扩展世界宿主、多实体排序与静态批次插入点；定义呈现数据、资源生命周期、待定预算与验收范围，未实现、未冻结。
- [M8.2 子系统进程内地图状态缓存](./architecture/M8.2-MAP-STATE-CACHE.md)：独立于图片缓存，按可配置地图数量和 TTL 保留旧地图业务状态，定义返图恢复、LRU 淘汰、切图事务及候选暂停模拟策略，尚未实现。
- [M8.2 设计审查问题记录](./architecture/M8.2-DESIGN-REVIEW-ISSUES.md)：记录五项 OPEN 问题、源码依据和关闭条件，区分预加载握手、切图提交、业务快照、视觉身份及同键排序，并提供全局资源缓存分支的接续边界。
- [全局渲染资源加载与切图显示改造计划](./architecture/GLOBAL-RENDER-RESOURCE-PLAN.md)：保持现有组件树和 ABI，已接入共享图片读取/解码、租用、闲置缓存及首帧显示门控；§8 记录专项/PWA 验证、配置与全量测试限制。

### 2.3 再理解输入资料

- [FSDB 内容模型](./content/FSDB-CONTENT-MODEL.md)：当前 `[FSDB]adventure` 的表、资源、存在性语义和投影边界。
- [M8.1 技能 WZ → FSDB 数据范围](./content/M8.1-SKILL-FSDB-DATA-SCOPE.md)：三个技能、Morph `1001` 的完整源转换闭包、发布白名单和验证门。
- [实现对齐参考](./references/IMPLEMENTATION-ALIGNMENT-REFERENCE.md)：统一说明 CMS079 逆向台账、GMS v62 客户端重编译工程和 OpenMS 的权威顺序、固定版本、在线/本机访问入口、引用方式与禁止误用范围。
- [怪物运行时三源对齐分析](./references/MOB-RUNTIME-ALIGNMENT-ANALYSIS.md)：逐链路分析 CMS079、GMS v62 与 OpenMS 的怪物装载、实例、移动、战斗、状态、死亡、协议和渲染逻辑，并列出 M8.2 研究门与禁用项。
- [M8.2 怪物运行时研究 R1 记录](./roadmap/M8.2-MOB-RUNTIME-RESEARCH-R1-EVIDENCE.md)：登记 G42–G49、复核 EV-85 排序证据边界，并记录 fail-closed 校验与当前原始二进制阻塞。
- [M8.2 怪物运行时研究 R2 记录](./roadmap/M8.2-MOB-RUNTIME-RESEARCH-R2-EVIDENCE.md)：恢复目标 DLL、建立 `0x693713` 的 GMS062/OpenMS 跨版本结构指纹，并撤销旧 Mob 高位派发材料中的逐包伪 schema。
- [M8.2 怪物运行时研究 R3 记录](./roadmap/M8.2-MOB-RUNTIME-RESEARCH-R3-EVIDENCE.md)：复核 OpenMS/GMS062 可回答范围、统计 22 个缺 delay 帧，并把 G42–G49 从统一研究阻塞改为产品决策、分能力门或禁用。
- [OpenMS 开发参考](./references/OPENMS-DEVELOPMENT-REFERENCE.md)：固定提交中的场景、动画、Avatar、Camera、Movement、Portal 资料，以及可借鉴与不可提升为 CMS079 事实的边界。

### 2.4 最后阅读组件候选

- [MS 组件索引](./ms-components/README.md)
- [Field 组件树](./ms-components/FIELD-COMPONENT-TREE-DRAFT.md)
- [DOM + Multi-Canvas 世界渲染](./ms-components/WORLD-RENDERING-ARCHITECTURE-DRAFT.md)
- [共享 Paint Unit ABI 草案](./ms-components/FIELD-PAINT-UNIT-ABI-DRAFT.md)

### 2.5 查看实施顺序

- [M0–M7 实施路线图](./roadmap/IMPLEMENTATION-ROADMAP.md)：从可复现基线、真实 WebProjector spike、单图投影，到 Movement、Portal、三图闭环和 13 图扩展的候选交付顺序与退出条件；M5/M6 证据见 [M5-MOVEMENT-EVIDENCE.md](./roadmap/M5-MOVEMENT-EVIDENCE.md) 与 [M6-PORTAL-EVIDENCE.md](./roadmap/M6-PORTAL-EVIDENCE.md)；M7.1–M7.3 证据见 [M7.1-WATER-THREE-MAP-EVIDENCE.md](./roadmap/M7.1-WATER-THREE-MAP-EVIDENCE.md)、[M7.2-THREE-MAP-RETURN-EVIDENCE.md](./roadmap/M7.2-THREE-MAP-RETURN-EVIDENCE.md) 与 [M7.3-ROPE-CLIMB-EVIDENCE.md](./roadmap/M7.3-ROPE-CLIMB-EVIDENCE.md)（均非正式 ABI 批准）。

路线图只组织实施依赖，不会自动批准产品范围、组件 ABI 或算法选择。

## 3. 文档结构

```text
design/
├─ README.md
├─ product/
│  └─ PRODUCT-GOALS.md
├─ architecture/
│  ├─ LOOMREALM-RUNTIME-AND-RENDERING.md
│  ├─ FIELD-PROJECTION-PIPELINE.md
│  ├─ M8.1-VISUAL-COMPONENT-EXTENSION.md
│  ├─ M8.2-MOB-RUNTIME-SOURCE-ADOPTION.md
│  ├─ M8.2-MOB-RENDER-ABI.md
│  └─ M8.2-MAP-STATE-CACHE.md
├─ content/
│  ├─ FSDB-CONTENT-MODEL.md
│  └─ M8.1-SKILL-FSDB-DATA-SCOPE.md
├─ references/
│  ├─ IMPLEMENTATION-ALIGNMENT-REFERENCE.md
│  ├─ MOB-RUNTIME-ALIGNMENT-ANALYSIS.md
│  └─ OPENMS-DEVELOPMENT-REFERENCE.md
├─ roadmap/
│  ├─ IMPLEMENTATION-ROADMAP.md
│  ├─ M0-BASELINE-EVIDENCE.md
│  ├─ M1-SPIKE-EVIDENCE.md
│  ├─ M2-ADAPTER-EVIDENCE.md
│  ├─ M3-FIELD-EVIDENCE.md
│  ├─ M4-AVATAR-EVIDENCE.md
│  └─ M7.3-ROPE-CLIMB-EVIDENCE.md
└─ ms-components/
   ├─ README.md
   ├─ FIELD-COMPONENT-TREE-DRAFT.md
   ├─ FIELD-PAINT-UNIT-ABI-DRAFT.md
   ├─ WORLD-RENDERING-ARCHITECTURE-DRAFT.md
   └─ ms-*.md
```

`product` 描述“要做什么”；`architecture` 描述“权威和数据怎样流动”；`content` 描述“已有内容事实”；`references` 描述“外部实现资料怎样使用”；`roadmap` 描述“按什么验证顺序落地”；`ms-components` 才描述“Renderer 中的候选视觉组件”。

## 4. 证据与决策标签

设计结论必须区分以下来源，不允许互相替代：

| 标签 | 含义 | 当前权威来源 |
| --- | --- | --- |
| `FSDB-FACT` | 自研内容库中实际存在的字段、记录和资源 | `content/adventure_design.md`、`content/[FSDB]adventure` |
| `CMS079-PROVEN` | 经过逆向台账验收的原版行为 | `research/source-of-truth/claims.csv`、`evidence.csv`、`gaps.csv` |
| `GMS062-RECOMP-REFERENCE` | GMS v62 原客户端静态重编译/反编译工程的跨版本参考 | 固定提交 `e7e4ca75337fbb9581127614f7de8b6bfa83e4be` |
| `OPENMS-REFERENCE` | OpenMS/GMS083 的公开实现参考 | 固定提交 `07994de02756356e3e025e3aca9e79433898d2c8` |
| `LOOMREALM-CONTRACT` | 当前 LoomRealm gitlink 已提供的平台合同 | `HEAD:loom-realm`（2026-11-29 为 `a772970705edaf428a11d45f1c294bc57fab2bc6`） |
| `PRODUCT-DECISION` | Adventure Island 自己需要批准的设计选择 | 本目录中的候选设计与后续 ADR |

使用规则：

- OpenMS 可以证明一种实现结构可行，不能单独证明 CMS079 的数值或行为。
- GMS v62 重编译资料可辅助定位原客户端结构和控制流，但跨版本差异及函数完成度使其不能单独证明 CMS079；`RAW-src` 也不等于行为正确。
- GMS v62 与 OpenMS 相互吻合仍不能自动升级为 `CMS079-PROVEN`；缺少目标版本证据时只能保持 gap 或形成显式 `PRODUCT-DECISION`。
- CMS079 逆向事实可以约束产品，但不会自动决定 DOM、Canvas 或 LoomRealm 投影形状。
- FSDB 保存内容事实，不保存 `stack-rank`、DOM key、Canvas batch、Camera 状态或场景事务。
- LoomRealm 只定义传输、权威和投影机制，不定义冒险岛业务字段。
- 产品选择必须明确标为候选，不能伪装成逆向结论。

## 5. 架构总览

```text
Content / FSDB
  只读内容事实、资源与来源顺序
        │
        ▼
Field Subsystem / Adapter
  Simulation、Movement、Portal、Camera Intent
  解析内容、计算世界排序、构造权威 RenderDomain tree
        │
        │ Render Update v1
        ▼
Renderer Store
  每个 Subsystem 的只读 Render replica
        │
        ▼
WebProjector
  机械创建、移动、更新 Custom Elements
        │
        ▼
Business Custom Elements
  Shadow DOM、局部 Canvas、资源解码、视觉帧、非权威缓存
```

最重要的边界：

- Subsystem 是业务和 Render Projection 的权威。
- Renderer 不从 DOM、FSDB 或邻接节点反推业务状态。
- WebProjector 不创建第二套 desired tree，只投影 Renderer Store 中的副本。
- Custom Element 可以拥有 Renderer-local 动画相位，但不能用动画完成决定移动、战斗或传送结果。
- DOM + Multi-Canvas 的“多”来自独立 Paint Unit 和安全批次，不是固定六张或八张 Canvas。

## 6. 当前设计状态

### 已有可信基础

- LoomRealm RenderDomain、Render Update、Renderer Store、WebProjector 和 Content capability 已存在于固定提交。
- CMS079 已闭合 Tile/Obj key、ordered-tree comparator、Avatar 世界插入 key、纸娃娃遮挡、Portal 到达、部分完整物理循环和世界到屏幕 Camera 公式。
- `[FSDB]adventure` 当前发布清单包含 122 张地图；原 13 图是历史审计集。地图放置记录、Avatar 结构、资源和物理配置见内容模型。
- 旧 `cms-actor` 已验证局部 Canvas、资源解码、动画帧和“位置更新不重绘 Avatar”这一更新分离策略。
- M0 已复验固定 Gitlink、锁定依赖、deterministic bundle、generic PWA staging 与 canonical Service Worker E2E；M1 已通过真实 Renderer Store/WebProjector 验证 managed Light DOM、共同 world-plane、跨类型遮挡、有限 Canvas、identity 保留和静态画面无冗余重绘；M2 已对 `222000000` 建立纯 FSDB 内容闭包与 Adapter/Projection；M3 已完成静态 Field 验收（历史基线：FieldPlan 闭包 167、首帧读取 146）；M4 已接入 `ms-avatar` + `ms-action`（闭包 171、首帧读取 150）；**M5 验证通过**——Subsystem 权威固定 tick、Foothold 行走/跳跃/落地、Camera follow/clamp、FSDB 物理配置身份、玩家深度更新和局部失效边界；**M6 实验闭环完成**——222000000↔222000001 Portal 原子事务；**M7.1 实验闭环完成**——第三份 230030200 FieldPlan、四条批准 Portal 边、整图泳态、真实 FSDB `fly` 两帧、精确缺口/资源发布门，以及真实 Chromium A→B→C 和局部失效预算均已取证；**M7.2 实验切片完成**——可信 C→B 返程、B↔C 重复替换、scene epoch/key 不复用和退役载体异步隔离已取证；**M7.3 实验切片完成**——真实 RopePlan、Subsystem 权威 grab/climb/exit、`rope` 纸娃娃动作、局部失效与 Chromium B→A 返回已取证；**M7.4 实验切片完成**——`230030200` 的非零 `cx/cy` 有界重复、零步长单图、type4 本地滚动和 Camera counter-position 已取证；**M7.5 实验切片完成**——11 条 `flow:1` 鱼 Obj 的多帧、局部滚动、锚点与退役生命周期已取证；**M7.6 实验切片完成**——`800×600`↔`1000×700` envelope 内 Back/Obj viewport relayout、Content 保留与 bounded Chromium/PWA soak 已取证；**M7.7 实验切片完成**——13 图 scope 内 Back `ani` 全帧与 renderer-local `delay` 循环；**M7.8 发布验证切片完成**——四图 FieldPlan、`ms-viewport` frame、230030100 aqua link、静态失效边界、bounded release soak 与已实测 30 分钟资格门。详见 [M0](./roadmap/M0-BASELINE-EVIDENCE.md)–[M7.8](./roadmap/M7.8-RELEASE-VALIDATION-EVIDENCE.md)；里程碑完成仍不代表组件 ABI 或完整 CMS079 物理等价性批准。

### 尚未批准或仍有证据缺口

- 完整 Scene ABI、最终标签集合和字段闭集；
- `stack-rank` 的最终编码与静态 Batch Planner；
- Camera 的 M5 历史决定是立即居中；当前代码使用首次 snap、28px hold 和阻尼跟随。新策略的产品批准记录仍需补齐；
- Movement 的 Rope/Seat/水域/drop-through 最终语义、CMS079 force 链和最终配置 ABI（Rope 仅完成 M7.3 实验切片）；
- Back type 0–7 与 Obj `flow=1` 已有产品实现；`flow=2/3` 仍诊断降级，Portal 视觉和原版时序等价性待单独取证；
- Renderer-local scene ready/transition gate；
- RenderClock、共享 decoded cache 和 ProjectionBatch 等跨组件能力。

## 7. 历史文档

以下文件保留推演和审计价值，但不是当前入口：

- [Scene / RenderNode 探索性架构](./ms-components/RENDERNODE-ARCHITECTURE.md)
- [历史 RenderNode 基线审计](./ms-components/RENDERNODE-BASELINE-AUDIT.md)
- `docs/product-first/` 下的 2026-11-16 需求、ADR 和路线图档案
- `components/` 下旧 `cms-*` ABI 与 MapScenePlanV1

历史文件中的 `Frozen`、`V1/V2`、`PRODUCT-READY` 或路线图状态不能覆盖本目录当前的未批准状态。

## 8. 新能力与 ABI 正式批准前的核验门

1. 产品阶段范围和目标地图获批；
2. FSDB → Projection 字段映射和存在性语义获批；
3. 世界排序、稳定 tie identity 和 Paint Unit 切分获批；
4. Scene root、DOM/Shadow DOM、Camera transform 和组件 children 规则通过真实 WebProjector spike；
5. Movement/Portal/Camera 权威状态不泄漏到 Renderer；
6. 资源失败、旧 epoch 回调、场景切换与 last-good 行为可验证；
7. 所需能力在固定 LoomRealm 中真实存在，或明确作为上游集成提案处理；
8. Node、浏览器、像素、回放与性能验收命令可复现。

## 9. 许可证与素材边界

- 不运行原始 CMS079 客户端。
- 不提交客户端二进制、WZ、完整 FSDB 导出或未授权素材。
- OpenMS 为 GPL-3.0；可用于研究公开行为和独立实现，不复制、vendor 或链接其源码。
- 新实现应保留来源、固定提交、差异说明和独立实现记录。
