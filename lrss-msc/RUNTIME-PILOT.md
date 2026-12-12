# LRSS 地面最小运行样例

> 2026-12-12 修复更新：原默认 PWA 已恢复，组件位于根级 MSC，原运动内核接入 LRSS。自编玩法试验已封存，不参与产品或验收。最新状态见 [修复记录](REPAIR-20261212.md)；下方旧试验描述和命令不代表当前实现。

> 2026-12-12 核查纠正：撤回此前“三批完成 / 约 80%”结论。MSC 组件抽取与原游戏行为迁移未完成，并发现已复现缺陷；当前状态以 [完整核查](AUDIT-20261212.md) 为准。下文仅保留历史阶段记录，不作为迁移验收。

2026-12-12。状态：**实验性地面/绳梯闭环已接入游戏客户端并通过浏览器验收；未冻结公共 ABI。** 独立宿主仍是无绘制示例。

## 本轮完成

普通 Avatar 的 11 个部件、地面四动作加 rope/ladder 共六动作 13 帧已完成锚点组合与图集裁剪校验。5121003 选择源等级 20 的 Morph1001 关联；5121005 选择等级 30 的范围与六目标上限，采用 270ms 单节点、snatch 动作、禁用特殊移动。两技能使用/命中表现与 basic.Transform 共 23 张图片；连同 Avatar 的 11 张图集，切片共 34 张 PNG、80 个锁定输入。

Map/Mob、Morph、Player 三个切片由 `scripts/build-ground-content.mjs` 组装，合计 108 个资源引用。PNG 在导出时实际解码，Node 包适配器在运行前核验清单中的逐文件字节摘要。普通 Avatar 和技能的完整源表仅作为来源证据；运行定义不包含伤害、MP、冷却、变身期限或装备资格计算。

根 `src/` 下的 Handler → Avatar → MapInstance → Slot → Mob 链独立于 Adventure Subsystem、DOM、LoomRealm 和文件系统运行。`src/adapters/exported-content.mjs` 是单独的 Node 内容边界；游戏纸娃娃适配器只在构建阶段使用。`src/movement/` 复用地面运动和绳梯的五个纯模块，来源与产品依赖删减记录在 `provenance.json`。

## 执行

需要 Node 24、Python 和 `scripts/requirements-content.txt` 中的 Pillow；本样例不需要构建 LoomRealm 或准备 M8.7 本地安装归档。

```powershell
python -m pip install -r scripts/requirements-content.txt
npm run test:lrss
```

该命令执行全部内容测试，在新的 `.work/lrss-ground-check-*` 目录构建切片，运行独立核心测试及宿主样例。`.work/lrss-latest.json` 指向最新结果；内容目录包含 `runtime-input.json` 派生预览、`runtime-tests.log`、`demo-trace.json` 与 `verification.json`。运行入口重新验证三个切片并派生定义，不直接信任预览文件。

只运行某一步时：

```powershell
npm run content:build:ground -- .work/my-ground
$env:LRSS_CONTENT_DIR = (Resolve-Path .work/my-ground).Path
npm run test:runtime
npm run demo:ground -- .work/my-ground
```

输出目录必须为新目录或空目录。`examples/ground-demo.mjs` 是可阅读、可运行的最小宿主；它只在收到已提交事实后更新自己的命中计数。

## 运行约定

