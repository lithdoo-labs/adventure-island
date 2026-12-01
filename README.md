# Adventure Island

Adventure Island 是基于 LoomRealm 的 CMS079 风格客户端项目。当前正式入口位于仓库根目录：`game.json`、`launch.*.json` 和 `presentation.json`；`base → adventure-map` Subsystem 负责输入、Field、Movement、Camera 和 Portal，Renderer 通过 `ms-*` Custom Elements 呈现地图与人物。`cms-actor` 仍注册用于历史兼容回归。

## 当前实现（2026-11-29）

- PWA 从 `scripts/wz_fsdb/village-walk-map-ids.txt` 读取发布地图清单，当前共有 **122 图**，构建时逐图生成 FieldPlan；M7.8 文档中的四图是 2026-11-28 的验收集，不是当前发布总数。
- 已实现地图 Back type 0–7、统一世界排序、局部 Canvas、纸娃娃、权威移动和 Camera、Portal 往返，以及 PWA 全屏安装和 Android TWA 发布配置。
- 已知边界：Obj `flow=2/3` 的独立视觉模式仍不支持；村庄地图发布门允许带明确诊断发布。原版 CMS079 `+0x98` 方法体、完整像素等价性与组件 ABI 均未获批准或取证。
- 用户已手动验证当前产品体验。历史 M7.8 测试、预算和 30 分钟 soak 只证明对应日期与范围；最新 HEAD 的自动化发布资格应以该提交的 CI/测试结果为准。

当前状态与证据边界见 [设计入口](./design/README.md) 和 [路线图](./design/roadmap/IMPLEMENTATION-ROADMAP.md)。LoomRealm 的版本以当前 `HEAD:loom-realm` gitlink 为准；本次文档更新时为 `ab47fcb0b6b5ac9e20bf455a7efb55e201f7263e`。

## M8 设计范围（2026-11-30）

M8 已确定纳入怪物呈现、超级变身、金手指、潜龙出渊，以及双方 MISS／随机 1–100 的测试受击反馈和怪物三次有效命中死亡。总体状态、组件关系、技能呈现、测试策略与恢复边界见 [M8 呈现运行时总体设计](./design/architecture/M8-RENDER-AND-SKILL-RUNTIME-DESIGN.md)。

本轮依据固定 OpenMS 实现及 GMS062 原指令补齐受击、逐行攻击和形态生命周期；只有数值提供器与三次致死判据采用测试替代。三次按被接纳的正伤害应用计数，同一多段施放可以达到三次；玩家 MISS 保护、怪物反应条件和排队攻击不由简化规则替代。来源、版本差异与待闭合项见[受击、技能与形态来源证据](./design/references/M8-COMBAT-AND-FORM-SOURCE-EVIDENCE.md)。

M8.1 已完成怪物源内容四表导入；上述运行时和新增 Skill/Morph/字形资源仍按路线图实施。该设计更新不代表新能力已经实现、通过测试或完成原版等价恢复。

## 继续开发 M8（2026-12-01）

本地 Codex 从 [M8 开发交接](./design/roadmap/M8-LOCAL-CODEX-HANDOFF.md) 开始，使用 `feat/m8.2a1-field-render-publisher` 分支，先完成 [M8.2a1：Field 呈现发布与缓存一致性](./design/roadmap/tasks/M8.2a1-FIELD-RENDER-PUBLISHER.md)。交接文档包含分支角色、安全取得基线的方法、必读材料与可复制提示词；任务卡包含代码入口、四项行为验收和测试命令。

M8 设计仍由 [PR #71](https://github.com/lithdoo-labs/adventure-island/pull/71) 承载，不能假定 main 已包含本轮设计。首片完成后按路线图进入 Mob 与主体基础、变身、攻击、受击和死亡。本轮只整理开发入口，未实现上述新运行时能力。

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
