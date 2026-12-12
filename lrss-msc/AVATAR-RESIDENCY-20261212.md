# Avatar residency 与最终跨图交接协调

日期：2026-12-12。沿用隔离工作区 `C:/Users/lithd/.codex/worktrees/isolated-20261211/adventure-island`、分支 `design/lrss-msc`。原新对照继续固定为 `84d6b873cb6504afe65f15163bbeb595d68fb889`，不刷新原实现或内容快照。

## 本批范围

依据 ADR-006 的 Handler/Avatar 所有权及设计第 28.10 节的准备/发布/安装边界，提取 Avatar 对逻辑 Map 的参与关系和最终同步交接协调。保留原游戏、移动/技能/数值、资源准备与提交顺序。

- 根 `AvatarResidency` 由 Handler 持有。`avatar.residency` 是当前有效参与关系；Map 的 `avatar` 只取得包含 avatarId、map、active 与 movement 查询的只读访问，不取得 Avatar 对象或第二份移动权威状态。
- `Handler.prepareArrival(map, movement)` 在发布前验证并准备原移动值及目标参与关系，成功边界只安装已准备的值。首次地图安装接入同一机制；原同图传送只更新 Avatar 移动值，保留 residency 身份。
- 离开地图后旧访问失效，movement 查询返回 null；回到相同 Map 对象也创建新参与关系，不复活旧访问。关闭 Handler 释放参与关系。不同 Handler 不能占用已有活动 Avatar 的 Map。没有逻辑 Map 的历史路径保持 null residency。
- `MapRuntime` 的 Avatar 访问位于运行协调对象，不进入 runtime、Mob population、Slot、逻辑快照或缓存。业务候选草稿不会复制 Avatar 绑定。
- 根 `prepareHandoff` 先执行当前性检查，调用发布，再按产品提供的有序步骤安装。安装步骤列表在准备时固定。发布失败不执行安装；发布成功后 ticket 已消费，安装回调抛错不能重放发布或伪称自动回滚。
- 产品 `portal-handoff.mjs` 保留原目标兼容性、身体重绑、控制携带、Banish 到达效果、地图候选、Combat 创建、资源差异及表现计划。Subsystem 提供原资源、Combat 和表现安装回调，原异步准备工作流仍调用原最终入口。

## 保留的安装顺序

同步最终准备仍在原 `onWallClock` 之后进行。完整顺序为：

1. 验证目标兼容性，准备来源战斗离图候选、目标身体/反馈、Map 候选和目标 Combat；计算所有表现/移动/输入计划。
2. 准备 Avatar 到达记录和原资源交接。新增 residency 检查发生在外部发布前；它失败时只释放本次局部准备的资源，调用方传入的资源仍归调用方管理。
3. 原 contact/combat publication 包住 MapSession publication，后者包住实际 Render replace。实际替换成功后，先安装 MapSession，再安装来源战斗状态。
4. 原资源域交接；legacy sourceAttack 安装；切换 Combat 与反馈引用；sceneGate 安装。
5. 按原顺序安装地图/FieldState，随后在原 movement 安装位置安装 Avatar 移动与 residency，再更新自动 Portal gate、场景/相机/身体表现、调度累积和输入意图。

准备或外部发布失败不提前移动 Avatar 或切换 residency。业务地图与 Avatar 安装之间仍是原有的同步步骤，未新增 await、事件通知或重入点。它不是任意外部存储的分布式事务。发布后的资源 close/安装异常保留原失败传播与部分完成顺序；宿主退出时释放 residency，不把已发布地图恢复成未发生。

接口仍供受信任、同步、不重入的适配器使用。Map 的安装端口和兼容 runtime 不是不可信调用方的安全封装；preparePortalHandoff 不是一个允许任意 await 后直接提交的公共传送 API。

## 本批验收

新增中性测试覆盖：准备时目标访问不可用、同图身份保持、失败发布不改源、跨图失效、同 Map 对象返回时不复活旧访问、移动引用只有一个权威、Map runtime 不包含 Avatar、独占绑定、stale/close、安装步骤固定以及发布后异常不可重放。

新增固定 Git 对照直接执行原最终提交函数正文与当前完整产品交接及宿主回调。受控端口记录所有调用/权威字段安装顺序，17 场景覆盖 formal/legacy/无 Map、Banish、局部或外部资源、资源相同、无 viewport、兼容性/Map/scene/resource/attack 拒绝、绘制拒绝、来源安装异常和旧资源关闭异常。另测新 residency guard 在发布前拒绝时的资源归属。此对照使用受控政策/渲染端口，不冒充完整真实玩法；实际内容/资源/时钟另由原系统回归和浏览器对照验证。

本批完整结果：

- `npm run test:runtime`：533 通过、0 失败、1 历史夹具跳过；其中正式宿主针对性回归先独立运行，88 通过 / 1 跳过，不重复累计为新增覆盖。
- `npm run test:migration`：17 通过；包含上述 residency、交接、资源归属及固定基线对照。122 图 78,080 步运动对照、生产依赖和原 worker +16 KiB 门禁通过，预算未放宽。
- 既有四图 1,280 战斗 Tick、v5 三图 1,920 控制 Tick、生命周期三图 14 检查点与 15 个异步准备场景重新通过。
- `npm run build`、`npm run check:msc`、`npm run pwa:verify` 通过；123 图 / 7,626 资源交接组合、框架 pin 与 MSC 产物保持原合同。
- `npm run test:comparison`：原版与当前版在 Chromium 153.0.8010.12 各通过 7 项真实流程（安装/11 NPC、三个城市往返、Retry、旧出口、C/X/V 后方向保持）；6,249 条非 Presentation Content 一致，未替换时钟或使用运行时定位钩子。
- 右侧本地 PWA 已重载并显示自由市场；DOM product/presentation 为 ready、renderer 为 installed。
- 同图提交文本不变；目标准备仅插入 residency 准备，Combat 安装文本不变，表现安装仅在原 movement 安装位置替换为到达记录安装。原快照、内容、MSC、Portal 到达算法与预算门禁未改写；`git diff --check` 通过。

证据：[本批目录](evidence/avatar-residency-20261212/)、[最终交接对照](evidence/avatar-residency-20261212/handoff-comparison.json)、[浏览器对照](evidence/avatar-residency-20261212/comparison.json)、[源码核对](evidence/avatar-residency-20261212/source-check.json)、[验证清单与摘要](evidence/avatar-residency-20261212/verification.json)。CI 仅追加本批差分 JSON 收集，未执行远程 CI。

## 剩余边界

本批完成基础参与关系和同步交接执行器，未冻结完整独立 Handler/Map/Slot API。Map 当前只取得只读 Avatar 移动访问；战斗/空间操作仍沿用产品传入的兼容参数，受控能力调用、Actor/SkillExecution 状态与授权仍待进一步提取。表现安装字段和 Portal/资源策略仍属于 world-travel。显式 Slot 再次出生没有实现或启用。

四项历史夹具缺口保留；完整历史 npm test、MSC 全套、远程 CI、123 图逐图浏览器、全技能像素、长期 soak、Android 真机不由本批有限验收替代。

本地 PWA 继续使用 `http://127.0.0.1:4174/`。五批修改均未提交，没有推送或远程部署，未修改原工作区和原 4173 服务。
