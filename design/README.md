# Adventure Island 设计文档

> **当前状态（2026-11-30）：M7.8 历史切片后已发布 122 图村庄行走、Back type 0–7、全屏 PWA 与 Android TWA 配置；M8.0/M8.1 完成怪物审计与四表导入，R1–R3 完成来源研究。本轮已确定 M8 三技能、人物变身、双向测试受击和三次有效命中死亡的范围；总体设计和组件合同已扩展为候选，新增运行时与资源接入尚未完成实现验收。**
> 本目录是 Adventure Island 产品、架构与验收状态的统一入口。点名产品范围、实现存在、里程碑完成和 ABI 批准分别记录；标签、字段和算法形状仍非规范、未冻结。

## 1. 设计目标

本项目参考 CMS079 逆向证据与 OpenMS 的公开开发资料，在 LoomRealm 的 Subsystem / Renderer 架构上复刻冒险岛基础客户端能力：

1. 人物纸娃娃、装备遮挡和动作播放；
2. Back、Tile、Obj 组成的地图场景；
3. 人物移动、Foothold、Rope、Seat 与水陆状态；
4. Camera 与世界到屏幕坐标转换；
5. Portal 同图移动、跨图准备、提交和场景跳转；
6. 从历史三图、13 图验收集扩展到当前 122 图发布清单；
7. M8 的怪物、超级变身／金手指／潜龙出渊、人物变身和受击反馈，以及测试用怪物死亡流程。

这些条目描述产品目标；其中基础闭环已有实现，完整 CMS079 等价性和正式 ABI 批准是不同的验收层级。当前 canonical 运行路径已有 M0–M6 与 M7.1–M7.8 的分阶段证据，并在其后扩展了村庄行走（见 [实施路线图](./roadmap/IMPLEMENTATION-ROADMAP.md)）；旧 `cms-*` 仍保留兼容用例，但任何 `ms-*` 组件 ABI 都尚未正式批准。

## 2. 阅读路径

### 2.1 先理解产品范围

- [产品目标与阶段范围](./product/PRODUCT-GOALS.md)：基础功能、阶段切片、非目标和批准门。

### 2.2 再理解平台约束

- [LoomRealm 运行时与渲染架构](./architecture/LOOMREALM-RUNTIME-AND-RENDERING.md)：Subsystem 权威、Renderer 副本、进程/Worker 组合和通信协议。
- [Field 内容到画面的投影管线](./architecture/FIELD-PROJECTION-PIPELINE.md)：FSDB 如何经过 Adapter 与 Subsystem 变成 RenderNode、DOM 和局部 Canvas。
- [M8 Render 与技能运行时总体设计](./architecture/M8-RENDER-AND-SKILL-RUNTIME-DESIGN.md)：研究到本项目的设计交接；统一主体、Morph、技能实例、固定 West/East/North 技能键位、MISS／随机反馈、三次死亡、世界排序及场景生命周期。
- [M8.2 怪物运行时来源采用决策](./architecture/M8.2-MOB-RUNTIME-SOURCE-ADOPTION.md)：OpenMS 实现、GMS062 已核原指令与本轮 M8 采用边界；测试替代仅限数值提供器和三次致死判据，保留 CMS079 parity 缺口。

### 2.3 再理解输入资料

- [FSDB 内容模型](./content/FSDB-CONTENT-MODEL.md)：当前 `[FSDB]adventure` 的表、资源、存在性语义和投影边界。
- [实现对齐参考](./references/IMPLEMENTATION-ALIGNMENT-REFERENCE.md)：统一说明 CMS079 逆向台账、GMS v62 客户端重编译工程和 OpenMS 的权威顺序、固定版本、引用方式与禁止误用范围。
- [怪物运行时三源对齐分析](./references/MOB-RUNTIME-ALIGNMENT-ANALYSIS.md)：逐链路分析 CMS079、GMS v62 与 OpenMS 的怪物装载、实例、移动、战斗、状态、死亡、协议和渲染逻辑；实施顺序统一引用现行路线图。
- [M8 受击、技能与形态来源证据](./references/M8-COMBAT-AND-FORM-SOURCE-EVIDENCE.md)：玩家有符号保护、怪物伤害/反应分离、逐行结算、Morph 资格与排队攻击、数字激活锚点和时间映射；区分静态证据、OpenMS 本地政策、Loom 适配与目标版本缺口。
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