- Handler 拥有唯一 Avatar，Map 仅参与模拟和查询；MapSnapshot 不含 Avatar、装备、HP 或宿主状态。
- 宿主提供最终 MovementProfile。20ms 地面推进沿用明确的 Adventure 兼容采用；配置改变不重写已有速度或起跳冲量。单节点 270ms 在第一次跨过该时刻的逻辑步提交，记录原始 nodeMs 与 committedAtMs；新开始的怪物攻击不会提前消费一个逻辑步。
- 普通 Avatar 站立/趴下 Hurtbox 沿用 OpenMS-reference 产品采用；Morph/Mob 保留源帧主框及缺失状态。移动准入另用站立框的双朝向水平包络、源顶部及脚底基线，不从图片透明区域推导几何。
- fixture Slot (45,333) 检查完整脚底宽度落在指定 Foothold 312、层/平台身份一致、垂直墙净空合法。非垂直 Foothold 是单向支撑，不被当作实体天花板。此规则是本 profile 的采用，不是完整实体地图碰撞模型。
- 身体准备失败保留旧身体；被新请求或跨图取代的结果只释放自身资源。安装读取当前运动与配置，不恢复请求发出时的旧值。
- 玩家技能与怪物普通攻击是不同入口。5121005 合法正向结果提交后，2230108 才获敌；无操作、几何 Miss、取消均不获敌。ordinary 的 400ms 来自源记录，1000ms 恢复和 12000ms 获敌期限是明确的产品采用。没有引入通用 HP、伤害随机数或共享技能基类。
- Resolver 必须是同步、无副作用的候选计算，只返回 `{effect: 'none' | 'hit' | 'retire'}`。抛错、异步返回、未支持的 Reaction 或重入修改会拒绝整次运行候选；该步位置、时间、节点进度和 Mob 修改均不提交。这个保证只覆盖 LRSS 内部状态；模块不能回滚回调自行修改的外部业务存储。
- Mob 退场动作结束前仍占用 Slot，之后宿主可显式调用 `spawnMob` 产生新生命。自动再生仍关闭；旧生命 ID 不重绑定到新生 Mob。普通攻击执行也有独立序号。
- Portal 要求 Avatar 位于激活区域。目标资源与到达校验通过后才替换当前 Map；失败保留当前 residency。到达采用精确源入口坐标、保留朝向、清除速度与连续运动历史；没有精确支撑时保持 airborne，不吸附到远处平台。
- MapSnapshot 使用逻辑 compatibilityStamp；恢复时保留人口/生命身份、地图时间和有效静止动作阶段，清除跨 residency 的获敌与进行中普通攻击。Avatar 按本次入口到达，不从快照回写。
- `up/down` 驱动绳梯：源 l 决定 rope/ladder，page 决定攀爬深度；身体没有匹配动作时不抓绳。松键、上下同时按或到达封闭顶部时保持位置/身体动画相位；实际移动每 20ms 推进 3px。方向＋跳跃离绳，使用当前运动系数。攻击不在攀爬状态启动；切换为不支持当前攀爬的身体会保留原身体。细节及采用边界见 [绳梯记录](ROPE-PILOT.md)。

## 已验证与边界

运行测试覆盖确定性运动、最新配置、准备竞争与失败、270ms 节点、六目标稳定选择及整步回滚、普通攻击自然获敌、Slot 再生、真实双图 Portal 目标、失败/取消/迟到隔离、快照兼容性和包篡改拒绝。宿主 trace 展示三次命中后退场、新生命生成、跨图失败不变及返回后同一 Avatar/有效地图人口。

独立宿主样例使用**字节已验证的 headless lease**。游戏 `apps/lrss/` 已实现真实 ImageBitmap 租约、地图准备屏障、Avatar/Morph/技能绘制和自然绳索往返的浏览器验证，见 [客户端验收](CLIENT-PILOT.md)。旧 LoomRealm PWA worker 尚未替换，Water、完整装备切换、MobSkill、接触伤害、复杂 Reaction 或异步业务事务也未完成。源候选保留实验状态，不能视为发布包或 CMS079/062 parity 结果。

游戏侧最小资源/表现和自然 Rope 往返已完成，客户端与独立示例都不再调用 `relocate`。下一步扩展单个 MobSkill/Reaction、装备/技能与主产品入口接管。

当前验证：20/20 内容测试、25/25 运行测试、13 条记录的自然路线独立宿主 trace 和 10/10 浏览器验收通过，见 [绳梯证据](evidence/rope-runtime-20261212.json)。先前无绘制阶段的 [验证证据](evidence/ground-runtime-20261212.json) 保留为历史记录。远程 CI 尚未执行，历史游戏全量回归未在本轮重跑。
