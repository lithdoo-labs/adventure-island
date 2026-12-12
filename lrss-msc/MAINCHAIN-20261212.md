# Body / Action、持续执行与原规则最小宿主

日期：2026-12-12。隔离工作区 `C:/Users/lithd/.codex/worktrees/isolated-20261211/adventure-island`，分支 `design/lrss-msc`。固定对照提交 `84d6b873cb6504afe65f15163bbeb595d68fb889`；沿用原快照和 +16 KiB worker 门禁。本批按内部阶段连续实施，未恢复封存试验，未新增玩法，未推送或远程部署。

## 验收范围与实现

1. **预算与结构重复。** 合并相同的双随机流初始化、LCG 算法、端点矩形投影、动作时长累计和旧宿主动作选择。Mob/NPC 共用视觉候选的预留/取消/安装生命周期，各自的 ID 格式、准入上限、错误、同一性和退役后读取规则仍分开。新增固定原实现 32 检查点对照。最终 worker 增长 16,308 / 16,384 字节，比上批少 68 字节；余量 76 字节，仍不宽裕。没有改 minifier、快照、内容或预算。
2. **逻辑 Body/Action。** `avatar-body-action.mjs` 持有原身体、形态时长、准入、复用期限及动作规则；不导入 MSC、Renderer 或 paint readiness。根 `action-state.mjs` 提供动作推进及剩余时间返还机制，适配器仍提供时间。`skill-presentation.mjs` 调用同一逻辑实现，并在原位置生成 body fade、Transform 和 Use 效果。原扁平兼容状态继续存在，没有增加第二份动作时钟。技能动作使用原 clip/timing 输入；通用 BodyDefinition / AppearanceDefinition ABI 尚未冻结。
3. **持续 SkillExecution 与业务结果。** `player-attack-state.mjs` 保留唯一 cast、节点游标、已提交正命中摘要、错误和事件序列。选敌/范围、随机伤害、受击与第三次结算死亡等 DR-02 原规则移入 `player-attack-resolver.mjs`；resolver 返回事实，不写活 Map。根 `skill-execution.mjs` 提供节点到期检查和结果准备失败后的回退协调；规则、取消原因及数值仍由产品适配器提供。地图反应/反馈先在草稿准备，失败的新节点丢弃，先前已提交正命中仍按原规则结算一次。
4. **取消与提交。** 自然到期、驱散、同图传送保留不同语义。驱散结束身体但允许已接受攻击继续；到期/传送结束执行并结算既有摘要。授权退出、离图/关闭、过期候选、拒绝发布及重试仍有原边界；未引入统一的大事务或发布后补偿回滚。原游戏的同图 22 场景、跨图 17 场景、异步准备 15 场景、准入 32 场景仍在验收链中。
5. **独立最小宿主。** `projects/world-travel/systems/adventure-map/logical-host.mjs` 装配 Handler、逻辑 Map、Combat、Body/Action 和受控能力，无 AdventureSubsystem、MapSession、Render domain、墙钟或后台循环。它接收已准入原内容、原地图 runtime 和原随机源；身体不保存效果/淡入状态。接触适配保留原视觉边界与数值锚点输入，临时兼容投影不能反写逻辑。构造时拒绝外场景或已有未关联 activeCast 的初始身体。`inspect` 只返回复制诊断值，原 runtime 注入端口仍面向受信任宿主，不宣称脚本沙箱。
6. **生产与独立宿主共同验收。** 新宿主对照固定 Git 原模块，六类场景共 900 Tick：X/V 正常结束、节点前/后到期、正命中后的传送取消、v5 驱散后继续。逐 Tick 比较身体/动作、移动、完整地图、攻击、来袭、普通攻击反馈、控制和共享事件序列；验证准备不安装、拒绝发布后重试、重复提交拒绝、8 Tick 单次发布和关闭后失效。几何与驱散使用明确的原内容/近目标/已获敌夹具，不冒称自然浏览器遭遇。

