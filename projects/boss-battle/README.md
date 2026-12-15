# Boss Battle · BB4.2

从自由市场 `910000000` 出生，向右走到一层编号门前，站稳后按 ↑ 进入。到达后松开 ↑，在光门前重新按 ↑ 回到原编号门。方向键控制移动与攀爬，Z 跳跃。刷新后回到自由市场初始位置。

| 一层编号门 | 目的地 | CMS079 地图 ID | 双向连接 | 场景内容 |
|---|---|---|---|---|
| 1 | 蝙蝠魔 · 开往天空之城 | 200090010 | in01 ↔ in00 | 飞船甲板、入侵敌船、两只蝙蝠魔 |
| 2 | 扎昆的祭台 | 280030000 | in02 ↔ st00 | NPC 2030010、祭台 2111001、扎昆本体和八臂待机 |
| 3 | 闹钟 · 时间塔的本源 | 220080001 | in03 ↔ st00 | NPC 2041025、机关 2201004 的七帧初始动画 |
| 4 | 鱼王 · 皮亚奴斯洞穴 | 230040420 | in04 ↔ out00 | 陆地移动、中央绳梯 |

地图已开放[四组往返](content/routes.json)。其余市场入口、原图支线、船舱、航程、机关交互、其余三图的 Boss 战斗和存档均未开放。保留市场 11 个 NPC 及电视动画。鱼王洞穴的两条怪物放置记录仅用于源数据审计。

## 1 号门的蝙蝠魔入侵

进入甲板即触发入侵。背景音乐从自由市场的 FloralLife 切换为 ArabPirate，右上方敌船用 2 秒接近并渐显，随后漂浮。入场第 5 秒同时生成两只蝙蝠魔。每只初始 HP 100000、MP 500，可追击、碰撞、发射魔法弹和施放范围魔法。

在甲板上按 V 可同时攻击靠近的两只怪物。面向目标按左 Ctrl 发动枪连击，每个命中目标显示三段独立伤害。[角色伤害配置](content/project.json)给出每段整数范围 2000～4000。角色受击时显示紫色数字或 MISS，命中时有击退、受击表情和灰白闪烁，站定后会进入警戒动作。玩家 HP 与 MP 不扣减。两只怪物死亡后留在当前甲板不会重新生成。随时回到 in00 门松开再按 ↑ 返回自由市场，再进入 1 号门将重新开始本次入侵。

[入侵依据与验证步骤](research/bosses/BB3-INVASION.md)列出了版本差异、项目规则和未开放内容。

## 2 号门的扎昆待机展示 · BB4.2

从自由市场进入 2 号门即可看见第一本体与八臂，保留原祭台、NPC 和入场音乐。角色可以移动、攀爬、施放技能和原路返回。此阶段只展示待机动作，部位不参与选敌和碰撞，不扣血、不反击，也不消耗祭品。

[场景配置](scripts/altar.mjs)将九体放在 70 号落脚面上方，使用共同原点 (−10, −216)。四对手臂从上向下依次绘制，最后绘制本体。位置与五档顺序是基于跨版本研究的项目选择。[提取脚本](scripts/extract_altar.py)从项目的 CMS079 资源只读取九组 stand，逐帧核对尺寸、像素摘要、原点和时长。72 个逻辑帧共用 51 张图片，实际解码为 11,190,588 字节。安装测试单独限制待机图片小于 1.1 MiB，除这些图片外保留原有 24 MiB 非音频预算，全部非音频内容小于 25 MiB。

桌面 Chromium 153 完整回归的一次样本中，从按 ↑ 到场景就绪且角色站定，首次进入用时 5.23 秒，重进用时 2.28 秒。两次在场均有 210 项图像声明，合计解码 27,815,768 字节。每次回城后驻留数恢复到自由市场的 377 项。该计量不包含 GPU 副本，也未测掌机内存峰值。1000 像素宽的入口视角会裁掉部分右臂，走向中央即可看到全身。

[BB4.0 普通扎昆研究](research/bosses/zakum/BB4.0-RESEARCH.md)整理了 CMS079 的八臂、三阶段本体、技能和召唤物，结合 OpenMS 与 GMS062 核对祭台事件、部位排序和战斗时序。附[命中范围推演](research/bosses/zakum/GEOMETRY.md)和[资源预算](research/bosses/zakum/RESOURCE-BUDGET.md)。

## BB4.1 多模板战斗

同一场战斗可以使用多个怪物模板。1 号门的甲板入侵使用战斗模式，2 号门使用展示模式。BB4.0 研究记录的是改造前的代码结构。

