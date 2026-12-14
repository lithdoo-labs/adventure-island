# Boss Battle

MSC 的第二个独立产品宿主。当前批次仅初始化场景，尚未加入 Boss 战玩法。

- 唯一地图与初始地图：自由市场 `910000000`。
- 保留 World Travel 的原角色外观、基础移动/跳跃/攀爬/下蹲、地形、背景、门的美术和 11 个 NPC（含电视）。
- 人物技能、攻击动作、地图怪物和战斗内容均不发布。门不连接其他地图。
- 左右方向键移动，`Z` 跳跃，向上攀爬，向下下蹲；`C/X/V` 不发动技能。
- 独立 Game Entry、Subsystem、PWA appId、安装作用域及内容记录。仓库默认入口仍是 World Travel。

## 本地运行

先在 World Travel 完成一次完整的 [WZ 源码构建](../../docs/architecture/m5-content-plan.md)。构建报告默认位于 `projects/world-travel/.work/source-build/out/source-build.json`。报告中的两个路径均相对于 `projects/world-travel/`，分别指向安装包和 `dist/free-market-input.json`。只构建 payload 或使用旧报告时缺少必需输入，请重新执行完整构建。

随后在仓库根目录执行以下命令。

```powershell
npm run build --workspace boss-battle
npm test --workspace boss-battle
npm run test:browser --workspace boss-battle
npm run dev --workspace boss-battle
```

打开 `http://127.0.0.1:4175/pwa/boss-battle/`。构建输出在本项目的 `dist/`，浏览器报告与截图在 `.work/browser/`；两者均不入库。运行依赖与 World Travel 相同的已初始化、已构建的固定 LoomRealm 子模块，不另选框架版本。

启动脚本先确认本项目的 Service Worker 作用域 `/pwa/boss-battle/`。若这个端口曾由根路径的旧应用接管，注册更窄的作用域并正常刷新交接，不注销旧应用、不清除存储；失败时显示重试与可展开的错误详情。

## 复用边界

`systems/boss-map` 直接使用根级 LRSS 移动内核及 MSC 的 Field、Avatar、NPC、Viewport。它不导入 World Travel 的 MapSession、Combat、技能准入或产品子系统；构建检查 esbuild 的实际依赖图，禁止运行时反向依赖 World Travel 产品代码。

相机 Back/ObjFlow 更新、视口重排、数字属性格式化、Viewport 包装及场景准备握手已归入 MSC。World Travel 保留兼容导出并继续使用相同实现。项目自己的地图选择、NPC 环境动画驱动、控制准入和帧生命周期留在本项目。

构建期按报告校验来源、版本、确定性、视图摘要、安装包与自由市场输入的 SHA-256，并复查地图、11 个 NPC 的初始显示及顺序。资源 SHA-256、PNG 尺寸、固定框架和原安装预算仍单独校验。对 World Travel 私有 NPC 实现的引用仅用于根目录的跨产品回归对照。不会刷新原快照，也不会复制 123 张地图到本产品。人物图集保持原字节，动作表与 sprite 索引只保留基础动作；图集内原有的其他像素不会重新打包。

目前使用 MSC 既有的 Adventure 内容命名空间和 NPC 准入目录。这验证了第二个宿主无需接入 World Travel 战斗系统即可组合 MSC；不代表任意新 NPC、任意命名空间或新战斗规则已经完成泛化。未来增加 Boss 时需要独立的产品规则及验收。

## 本批验证

- 350 Tick 的原移动内核轨迹与原层级排序对照；模拟发布失败，状态保持在上一提交。
- 24 秒 NPC 与电视动画逐 Tick 对照；原动作 clip 和物理配置深度相等。
- 独立运行时依赖图、唯一地图、无技能/怪物内容、技能按键无作用。
- 真实 Chromium 冷安装、行走、`Z` 跳跃、禁用技能键、竖屏适配和同源刷新；刷新保留存储，重新从原出生点进入地图。
- 已有根作用域 Service Worker 的回归，以及右侧内嵌浏览器同一 `127.0.0.1` 地址的实际启动/刷新验证；旧注册和数据保留。
- World Travel 重新构建后，与固定原表现快照做真实浏览器对照：6,249 项非脚本 Content 不变；天空之城、雪域集市、水下世界往返、资源失败 Retry、旧出口和原技能控制均通过。相关场景握手、地图投影和视口回归 26 项通过，结构合同与类型检查通过。
- 本项目不提供存档、跨图或战斗，因此本批不声称覆盖这些尚未加入的功能，也未进行远程 CI、推送或远程部署。
