# Boss Battle 与 World Travel 的切图暂停和黑屏过渡

基线 `main@48452591c`。两个产品共用转场机制，继续使用各自的地图准备与提交逻辑。

## 玩家体验

**全黑时暂停，新图开始显现时立即恢复。** 旧图渐暗时仍在运行。目标地图就绪后，角色可以在黑幕退去的过程中移动，Boss 入侵和电梯也从这一刻继续计时。

| 阶段 | 屏幕 | 模拟与输入 |
| --- | --- | --- |
| 离场 | 180 ms 缓入缓出，黑幕从透明变为全黑 | 旧图继续步进，持续方向仍有效。屏蔽重复进门、跳跃和技能按下事件 |
| 准备与替换 | 全黑超过 120 ms 才显示 Loading，三个点以 900 ms 为周期依次亮起 | 业务时间与地图本地动画相位冻结。仍可读取内容、解码、准备首帧、调整布局 |
| 入场 | 新图就绪后，黑幕与文字一起在 240 ms 内淡出 | 渐出开始就恢复模拟与操作，不补跑加载期间的 tick |
| 结束 | 隐藏透明遮罩 | 纯视觉收尾，不触发第二次恢复 |

首图从全黑开始。热缓存无需等完整一轮 Loading。开启减少动态效果时取消文字和点的动画。普通同图传送、技能换身、结构更新、相机重排不主动触发跨图动效。

## 共享实现

- [map-transition.mjs](../../src/presentation/components/ms-viewport/src/map-transition.mjs) 为每个地图 Frame 管理一次转场。共享字段仅有 `{phase, blackAt}`。宿主发出 `cover` 时用 `performance.timeOrigin + performance.now() + 180` 得到全黑时间。这样 Worker 和浏览器可以比较同一时刻。定时器提前醒来会检查剩余时间，调度入口也按截止时间判断。没有新增全黑或渐出完成确认事件。
- [viewport-frame.mjs](../../src/presentation/components/ms-viewport/src/viewport-frame.mjs) 在原有 `viewport:frame` 数据中携带可选的 `transition`。[合同校验](../../src/presentation/components/ms-viewport/src/scene-presentation-contract.mjs) 拒绝非法阶段、时间和多余字段。完整替换携带 `hold` 和原全黑时间，保证新根初始就被遮住。NPC 准备和场景重绑继续独立更新各自字段。
- [ScenePreparation](../../src/presentation/components/ms-viewport/src/scene-preparation.mjs) 继续检查当前根、技能资源、NPC 任务与解码租约。[ScenePresentationGate](../../src/presentation/components/ms-viewport/src/scene-presentation-gate.mjs) 继续校验场景、拥有者、绑定、连接和序号。准备任务还没结束时，旧图 ready 不能提前释放黑幕。目标提交后等待新绑定 ready，宿主在同一次处理里清空转场数据、重置采样基准和累计余量、放行游戏。浏览器收到空值立即渐出。
- [TransitionOverlay](../../src/presentation/components/ms-viewport/src/transition-overlay.mjs) 管理 [视口](../../src/presentation/components/ms-viewport/src/element.mjs) 内已有的遮罩，独立于场景缩放。透明度统一使用单调时间采样，避免首帧和后续帧时间倒退。Loading 和 Retry 不占用场景资源配额。[ms-field](../../src/presentation/components/ms-field/src/elements.mjs) 将背景、地图物件、光门的起点和逐帧采样换算到同一场景时间，扣除全黑期间的时间。音频沿用各产品原逻辑。
- [Battle 启动壳](../../projects/boss-battle/scripts/shell.mjs) 和 [Travel 启动壳](../../projects/world-travel/scripts/pwa/startup-status.mjs) 在视口接管屏幕时移除安装面板。面板尚在时，视口等待面板移除再报告首图 ready，避免在安装界面背后提前播放。

## 两个产品的接入点

### Boss Battle

[地图宿主](../../projects/boss-battle/systems/boss-map/subsystem.mjs) 在合法入口触发时开始渐黑，全黑后才按旧图最后的朝向和受击状态调用 [prepareTravel](../../projects/boss-battle/systems/boss-map/travel.mjs)。零 tick 投影使用最新视口尺寸，保留音频、伤害数字和资源根。替换成功后再切换绑定、安装新 host 并关闭旧 host。预备失败时清理候选，渐出回原图。甲板上的入侵时间从开始显现时起算。

### World Travel

- [调度入口](../../projects/world-travel/systems/adventure-map/subsystem.mjs) 统一覆盖战斗、非战斗和主动对时。连续按键只保留最新状态，清空一次性输入。技能入口主动对时后再检查转场，防止对时刚好触发自动门。
- 手动门、自动门、电梯和放逐共用 [portal-preparation](../../projects/world-travel/systems/adventure-map/portal/host/portal-preparation.mjs)。全黑后检查 generation、travelToken 和取消信号，再开始准备。过期 NPC 请求只释放自己的资源。全黑期间冻结 `transportMs`，保留原有班次校验。
- [portal-handoff](../../projects/world-travel/systems/adventure-map/portal/host/portal-handoff.mjs) 与 [portal-cross-map-commit](../../projects/world-travel/systems/adventure-map/portal/host/portal-cross-map-commit.mjs) 保持先发布、后安装的同步顺序。目标资源出错时保留黑幕和 Retry，恢复后仅渐出一次。关闭 Frame 会取消尚未结束的延时。
- 无绘制宿主、LoomRealm 子模块源码、WZ 数据格式和 Android 壳均无需调整。

## 验证

从仓库根目录运行。浏览器测试要求两款 PWA 已构建，Playwright Chromium 可用。修改组件源码后使用 `npm run build:components` 同步跟踪的浏览器脚本，再重建 PWA。

```powershell
npm run check:components
npm run test:migration
npm run test:presentation
node --test projects/boss-battle/test/browser.test.mjs
Push-Location projects/world-travel
node scripts/test-hub/validate-pwa.mjs
node scripts/m9/verify-browser.mjs --elevator
Pop-Location
node tools/verification/map-transition.mjs --video
```

[逐帧验证脚本](../../tools/verification/map-transition.mjs) 使用真实本地服务、Service Worker、角色和键盘，从自由市场首门出发再返回。可用 `--battle` 或 `--travel` 单独检查。结果保存在 `.work/map-transition/`。观察相同地图内的场景时间、角色位置、黑幕透明度和角色动作时间。允许地图切换时初始化一次目标状态。诊断中的 `reveal` 只代表动画还在运行，游戏此时已可操作。

2026-12-15 的 Chromium 验证覆盖 Battle 四扇门、Travel 天空之城、雪域集市和水下世界的键盘往返，以及 Travel 资源拒绝后的 Retry 和电梯双向自动换图。单独录制的两组往返共四次切换，目标图首次出现时黑幕均为 100%，全黑期间场景时钟保持固定，渐显阶段均观测到角色动作时间推进。
