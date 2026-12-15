# Boss Battle · BB4.5（手臂普通攻击）

从自由市场 `910000000` 出生，向右走到一层编号门前，站稳后按 ↑ 进入。到达后松开 ↑，在光门前重新按 ↑ 回到原编号门。方向键控制移动与攀爬，Z 跳跃。刷新后回到自由市场初始位置。

| 一层编号门 | 目的地 | CMS079 地图 ID | 双向连接 | 场景内容 |
|---|---|---|---|---|
| 1 | 蝙蝠魔 · 开往天空之城 | 200090010 | in01 ↔ in00 | 飞船甲板、入侵敌船、两只蝙蝠魔 |
| 2 | 扎昆的祭台 | 280030000 | in02 ↔ st00 | NPC 2030010、祭台 2111001、扎昆八臂与三阶段本体 |
| 3 | 闹钟 · 时间塔的本源 | 220080001 | in03 ↔ st00 | NPC 2041025、机关 2201004 的七帧初始动画 |
| 4 | 鱼王 · 皮亚奴斯洞穴 | 230040420 | in04 ↔ out00 | 陆地移动、中央绳梯 |

地图已开放[四组往返](content/routes.json)。其余市场入口、原图支线、船舱、航程、机关交互、闹钟和鱼王战斗、存档均未开放。保留市场 11 个 NPC 及电视动画。鱼王洞穴的两条怪物放置记录仅用于源数据审计。

## 1 号门的蝙蝠魔入侵

进入甲板即触发入侵。背景音乐从自由市场的 FloralLife 切换为 ArabPirate，右上方敌船用 2 秒接近并渐显，随后漂浮。入场第 5 秒同时生成两只蝙蝠魔。每只初始 HP 100000、MP 500，可追击、碰撞、发射魔法弹和施放范围魔法。

在甲板上按 V 可同时攻击靠近的两只怪物。面向目标按左 Ctrl 发动枪连击，每个命中目标显示三段独立伤害。[角色伤害配置](content/project.json)给出每段整数范围 2000～4000。角色受击时显示紫色数字或 MISS，命中时有击退、受击表情和灰白闪烁，站定后会进入警戒动作。玩家 HP 与 MP 不扣减。两只怪物死亡后留在当前甲板不会重新生成。随时回到 in00 门松开再按 ↑ 返回自由市场，再进入 1 号门将重新开始本次入侵。

[入侵依据与验证步骤](research/bosses/BB3-INVASION.md)列出了版本差异、项目规则和未开放内容。

## 2 号门的扎昆挑战 · BB4.5（手臂普通攻击）

从自由市场进入 2 号门即开始八臂阶段，无需祭品。可在入口按 V 施放龙咆哮打左侧四臂，向右接近祭台时按 Z 跳上中央平台，再按 V 可以同时覆盖八臂。如果被击退，落地后继续向右跳。左 Ctrl 的枪连击每次最多打三个部位，每个部位三段。存活手臂可以造成接触伤害，沿用甲板的击退、保护和 MISS 规则，玩家不扣 HP。第 1、2、3、4、7、8 臂现在会主动攻击，进场后在光门旁停留也可能被击退。本体目前只有接触伤害，技能与召唤尚未开放。

每只手臂独立扣血、受击和死亡。在八臂阶段，顶部显示剩余手臂数，本体不占目标名额也没有碰撞。最后一臂被击破后，下一个 20 ms 模拟步直接解锁场上的第一本体。此时可在本体侧面稍远处面朝它，连续按左 Ctrl，用枪连击打掉三管血。

| 本体 | 模板 | 初始 HP | 每 5 秒回血 | 死亡动作结束后 |
|---|---|---:|---:|---|
| Ⅰ | 8800000 | 132,000 | 10 | 1.20 秒后切换至本体 Ⅱ |
| Ⅱ | 8800001 | 176,000 | 20 | 1.20 秒后切换至本体 Ⅲ |
| Ⅲ | 8800002 | 220,000 | 40 | 2.22 秒后显示挑战成功与战斗用时 |

三阶段按 CMS079 的 `revive` 链衔接，同时只有一个本体可以被选中。每管血独立结算。转阶段时旧本体失去碰撞及受击资格，血条暂时归零，死亡动作结束后新本体满血出现。胜利不会自动传送。走到左侧光门，松开再按 ↑ 回到自由市场，重进后从八臂开始。计时从祭台开始模拟算起，包含阶段转换和最终死亡动作，不含加载与胜利后逗留。

