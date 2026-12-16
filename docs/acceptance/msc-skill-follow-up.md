# MSC 技能对照与旧测试失败分析

2026-12-16 · 排查基线 `352f9da9f` · [12 个技能的浏览器验收](msc-skill-feel.md)

## 结论

17 项失败在技能分支起点 `22f865473` 上也出现在相同用例和断言行。它们与[切图和黑屏暂停规则](../architecture/map-transition.md)引入后的初始就绪、加载暂停和输入限制有关。另有一项等待换图失败的测试没有退出。已修复这 18 项旧测试。正式运行时、技能参数和转场暂停规则均未改动。

## 证据

[转场实现](../../src/presentation/components/ms-viewport/src/map-transition.mjs)由 `e1c5b0928` 引入。首图从 hold 开始，收到场景拥有者发出的有效 ready 后才开始运行。游戏中再次收到 loading 或 error 会暂停模拟。跨图时，旧图在 180 ms 渐暗期间继续运行，但此时不再接收新的技能和进门按键。目标画面准备完毕后，按新绑定恢复。即使推进模拟时钟，加载时也不会结算攻击或让数字消失。

| 实验 | 观察 |
|---|---|
| 合并前与分支起点，使用相同的旧测试 | 17 个用例名称和失败行一致 |
| 合并后，只给缺失首图确认的旧测试补发场景就绪事件 | 技能准备、三项跨图输入、两项绳索输入共 6 项恢复，另一个原来卡住的换图失败用例也结束了 |
| 使用真实就绪消息，在确认完成后单独观察移动更新 | 两项移动测试通过。原断言统计了 viewport:frame 的绑定确认和转场更新 |
| 合并后，单独的 Node 测试进程中模拟旧转场行为 | 仅把 createMapTransition 替换为始终允许运行和输入、无渐暗等待的对照实现。测试断言和技能代码保持原样，17 个失败用例及 1 个阻塞用例全部通过 |

最后一项仅用于定位原因。最终回归使用正式转场实现，未加载诊断替换脚本。

## 原始失败与修复

下表行号对应 `352f9da9f` 的 [adventure-runtime.test.mjs](../../projects/world-travel/test/adventure-runtime.test.mjs) 和 [adventure-map-movement.test.mjs](../../projects/world-travel/test/adventure-map-movement.test.mjs)。

| 数量 | 失败位置 | 原因与修复后的检查 |
|---|---|---|
| 6 | runtime 764、949、974、1029、1060、1097 | 测试等到渲染域创建或一次异步让步就发按键。首图仍未就绪。先按真实协议请求绑定并发布 loading、ready，再发送新按下，检查进门、攀爬、失败恢复和取消 |
| 2 | movement 117，runtime 814 | 场景未就绪时没有移动更新。补就绪后，旧断言又把绑定确认误判成移动重发数据。分开检查握手和移动两段更新，保留同一帧内角色、位置和镜头一起发布的要求 |
| 7 | runtime 89、126、145、157、170、200、236 | M8.4 的旧按键在 ready 前尝试变形，或在施法后主动把场景切回 loading 再推进时钟。分别测试未就绪拒绝、就绪后成功、暂停不推进、恢复后只结算一次。换图分别检查渐暗窗口、全黑和新绑定 |
| 2 | runtime 698、723 | M8.3 主动关闭就绪后，仍等数字自然消退或立即按上进行同图传送。先断言暂停期间不变，重新就绪后再验证数字寿命和传送事务 |

另有 runtime 1105 起的换图失败用例，直接等待地图 Frame 返回错误。未就绪时进门被拒绝，预设的替换异常不会触发，等待也没有截止时间。测试改为等待场景创建、完成握手、发送进门按键，限时等待渲染域关闭，再检查 `ADVENTURE_PORTAL_SCENE_REPLACE_FAILED` 和源图未被替换。结束时无论成功失败都释放 Frame。

## 回归范围

[共享场景测试工具](../../projects/world-travel/test/scene-presentation-harness.mjs)从当前场景读取绑定，发出请求并核对本次应答的请求标识和场景代次。首图和跨图后的新场景分别发送 loading、ready。加载中不接受新施法，已接纳的技能、接触伤害数字和怪物攻击暂停。重试后从暂停处继续，不补算等待时间。

