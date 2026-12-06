# Adventure Island

Adventure Island 是基于 LoomRealm 的 CMS079 风格客户端项目。当前正式入口位于仓库根目录：`game.json`、`launch.*.json` 和 `presentation.json`；`base → adventure-map` Subsystem 负责输入、Field、Movement、Camera 和 Portal，Renderer 通过 `ms-*` Custom Elements 呈现地图与人物。`cms-actor` 仍注册用于历史兼容回归。

2026-12-07 阶段进展：M8.5 普通怪物战斗已完成范围内验收；[M8 分阶段路线图](./docs/roadmap/M8-FIVE-PHASE-PLAN.md)已新增 **M8.6 怪物技能**、**M8.7 NPC 地图渲染（含头顶灯泡等状态，不含 NPC 交互）**。两阶段目前仅为计划，范围、待决问题及实施顺序见[接续计划](./design/architecture/M8.6-M8.7-EXTENSION-PLAN.md)，尚未研究或实现。

## 当前实现（2026-11-29）

- PWA 从 `scripts/wz_fsdb/village-walk-map-ids.txt` 读取发布地图清单，当前共有 **122 图**，构建时逐图生成 FieldPlan；M7.8 文档中的四图是 2026-11-28 的验收集，不是当前发布总数。
- 已实现地图 Back type 0–7、统一世界排序、局部 Canvas、纸娃娃、权威移动和 Camera、Portal 往返，以及 PWA 全屏安装和 Android TWA 发布配置。
- 已知边界：Obj `flow=2/3` 的独立视觉模式仍不支持；村庄地图发布门允许带明确诊断发布。原版 CMS079 `+0x98` 方法体、完整像素等价性与组件 ABI 均未获批准或取证。
- 用户已手动验证当前产品体验。历史 M7.8 测试、预算和 30 分钟 soak 只证明对应日期与范围；最新 HEAD 的自动化发布资格应以该提交的 CI/测试结果为准。

当前状态与证据边界见 [设计入口](./design/README.md) 和 [路线图](./design/roadmap/IMPLEMENTATION-ROADMAP.md)。LoomRealm 的版本以当前 `HEAD:loom-realm` gitlink 为准；本次文档更新时为 `a772970705edaf428a11d45f1c294bc57fab2bc6`。

## 目录与验证

| 路径 | 用途 |
| --- | --- |
| `design/` | 当前设计入口、路线图、候选契约和有日期的验收证据 |
| `systems/adventure-map/`、`components/ms-*/` | 正式 Field 业务与视觉实现 |
| `scripts/pwa/`、`android/twa/` | PWA 构建、安装壳和 TWA 配置 |
| `components/cms-*/`、`apps/pwa/`、`apps/hostra/` | 旧组件与隔离的 smoke 夹具 |
| `research/` | CMS079 研究证据；不自动成为产品接口或批准记录 |

```powershell
npm.cmd ci --no-audit --no-fund
npm.cmd ci --prefix loom-realm --no-audit --no-fund
npm.cmd test
npm.cmd run pwa:bundle
npm.cmd run pwa:staging
```

根测试包含正式 `ms-*` 路径及旧兼容回归；Chromium 和 PWA 端到端门见 `.github/workflows/pwa-ci.yml`。以上命令是复现入口，不表示当前环境已全部通过。