### BB4.5 第一批普通攻击

这一批接入手臂的全部 8 条 type 0 矩形攻击。[原始数据](research/bosses/zakum/MEASUREMENTS.md)按动作起点计时，[模拟](systems/boss-map/boss/combat.mjs)在首个跨过 `attackAfter` 的 20 ms 步重新检测玩家位置，每次最多命中一次。玩家可以躲出范围，达到受击阈值可中断尚未释放的攻击。同一步击杀优先，死亡手臂不造成伤害。预警来自攻击身体动作和起手声音。

| 手臂 | 动作 | 原始释放时间（ms） | 模拟释放时间（ms） |
|---|---|---:|---:|
| 1 | attack1 / attack2 | 1150 / 2010 | 1160 / 2020 |
| 2 | attack1 / attack2 | 1150 / 1150 | 1160 / 1160 |
| 3 | attack1 | 1830 | 1840 |
| 4 | attack2 | 700 | 700 |
| 7 | attack1 | 1660 | 1660 |
| 8 | attack1 | 800 | 800 |

- **临时调度**。沿用 BB 的 2,400 ms 初始等待。可行动的手臂按编号轮流尝试，跳过死亡、范围外、动作占用或 MP 不足的部位。每次成功起手后最少间隔 [`armCastIntervalMs`](content/project.json)，暂定 2,400 ms。每只手臂独立轮换可用动作。该间隔和轮换顺序为单人玩法选择，尚无 079 实机验证。
- **帧与音效**。[资源提取](scripts/extract_altar.py)保留第 3 臂 attack1 的原始帧号，缺少 6、20 时只播放记录的 45 帧。第 8 臂 attack1 的 8～22 帧缺时长，临时采用第 7 臂对应帧的 100 ms，原始档案保留缺值。第 4 臂的命中特效随玩家移动，其余命中特效停留在命中位置。沿用接触保护、MISS 和击退规则，正伤害才播放对应受击音效。
- **当前边界**。第 5、6 臂没有普通攻击。第 3、4 臂的落火、随机雷列等附加轨道，跳跃规避、震屏和扣蓝尚未实现。负半径 type 1、分区预警 type 3 保持关闭。本体的攻击加上常驻动作和附轨会超过单个 ms-mob 的 16 MiB 解码限制，需先按动作调整资源装载。

### 八臂和战斗参数

| 手臂编号（从上到下，奇数在左） | 1、2 | 3、4 | 5 | 6 | 7、8 |
|---|---:|---:|---:|---:|---:|
| 单臂初始 HP | 66,000 | 44,000 | 55,000 | 60,000 | 50,600 |
| 每 5 秒回血 | 40 | 40 | 40 | 40 | 60 |

- [单人战斗配置](content/project.json)按当前每段 2,000～4,000 的攻击力调校。祭台的 `hpDivisor = 500` 将原始 HP 和每 5 秒自然回血分别除以 500、向上取整，八臂共 436,200 HP，本体共 528,000 HP。调整角色攻击力时需单独评估这个除数。设成 1 可使用原始血量和自然回血。
- 祭台的 `hitThreshold` 独立控制受击动作。默认 `"minDamage"` 取构建时的 `playerDamage.min`，当前为 2,000，保持每次普通命中都能触发 600 ms 受击动作。也可填固定正整数，如 `3000` 或原始值 `50000`。任一单段达到阈值即可触发，多段不累加。低于阈值仍扣血、显示伤害并播放音效，致死优先播放死亡动作。修改配置后需重新构建。
- [选敌](systems/boss-map/skill/attack-targets.mjs)逐一测试当前帧的主框和附框。多个框命中同一只手臂只算一个目标。按相交框到施法点的水平距离、垂直距离、稳定部位顺序选取。按下技能时不会提前扣血，释放时按整次攻击结算，剩余段数不转移。
- [战斗事件](systems/boss-map/boss/encounter.mjs)在最后一次攻击结算后记录 `arms-cleared`。HP 归零当步即停止选敌、碰撞和回血。手臂死亡动画持续 2,390 ms，末帧淡出，20 ms 时钟在 2,400 ms 时隐藏部位。每次成功提交后才播放每个命中部位的受击或死亡音效。
- [场景配置](scripts/altar.mjs)使用 70 号落脚面、共同原点 (−10, −216) 与五档深度。[提取脚本](scripts/extract_altar.py)核对 CMS079 原始帧、判定框、音效和 BB4.0 记录。11 个模板的待机、受击和死亡共 296 个逻辑帧，按模板内像素去重后复用 273 张图片，压缩后 6,903,363 字节，合计解码 76,156,468 字节。手臂攻击新增 349 个身体帧和 42 个命中特效帧。祭台怪物图像合计 421 张，压缩后 10,010,398 字节，解码量 108,237,420 字节。当前进入祭台时一并预读。