跨图用例在渐暗 160 ms 时检查旧图仍推进，180 ms 全黑后等待目标读取，并确认继续推进时钟也不会改变源图。换图返回后检查技能命中次数、随机序列、事件编号和新的渲染标识。连续施法击杀用例只保留一个固定出生点的怪物，防止击退改变下一次选怪。接触与重试用例固定随机输入，仍由正式逻辑判定命中、击退和受击保护。

解除阻塞后又发现 M8.2 的 4 项和 M8.5 的 3 项旧测试也依赖原来的转场行为，已一起修复。另为分批计时、变形到期、目标读取失败和取消等用例补上前置检查，避免没有出招或尚未读取目标就通过断言。

补充候选包后，39 项专项中有 36 项最初未通过。M8.6 旧用例曾用 loading 阻止敌方出招，同时要求角色继续行动。现在仅在需要隔离敌方出招的怪物状态用例里，由测试时钟在指定地图的回调期间临时控制 `TickDriver` 的战斗输入，将 `ready` 和 `ordinaryPrepared` 置为假，回调结束立即还原。此时场景保持就绪，真实的模拟、选怪、效果、计时和发布仍在运行。该组检查用于验证状态效果，加载暂停由单独的场景测试覆盖。

换图专项中，单次唤醒到全黑用于隔离换图事务，逐步推进渐暗的行为另由 M8.4 检查。攀爬对照组和减速组共用时钟，同时换图以保证相同的下落起点。NPC 检查在加载错误或等待目标资源时验证源图被冻结，并在重试后核对动画相位。

在仓库根目录使用 PowerShell 运行以下两组检查。第一组使用仓库内经过哈希校验的原始记录，并为独立工作线程指定 World Travel 构建生成的交接包。第二组使用两个项目的本地构建输入。

```powershell
$t = 'projects/world-travel'
$b = 'projects/boss-battle'
$a = "$t/systems/adventure-map"
$env:M86_HANDOFF_BUNDLE=(Resolve-Path "$t/.work/source-build/out/fixtures/m86-package.json").Path
node tools/verification/verify-original-runtime.mjs `
  --test-concurrency=1 --test-timeout=60000 test/adventure-map-movement.test.mjs test/adventure-runtime.test.mjs

node --test --test-concurrency=2 --test-reporter=tap `
  "$b/test/initialization.test.mjs" `
  "$b/test/skill-content.test.mjs" `
  "$a/test/skill-timing.test.mjs" `
  "$a/test/form-skills.test.mjs" `
  "$a/test/mob-combat-state.test.mjs" `
  "$a/test/damage-number.test.mjs" `
  "$a/test/player-attack-state.test.mjs" `
  "$a/test/attack-atomic-commit.test.mjs" `
  "$a/test/attack-feedback.test.mjs" `
  "$a/test/skill-presentation.test.mjs" `
  "$t/test/game-entry.test.mjs" `
  "$t/test/m10-town.test.mjs" `
  "tests/regression/avatar-skill-admission.test.mjs" `
  "tests/architecture/presentation-layout.test.mjs" `
  "tests/regression/portal-*.test.mjs" `
  "src/presentation/components/ms-viewport/test/map-transition.test.mjs" `
  "$t/test/adventure-map-portal.test.mjs" `
  "$a/test/portal-*.test.mjs" `
  "$a/test/contact-*.test.mjs" `
  "$a/test/*-render-projection.test.mjs"
```

| 最终回归 | 通过 | 失败 | 取消 | 跳过 |
|---|---:|---:|---:|---:|
| World Travel 移动与运行时两个文件，含上述 18 项和 39 项候选包检查 | 90 | 0 | 0 | 0 |
| 两项目技能、入口、布局、转场、传送、接触和投影 | 286 | 0 | 0 | 0 |
| 合计 | 376 | 0 | 0 | 0 |

## 旧版安装包与 staging 补验

此前的 376 项不含以下两份旧版测试。补验使用 [安装包测试](../../projects/world-travel/test/pwa-bundle.test.mjs) 和 [staging 测试](../../projects/world-travel/test/pwa-staging.test.mjs)，前提是已检出固定版本的 LoomRealm，且已构建 SDK 和浏览器脚本。在仓库根目录运行以下命令。

```powershell
node --max-old-space-size=6144 --test --test-concurrency=1 --test-reporter=tap `
  projects/world-travel/test/pwa-bundle.test.mjs `
  projects/world-travel/test/pwa-staging.test.mjs
