# Issue #73：变身爬梯动作修复

2026-12-07（Asia/Hong_Kong）。对应 [issue #73](https://github.com/lithdoo-labs/adventure-island/issues/73)。在 `codex/m8.5-design-implementation`、修复前基线 `5cf73e607f731bbcbbce85507b0a36b1135d5660` 上复现并修复；LoomRealm 不变。

## 原因与修复

Morph 已发布 `ladder` 和 `rope` 两套资源，问题在动作选择及其上下文：`locomotionActionName` 忽略梯子标志，`presentationPhase` 没有传递标志，旧循环两个动作切换调用点将其写死为 false。当前 M8.5 的统一显示/接触入口 `contactBodySelection` 也没有把权威 `movement.ropeContact.l` 传给帧选择。

- `skill-presentation.mjs` 按传入的梯子标志选择 `ladder` 或 `rope`，动作名、clip、frame-index 和 elapsed-ms 使用同一选择。省略标志仍默认绳索，已接受的技能动作优先级保持。
- `contact-runtime.mjs` 从 `fieldState.movement.ropeContact.l === 1` 生成布尔上下文，使正式画面、玩家身体接触框及数字锚点沿同一帧选择链工作。
- `subsystem.mjs` 的兼容循环两个调用点传递真实标志，避免动作切换时钟继续以爬绳为准。M8.5 正式循环已有的动作变化复位和按实际攀爬位移推进时钟保持。

不修改运动物理、资源/源字段、Renderer、普通形态的动作选择、攀爬中禁止主动变身的规则或 M8.6/M8.7 范围。未涉及 issue #74 的性能/场景准备问题。

## 验证

先增加动作/帧和接触上下文两项回归，修复前均以 `rope !== ladder` 失败；修复后通过。纯帧测试刻意设置梯子与绳索不同帧时长，避免仅改变动作属性却仍使用错误 clip 的假通过，并验证停爬不推进帧。

新增六条正式 Subsystem/Controls/20ms 时钟回归，使用当前源内容生成的真实 `200082200` 地图计划，仅设置入口位置：

- 地图计划 v3：Morph 梯子、Morph 绳索。
- 地图计划 v4：普通人物梯子/绳索、Morph 梯子/绳索。

梯子入口 `(-84, -1542)`，通过 Up + 跳跃进入；绳索入口 `(-102, -1542)`，通过 Down 进入。实际运动抓住后验证上下位移、发布动作、所属 clip 的 frame-index/elapsed-ms、松键停爬保持、再次移动继续计时及最终 Render 树合法性。未注入攀爬结果或直接改写身体动作。

以下定向回归 **87 项通过，0 失败，0 跳过**，涵盖上述 8 项新增测试及现有 C/X/V、接触帧、M8.5 正式战斗 owner、追击意图、普通/接触仲裁、75 拍保护、Portal/返图/失败重试：

```powershell
node --test test/adventure-runtime.test.mjs systems/adventure-map/test/skill-presentation.test.mjs systems/adventure-map/test/contact-plan.test.mjs systems/adventure-map/test/avatar-climb-projection.test.mjs systems/adventure-map/test/contact-skill-boundary.test.mjs systems/adventure-map/test/map-combat-runtime.test.mjs
```

`git diff --check` 通过。本轮验证是源码、真实内容及正式 Subsystem 发布树回归；未重新构建/安装 PWA、未新增 Chromium 画面或掌机实测，不把 issue 原报告的截图当成本轮证据。现存安装包仍是原包，用户在 PWA 中获得修复需后续用修复提交构建发布；源码 issue 的修复与关闭不表示已部署。
