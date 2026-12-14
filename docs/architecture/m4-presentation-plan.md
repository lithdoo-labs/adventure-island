> 历史预审记录。正文保留文档分支 `245b41fd` 的组件盘点、风险判断和当时状态。当前迁移与 CI 结果见 [阶段进度](migration-progress.md)和[最终验收记录](../acceptance/m1-m8-acceptance.md)。

# M4 Presentation 迁移审计与实施计划

**状态：** M4 预审完成；源码搬迁尚未开始。  
**分支：** `docs/core-architecture-and-layout`  
**基线：** `main@c7efe956ce2ce79f679a2162754052126eebd600`  
**当前分支 HEAD：** `a22f69495e7d813329c0c6999ba5cc2d0f0c1ec2`  
**前置条件：** M2 PR #85 尚为 Draft 且 CI 仍在运行；M3 Simulation 尚未完成。因此本文件只完成 M4 组件盘点、风险分层和批次设计，不提前移动代码。

## 1. M4 目标

将经消费者审计的正式浏览器表现组件迁至：

```text
src/presentation/
├── components/
│   ├── cms-actor/
│   ├── ms-avatar/
│   ├── ms-field/
│   ├── ms-mob/
│   ├── ms-npc/
│   ├── ms-skill-visual/
│   └── ms-viewport/
├── projection/
├── resources/
└── index.mjs
```

以上是目标分区，不代表本轮应创建所有空目录。只有职责与消费者确认后的源码才移动。组件的浏览器产物、构建脚本、测试和历史文档应分别处理，不能无差别地一起移动。

`ms-map-adapter` 暂不直接整体归入 Presentation：其 README 声明它包含纯 FSDB 解析、排序和有界 RenderNode 投影，既有内容解析职责，也有表现投影职责。应在 M5 Content 与 M4 Presentation 之间拆分归属，M4 只迁移被确认的纯投影模块，FSDB 解析留待 M5。

## 2. 基线目录盘点

Git 树统计（按当前分支 HEAD 的 tracked blob）：

| 组件 | 文件数 | src | test | scripts | browser | 说明 |
|---|---:|---:|---:|---:|---:|---|
| cms-actor | 27 | 4 | 15 | 1 | 1 | 兼容 Actor 表现组件 |
| ms-avatar | 22 | 13 | 6 | 1 | 1 | 候选人物局部视觉宿主 |
| ms-field | 44 | 17 | 23 | 1 | 1 | Field/场景/相机表现与握手 |
| ms-mob | 7 | 4 | 1 | 1 | 1 | Mob 表现 |
| ms-npc | 12 | 7 | 1 | 3 | 1 | NPC 表现与目录生成工具 |
| ms-skill-visual | 14 | 10 | 2 | 1 | 1 | 技能视觉表现 |
| ms-viewport | 12 | 7 | 3 | 1 | 1 | Viewport/场景准备 |
| ms-map-adapter | 213 | 17 | 195 | 0 | 0 | 解析、投影及大量固定测试夹具 |

合计 351 个 tracked files。计数仅用于规模规划，不等于每个文件都应迁移到新目录。组件测试、生成脚本、浏览器产物和文档需要不同的归属决策。

## 3. 当前构建约束

根 `scripts/build-msc.mjs` 固定按以下顺序调用七个构建器：

1. cms-actor
2. ms-avatar
3. ms-mob
4. ms-npc
5. ms-skill-visual
6. ms-field
7. ms-viewport

`ms-map-adapter` 不在该七项 browser build 列表中。

迁移后必须保持构建顺序和产物相对位置/内容合同；只能在对应构建器路径已迁移并验证后更新调用路径。每个组件构建器都要检查：
- 手工源码拼接清单及顺序；
- browser classic script 输出路径；
- `--check` 比较逻辑；
- 组件内部相对 import；
- 资源注册/逻辑键；
- 构建器 cwd 与根路径推导。

不可只移动 src 并假设构建器能自动发现新目录。

## 4. 已知产品消费者

### World Travel
- `projects/world-travel/presentation.json` 通过逻辑键注册 MSC browser scripts。
- World Travel Subsystem 直接消费若干 MSC 内部合同模块，不能将它们一律视为公开 API。
- Field/Viewport 的 scene preparation、viewport envelope 和投影 helper 存在跨目录引用。
- Avatar/WorldItem 的属性与投影合同由产品侧提供；组件不得取得 Movement、Camera、Portal 或战斗权威状态。