```

本轮两份完整日志分别记录打包 18 项通过、2 项因权限跳过，staging 7 项通过、1 项因权限跳过。引入 Windows 联接支持后，以 `--test-name-pattern="symlink"` 补跑 4 项，全部通过，其中 1 项是 FSDB 重复帧与目录检查的复验。按用例名称去重，打包 20 项、staging 8 项共 **28 项通过**，无失败、取消或未覆盖用例。旧版安装包包含 5,089 条内容记录和 2 个可执行模块。

- 此前中断时，套件反复读取并生成 122 张地图的内容。现在仍通过三次独立 CLI 构建检查首次生成、换路径和原地覆盖的字节一致性。只读断言分别重新解析同一份 CLI 产物。需要改写输入的 FSDB 测试仍使用私有副本。
- 旧版构建器在读取地图前拒绝越界路径、已跟踪文件和直接指向链接或目录的输出目标，发布时再次检查，并保留原子写入。路径测试结束后清理两份先前会遗留的临时安装包。
- 测试用的 staging 构建器只用于模拟编排和故障。真实集成测试使用固定版本的通用构建器，输出到独立目录，核对安装包、基础路径、运行脚本和安装界面，再写入并只读复核来源记录。该目录在测试结束时清理，不覆盖正式输出。
- 此 Windows 环境创建普通符号链接返回 `EPERM`。测试使用 NTFS 目录联接覆盖文件系统重定向和悬空目标。有普通符号链接权限的平台仍直接验证文件与目录符号链接。

## 技能对照口径

跨版本资料可以支持机制判断。下表把参考能证明的部分和项目取值分开。固定版本见 [M8.4 资料索引](../../projects/world-travel/design/references/M8.4-PLAYER-ATTACK-RESEARCH.md)。GMS062 地址均对应 [chunk_001e9.c](https://github.com/colemancda/MapleStory-v62-Decomp/blob/e7e4ca75337fbb9581127614f7de8b6bfa83e4be/src/lifted/msmain/chunk_001e9.c)。

| 行为 | 对照资料与采用范围 |
|---|---|
| 光速拳 | GMS062 0x7A88CE 单独处理该技能，OpenMS `skills/skill-damage.js` 区分后段，`combat/combat-presentation.js` 也单列出字规则。末两拳 1620、2070 ms 仍为项目推演 |
| 碎石乱击 | CMS079 的 effect 与 effect0 至 effect3 支持五列视觉。GMS062 0x7A7F44、0x7A8339、0x7A8760 可对照 55 px 探测和接收者延迟的 280 ms 上限、70 ms 步进。出画和命中分开检查 |
| 金手指 | GMS062 0x7A88A4 至 0x7A88C9 按段查表并按攻速换算。源码能确认查表机制，项目八个时刻见验收表，不据此声称逐项读到了 CMS079 原表 |
| 索命和眩晕 | GMS062 0x7A8467 与 FUN_005cbf42 支持接收者相对坐标。OpenMS `combat/mob-skill-status.js` 将索命和金手指列入眩晕集合。停靠距离按帧原点加 45 px 估算，首次正伤害触发 1 秒是项目规则 |
| 空中准入与龙咆哮 | [按键与准入对照](../../projects/boss-battle/research/skills/SKILL-INPUT-AND-ADMISSION.md)对照 GMS062 分支及 OpenMS 地面检查。OpenMS 怪物状态集合描述目标，不能用于推定施放者自锁。龙咆哮起手后 2 秒限制由项目配置与实测核对 |

Battle 的非音频安装提醒从 31 MiB 调至 64 MiB。五图构建报告记录 60,654,392 字节，约 57.84 MiB，`overWarning` 为 `false`。该数值只影响构建警告，不调整安装器硬限制、怪物数值或运行时内存策略。
