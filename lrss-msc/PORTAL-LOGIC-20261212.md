# 逻辑 Portal、独立地图输入与宿主调度验收

日期：2026-12-12。工作区 `C:/Users/lithd/.codex/worktrees/isolated-20261211/adventure-island`，分支 `design/lrss-msc`。固定原实现 `84d6b873cb6504afe65f15163bbeb595d68fb889`，承接 [跨图宿主批次](TRANSFER-HOST-20261212.md)。本批连续处理预算/重复、逻辑到达、原触发决策与宿主调度，最后做系统/构建/真实浏览器验收。

## 五项验收范围

1. **预算与结构重复。** 七处数值 Render 属性转换合并为产品 `render-attribute.mjs`。保留非有限数错误、负零处理和字符串输出，固定 Git 原七份函数共 84 个转换/拒绝检查通过。Portal 两类到达共用逻辑字段构造，避免在生产包装器重建重复参数。没有改 minifier、内容、快照或预算。worker 从上批 1,429,122 降到 **1,428,809** 字节，累计增长 **16,010 / 16,384** 字节，余量 **374** 字节。
2. **逻辑到达与表现投影分离。** `portal-logical-transaction.mjs` 只准备原到达 movement、field 与 travel 元数据，不读 Render root、相机或资源。原 `portal-transaction.mjs` 保留验证、初始场景投影、Camera、epoch key 和 Render root 安装输入；跨图仍先计算到达，再做目标投影/验证，再组装字段与表现，没有改发布边界。生产与独立宿主共用逻辑到达，而生产完整输出与原实现对照一致。
3. **原准入与目标解析共用。** `portal-decision.mjs` 提取原 Up、水域支撑、同图目标解析、preparing 阻塞与 travel token 规则。生产桥接仍调用原含相机的同图 planner，独立宿主调用逻辑 planner。`resolvePortalDestination` 共用原普通目标与放逐 spawn 匹配；内容读取、完整 FieldPlan/Render tree 验证、NPC 与资源准备仍留在生产桥接，不以新的地图投影取代原准入。
4. **独立宿主的受控 Portal 调度。** `preparePortalTicks` 私有 fork 原 automatic gate，在原 Combat Tick 之后先检查自动 Portal，再检查放逐请求，按原决定停止当前 Tick 批次。只有 Tick 发布成功才安装 gate 与开放 `portalDecision`。`portalOnUp` 保留技能占用/眩晕前置限制；`preparePortal` 同图同步准备、跨图异步加载，最终发布始终同步显式执行。准备、取消和失败标记使用宿主修订保护，旧 Tick 不会覆盖新 preparing 状态，旧请求失败不会清除新请求。跨图仍使用最新已提交源状态和原缓存/取消顺序。
5. **不含 Render 树的宿主地图输入。** `logicalMapInput` 从已准入 World Travel FieldPlan 选择原逻辑字段，保留 Mob/Skill Plan 同一性及 npcCapability 兼容值，不携带 root、资源或 NPC sidecar。它是产品适配器，不是第二套内容验证器，也不是已冻结的通用 MapDefinition。独立宿主的异步规划不再导入生产 Portal transaction。Body/接触所需原技能与几何仍由调用方提供，不能宣称整个产品内容完全脱离 MSC schema。

## 使用与提交合同

```sh
npm run lrss:host
npm run lrss:host:roundtrip
npm run lrss:host:portals
npm run test:host
```

第三条是明确的 Portal 场景夹具：初始位置取原 `222000001/out00` anchor，由原 type 3 范围触发，在第 1 Tick 到 `222000000/in00`；第 30 Tick 使用 Up 返回，恢复原 generation 1。原低层单图与显式跨图入口仍可运行。三个 CLI 都使用原 Content/规则，运行 160 Tick；不启动替代浏览器游戏、不修改默认出生点或原地图边。

调用方提交 `preparePortalTicks` 返回的候选后才可读取其 `portalDecision`。非空决策交给 `preparePortal`；同图直接得到候选，跨图返回 Promise，调用方提供异步已准入内容与可选原 v5 seed，成功后显式 `publish(callback)`。加载期间源 Tick 可继续，攻击准入默认读取 preparing 状态。原内容端口应在边界外完成完整验证；该受信任宿主 API 不提供不可信脚本沙箱。