- [M8 本地 Codex 开发交接](./roadmap/M8-LOCAL-CODEX-HANDOFF.md)：M8 相关分支、当前设计基线、本地工作区处理和可复制的启动提示词。
- [M8.2a1：Field 呈现发布与缓存一致性](./roadmap/tasks/M8.2a1-FIELD-RENDER-PUBLISHER.md)：下一片直接实施的任务卡，包含代码入口、成功提交边界、四项行为验收和真实测试入口；状态仍为待实施。
- [M0–M8 实施路线图](./roadmap/IMPLEMENTATION-ROADMAP.md)：保留基础客户端历史里程碑，并在 §3.2 统一维护 M8 总体设计、Mob 基础、超级变身、攻击技能、测试反馈和死亡的增量与退出条件；M5/M6 证据见 [M5-MOVEMENT-EVIDENCE.md](./roadmap/M5-MOVEMENT-EVIDENCE.md) 与 [M6-PORTAL-EVIDENCE.md](./roadmap/M6-PORTAL-EVIDENCE.md)；M7.1–M7.3 证据见 [M7.1-WATER-THREE-MAP-EVIDENCE.md](./roadmap/M7.1-WATER-THREE-MAP-EVIDENCE.md)、[M7.2-THREE-MAP-RETURN-EVIDENCE.md](./roadmap/M7.2-THREE-MAP-RETURN-EVIDENCE.md) 与 [M7.3-ROPE-CLIMB-EVIDENCE.md](./roadmap/M7.3-ROPE-CLIMB-EVIDENCE.md)（均非正式 ABI 批准）。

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
│  ├─ M8.2-MOB-RUNTIME-SOURCE-ADOPTION.md
│  └─ M8-RENDER-AND-SKILL-RUNTIME-DESIGN.md
├─ content/
│  └─ FSDB-CONTENT-MODEL.md
├─ references/
│  ├─ IMPLEMENTATION-ALIGNMENT-REFERENCE.md
│  ├─ MOB-RUNTIME-ALIGNMENT-ANALYSIS.md
│  ├─ M8-COMBAT-AND-FORM-SOURCE-EVIDENCE.md
│  └─ OPENMS-DEVELOPMENT-REFERENCE.md
├─ roadmap/
│  ├─ IMPLEMENTATION-ROADMAP.md
│  ├─ M8-LOCAL-CODEX-HANDOFF.md
│  ├─ tasks/
│  │  └─ M8.2a1-FIELD-RENDER-PUBLISHER.md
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
| `GMS062-INSTRUCTION-CHECKED` | 对指定分支已交叉检查 RAW 与 lifted 原指令；范围以证据行/地址为限 | [M8 来源证据](./references/M8-COMBAT-AND-FORM-SOURCE-EVIDENCE.md)，不等于完整运行一致性 |
| `OPENMS-REFERENCE` | OpenMS/GMS083 的公开实现参考 | 固定提交 `07994de02756356e3e025e3aca9e79433898d2c8` |
| `OPENMS-CODE` | 已实际阅读固定实现中的执行路径；不把其原生地址注释当作独立原版证据 | [M8 来源证据](./references/M8-COMBAT-AND-FORM-SOURCE-EVIDENCE.md)，本地政策另行标记 |
| `LOOMREALM-CONTRACT` | 当前 LoomRealm gitlink 已提供的平台合同 | `HEAD:loom-realm`（2026-11-30 为 `ab47fcb0b6b5ac9e20bf455a7efb55e201f7263e`），现行 Web Presentation v3 |
| `PRODUCT-DECISION` | Adventure Island 明确选择或待决定的产品策略；必须注明状态 | 本目录中的范围决定、候选设计与 ADR |

使用规则：

- OpenMS 可以证明一种实现结构可行，不能单独证明 CMS079 的数值或行为。
- GMS v62 已核原指令可以支持其具体受击/形态分支，未核部分仍作结构导航。跨版本差异及函数完成度使其不能单独证明 CMS079；`RAW-src` 不等于行为正确，立即数别名错误需用 lifted 指令交叉检查。
- GMS v62 与 OpenMS 相互吻合仍不能自动升级为 `CMS079-PROVEN`；缺少目标版本证据时只能保持 gap 或形成显式 `PRODUCT-DECISION`。
- CMS079 逆向事实可以约束产品，但不会自动决定 DOM、Canvas 或 LoomRealm 投影形状。
- FSDB 保存内容事实，不保存 `stack-rank`、DOM key、Canvas batch、Camera 状态或场景事务。
- LoomRealm 只定义传输、权威和投影机制，不定义冒险岛业务字段。
- 产品选择必须注明已确定范围或待决定设计，不能伪装成逆向结论；已授权的 M8 范围不等于其运行时已实现。

## 5. 架构总览

```text
Content / FSDB
  只读内容事实、资源与来源顺序
        │
        ▼
Field Subsystem / Adapter
  Simulation、Movement、Portal、Camera Intent、M8 主体／形态／技能状态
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

- M8 新增技能／Morph／字形资源的目标版核对、内容导入、运行时实现及实际验收；当前文档更新不生成这些完成结论；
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
