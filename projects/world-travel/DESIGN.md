# Adventure Island — 当前设计与实现状态

> 更新日期：2026-11-29。11 月 17 日 Design Baseline Reset 原文仍见 [历史状态记录](./docs/design-baseline/README.md)；本文件与 [design/README.md](./design/README.md) 是当前入口。

## 当前路径

仓库根 Game Entry 以 `base → adventure-map` 运作。Field Subsystem 维护 Movement、Camera、Portal 和地图状态；`presentation.json` 注册 Controls、`ms-viewport`、`ms-avatar`、`ms-field` 和保留的 `cms-actor` 脚本。当前发布构建从 `scripts/wz_fsdb/village-walk-map-ids.txt` 的 122 个地图 ID 逐图生成 FieldPlan。旧 `apps/pwa` / `apps/hostra` 是隔离的 smoke 夹具。

M0–M6 与 M7.1–M7.8 的证据仍按各自日期和地图范围解释。11 月 28 日 M7.8 记录是四图、viewport envelope 与发布验证的历史切片；之后又加入村庄行走、Back type 5–7、画布拆分、PWA 全屏安装与 Android TWA 配置。用户已对当前产品体验做手动验证；当前 HEAD 的完整自动化发布门须独立记录。

## 当前边界

- `ms-*`、FieldPlan、FieldState、Movement 等 ABI 未经过独立批准；实现存在与手动验证不构成字段稳定性承诺。
- Back type 0–7 有产品实现；CMS079 `+0x98` 方法体和原版像素等价性仍未取证。
- Obj `flow=1` 有产品实现；`flow=2/3` 不支持。当前 122 图内容含 5 条 `flow=2`，村庄地图发布门仅允许其作为显式诊断降级。
- 逻辑 viewport 维持 640×480…1280×720 envelope；原始屏幕由 `ms-viewport-frame` 适配，不能据此宣称任意逻辑尺寸均受支持。
- LoomRealm 版本以 `HEAD:loom-realm` 为准，本次更新为 `a772970705edaf428a11d45f1c294bc57fab2bc6`。OpenMS 只用于带来源的参考，不复制其 GPL-3.0 代码。

详细职责、设计候选与审批门见 [设计目录](./design/README.md)，实施与验收状态见 [路线图](./design/roadmap/IMPLEMENTATION-ROADMAP.md)。CMS079 研究资产继续保留，但不得把静态闭包、样本覆盖或旧测试结果表述为全客户端完整性。
