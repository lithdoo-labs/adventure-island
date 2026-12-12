# lrss-msc

仓库根目录是 LRSS/MSC 工程；原 Adventure Island 游戏位于 `projects/world-travel/`，该目录名不代表另写一款游戏。

2026-12-12 已恢复原 PWA 默认入口，撤销自编 HP/伤害/复活的双图客户端。通用组件移入根级 MSC，原宿主接入根级 LRSS；本轮修复与验证见 [修复记录](lrss-msc/REPAIR-20261212.md)，原问题见 [核查记录](lrss-msc/AUDIT-20261212.md)。

- `lrss/`：Handler/Avatar 所有权、原地面/水域/绳梯运动与调度算法。
- `msc/components/`：8 个正式组件模块、测试与生成产物；历史组件在 `msc/legacy/`。
- `projects/world-travel/`：原入口、内容、游戏策略、LoomRealm 适配和历史资料。
- `lrss-msc/`：设计、决策和验收证据。
- `archive/rejected-lrss-pilot/`：被否决的试验，仅用于追溯，不参与运行或验收。

## 构建与运行

```powershell
npm ci
npm ci --prefix projects/world-travel/loom-realm
npm run build:framework
npm run build
npm run dev
```

打开 `http://127.0.0.1:4173/`，自动进入 `/pwa/adventure-island/`：自由市场、11 个 NPC 和原 123 图内容。`/play`、`/lrss` 返回 410，防止误用旧试验。构建输入是仓库内的原 M8.7 内容快照及 FSDB，逐文件验证摘要，不依赖被忽略的历史安装归档。

## 验证

```powershell
python -m pip install -r scripts/requirements-content.txt
npm run check:msc
npm run test:msc
npm run test:lrss
npm run pwa:verify
node scripts/compare-original-game.mjs
```

最后一条会以相同原内容分别运行冻结的修复前代码和当前代码，执行真实浏览器安装、NPC、城市往返、Retry 和技能后保持方向键的对照。证据写入 `.work/original-new-comparison/`。原游戏的完整历史测试入口仍为 `npm test`；本轮实际完成的范围与跳过项以修复记录为准。

当前完成的是原入口恢复、MSC 目录归属与原运动内核接入。地图/战斗驱动的产品策略仍在游戏适配层，完整 LRSS 通用 API 尚未完成；不再用试验通过数估算整体百分比。