原 automatic gate 保持连续重叠只尝试一次，包括准备失败；离开才重装触发，到达重叠会抑制立即反跳。Tick 发布拒绝不消耗 gate；同图取消候选拒绝可按原语义重试，跨图 Map 候选被拒绝后须重新准备。不得把这些差异改为统一重试/回滚事务。低层 `prepareTicks` 默认不启用 Portal 调度以保留原宿主 API 合同，完整场景使用 `preparePortalTicks` 或显式 `portals:true`。

## 原新差分与故障证据

- 冻结原 M8.7 的 **122 图、488 个同图/跨图规划**：每图取一个原 anchor，分别用左右朝向与两个 viewport；比较生产完整 field/movement/camera/projection/root，逻辑端则禁止读取 root 并比较 movement 与非相机字段。
- 全部原 Portal 条目在三个 X 偏移、两种支撑状态下共 **5,148 次 Up 决策**，对照从固定 Git 直接载入的原流程。覆盖水域与陆地的原差异；不是 122 图浏览器游玩报告。
- **15 类宿主组合场景**：成功往返、加载失败、加载期间取消、父 signal 取消、错误地图、缺失目标、重复目标、拒绝发布、准备后源 Tick、旧决策、同图拒绝重试、未就绪不消费重叠、加载中关闭、旧加载不能清除新请求、目标准备后取消。使用原 out00/in00/ph00 边和显式初始 anchor 夹具，未新增路线或玩法。
- 前批六类 900 Tick 主链、三图 1,245 Tick 跨图缓存、10 异步场景及 v5 四类控制携带重新纳入系统回归。生产最终交接、同图取消、资源/NPC 异步准备顺序仍由原专项覆盖。

## 最终验证

- 系统 **542 通过、0 失败、1 历史跳过**；宿主专项 6 通过；迁移 24、MSC 246 / 3 历史跳过、内容 20 通过。
- 构建、MSC 重建一致性、123 图 / 7,626 资源组合和原预算门禁通过。
- 原新 Chromium 各 **7 个真实流程**通过，**6,249 条非表现 Content** 一致。覆盖自由市场/11 NPC/TV、三条城市往返、资源 Retry、旧出口移除、C/X/V 后保持方向输入；使用真实按键、时钟和资源，没有定位或时钟替换。
- 右侧本地 PWA 刷新后显示自由市场，product/presentation 为 ready，renderer 为 installed。初始空白及 Loading 阶段正常结束，没有为加载延时修改产品。

当前构建为 `loomrealm-pwa-sha256-8d72f639e48dc8730c07e282f907f9d91e1d4fcec657b088872f4f42d60ac8cb`。[本批证据清单](evidence/portal-logic-20261212/verification.json) 记录日志、源码与固定原输入哈希、轨迹、原新截图及覆盖边界；远程 CI 只补证据目录，没有执行或触发。

## 整体进度与剩余范围

已验收的独立原规则主链现在包括逻辑 Body/Action、持续攻击/结果与取消、同一 Avatar 的跨图/缓存，以及不读取 Render 树的到达和原 Up/自动 Portal 调度。MSC 生产归属和原游戏内容入口已有此前证据。本批没有创建新的数值、技能时点、出生/复活或业务结算规则。

还未完成：独立公共 Map/Body/Appearance 定义与双 Skill Registry、完整 MobSkill 受控能力、不同业务结果的通用合同、动态 Slot/显式再次出生、统一 Transfer 公共 API；独立宿主也未接管 NPC/资源 sidecar。接下来可围绕原内容的纯逻辑准入、生产资源 sidecar 与交接安装协议划批，不能将产品字段投影算成通用 Registry 完成。

未覆盖：4 项历史夹具跳过、完整历史 game suite、远程 CI、123 图逐图真实浏览器、全技能像素等价、长期 soak、Android 真机。新增宿主调度组合使用原 ground v4 场景；v5 沿用逻辑规划、控制携带/种子与原生产回归，不宣称独立宿主自然获控并放逐的端到端流程已新增验收。原浏览器基本流程不能替代上述范围。本批没有给整体完成百分比。

十一批改动仍未提交；原工作区和原 4173 服务未动，4174 本地预览沿用。没有推送或远程部署。
