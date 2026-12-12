# LRSS / MSC 完整本地交付验收

日期：2026-12-12。**D1–D8 已完成本计划范围的本地工程验收。** 统一门禁结果为 `passed`；六项既有素材/平台检查仍未覆盖，逐项列于下文，不计为通过。远程与设备认证不在该结论内。

仅修改隔离工作区 `C:/Users/lithd/.codex/worktrees/isolated-20261211/adventure-island`，分支 `design/lrss-msc`，固定原提交 `84d6b873cb6504afe65f15163bbeb595d68fb889`。本轮及此前成果仍为未提交工作树；没有推送或远程部署。原工作区仅用于只读核对与复制已有历史输入，原 4173 服务未改。

## D1–D8 验收清单

- [x] **D1 公共合同与所有权。** 根包公开入口与严格 TypeScript 消费端通过；Host 提供输入、Tick、查询、Transfer、取消、关闭，查询返回不可变数据。Handler/Actor 持有唯一 Avatar/Body 状态；应用不需要 runtime、executionOwner 或 AI 写入口。可信产品适配器边界、失败、版本与兼容规则见 [公共合同](../lrss/PUBLIC-CONTRACT.md)。[合同检查](evidence/delivery-20261212/contracts.log)、[类型检查](evidence/delivery-20261212/types.log)、[迁移与依赖检查](evidence/delivery-20261212/migration.log)。
- [x] **D2 定义、双 Registry 与 Appearance。** 独立 Map/MobTemplate/Body/Action/用途几何、Player/Mob 两个 Registry、精确技能 revision 与 Action 绑定；运行中的定义不受后续登记影响。原 122 张运行记录的定义/时长和实际 Mob Appearance 对应通过；原来源、seed 和采用/禁用策略保留在 World Travel。NPC 目录全量深度相等与生成幂等检查通过，没有删内容腾预算。[合同检查](evidence/delivery-20261212/contracts.log)、[内容验证](evidence/delivery-20261212/content.log)。
- [x] **D3 Body/Action 与持续执行。** PWA 和无绘制宿主共用身体→运动→战斗 Tick 编排及执行协调，原采用的控制、区域、召唤生命周期继续使用原实现。公开输入实际触发获敌、普通反击、v5 slow 和 banish；无 AI 目标写入。原攻击、到期、驱散、传送取消、已接受节点和 RNG 顺序由完整系统回归及固定原实现差分验证。[自然输入证据](evidence/delivery-20261212/natural-public-host.json)、[主链差分](evidence/delivery-20261212/comparisons/lrss-mainchain/host-comparison.json)、[持续执行差分](evidence/delivery-20261212/comparisons/lrss-execution/execution-comparison.json)。
- [x] **D4 事实、业务结果与提交。** 区分 applied/noop/miss/rejected/cancelled/error；私有 resolver 草稿、事实唯一性、旧候选、拒绝发布、错误回退和安装失败均有检查。发布后安装异常不可重放候选；不引入原实现没有的整体事务或外部补偿回滚。数值、死亡、保护、计次仍由产品决定。[合同检查](evidence/delivery-20261212/contracts.log)、[完整历史与系统日志](evidence/delivery-20261212/historical/game.log)。
- [x] **D5 Map/Slot/生命/快照。** 显式生成、dying 占位、正式退场、新生命身份、动态 Slot 的声明与占用约束、恢复兼容性均已验收；失败生成不占位，旧目标不能绑定新生命，快照拒绝 Promise/实例/授权。原游戏继续使用唯一原 roster/召唤人口和缓存格式，未新增自动复活或出生策略。[合同检查](evidence/delivery-20261212/contracts.log)、[缓存往返差分](evidence/delivery-20261212/comparisons/lrss-transfer/transfer-comparison.json)。
- [x] **D6 Transfer 与 sidecar。** 同图/跨图、最新源状态、准备代次、取消、迟到完成、Avatar 身份与控制携带贯通。公开 Portal 决策不可伪造为写授权；加载回调取得数据副本。MapLifecycle companion 与原 NPC/资源准备、发布、安装、清理保持原顺序；无绘制宿主省略表现 companion。[异步故障矩阵](evidence/delivery-20261212/comparisons/lrss-transfer/async-transfer.json)、[v5 携带](evidence/delivery-20261212/comparisons/lrss-transfer-v5/control-transfer.json)、[真实打包交接恢复](evidence/delivery-20261212/game-handoff-recovery.log)。
- [x] **D7 原游戏与独立宿主共用实现。** 原 PWA 保留默认入口、123 图、NPC 和原技能启用集；公开 `defineWorldTravel/createWorldTravelHost` 在产品内部装配原适配器，调用者不拼接私有 runtime。三个无绘制 CLI 均通过；PWA 与宿主共用实际 Tick/执行/生命周期实现，表现兼容字段转发到同一 Body。允许原规则适配端口，不把它们冒充另一套通用内核。[最小宿主](evidence/delivery-20261212/host.log)、[往返宿主](evidence/delivery-20261212/host-roundtrip.log)、[Portal 宿主](evidence/delivery-20261212/host-portals.log)。
- [x] **D8 集成与证据。** 完整历史套件及受影响修复重跑、去重 MSC、迁移、内容、严格类型、构建/重建一致性、预算、固定原差分和真实 Chromium 原新对照已完成。最终源码哈希检查通过。[机器结果](evidence/delivery-20261212/verification.json)、[归档校验清单](evidence/delivery-20261212/manifest.json)。