### 临时 HUD 与替换方式

[当前 HUD](presentation/boss-hud.browser.js)保留金、橙、红三阶段和胜利提示，属于临时的产品界面。游戏逻辑持有 HP、阶段和胜利时刻。[状态投影](systems/boss-map/boss/status.mjs)提取显示数据，[表现适配器](presentation/boss-hud.mjs)负责随场景挂载、按变化更新、离图移除。HUD 仅接收快照，没有怪物或地图对象的引用，不监听操作，也不推进战斗。

替换界面时保留 `bb-altar-status` 的 `receiveRenderData({status})` 接口即可。快照始终包含 `phase` 和 `stage`，手臂阶段提供 `count/total`，本体阶段提供 `hp/maxHP`，胜利后提供 `elapsed` 秒。组件使用独立 Shadow DOM，按屏幕安全区域、宽高和短边调整排版。可在产品目录运行 `node --test test/hud.browser.test.mjs`，脱离游戏检查横竖屏、文字避让和输入穿透。

### 临时安装体积提示

[临时配置](content/project.json)的 `temporaryBudget.nonAudioWarningMiB` 暂设 **31 MiB**。超出时构建给出提示并继续，旧的 24 MiB、祭台图片 6.8 MiB 和总非音频 31 MiB 测试门槛已取消。新增 Boss 时按实测调整提示值。[框架安装限制](../../frameworks/loom-realm/apps/pwa/src/installation-limits.mjs)仍由构建强制检查。

`dist/build-report.json` 的 `installationSize` 记录音频、非音频字节数、临时提示值及是否超出。另按地图列出怪物图片字节数 `mobImageBytesByMap`，同图重复模板只计一次，跨图共用的模板会分别列出。安装体积与进场解码内存分开评估。

BB4.4 桌面 Chromium 完整回归的一次样本中，首次进入祭台耗时 11.52 秒，重进耗时 5.14 秒。挑战用时 3 分 04 秒。进场至胜利共驻留 474 项图像声明，解码量合计 92,990,824 字节。两次回城后均恢复为市场的 377 项。该数字不含 GPU 副本，未测掌机峰值。

BB4.5 第一批手臂攻击在桌面 Chromium 完整回归的一次样本中，进入祭台耗时 2.75 秒，重进耗时 1.72 秒。进入与胜利时各保留 661 条资源引用，场景预检按物理图像去重后为 622 张、125,071,776 字节。两次回城均恢复为 377 条引用。非音频安装内容为 33.02 MiB，超过临时提示值，构建继续完成。不同运行的缓存条件未控制，不能据此判断加载速度提升。预检字节数也不能代表设备峰值。接入本体攻击前应先验证按阶段或动作加载，避免把所有攻击资源加入进场预读。

[BB4.0 普通扎昆研究](research/bosses/zakum/BB4.0-RESEARCH.md)整理了 CMS079 的八臂、三阶段本体、技能和召唤物，结合 OpenMS 与 GMS062 核对祭台事件、部位排序和战斗时序。附[命中范围推演](research/bosses/zakum/GEOMETRY.md)和[资源预算](research/bosses/zakum/RESOURCE-BUDGET.md)。

## BB4.1 多模板战斗

同一场战斗可以使用多个怪物模板。甲板的两只蝙蝠魔共用模板，祭台的八臂分别使用自己的模板。BB4.0 研究记录的是改造前的代码结构。

- [构建](scripts/boss-plan.mjs)按模板编译动作、碰撞框、攻击和声音，再按出场位置分配实例和特效节点。共用模板的两个实例各自维护 HP、MP、动作和恢复计时。普通攻击仅接受矩形范围和投射物两种已支持的类型。
- [场景事件](systems/boss-map/boss/encounter.mjs)负责生成时机和可选背景。敌船和 5 秒等待只属于甲板。测试用的固定阵型在第一个模拟步生成，允许怪物没有普通攻击或音效。[战斗运行时](systems/boss-map/boss/boss-runtime.mjs)保留已死亡实例的位置，直至离图，避免其余实例的显示和声音错位。
- [伤害显示](systems/boss-map/boss/combat.mjs)遵守场景最多 8 个数字节点的限制，给玩家留 1 个，怪物共用最多 7 个。所有伤害在同一个 20 ms 模拟步扣除。九个单段数字分两批显示，先 7 后 2。三个目标各三段时先 6 后 3，每个目标的三段一同显示。两种情况下第二批均延后 500 ms。多个部位的数字按头顶位置排布，相邻列重叠时横向错开。