- [构建](scripts/boss-plan.mjs)按模板编译动作、碰撞框、攻击和声音，再按出场位置分配实例和特效节点。共用模板的两个实例各自维护 HP、MP、动作和恢复计时。普通攻击仅接受矩形范围和投射物两种已支持的类型。
- [场景事件](systems/boss-map/boss/encounter.mjs)负责生成时机和可选背景。敌船和 5 秒等待只属于甲板。测试用的固定阵型在第一个模拟步生成，允许怪物没有普通攻击或音效。[战斗运行时](systems/boss-map/boss/boss-runtime.mjs)保留已死亡实例的位置，直至离图，避免其余实例的显示和声音错位。
- [伤害显示](systems/boss-map/boss/combat.mjs)遵守场景最多 8 个数字节点的限制，给玩家留 1 个，怪物共用最多 7 个。所有伤害在同一个 20 ms 模拟步扣除。九个单段数字分两批显示，先 7 后 2。三个目标各三段时先 6 后 3，每个目标的三段一同显示。两种情况下第二批均延后 500 ms。当前仅为双目标做数字避让，密集多目标的可读性仍需实景验证。

[回归测试](test/initialization.test.mjs)使用人工模板验证混合动作表、独立音效、死亡后不重生、延迟攻击、九目标结算及发布失败回滚。运行下方浏览器测试前设置环境变量 `$env:BB_FULL_FIGHT='1'`，可追加甲板双击杀和死亡音效检查。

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
| E | X | 突进 | 甲板可用。地面施放，命中后前移，空放只显示动作与特效 |

[运行规则与参考范围](research/skills/BB2.3-REFERENCE-RUNTIME.md)列出原始资源和参考实现的区别。甲板已接入怪物受击和逐段伤害数字。[技能验收记录](research/skills/BB2.6-ACCEPTANCE.md)列出五张地图上的按键检查和独立目标测试。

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

打开 [Boss Battle](http://127.0.0.1:4175/pwa/boss-battle/)。构建报告位于 `dist/build-report.json`，浏览器截图与往返记录位于 `.work/browser/`。这些输出不入库。

- 单元测试核对初始角色、地形、NPC 时序、四组路线、重复访问的场景身份、落脚平台、按键条件和资源失败后的重试。
- Chromium 从冷安装进入，检查键盘控制、竖屏和刷新，再从出生点实际走到四扇门，逐次进入和返回。每次返回检查坐标、NPC 数量和资源驻留数。祭台额外检查九体实际绘制、图层顺序和再次进场，首次进入与重进的耗时写入 `.work/browser/acceptance.json` 的 `entryMs`。
- 同源安装和升级回归使用 `node --test tests/delivery/pages-coexistence.test.mjs`，需要两个产品的 staging。

## 构建与运行边界

[提取脚本](scripts/extract-maps.py)从仓库固定的 CMS079 资源中独立转换四图。检查 WZ 文件摘要，复用经校验的解析器、地图导入及 NPC 构建工具。原始门记录保存在构建报告中。仅在临时地图投影里为三个没有光效的出口选择普通传送门画面。构建后清理临时 FSDB。五张地图用独立记录发布，按命名空间和键去重图片并核对 SHA-256 与尺寸。

[场景编译](scripts/maps.mjs)使用 MSC 的 Field、Avatar、NPC、Reactor 和 Viewport。NPC 显示许可包含两个新模板。普通构建逐字节核对许可，审核资源变更后可用 `node projects/boss-battle/scripts/map-input.mjs --write-catalog` 重新生成，再运行组件构建和验证。

[跨图控制](systems/boss-map/travel.mjs)由本产品持有。仅允许从已站立的状态按下新的 ↑ 事件。使用共享的[传送范围与落地计算](../../src/simulation/map/portal.mjs)，按目标门坐标减去 10 像素后自然落地。预读资源并核对反向连接后才替换场景。准备失败时保留当前场景，松开再按 ↑ 可重试。每次进入生成新的场景和 NPC 显示身份，等待显示就绪后再恢复模拟。运行时依赖图禁止导入 World Travel 产品代码。

地图连接和回程光效属于本产品设计。原始坐标与地图环境取自 CMS079，按键依据见[移动研究](../world-travel/research/result/map/MAP-MOTION-REVERSE.md)，跨版本资料按[实现对齐参考](../world-travel/design/references/IMPLEMENTATION-ALIGNMENT-REFERENCE.md)使用。
