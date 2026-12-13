# LRSS-MSC

**LoomRealm Subsystem MapleStory Core** 提供游戏世界模拟、表现组件和内容处理能力。World Travel（原 Adventure Island）与 Boss Battle 分别在 `projects/world-travel/` 和 `projects/boss-battle/` 中装配这些能力。

[核心架构与目录迁移方案](docs/architecture/core-layout.md) 说明统一命名、模块边界、路径对照、迁移顺序及验证方法。[迁移进度](docs/architecture/migration-progress.md) 记录各批次的实现和验证。根包与 `lrss-msc/simulation` 共用 `src/simulation/`，Presentation 与 Content 子路径尚未发布。

## 当前结构

2026-12-12 已恢复原 PWA 默认入口，撤销自编 HP/伤害/复活的双图客户端。当前完整交付状态见 [DELIVERY-ACCEPTANCE.md](lrss-msc/DELIVERY-ACCEPTANCE.md)，公开合同见 [LRSS v1](lrss/PUBLIC-CONTRACT.md)。早期修复与验证见 [修复记录](lrss-msc/REPAIR-20261212.md)，原问题见 [核查记录](lrss-msc/AUDIT-20261212.md)。

- `src/simulation/`（保留 `lrss/index.mjs` 与 `lrss/index.d.ts`）提供公开 Host/类型、定义与双 Registry、Handler/Avatar/Actor、Map/Slot、持续执行、业务候选与交接协调，以及原运动内核。
- `src/presentation/` 包含七个组件、浏览器脚本、共享资源服务、渲染准备和地图投影。组件直接从 `src/presentation/components/` 加载，两个产品仍按各自的清单顺序打包浏览器脚本。
- `src/content/` 将[浏览器可用的地图数据与校验](src/content/index.mjs)和 [Node 文件读取与摘要计算](src/content/node.mjs)分开。地图解析和排序位于 `src/content/map/`，由[离线装配入口](src/presentation/projection/map-adapter/build.node.mjs)连接布局和投影。旧地图适配器保留转导出。
- `projects/world-travel/` 保留游戏入口、内容和规则。[地图子系统](projects/world-travel/systems/adventure-map/)按宿主、传送、地图、角色、战斗、NPC、表现与离线处理分组。旧文件位置见 [M6 路径对照](docs/architecture/m6-world-travel.md)。
- `projects/boss-battle/`：第二个产品宿主，按[构建报告](docs/architecture/m5-content-plan.md)接收已准入的安装包和自由市场 NPC 初始数据。
- `frameworks/loom-realm/` 是两款产品使用的固定版本子模块。首次检出请先执行 `git submodule update --init --recursive`。
- [工程目录与验证](docs/architecture/m7-engineering.md)列出工具、测试和 Android 壳的迁移路径。
- [设计决策](docs/decisions/)、[内容样例](examples/)和[验收证据](docs/acceptance/evidence/)分别维护。历史设计与证据原件仍在 `lrss-msc/`。
- `archive/rejected-lrss-pilot/`：被否决的试验，仅用于追溯，不参与运行或验收。

## 构建与运行

```powershell
npm ci
npm ci --prefix frameworks/loom-realm
npm run build:framework
npm run build
npm run dev -- --port 4174
```

本隔离工作区使用 4174，保留原工作区的 4173 服务。打开 `http://127.0.0.1:4174/`，自动进入 `/pwa/adventure-island/`：自由市场、11 个 NPC 和原 123 图内容。当前右侧使用此原地址；安装等待空白已补足启动反馈，原会话刷新验收见 [启动修复记录](lrss-msc/PWA-STARTUP-20261212.md)。`/play`、`/lrss` 返回 410，防止误用旧试验。构建输入是仓库内的原 M8.7 内容快照及 FSDB，逐文件验证摘要，不依赖被忽略的历史安装归档。

## 验证

```powershell
python -m pip install -r tools/content/requirements-content.txt
npm run check:components
npm run test:presentation
npm run test:simulation
npm run pwa:verify
node tools/verification/compare-original-game.mjs
```

最后一条会以相同原内容分别运行冻结的修复前代码和当前代码，执行真实浏览器安装、NPC、城市往返、Retry 和技能后保持方向键的对照。证据写入 `.work/original-new-comparison/`。原历史测试入口仍为 `npm test`。`npm run test:delivery` 用于 `design/lrss-msc` 分支的历史复验。当前分支的分项检查见[验证与回滚](docs/architecture/core-layout.md#验证与回滚)，DR-07 的原包输入与历史例外见[最终报告](lrss-msc/DELIVERY-ACCEPTANCE.md)。

独立无绘制宿主通过 `npm run simulation:host`、`npm run simulation:host:roundtrip` 和 `npm run simulation:host:portals` 运行。产品内容、数值、技能及 Portal 政策留在 World Travel；PWA 与独立宿主共用实际逻辑主链。验收按 D1–D8 明确项报告，不用文件数或测试数量估算百分比。