原新对照有一次新增断言修正：V 的单节点在同一 Tick 已完成结算，不能要求它仍有 `cast.targetSummaries`。断言改为同时检查保留的正命中摘要或实际已提交命中计数；原新完整状态比较、预算、快照与既有测试断言均未放宽。

## 运行与证据

在隔离工作区根目录执行：

```sh
npm run lrss:host
npm run test:host
```

前者从现有原 FSDB 构建 `200010000` ground 输入，使用原出生位置和规则运行 160 个 Tick，将轨迹写入 `.work/lrss-mainchain/host-run.json`。可在命令末尾用 `-- 200030000` 选择原地图。它是无渲染命令行宿主，不替代现有 PWA，不启动新服务器，也不打开封存 `/lrss` 或 `/play`。

后者验证六类对照。生产游戏仍由原 PWA 入口启动，本地右侧继续使用 `http://127.0.0.1:4174/pwa/adventure-island/`。最终回归汇总、原输入哈希和浏览器报告保存在 [本批证据](evidence/mainchain-20261212/verification.json)。

## 最终验收结果

- 系统：536 通过、0 失败、1 历史跳过；迁移：24 通过；MSC 全量：246 通过、3 历史跳过；原内容：20 通过。
- 新宿主六类 900 Tick、视觉预留 32 检查点通过；既有 330 Tick 执行边界、四图 1,280 Tick 战斗、三图 1,920 Tick 控制、三图 14 生命周期检查点及 122 图 78,080 步移动对照重新通过。
- 构建、MSC 产物重建一致性、123 图 / 7,626 资源组合和原预算全部通过。生产 worker 为 1,429,107 字节。
- Chromium 153.0.8010.12 原版/当前各 7 流程通过，6,249 条非表现 Content 一致；使用真实按键、时钟和资源，没有运行时定位/时钟替换。右侧本地 PWA 已显示自由市场，product/presentation 为 ready，renderer 为 installed。
- 最终 PWA：`loomrealm-pwa-sha256-a08ae95d4bce7658996e90639ed7f7ec0ebd364c0e1c35d5b114850b557de476`。当前源码哈希、固定原输入哈希、轨迹摘要及日志/截图均见证据清单。远程 CI 未执行。

## 整体进度与未覆盖边界

本批关闭的是上面六项验收链，不等于完整 LRSS 通用化：

- MSC 生产源码归属、原游戏入口与内容恢复已有完整对应证据；新 ABI 仍未因此冻结。
- Handler/Map 协调、residency、原生命周期/缓存、查询/写入、玩家逻辑动作和业务 resolver 已接入；现在新增了脱离 Subsystem 的宿主运行证据。
- 独立宿主只覆盖显式 Tick、技能准入、身体/移动/战斗和接受原 portal commit 的同图取消。自动 Portal、异步跨图加载、缓存往返、NPC sidecar、资源发布继续由原游戏适配器承担；该宿主对 banish 停止当前批次并返回请求，不自行选择目的地或发明移动。
- 独立 Map/Body 定义与两个 Skill Registry 尚未物化为公共内容接口；当前宿主复用原产品 Plan。没有把原 Content 恢复算成新 Registry 完成。
- MobSkill 的完整受控公共能力、不同业务 Resolver/Reaction 的通用合同、动态 Slot/显式再次出生和统一 Transfer 公共 API 仍未完成。旧低层/非 Combat 兼容入口仍有保留。
- 四项历史夹具缺口、完整历史 game suite、远程 CI、123 图逐图浏览器、全技能像素、长期 soak 和 Android 真机不计为本批通过。完整跨图宿主泛化和无任何产品 schema 的独立包仍待验收。

沿用前批八工作面的粗粒度口径：MSC 迁移已完成，其余协调/地图/迁移/执行事实/业务/表现六面有实质进展但仍有关键缺口，独立定义/Registry 一面尚未独立闭合。因此本批以验收项与剩余缺口报告进度，不因增加模块或通过测试数而上调完成百分比。

九批改动仍未提交；原工作区及原 4173 服务不动，未推送或远程部署。