[回归测试](test/initialization.test.mjs)使用人工模板验证混合动作表、独立音效、死亡后不重生、延迟攻击、九目标结算及发布失败回滚。运行下方浏览器测试前设置环境变量 `$env:BB_FULL_FIGHT='1'`，可追加甲板双击杀、祭台八臂击破、三阶段本体、血条、死亡音效、胜利与重进检查。

## 初始角色

五张地图共用[初始角色配置](content/initial-avatar.json)。头部、身体、发型、脸型分别为 `12000`、`2000`、`38330`、`21001`。

| 武器 | 帽子 | 上衣 | 手套 | 下装 | 鞋子 | 眼饰 | 耳饰 |
|---|---|---|---|---|---|---|---|
| 1432010 | 1002502 | 1042001 | 1082002 | 1061129 | 1072234 | 1022044 | 1032001 |

[角色提取脚本](scripts/extract_avatar.py)核验 CMS079 的 `Base.wz` 和 `Character.wz`，按装备槽位和图层顺序生成角色资源。武器决定站立和行走动作，当前为 `stand2` 和 `walk2`。另保留跳跃、飞行、攀绳、爬梯、趴下、坐下的动作资源。实际可用动作受地图和操作方式限制。构建报告的 `initialAvatar` 记录部件与动作，装备攻速参与技能时序计算。

## 技能操作

四技能均为 30 级，无 HP、MP 门槛及消耗。每次按下触发一次，动作期间不能叠放另一技能。S（Z）仍为跳跃。在甲板上层平台按住 ↓ 再按跳跃，可落到下方甲板。出生点下方的封闭船底禁止落入。

Boss Battle 对所有手柄交换 LB 与 LT（按钮 4 和 6）、RB 与 RT（按钮 5 和 7）。下表按 GT78-VN 的实体按键标注。标准布局手柄用 LB 和 RB 施放两种枪技。键盘映射保持不变。

| 按钮 | 键盘 | 技能 | 效果 |
|---|---|---|---|
| LT | 左 Shift | 无双枪 | 向前挥枪，显示枪残影 |
| RT | 左 Ctrl | 枪连击 | 三段刺击 |
| N | V | 龙咆哮 | 周身范围攻击 |
| E | X | 突进 | 甲板和祭台可用。地面施放，命中后前移，空放只显示动作与特效 |

[运行规则与参考范围](research/skills/BB2.3-REFERENCE-RUNTIME.md)列出原始资源和参考实现的区别。甲板与祭台已接入怪物受击和逐段伤害数字。[技能验收记录](research/skills/BB2.6-ACCEPTANCE.md)列出五张地图上的按键检查和独立目标测试。

## 音频

[MSC 音频组件](../../src/presentation/components/ms-audio/README.md)共享混音器。切换场景会替换地图的背景音乐、技能和怪物播放器。掌机 Chrome 如限制自动播放，触摸画面一次即可重试。受阻期间未播放的攻击不会在解锁时集中响起。

| 场景 | 曲目 |
|---|---|
| 自由市场 | Bgm00/FloralLife |
| 蝙蝠魔船入侵 | Bgm04/ArabPirate |
| 扎昆 | Bgm06/WelcomeToTheHell |
| 闹钟 | Bgm07/WhereverYouAre |
| 鱼王 | Bgm12/AquaCave |

构建读取 CMS079 Map.wz 的 info/bgm。甲板原始航行曲为 UponTheSky，本产品入场即触发[敌船事件](research/bosses/BB3-INVASION.md)，使用事件音乐。音频时机按以下 OpenMS 固定版本核对，尚未证明与 079 客户端逐帧一致。