## 验证结果与实际覆盖

- 公共合同 8/8、迁移 24/24、内容 20/20，严格包名类型消费检查通过。
- 完整历史 game suite 跑完 680 项，包含全部系统检查及部分 MSC：首次 674 通过、3 失败、3 既有 Windows 跳过。三个失败的原输入/目录假设修复后，原交接检查 1/1、目录相关检查 2/2 均通过；据此形成 **677 项通过、3 项未覆盖** 的最终历史验收。首次失败日志未删，不能表述为首次全量零失败。
- 去重后的剩余 MSC 为 178 项：175 通过，3 项真实 CMS079 素材检查未覆盖。与历史套件不重复计数；本轮新主链没有新增 skip。
- 构建、MSC 重建一致性、正式包核验、三个宿主 CLI 均通过。历史测试会写入旧 staging，入口在浏览器前重新生成正式产品，并要求包字节与初始构建一致。
- 固定原实现差分包括六场景 900 Tick 主链、三场景 330 Tick 持续执行、22 个取消场景、三类缓存往返共 1,245 Tick / 1,272 检查点、10 类异步故障、四类 v5 控制携带、122 图 488 个到达规划 / 5,148 次 Up 决策及 15 类宿主调度场景。原地图/战斗/受控能力差分也随完整系统套件运行，详见 [比较证据目录](evidence/delivery-20261212/comparisons/)。
- 原版和当前版均完成真实 Chromium 的 7 个流程：初始自由市场及 11 个 NPC/电视、三条原键盘跨图往返、资源拒绝后的 Retry、已移除出口、持续方向输入下 C/X/V 后恢复移动；6,249 条非表现内容一致。使用未修改的正式打包脚本、Content、worker 和时钟。[对照结果](evidence/delivery-20261212/browser-comparison.json)、[原版记录](evidence/delivery-20261212/browser/original/run.json)、[当前记录](evidence/delivery-20261212/browser/current/run.json)、[当前首屏](evidence/delivery-20261212/browser/current/startup.png)。
- 独立宿主的自然输入证明明确采用原 Mob 附近的初始位置与确定性原 RNG 输入，之后走正式输入/获敌/反击/控制链；它不是默认出生点全世界自然寻路或全部技能浏览器证明。Portal CLI 采用原 anchor 场景，同样单独标识。

## 预算、原输入与复现

原 worker 1,412,799 字节，当前 1,054,385 字节，变化 **−358,414 字节**；原增长上限 **16,384 字节不变**。主要节省来自 NPC 目录重复资源三元组共享，完整目录逐项保持相等。原 gzip 快照、产品内容、固定原基准、对照脚本和原预算检查均未更新或放宽。

最终源码 SHA-256：`18f1fa27e98cfbe30f5dd0a4d417c778eda14ffed0723a401717a981f8f5c1bf`。正式 bundle SHA-256：`5f2fe44e017e8d6c8c1bf7d27d1fe8b9eb553b8cace301fa94a35c0df505223e`。完整源码清单、两个冻结原输入哈希、构建身份及各阶段日志哈希见 [机器结果](evidence/delivery-20261212/verification.json) 和 [源码清单](evidence/delivery-20261212/source-inputs.json)。

