# 新对话接续

工作区：`C:/Users/lithd/.codex/worktrees/isolated-20261211/adventure-island`。分支：`design/lrss-msc`。请在该隔离工作区继续，不要修改 `C:/Users/lithd/Documents/GitHub/adventure-island` 中的其他任务，也不要回到已否决的双图试验。

先阅读 `REPAIR-20261212.md`、`AUDIT-20261212.md`，再看 `DESIGN.md`、根目录 `lrss/README.md`、`msc/README.md`。设计文档的旧试验段落已标明失效；用户要求与原游戏实现优先，不能把试验文档中的“产品采用”当作改变玩法的授权。

## 已完成

- 游戏整体迁入 `projects/world-travel/`；包名、appId、发布地址仍为 Adventure Island。
- 默认 `/` 恢复原 PWA，自由市场、11 NPC、123 图内容保留；旧 `/play`、`/lrss` 返回 410。
- 8 个正式组件模块、9 个历史组件模块迁入根级 `msc/components/`、`msc/legacy/`，包括源码、测试和生成产物。
- 原宿主使用根级 `lrss/Handler`，持有 Avatar 移动状态及原地图/战斗驱动；10 个原运动/调度模块已提取。
- 原随机伤害、CR-01、1500ms 保护、技能时序、NPC、地图缓存及提交回滚保留。自编 HP、固定伤害、替代怪物和复活规则已撤销；试验只封存在 `archive/rejected-lrss-pilot/`。
- 构建输入改为可校验的原 M8.7 Content 快照及现有 FSDB；恢复 120 份地图源文件的原 CRLF 字节合同。框架 pin 为 `069ae58ec8ce11bbbc15a10ad9919d8c0d395d59`。

## 验证现状

原系统 528 通过/1 跳过；MSC 246 通过/3 跳过；内容 20、入口 14、迁移专项 6、包契约 1、staging 保护 3、渲染浏览器专项 3 均通过。122 张原地图的 78,080 步运动状态与冻结原实现一致，169 份组件/业务模块除导入位置外代码一致。

原新版本各完成 7 项真实浏览器操作：初始安装与 NPC、三条城市往返、Retry、移除旧出口、C/X/V 后保留方向键。未使用定位钩子或修改时钟。证据在 `lrss-msc/evidence/repair-20261212/`，完整本地输出在 `.work/lrss-repair-20261212/`、`.work/original-new-comparison/`。

4 个跳过项需要独立历史夹具或本地转换素材。没有重跑完整历史 `npm test` 到结束，没有宣称 123 图逐图浏览器、全部技能像素等价、长期 soak、Android 真机或远程 CI 已通过。

## 下一阶段

1. 核对 Git 状态与已提交目录，复核当前 LRSS/MSC 设计边界，列出 MapSession/MapCombatRuntime 中可提取的通用能力和必须留在游戏的策略。
2. 继续从原实现逐项提取通用地图/战斗状态与驱动职责，推进独立 Handler/Map/Slot 接口；不要另写游戏、怪物、属性、战斗数值或业务规则。
3. 每次提取都复用原内容和回归，维持候选准备/提交/回滚边界，补充原新对照后再宣称完成。不要为了通过测试刷新原实现快照、修改原摘要或放宽预算。
4. 检查提交后的 CI 路径、框架 pin 和干净构建；修复实际发现的问题。推送、部署和新玩法均未获本次交接授权。

常用命令（仓库根目录）：`npm run build`、`npm run dev`、`npm run check:msc`、`npm run test:migration`、`npm run test:runtime`、`npm run test:msc`、`npm run pwa:verify`、`npm run test:comparison`。完整 `npm test` 包含较慢的历史构建套件，按改动范围选择必要验证，不能把分项通过写成全量通过。

旧“三批完成 / 80%”结论已撤回。报告应明确已完成、待完成、已验证和未覆盖范围，不给无依据的整体百分比。