- [技能施放](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/skills/skill-system.js#L389-L396)成功后播放一次 Use。四个技能均无独立 Hit 资源。
- [怪物声音](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/audio/audiovisual-system.js#L497-L543)随攻击动作开始播放 Attack1 或 Attack2。角色受到对应攻击的正伤害时播放 CharDam1 或 CharDam2，碰撞和 MISS 不触发。
- 按[本地多段命中](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/online/local-hits.js#L302-L328)每个目标一次。按[结算](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/online/ui.js#L1136-L1147)区分 Damage 和 Die。距离衰减与音量曲线见 [audio.mjs](systems/boss-map/audio.mjs)。

## BB2 技能研究

[技能证据与未决行为](research/skills/BB2.0-SKILL-RESEARCH.md)记录 LT 无双枪、RT 枪连击、N 龙咆哮、E 突进的来源。S 保持原有跳跃。以下命令复用下文的固定解析器。独立资源包位于 `.work/skill-assets.json`，包含原始元数据、图像、音效及分轨特效，正式安装包保留角色和施放图像以及四个技能的 Use 音效。

```powershell
npm run audit:skills --workspace boss-battle
npm run test:skills --workspace boss-battle
npm run test:skills:browser --workspace boss-battle
```

在运行浏览器测试前先完成下文的产品构建。测试逐帧检查六个角色动作及十五条特效轨道的两个朝向，输出 `.work/skill-preview/overview.png`。总览组合选定的身体帧与特效帧，用于检查图层和位置。未根据这些样张推断技能施放时刻、命中或位移。

## 运行与验证

先初始化并构建仓库固定的 LoomRealm 子模块，按照[源码构建说明](../../docs/architecture/m5-content-plan.md)在 World Travel 完成一次完整构建。保留默认的 `.work/source-build/out/source-build.json`、同级工作目录下的 `parser/`、报告指向的安装包与自由市场输入。使用相同的 Python、Pillow 和 PNG 压缩环境。仅生成 payload 的报告缺少自由市场输入。

在仓库根目录执行以下命令。

```powershell
npm run build --workspace boss-battle
npm test --workspace boss-battle
npm run test:boss --workspace boss-battle
npm run test:browser --workspace boss-battle
npm run dev --workspace boss-battle
```

打开 [Boss Battle](http://127.0.0.1:4175/pwa/boss-battle/)。构建报告位于 `dist/build-report.json`，若工作盘空间紧张，可通过 `BB_BUILD_TEMP` 指定构建临时目录。浏览器截图与往返记录默认位于 `.work/browser/`，也可通过 `BB_BROWSER_OUTPUT` 指定其他输出目录。这些输出不入库。

- 单元测试核对初始角色、地形、NPC 时序、四组路线、重复访问的场景身份、落脚平台、按键条件和资源失败后的重试。
- Chromium 从冷安装进入，检查键盘控制、竖屏和刷新，再从出生点实际走到四扇门，逐次进入和返回。每次返回检查坐标、NPC 数量和资源驻留数。祭台额外检查九体实际绘制、图层顺序和再次进场，首次进入与重进的耗时写入输出目录下 `acceptance.json` 的 `entryMs`。
- 同源安装和升级回归使用 `node --test tests/delivery/pages-coexistence.test.mjs`，需要两个产品的 staging。

## 构建与运行边界

[提取脚本](scripts/extract-maps.py)从仓库固定的 CMS079 资源中独立转换四图。检查 WZ 文件摘要，复用经校验的解析器、地图导入及 NPC 构建工具。原始门记录保存在构建报告中。仅在临时地图投影里为三个没有光效的出口选择普通传送门画面。构建后清理临时 FSDB。五张地图用独立记录发布，按命名空间和键去重图片并核对 SHA-256 与尺寸。

[场景编译](scripts/maps.mjs)使用 MSC 的 Field、Avatar、NPC、Reactor 和 Viewport。NPC 显示许可包含两个新模板。普通构建逐字节核对许可，审核资源变更后可用 `node projects/boss-battle/scripts/map-input.mjs --write-catalog` 重新生成，再运行组件构建和验证。

[跨图控制](systems/boss-map/travel.mjs)由本产品持有。仅允许从已站立的状态按下新的 ↑ 事件。使用共享的[传送范围与落地计算](../../src/simulation/map/portal.mjs)，按目标门坐标减去 10 像素后自然落地。预读资源并核对反向连接后才替换场景。准备失败时保留当前场景，松开再按 ↑ 可重试。每次进入生成新的场景和 NPC 显示身份，等待显示就绪后再恢复模拟。运行时依赖图禁止导入 World Travel 产品代码。

地图连接和回程光效属于本产品设计。原始坐标与地图环境取自 CMS079，按键依据见[移动研究](../world-travel/research/result/map/MAP-MOTION-REVERSE.md)，跨版本资料按[实现对齐参考](../world-travel/design/references/IMPLEMENTATION-ALIGNMENT-REFERENCE.md)使用。