在当前隔离工作区执行：

```sh
npm run test:delivery
```

需保留本地依赖、固定 Git 原提交和原数据输入。DR-07 读取 `.work/delivery-inputs/m86-original-installation-bundle.json`，也可用 `M86_HANDOFF_SOURCE` 指向同一原包；必须匹配 SHA-256 `2eb372957727aea5b4cc03cc61c2d14cafb5d772bea157ca472dbe8b7e374567`。本轮从原工作区已有 `audit-cXHyo6/staging/installation-bundle.json` 只读复制，原文件未改。完整历史包不另塞进证据归档；来源与重建方式见 [交接输入证明](evidence/delivery-20261212/handoff-input.json)。

该 M8.6 测试要求其原 Content；后来正式产品加入 NPC 准备确认，不能替代旧夹具。首次误用正式包导致 manifest retirement 超时，恢复原包完整 Content 并接入当前 executable 后，原断言原样通过。另外两项仅修正迁移后仍指向旧 `components/cms-actor` 的 ESM 负例路径，以及 canonical 组件根目录断言；原语法拒绝、安全标记、组件名单等断言保留。

为避免重跑未受影响的约 54 分钟历史套件，本轮最终集成使用：

```sh
npm run test:delivery -- --recover-history=.work/delivery-history
```

恢复入口要求完整原日志恰好为上述三项失败、零取消和三项原 Windows 跳过；核验日志 SHA、全部生产/其他测试/输入哈希，并反向还原两处精确测试路径替换验证原文件字节哈希。仅验收编排脚本可不同。它重新执行三项受影响检查及其他所有门禁，不接受任意失败或断言变更。正常命令始终重跑完整历史套件。[原完整日志](evidence/delivery-20261212/historical/game.log)、[重跑 1](evidence/delivery-20261212/game-handoff-recovery.log)、[重跑 2](evidence/delivery-20261212/game-path-recovery.log) 同时保留。

一次 MSC 生成文件写入出现 Windows `UNKNOWN`，同一原构建命令重试通过，最终统一入口也完成构建；没有修改构建逻辑掩盖该异常。

## 六项未覆盖检查与交付边界

以下保留原跳过条件，没有新增跳过来掩盖本轮主链，也不计为通过：

1. 真实转换记录与独立 CMS079 几何比对：缺少原转换 FSDB。
2. 真实 avatarPlan 有界及可渲染检查：同一原素材缺失。
3. 真实 CMS079 paper-doll 的 LoomRealm Chromium 渲染：同一原素材缺失。现有 Map/Mob/Morph/Skill/String/TamingMob 原 WZ 子集不能替代 Look/ZMap 素材；未用 synthetic 输入冒充。见 [输入盘点](evidence/delivery-20261212/input-audit.json)。
4. 文件/悬空符号链接输出目标拒绝：当前 Windows 创建链接返回 EPERM。
5. 符号链接父目录拒绝：同上。
6. staging 目标或祖先符号链接拒绝：同上。后三项跳过条件均已核对存在于固定原提交，未修改系统权限；当前 WSL 查询未取得可用环境（REGDB_E_CLASSNOTREG）。

计划起初已知四项历史跳过中，DR-07 已恢复运行；完整历史套件另揭示以上三项原 Windows 平台例外，因此最终是六项未覆盖，不能沿用“四项”或只报告三项素材缺口。

远程 CI、Android/其他真机、长期 soak、全图/全技能像素验收没有执行。这里的 D1–D8 完成表示本计划约定的本地工程范围通过，并附上述既有覆盖限制；不代表所有设备或任意未来玩法已经认证。不需要再以“小批次继续”完成本计划的实现项。

后续启动问题已关闭：原 `127.0.0.1:4174` 空白实际发生在约 71 秒完整安装及随后清理的等待期间，没有查到锁死。产品壳已补足可见启动/失败反馈，游戏包与四份框架运行脚本未变；原地址两次刷新、同源升级中断/恢复与安装复用、系统及原新浏览器验收通过。localhost 绕过不再作为交付办法。详见 [启动修复验收](PWA-STARTUP-20261212.md)。本文件的 D1–D8 归档保留为当时结果，后续启动壳改动以该补充报告为准。