### Boss Battle
- 共享 Field 与 Viewport 的部分相机/场景握手能力。
- Boss Battle 的构建与运行时隔离必须保持；不得因此导入 World Travel 产品实现。
- 共享内容和组件入口必须经显式绑定，不得让产品依赖对方组件的私有相对路径。

### Tests / Tools
- 根 `scripts/build-msc.mjs`；
- 根 `npm run test:msc` glob；
- 各组件内部 test、scripts、browser 产物；
- World Travel 与 Boss Battle 各自的 presentation/resource manifests；
- source-view 中参与审计和摘要的路径；
- Chromium 视觉、资源生命周期、性能和像素基准测试。

完整消费者图仍须在每个迁移批次通过静态 import、动态 import、路径字符串、manifest key 和构建器清单重新扫描。当前清单是已确认消费者类别，不宣称已列尽每条引用。

## 5. ABI 决策

当前 `msc/README.md` 明确说明：现有标签、逻辑键、锚点、资源准入和表现行为沿用原实现，但这不等于所有历史 MSC 标签 ABI 已冻结。多个组件 README 也标注候选实现、NOT APPROVED 或不是冻结 ABI。

因此 M4 应先做“实现路径迁移”，不能借机把内部模块全部公开为 npm subpath。

必须保持：
- 自定义元素标签及注册行为；
- presentation.json 中的 namespace/key/databasePath；
- 资源读取、共享池、解码、缓存和 teardown 语义；
- DOM 生命周期、epoch 和过期异步结果隔离；
- 绘制顺序、Canvas bounds、像素输出和预算；
- 两产品的 classic bundle 装配及资源 allowlist。

`lrss-msc/presentation` 子路径应在 M4 后段单独决定。只有当稳定入口确实有清晰的公共 ABI、类型定义、browser-only 依赖闭包和两个产品消费者测试时才加入 package exports。M4 不以“创建入口”为验收目标。

## 6. 建议的 M4 批次

| 批次 | 内容 | 风险 | 验证 |
|---|---|---|---|
| M4.0 | 组件导出/标签/资源键/消费者清单与生成物基线 | 中 | inventory、路径扫描、构建产物 SHA |
| M4.1 | 迁移独立组件 cms-actor、ms-mob、ms-npc | 中高 | 组件单测、构建 --check、两产品 staging |
| M4.2 | 迁移 ms-avatar、ms-skill-visual | 高 | 时序、资源 epoch、Canvas 像素、teardown |
| M4.3 | 迁移 ms-viewport | 高 | scene preparation handshake、viewport envelope、生命周期 |
| M4.4 | 迁移 ms-field | 很高 | 相机、场景树、Field projection、Chromium 与像素基准 |
| M4.5 | 拆分 ms-map-adapter 中纯投影职责 | 高 | parser/projection 单独合同；FSDB parser 归 M5 |
| M4.6 | 更新根构建器、测试 glob、产品资源映射与文档 | 高 | check:msc、test:msc、受影响产品集成测试 |

建议先从 M4.1 的独立组件试点开始，不要先动 ms-field 或 ms-map-adapter。每个批次单独提交，可回滚。

## 7. 验收策略

### L1 每个组件批次
- 组件相关单元测试；
- 对应 build script 的正常构建和 `--check`；
- 新旧模块导出一致性；
- 静态/动态 import 与路径字符串扫描；
- package/browser 依赖闭包检查；
- git diff --find-renames 确认仅路径变化和必要路径修正。

### L2 M4 阶段结束
- `npm run check:msc`
- `npm run test:msc`
- World Travel 与 Boss Battle staging/build；
- 两产品 presentation/resource binding 检查；
- Field/Avatar/Viewport 关键 Chromium 回归；
- classic browser artifacts 的字节差异说明；
- 产品入口、标签和逻辑键不变证明。

### L3 最终验收
M8 完成时再执行完整双产品 CI、完整内容重建、Android/PWA 与发布验收。M4 不应每个小批次都触发全量 WZ 123 地图重建和 APK 发布。

## 8. M4 启动门槛

开始 M4.1 源码迁移前必须满足：
1. M2 PR #85 已通过所需 CI 并合并，或明确批准采用其他集成方案；
2. M3 Simulation 迁移完成并通过其阶段验收，避免两个核心目录同时大规模改动；
3. 取得 M4.0 组件消费者与构建产物清单；
4. 确认当前分支与 main 基线同步；
5. 每批次使用独立 PR，不在同一个 PR 同时迁移 Simulation 与 Presentation。

**当前结论：M4 设计审计已完成；M4 源码迁移被 M2/M3 前置阶段阻塞。不得把本文件创建或 M4 规划完成标记为组件迁移完成。**
