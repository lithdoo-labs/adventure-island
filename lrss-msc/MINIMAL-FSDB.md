# lrss-msc 最小 FSDB 与内容资源契约

> 2026-12-12 修复更新：原默认 PWA 已恢复，组件位于根级 MSC，原运动内核接入 LRSS。自编玩法试验已封存，不参与产品或验收。最新状态见 [修复记录](REPAIR-20261212.md)；下方旧试验描述和命令不代表当前实现。

> 2026-12-12 核查纠正：撤回此前“三批完成 / 约 80%”结论。MSC 组件抽取与原游戏行为迁移未完成，并发现已复现缺陷；当前状态以 [完整核查](AUDIT-20261212.md) 为准。下文仅保留历史阶段记录，不作为迁移验收。

状态：DRAFT v0.2（新增 §14 Map 内容模型）。日期：2026-12-11（Asia/Hong_Kong）。

仓库根目录作为 lrss-msc 项目目录，游戏已迁入 [`projects/world-travel/`](../projects/world-travel/README.md)。本文源码简称相对于游戏根目录解释；候选 JSON 中的源路径已更新，Git blob 身份和既有摘要保留供独立校验。目录迁移不代表内容校验通过，详见 [工程迁移记录](MIGRATION.md)。

本提案承接 DESIGN.md 第 30、31 节，先约定首批内容的身份、字段语义、依赖及准入，再设计运行接口。文中的新 profile、采用清单和覆盖层仍是候选格式，尚无完整机器 schema 或可发布 ground 内容包。后续已实现 Map/Mob 与 Morph1001 两个静态切片导出器，并校验实际 PNG；游戏浏览器验收与这些候选的运行验收分开记录，详见 [内容基线](CONTENT-BASELINE.md)。没有重新读取原始 WZ 或执行 062 parity，已有用户决策保持不变。2026-12-12 后续已补齐普通 Avatar/两个玩家技能输入，并验证独立无绘制运行链，见 [运行样例](RUNTIME-PILOT.md)；文中早期 pending 项按该记录限定更新，未冻结发布 ABI。

2026-12-12 绳梯后续：已锁定的 Rope 源表派生为地面/绳梯 profile 输入，普通 Avatar 增加源 rope/ladder 帧，真实双图往返通过浏览器验证；详见 [绳梯验收](ROPE-PILOT.md)。这些采用仍未冻结为公共 ABI。

## 1. 结论：接口前需要补齐内容契约

2026-12-12 客户端后续：游戏已消费以上最小切片，并补齐双图地图表现资源；306 个资源身份经浏览器真实解码与失败恢复验证。资源 sidecar 留在游戏适配层，未并入 LRSS 逻辑定义或冻结公共格式。见 [客户端验收](CLIENT-PILOT.md)。

**需要先确定最小内容输入，但最小 FSDB 不等于把当前产品的全部 Plan 固化成公共格式。** 本项目应同时约定：

1. 源 FSDB 使用哪些表、记录和字段，保留哪些存在性、顺序和来源事实。
2. 首批支持哪些内容组合、动作和能力，采用哪些明确解释规则。
3. 由这些选择产生哪些运行定义、资源引用和准备要求。
4. 缺记录、缺几何、未选分支及准备失败分别如何判定。

现有工程已有两个源层次：[FSDB]cms 是转换/研究内容，[FSDB]adventure 是规范化的产品内容；Avatar、地图与技能又经各自 Adapter 生成计划。lrss-msc 可复用 adventure 表的载荷与解析经验，核心消费适配后的稳定定义。物理库名、固定 bootstrap 键、LoomRealm Content 对象和当前产品 Renderer 树不成为核心必需输入。[D1][d1] [R1][r1] [R2][r2]

```mermaid
flowchart TD
  S["源 FSDB 与来源记录"] --> A["内容适配与校验"]
  P["支持范围与试验覆盖层"] --> A
  U["有版本的采用规则"] --> A
  A --> D["稳定运行定义"]
  A --> R["实际资源依赖与版本"]
  D --> I["Map / Actor / 执行实例"]
  R --> B["准备完成的资源绑定"]
  B --> I
```

“源数据”“派生定义”“可变实例”是三种不同产物。资源字节和准备状态另有生命周期；数据存在不等于已准备，准备完成也不等于获准安装到当前 Actor。

## 2. 首批内容范围按场景声明

### 2.1 地面战斗样例

建议将 DESIGN 第 30 节主链落实为一个可复现的 ground profile：

| 内容根 | 首批选择 | 选择边界 |
| --- | --- | --- |
| 地图 | 222000000、222000001 | 前者用于主要地面/战斗，后者用于目标地图与迁移验证；不因外链 Portal 自动打包整条世界图 |
| 普通 Avatar | 当前正式 body/head/face/hair 及一套装备外观 | 使用已经有消费者的组合；不是要求所有调用方穿齐固定装备 |
| 身体 | Morph1001 的 stand、walk、jump、prone、snatch | 58 个逻辑帧，52 个不同资源 key；运行定义只开放这五项动作 |
| 玩家技能 | 5121003；5121005 普通攻击兼容采用 | 身体选择、动作/几何、单节点时序及所选表现；业务数值与期限外置 |
| Mob | 2230108 模板、stand/hit1/die1/attack1 和普通攻击 | 使用内置受击获敌路径；不登记为 MobSkill |
| Slot | 222000000 上显式声明的试验覆盖层 | 两图没有原生 mob.Placement；合法坐标/支撑须经过实际地形校验 |
| 可视场景 | 所用地图布局、Avatar/Morph/Mob、技能使用/命中及普通攻击表现 | 具体依赖由定义扫描得出；数字、小地图、音频分别声明，不隐式进入核心 |

普通 Avatar 的可复现默认组合为：body 00002000、head 00012000、face 00020100、hair 00030000；cap 01000000、coat 01040002、pants 01062001、shoes 01070000、glove 01082002、shield 01092003、weapon 01302000。对应逻辑 key 使用 avatar.part.* 与 avatar.equip.* 前缀。默认组合是内容样例，装备业务状态和换装资格仍归宿主。[R1][r1]

源记录保留完整原字段；首版可保持选中 record/group 的原字节。Adapter 依照 profile 生成所选运行定义和资源集合，运行包不必携带完整源 group 或业务字段。若裁剪源 group，应赋予新的内容版本和范围说明，不能继续使用原字节摘要或称其为完整原表。[R1][r1] [R3][r3]

### 2.2 双图自然往返是额外的能力组合

两图的 in00 → st00、out00 → in00 是真实内容连接。但 222000001 的 st00 在 (22,-286)，out00 在 (-31,-463)，两条水平 Foothold 在 y=514/528；Rope 位于 x=-51、y=-499..474，l=0。由这些静态数据推断，人物落到底部后自然返回高处出口需要爬绳，尚待运行验证。[P1][p1] [P2][p2] [P3][p3]

因此，建议独立声明 portal-roundtrip profile：增加 rope 攀爬能力；若保持 Morph1001，再加 rope 动作的六帧及资源，合计 64 个逻辑帧、58 个不同资源 key。当前两图均是 l=0 的 rope；其他 l=1 内容才另需 ladder。可以由宿主明确恢复到另一套支持攀爬的身体，但也必须验证相应动作和控制过程。

地面战斗、迁移状态交接、自然操作往返分别验收。Rope 数据存在、直接修改私有人物位置，或某次切图成功，都不能替代自然往返验证。这是对 v0.10 首批能力范围的补充。

## 3. 最小 FSDB 的组织与身份

### 3.1 沿用现有三类载荷

| 类别 | 当前物理形式 | 逻辑身份与用途 |
| --- | --- | --- |
| Struct | [struct]域.类型/逻辑键.json | 单个 JSON 对象；描述 Map、Part、Morph、Mob、玩家 Skill 等稳定内容 |
| Group | [group]域.类型/逻辑键.jsonl | 一行一个对象；动作帧、布局、等级、攻击、视觉序列等有序关系 |
| Resource | [resource]命名空间/分段逻辑键.png | 当前图片字节；扩展名属于物理适配，不属于逻辑 resource key |

源载荷继续使用现有表名。逻辑记录身份由 kind、namespace、key 确定，绑定内容版本后才确定本次读取。key 保留大小写、数字字符串和有意义的前导零；不同领域的相同数字不能共用身份。物理目录和下载位置由适配器解析，不写入 Actor 或技能定义。[D1][d1] [R1][r1]

当前源帧通常只有 resource 逻辑 key；namespace 由表的语义确定，完整 namespace/key/contentVersion 在适配及资源索引中生成，不要求把这些派生字段回写每条源记录。[D2][d2]

### 3.2 保留各表自己的行身份和顺序

- Avatar PartFrame 的 action/frame、默认帧与 redirect 依其专用规则解释；不能与 Morph/Mob 的字符串源帧名强制合并成同一种输入格式。
- Morph 与 Mob 身体帧保留源节点名，在所属 group 内以 action/frame 区分；玩家技能视觉以 path/frame 区分；怪物攻击视觉则必须以 action/clip/frame 区分，effect/0、hit/0、ball/0 可同时存在。逻辑序号和播放数组下标分开。
- Map placement 的 sourceOrder 由读取时的 JSONL 行序产生；Mob Placement 的 sourceIndex 则是原始混合 life 列表位置，源字段本来就存在。
- Back 的顺序有专门的源数字节点排序依据，不能按 JSON 属性顺序或资源名重排；Tile/Obj 的顺序规则不同。
- 拆批、异步读取、压缩和重打包保持这些顺序及引用，不能只保证 JSON 对象仍可解析。[D1][d1] [M1][m1]

### 3.3 新增的三份伴随数据

建议新增的是内容构建资料，不修改源表含义：

| 资料 | 回答的问题 | 最小信息 |
| --- | --- | --- |
| 支持 profile | 这次打包和验收启用什么 | 地图、人物外观根、身体动作、两个独立技能域的选择、Mob、可用连接、表现选项 |
| adoption 清单 | 源字段怎样变成可执行定义 | 坐标/单位解释、动作映射、用途几何采用、节点时刻、目标规则、缺失处理与具体版本 |
| lock / manifest | 本次构建究竟用了哪些内容 | 源输入身份/摘要、profile/采用/适配器版本、派生定义摘要、实际资源依赖及发布字节版本 |

fixture overlay 是额外的显式内容输入，标明独立身份和来源类型。它可添加测试 Slot 或限定连接，不写入原生行号、不改变原生 WZ 来源。运行时 Slot 占用、生命身份与 AI 目标不出现在覆盖层。

下面是 profile 的**建议形状示例**，表示支持选择，不是已生成的有效内容包或既有 schema：

```json
{
  "formatVersion": 1,
  "profileId": "initial-world-ground-v0",
  "maps": ["222000000", "222000001"],
  "avatarPreset": "adventure-default",
  "playerSkills": ["5121003", "5121005"],
  "mobSkills": [],
  "mobTemplates": ["2230108"],
  "morphActions": {
    "1001": ["stand", "walk", "jump", "prone", "snatch"]
  },
  "adoptions": ["adventure-initial-compatible-v0"],
  "fixtureOverlays": ["map.222000000.test-slot.2230108"],
  "portalRoutes": [
    {"from": "222000000/in00", "to": "222000001/st00"},
    {"from": "222000001/out00", "to": "222000000/in00"}
  ],
  "outsideBundlePortals": "unavailable",
  "presentation": {
    "scene": true,
    "transform": true,
    "skillUseAndHit": true,
    "damageNumbers": false,
    "minimap": false,
    "audio": false
  }
}
```

示例的 Portal 标签用于选择这两条已知唯一的连接；构建时仍须解析到原始记录身份，重名时拒绝歧义，不能把 pn 推广成全局主键。profile 中声明两条连接也不证明当前人物具有自然到达它们的能力。示例所引用的 adoption/fixture 需物化并校验后才可发布。

## 4. 地图数据与对应资源

### 4.1 逻辑运行必需的信息

| 现有表 | 需要保存/解释的字段 | 派生结果与边界 |
| --- | --- | --- |
| struct.map.Map | mapId、存在的 info、vr、miniMap、layers 等 | 地图环境和边界输入；有效活动边界、相机裁切另行派生，不能覆盖原 VR |
| group.map.Foothold | layer/platform/id、x1/y1/x2/y2、prev/next，以及存在的 drag/force 等 | 地形身份、端点、连接；长度、方向、空间索引可派生；垂直段不能作为“非地面”随意删除 |
| group.map.Rope | id/x/y1/y2/l/uf/page | 绳/梯内容、端点及层关系；抓取、攀爬、顶端转换由运动能力采用 |
| group.map.Portal | pn/pt/x/y/tm/tn，以及存在的 hRange/vRange/image | 出口和入口内容；稳定身份、可用性、目标索引与到达规则分别解释 |
| struct.physics.Default | 原始物理默认数值 | 兼容物理规则输入；Avatar 最终移速/跳跃仍由宿主提供，不能在此叠加装备或 Buff |
| group.mob.Placement 或 fixture overlay | 原生位置/方向/范围/支撑引用，或显式作者输入 | 形成 MobSlot 与模板关联；实例和占用在运行时创建 |

现有两图的存在性已经可具体约定：[M1][m1] [M2][m2] [P1][p1] [P2][p2] [P3][p3]

| 输入 | 222000000 | 222000001 |
| --- | --- | --- |
| Map / Foothold | 存在；376 条 Foothold | 存在；18 条 Foothold |
| Rope | 1 行，l=0 | 1 行，l=0 |
| Portal | 存在，包含重复 sp 名称 | 存在 |
| Tile | 795 行 | 无源文件 |
| Obj | 300 行 | 35 行 |
| Back | 16 行 | 文件存在，唯一行的 bS 为空字符串 |
| Seat / 原生 mob.Placement | 都无源文件 | 都无源文件 |

“无源文件”是固定内容树的事实，构建器应通过存在性声明识别；声明 present 后读取失败必须报错。222000001 的空 Back 则是另一类情况：当前代码只对这条已核对的空分支显式不绘制，不能推广为任意缺图自动忽略。[M3][m3]

两图还包含指向 222020000、222010000、230030200 的 Portal。首批包保留这些源行和目标引用，明确标成包内不可用；不删除源行、不篡改 tm/tn、不自动退回 sp。[P1][p1] [P2][p2]

### 4.2 可视场景的资源依赖

| 布局 | 匹配帧数据 | 图片依赖 |
| --- | --- | --- |
| map.Back 的 bS/no/ani | group.map.BackFrame，按 kind/no/frame | resource.Map 下帧声明的 key |
| map.Tile 的 layer/u/no，加 Map.layers.tileSet | group.map.TileFrame，按 u/no | 同上 |
| map.Obj 的 oS/l0/l1/l2 | group.map.ObjFrame，按路径及 frame | 同上 |
| 有画面的 Portal | group.map.HelperFrame 的 branch/use/name/frame/阶段 | 同上；无画面的 Portal 仍保留逻辑记录 |

帧所需 origin、width/height、z、delay 和 Back.canvasScale 等按来源及采用保留。struct.map.Back/Obj/Tileset/Helper 等其他源记录若适配器实际使用则加入输入清单，不能因为名字相关就要求全部加载；当前地图 reader 主要从布局关联 Frame group。[M1][m1] [M4][m4]

以下为真实记录示例，分别是 Portal 内容和瓦片帧：

```jsonl
{"pn":"in00","pt":1,"x":-508,"y":244,"tm":222000001,"tn":"st00"}
{"u":"enH1","no":0,"origin":[0,0],"z":-3,"width":90,"height":42,"resource":"tile/folkvillige/enH1/0"}
```

后者关联 resource.Map 的 tile/folkvillige/enH1/0，物理适配才追加 .png。该图片不产生地形或 Portal 触发范围。[P1][p1] [M5][m5]

小地图、BGM、编辑器 Portal 图像不因源 Map 引用了它们而自动成为逻辑必需依赖。完整可视 profile 必须明确哪些画面已声明关闭，哪些画面承诺准备；不能把资源漏包解释成关闭表现。

## 5. Avatar、装备外观与身体数据

### 5.1 普通 Avatar 的六类输入

| 现有表 | 最小语义 |
| --- | --- |
| struct.avatar.Part | kind/itemId、occupies/covers、存在的 weapon stance；外观选择元数据 |
| group.avatar.PartFrame | action/frame、delay/delaySign、redirect、showFace/move/flip/rotate；layers 的 name/z/resource/origin/anchors/variants |
| group.avatar.Resource | name → image/page/x/y/w/h；逻辑小图到图集页与裁剪框 |
| struct.avatar.DrawOrder | frontToBack 图层顺序及参与遮挡的优先级关系 |
| struct.avatar.LayerSlot | 图层到槽位标记的对应关系 |
| resource.Avatar | 所引用 PNG 图集页、实际字节版本和页尺寸 |

具体字段依现有表规则保留可选性，不把不同部件的缺字段统一补成零。当前组合要求恰好一个 body/head 且肤色一致，face/hair 至多一个；武器姿态影响所选 stand/walk。部件通过 neck、navel、brow 等锚点连接，再按 z 和遮挡规则绘制，不能以 PNG 宽高排列部件。[A1][a1] [A2][a2]

例如帽子层的逻辑精灵名 avatar.equip.cap.01000000.default.default，经 avatar.Resource 指向图集页 equip/cap/01000000/0 的 (1,1,45,47)；它另有 origin [15,25]、brow [2,-8] 和 z=cap。这些分别是图集裁剪、绘制原点、部件连接与层次数据。[A3][a3] [A4][a4]

重定向需要递归解析并拒绝循环/悬空；部件动作回退沿用明确的组合采用，不能对所有缺帧自动复制站姿。支持换装时，目标部件必须具有这套动作/资源依赖；准备失败保持当前有效身体与外观。

**普通 Avatar 的用途几何单列。** 当前 contact-plan 明确采用 standing (-22,-65,22,0) 和 prone (-46,-31,0,0)，标记为 OpenMS 参考的产品采用。源纸娃娃图片、anchor、origin 和图集框不是这些碰撞框的来源。该几何采用应进入 BodyDefinition 的解释结果及 adoption 记录。[G1][g1]

### 5.2 Morph1001

struct.skill.Morph 保留 morphId/source/info/actions；group.skill.MorphFrame 保留 action/frame/width/height/properties/resource/source，链接帧还保留 uol/resolvedSource。properties 中的 origin、lt/rb、head、delay分别承担不同用途。[B1][b1] [B2][b2]

| 动作 | 逻辑帧数 | 所选播放采用 |
| --- | --- | --- |
| stand | 30 | loop |
| walk | 6 | loop |
| jump | 5 | hold |
| prone | 6 | loop |
| snatch | 11 | hold |

五项合计 58 帧、52 个实际 resource key。下面是直接来自源表的跨动作链接：

```json
{
  "action": "prone",
  "frame": "0",
  "width": 85,
  "height": 94,
  "properties": {
    "origin": [53, 79],
    "lt": [-38, -54],
    "rb": [15, 0],
    "head": [-22, -41],
    "delay": 300
  },
  "resource": "morph/1001/proneStab/0",
  "source": "Morph.wz/1001.img/prone/0",
  "uol": "../proneStab/0",
  "resolvedSource": "Morph.wz/1001.img/proneStab/0"
}
```

因此，profile 未开放 proneStab 动作，仍必须包含该资源。动作支持集合与资源目录集合不同。jump 的末帧 delay=600000 也不能解释为人物跳跃持续时间；运动状态决定何时切换动作。[B2][b2] [B3][b3]

2026-12-12：上述五项已落实为 [Morph1001 静态内容切片](../examples/minimal-morph-content-v0/README.md)。两份源表和 52 张 PNG 的 Git blob/SHA-256 均已固定，导出器实际解码图片、保留源行顺序与 UOL、检查源几何和帧时长。此结果不代表 Body 已安装到 Avatar，也不验证运动/技能运行。

首批五项的源框和 delay 齐全。demolition 缺框仍是 source-absent，不用画布、透明像素或相邻帧补造，不自动解释为免疫。

## 6. 玩家技能、Mob 与独立怪物技能域

### 6.1 玩家技能的最小来源

| 表 | 必须解释的关系 | 业务或可选部分 |
| --- | --- | --- |
| struct.skill.Skill | 身份、动作与视觉目录、内容关联 | name/description/icons 可供 UI；学习要求由宿主解释 |
| group.skill.Level | 业务已选变体所需的形态关联、范围、目标上限等运行内容 | MP、伤害、加成、业务期限和冷却来源保持外置 |
| group.skill.VisualNode | path/hasFrames/properties/source；节点级 pos/repeat 等原值 | 不凭名字或字段存在自动决定锚点、循环寿命或能力 |
| group.skill.VisualFrame | path/frame、尺寸、origin/delay、resource/source | 只有被 profile 采用的分支成为执行/表现依赖 |
| resource.Skill / effect.Frame / resource.Effect | 实际身体、使用及命中资源；公共变身效果独立引用 | 图标、数字、音频按表现能力单列 |

5121003 的等级行关联 Morph1001，但它自身 actions/visualNodes 为空，不能补一个虚构 effect。地面变身表现可明确选择 basic.Transform 的七帧及其 Effect 资源；TransformOnLadder 属于额外能力，不能仅因旧 loader 固定读取而被塞进地面最小包。[S1][s1] [S2][s2] [B3][b3]

5121005 的采用须单独记录：Morph1001/snatch、所选等级变体、范围 [-300,-100]..[-50,15]、最多六目标、270ms 单节点、所选动作节奏及禁用特殊移动。源没有 attackCount，单节点来自兼容采用。effect 有 10 帧，hit/0 和 mob 各 3 帧；effect/0 是 delay=270 的 1×1 图片，不能为节省图片而删去其逻辑时间。mob 分支是目标表现，不是生成 Mob。[S3][s3] [S4][s4] [S5][s5]

运行 PlayerSkillDefinition 只带已解释能力、时序、几何、身体与资源依赖，不需要完整 Level、damage、MP 或业务期限；源表仍可原样提供给业务。玩家与怪物 Registry 不共享这套定义、等级规则或基础 Skill schema。

### 6.2 2230108 普通攻击

| 表 | 首批关系 |
| --- | --- |
| struct.mob.Mob | mobId/artworkId/linkChain/actions；解释后的运动/行为采用；模板与画布身份分开 |
| group.mob.ActionFrame | action/frame、origin/delay、源框/额外 rect、bodyRectStatus、尺寸与 resource |
| group.mob.Attack | templateId/artworkId/action、type/range/attackAfter、clips 与来源 |
| group.mob.AttackVisualFrame | action/clip/frame、sourceDelay/delayStatus、尺寸、origin/resource 等 |
| resource.Mob | 实际身体、攻击及反馈图片 |

该模板的所选身体含 stand 6 帧、attack1 9 帧、hit1 1 帧、die1 5 帧，共 21 帧；攻击视觉另有 hit 一帧。矩形源范围为 [-99,-89]..[113,42]，attackAfter=400；身体 1170ms 在当前 20ms 采用下退出时刻为 1180ms。图片时长、身体占用及作用节点分别解释。[K1][k1] [K2][k2] [K3][k3] [K4][k4]

源 firstAttack=1 不覆盖当前关闭主动首击的产品采用；受击获敌由外部合法结果与内置 Behavior 落实。HP、攻防、经验及死亡资格不进入核心定义的业务计算。站立型 Mob 仍属于 Actor，不因没有自由行走而变成 MapObject。[K5][k5]

### 6.3 真正 MobSkill

首批 mobSkills 为空，不建立假定义来满足注册数量。今后的怪物技能源表、定义、等级/变体及模板 Binding 必须单独闭合；当前普通攻击表和玩家 skill.* 表均不能充当其基础定义。数据读取的 kind/namespace/key 可以共用低层机制，这不等于共享技能领域模型。已知引用未取得定义和执行依据时，明确拒绝该能力。

## 7. 必须保留的字段语义

| 事项 | v0 约定 |
| --- | --- |
| 世界坐标 | 统一解释为地图空间，声明方向和位置锚点；渲染相机变换不回写源位置 |
| 身体局部框 | lt/rb 相对身体基准，明确源朝向及镜像规则；运动脚点、受击框、接触多框和攻击范围分别表达 |
| Canvas / atlas | origin、部件 anchors、图集裁剪、画布尺寸各有用途，不用于自动推断碰撞 |
| 原物理数值 | physics.Default 保留原单位和数值；适配明确使用/换算规则，不能把速度比例、力、px/s 和每步位移混同 |
| 动作时间 | source delay、播放模式、动作速度采用、执行节点及模拟量化分开；270ms 节点不等于其在 20ms 步中的实际提交时刻 |
| 业务期限 | Level.time 等原值保留供业务；核心不据此建立 Buff 或变身到期定时器 |
| 空与缺失 | 缺字段、缺表、明确空几何、未导入、不支持、未准备和业务无效分别处理；null 不承担所有含义 |
| 别名与链接 | 保留逻辑源帧、uol/解析目标和最终资源；循环、悬空及歧义按内容准入拒绝 |
| 源值与采用 | 推导值和采用另存，不把 releaseMs、effectiveBounds 或普通 Avatar 框伪写成原生字段 |

源记录中已有的多用途字段继续保留，Adapter 按消费能力解释。只缺 lt 或 rb 一端属于不完整；两端均缺可记录 source-absent，但是否存在合法空几何必须由具体能力采用决定。[G1][g1] [D2][d2]

建议将存在性拆成两维：来源是否 present/已证 absent/未知，以及本 profile 是否采用。所选且声明存在的依赖读取失败是错误；明确不采用的分支不是资源损坏。源 Skill 的 visualNodes=[]、某地图没有 Tile 文件、某条 Back 行的 bS=""，分别按其真实形状处理。

## 8. 资源引用、版本与准备

### 8.1 完整资源绑定需要什么

裸图片地址只能指出获取位置。运行/表现消费者还需要：

- namespace 与逻辑 key，避免不同资源域混用。
- 精确 contentVersion；现有适配器使用实际发布字节的 sha256: 加 64 位小写摘要。
- MIME 与实际解码结果；整帧图片检查声明尺寸，图集检查页尺寸和裁剪范围。
- 与动作帧、origin、anchors、用途几何和播放时序的关联。
- 所属支持 profile、必需/可选消费者及准备失败的处置。

contentVersion 不使用 Git blob SHA，也不使用解码 RGBA 摘要替代 PNG 字节摘要。资源内部可以缓存、分包或换下载地址；内容身份与调用方业务身份保持分离。同一个命名空间/key 在一个锁定版本中不能对应矛盾字节。[R1][r1] [R4][r4]

### 8.2 依赖闭合算法

1. 从 profile 选定 Map、普通 Avatar、身体、两个独立技能领域和 Mob 根。
2. 按记录语义解析关联、动作重定向、UOL、装备图集和模板 artwork。
3. 形成支持范围内的派生定义，明确未开放分支和采用规则。
4. 仅扫描这些定义的资源引用，包含跨动作目录的 canonical 资源和实际 atlas 页。
5. 按 namespace/key/contentVersion 去重，校验同一身份声明一致；共享不丢逻辑帧身份。
6. 验证发布包本身，确保运行时不会继续偷偷读取原仓库补资源。

保持源 group 完整不强制加载所有未选分支。若完整 group 同时随包提供，它仍是构建/审计数据，运行准入依照 profile 和派生定义，不能扫描整个原表误报未选资源缺失。当前 Skill 发布器已有“原 group 字节保留、图片只取实际使用帧”的基础，但其使用集合仍是固定产品清单。[R3][r3]

### 8.3 版本分层

| 版本/身份 | 说明 |
| --- | --- |
| 格式版本 | profile、源表 schema 或派生格式的结构版本；不使用 Map.info.version 代替 |
| 来源身份 | 区域、游戏版本、WZ/客户端名称及可获得的原始摘要；不能只有“079” |
| 源记录版本 | 实际 JSON/JSONL 字节摘要；保留行序，重序列化后须重新计算 |
| 采用与适配版本 | 决定坐标、时序、几何及支持分支如何解释；改变后重新派生 |
| 派生定义版本 | 由相关源版本、采用/适配版本和实际定义输出确定 |
| 资源版本 | 实际发布资源字节摘要 |
| 包清单身份 | 锁定本次选择和整个发布依赖；不反向修改源记录哈希 |

同一运行使用一个一致的内容集合。较新身体/地图请求出现后，旧资源即使加载成功，也不能凭相同资源名取得安装权；安装仍按 DESIGN 的请求关联与作用域校验。

### 8.4 准备分类

逻辑验收需要完整运动/动作/几何定义，可关闭绘制；可视 profile 则要求所承诺身体和场景资源实际准备。必需资源失败保留旧有效身体或拒绝本次进入。必需/可选标在消费者的依赖关系上，不是资源文件自身的一项全局属性。

可选 Transform、hit 效果、数字或声音只有明确关闭时才可从包中省略；声明启用的依赖必须在发布包中闭合，不能漏包后静默当作可选。运行时可选表现的读取/解码失败则报告该消费者失败，不撤回已提交事实、已安装身体，也不阻塞独立逻辑；必需身体/场景资源的门禁按对应 profile 执行。发布完整性与运行时软失败是两个不同检查。

读取、哈希检查、解码、准备完成和安装成功分别记录。资源准备在推进步骤之外完成；逻辑 step 消费已准备结果，renderer 的绘制回执不决定命中。资源按仍存活消费者持有，父技能结束不提前释放其独立表现仍使用的绑定。现有资源服务和 OpenMS 的已验证 manifest/准备路径支持这一分层。[R4][r4] [O1][o1] [O2][o2] [O3][o3]

## 9. 079、062、OpenMS 各自提供什么依据

| 资料 | 可用于约束本提案 | 保留的界限 |
| --- | --- | --- |
| CMS079 声明台账 | C-080 地形加载字段与派生值；C-034 物理字段；C-043/C-100 人物图层/遮挡；G38 到达与接触重建 | 静态声明按其范围采用；G40 部分开放，Mob G43–G49 仍开放，不据内容字段补出完整原版算法 |
| EMS79 Skill/Morph 导入 | 源记录、字段存在性、帧与 UOL、资源来源及导入摘要 | 导入报告标 EMS、版本 79；不能改称 CMS079 同区域内容或运行证明 |
| GMS062 | 身体选择、局部矩形、镜像、历史位置、资源读取和部分动作关系的结构参考 | RAW-src 是编译状态；缺 WZ、RAW-draft 和 parity 限制仍在，不能把特定空矩形分支推广为“缺框免疫” |
| OpenMS 固定提交 | manifest/内容版本验证、资源准备与消费者、地图/自定义生成分离 | 研究客户端为 83；借鉴工程边界，不照搬全量 catalog、Pixi 数据或其属性/技能业务 |

079 与 062 的资料不规定 JSON/JSONL 的公共格式；它们用于检查我们是否保留运行所需事实，以及采用是否越过证据。当前三源固定基线与 DESIGN 第 27 节一致。[E1][e1] [E2][e2] [D2][d2] [V1][v1] [V2][v2] [V3][v3] [O4][o4]

OpenMS 的 catalog 选择使用预期 SHA，网络层检查字节数及 SHA-256，视觉依赖由已验证 manifest 推导。这支持锁定内容版本和实际依赖；其 URL、schemaVersion 数字或缓存预算不是本模块格式的必需常数。[O1][o1] [O2][o2] [O3][o3]

## 10. 现有代码需要怎样配合

| 当前耦合 | 首批调整 |
| --- | --- |
| AdventureFieldPlan 合写 Renderer 树、初始玩家状态、地形和 Mob 计划 | 分别生成 MapDefinition、初始化选择与表现计划；不把整份旧 Plan 当源 FSDB 格式 |
| Avatar Adapter 自动补充若干动作/表情 | 根据 profile 声明并闭合全部实际读取依赖；不能减少图片后仍隐式加载旧动作 |
| Skill loader 固定十项 Morph、5121004/5121005、两个 Transform | 按所选身体、玩家定义和表现范围推导依赖；未选择的 demolition 等不再成为必需 |
| 攻击内容校验绑定固定技能与数字字形 | 独立验证定义/能力，把伤害数字从核心所需数据拆出；可视选项关闭后不读取 glyph |
| 原生 Placement 缺失默认空人口 | 先校验来源存在性，再合入显式 fixture；不得伪造原生 sourceIndex |
| Map 资源发布仅做存在、PNG 签名和字节版本等检查 | 补所选资源的真实解码、帧尺寸/图集范围及最终包读取验证 |
| 发布器锁定 122 地图或产品指纹 | 保留内容完整性校验，让实际根集合来自 profile；不把某产品数量当通用模块合法性规则 |

这些都是具体消费者依赖问题。**仅删除不想打包的 PNG，不能得到可运行的最小包。** 当前 Skill reader 还只发布若干 group，未因此包含全部 Skill/Morph 结构和 VisualNode；源库存在、现发布包包含、独立 Registry 所需定义必须逐项区分。[R2][r2] [R3][r3] [R5][r5] [B3][b3] [A1][a1] [G2][g2]

## 11. 内容准入与完成标准

### 11.1 四层校验

1. **文件/行结构。** JSON 对象、JSONL 行形状、标识格式、数字有限、源顺序、字段存在性；schema 检查一行，不能替代组级规则。
2. **引用及语义。** 唯一身份、重定向/UOL、锚点/图层、地形连接、目标入口、用途几何、动作时序和采用版本；只允许已解释的能力。
3. **发布及准备。** 从实际输出包重新读取，验证摘要、资源完整性、PNG 解码尺寸/图集范围和必需准备；关闭源目录补读，验证拒绝迟到安装。
4. **运行样例。** 普通 Avatar → 身体切换 → 玩家事实/业务结果 → Mob 反击；配置变化、退场再生和迁移保持 DESIGN 不变量。自然往返另含 rope 能力验证。

沿用现有 .info.meta/.desc.meta 的表级 schema 与语义说明作为基础，但不能只复制“任意 object”的宽松 schema。新伴随文件要有明确版本；跨表闭合、采用解释和 PNG 校验由专用验证器负责。[D2][d2]

### 11.2 必须保留的负例

| 负例 | 预期 |
| --- | --- |
| source-absent、源表未导入、请求动作未支持 | 区分原因，不自动生成空身体或免疫 |
| 源声明 present 但文件缺失/损坏 | 内容错误；不能 catch 后置空 |
| B2 的资源晚于 B3 返回 | 可以缓存仍合法的字节，但无权覆盖 B3 |
| proneStab 资源漏包 | 尽管该动作未开放，所选 prone/0 依赖不完整，拒绝 |
| 5121003 没有自身视觉表 | 按其空目录正常解释；公共 Transform 另检，不伪造源分支 |
| 包外 Portal 或重名目标歧义 | 本包不可用或拒绝歧义；不改目标、不回退默认出生点 |
| fixture 位置无合法支撑 | 拒绝生成样例；不伪写原生放置 |
| 普通 Avatar 只有图片，缺锚点/动作/几何采用 | 不满足角色内容准入 |
| 模板只有 MobSkill 引用，缺独立定义和绑定解释 | 拒绝该能力；普通攻击仍按自身支持范围运行 |
| 源动作已齐，但 renderer 下载/解码失败 | 保留定义检查通过与准备失败两个结果；不宣称运行通过 |

### 11.3 本轮结果与后续顺序

本轮已经确定真实表族、首批根集合、关键字段/引用语义、资源推导方法、版本分层、存在性处理，以及需要修改的固定加载依赖。并通过静态数据核对补出了 Morph 跨动作资源、普通 Avatar 组合、试验 Slot、包外 Portal 和自然回程攀爬依赖。

Map 内容模型已在本文件第 14 节形成 PROPOSED 基线，并由 [ADR-007：最小 Map 内容定义与引用闭包](../docs/decisions/ADR-007-map-content-model.md)记录。**下一步先把 ground profile、adoption 和 fixture 物化为可校验的小型数据样例，改造对应只读构建适配器，导出并验证实际发布包；再以这些稳定输入整理最小运行接口。** 运行包应能明确报告所选定义、资源数量和摘要、未开放能力及失败原因。本文没有把这些待实施步骤记作已完成。

真 MobSkill、demolition 缺框、召唤/区域、完整 Snatch 特殊移动等继续按能力独立推进。当前未恢复的原版算法可使用明确记录的产品采用；不会为填满格式而增加虚构数据或把业务属性重新移回模块。

## 12. 固定来源

Adventure 源码/内容基线：9841bfea1598db0d93dbadaf43e3fff6c1981246。OpenMS：07994de02756356e3e025e3aca9e79433898d2c8。GMS062：e7e4ca75337fbb9581127614f7de8b6bfa83e4be。下列链接用于区分当前实现、源事实和本提案的新增约定。

[d1]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/design/content/FSDB-CONTENT-MODEL.md
[d2]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/design/content/M8.1-SKILL-FSDB-DATA-SCOPE.md
[r1]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/scripts/pwa/read-adventure-fsdb.mjs
[r2]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/scripts/pwa/read-adventure-field-plan.mjs
[r3]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/scripts/pwa/read-adventure-skill-content.mjs
[r4]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/components/ms-field/src/render-resource-service.mjs
[r5]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/scripts/pwa/build-m85-prepared-content.mjs
[a1]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/components/cms-actor/src/adventure-adapter.mjs
[a2]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/components/cms-actor/src/avatar-model.mjs
[a3]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/content/%5BFSDB%5Dadventure/%5Bgroup%5Davatar.PartFrame/avatar.equip.cap.01000000.jsonl
[a4]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/content/%5BFSDB%5Dadventure/%5Bgroup%5Davatar.Resource/avatar.equip.cap.01000000.jsonl
[p1]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/content/%5BFSDB%5Dadventure/%5Bgroup%5Dmap.Portal/map.222000000.jsonl
[p2]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/content/%5BFSDB%5Dadventure/%5Bgroup%5Dmap.Portal/map.222000001.jsonl
[p3]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/content/%5BFSDB%5Dadventure/%5Bgroup%5Dmap.Rope/map.222000001.jsonl
[m1]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/components/ms-map-adapter/src/fsdb-reader.mjs
[m2]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/scripts/pwa/read-adventure-map-simulation-plan.mjs
[m3]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/systems/adventure-map/map-m6-publishability.mjs
[m4]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/scripts/pwa/read-adventure-map-resource-content.mjs
[m5]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/content/%5BFSDB%5Dadventure/%5Bgroup%5Dmap.TileFrame/map.tile.folkvillige.jsonl
[b1]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/content/%5BFSDB%5Dadventure/%5Bstruct%5Dskill.Morph/morph.1001.json
[b2]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/content/%5BFSDB%5Dadventure/%5Bgroup%5Dskill.MorphFrame/morph.1001.jsonl
[b3]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/systems/adventure-map/skill-presentation.mjs
[s1]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/content/%5BFSDB%5Dadventure/%5Bstruct%5Dskill.Skill/skill.5121003.json
[s2]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/content/%5BFSDB%5Dadventure/%5Bgroup%5Dskill.Level/skill.5121003.jsonl
[s3]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/content/%5BFSDB%5Dadventure/%5Bgroup%5Dskill.Level/skill.5121005.jsonl
[s4]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/systems/adventure-map/player-attack-policy.mjs
[s5]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/content/%5BFSDB%5Dadventure/%5Bgroup%5Dskill.VisualFrame/skill.5121005.jsonl
[k1]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/content/%5BFSDB%5Dadventure/%5Bstruct%5Dmob.Mob/mob.2230108.json
[k2]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/content/%5BFSDB%5Dadventure/%5Bgroup%5Dmob.ActionFrame/mob.2230108.jsonl
[k3]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/content/%5BFSDB%5Dadventure/%5Bgroup%5Dmob.Attack/mob.2230108.jsonl
[k4]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/content/%5BFSDB%5Dadventure/%5Bgroup%5Dmob.AttackVisualFrame/mob.2230108.jsonl
[k5]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/systems/adventure-map/mob-ordinary-attack-policy.mjs
[g1]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/systems/adventure-map/contact-plan.mjs
[g2]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/systems/adventure-map/contact-runtime.mjs
[e1]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/research/source-of-truth/claims.csv
[e2]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/research/source-of-truth/gaps.csv
[o1]: https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/rendering/stream-catalog.js
[o2]: https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/rendering/stream-network.js
[o3]: https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/rendering/visual-resources.js
[o4]: https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/docs/client-evidence.md
[v1]: https://github.com/colemancda/MapleStory-v62-Decomp/blob/e7e4ca75337fbb9581127614f7de8b6bfa83e4be/README.md
[v2]: https://github.com/colemancda/MapleStory-v62-Decomp/blob/e7e4ca75337fbb9581127614f7de8b6bfa83e4be/src/c/gmsv62/FUN_0043f3d6.c
[v3]: https://github.com/colemancda/MapleStory-v62-Decomp/blob/e7e4ca75337fbb9581127614f7de8b6bfa83e4be/src/c/gmsv62/FUN_00409842.c


## 13. main 同步后的内容域补充（2026-12-11）

本节记录 main 的 M8.6/M8.7 新证据对最小 FSDB 契约的影响。它们扩展可选内容域，不改变 ground profile 必须先闭合的原则；M8.6/M8.7 的本地验收不等于正式 FSDB promotion 或 lrss-msc 已实现。

### 13.1 多地图内容身份与 bootstrap alias

main 的 field-plan-keys 与 Portal runtime bridge 已支持按 mapId 读取多份地图计划：

- 每份 MapDefinition 的逻辑身份仍是 mapId（当前 Adventure 发布地图为九位数字字符串）。
- 启动入口可将首图记录使用兼容别名 bootstrap；其他地图按 map + mapId 读取。
- bootstrap 是启动/内容记录别名，不是 MapDefinition identity，也不能作为 Portal 目标、缓存 key 或 MapSnapshot 的地图身份。
- 读取到的计划必须在内容内部再次核对 mapId、compatibility stamp 和依赖版本；不能仅因记录 key 匹配就接受内容。

Free Market Test Hub（map 910000000）与 main 的多地图测试路径证明了多地图装配与跨图的实际需求；它不意味着最小 ground profile 必须打包整个 123 图集合。

### 13.2 MobSkill 派生计划与源内容的分层

main 的 M8.6 已完成本地验收，最终内容合同使用：

- Map/Mob snapshot v5；
- AdventureMobSkillPlan：namespace/type 为 struct.AdventureMobSkillPlan，key 为 m86.mob-skill.v2，formatVersion=2；
- Player attack plan v3；
- Ordinary attack plan v1。

最终采用清单的当前口径为 22 条等级定义中 14 ADOPT、8 DISABLE；24 条主动引用中 15 ADOPT、9 DISABLE；普通攻击附带的 125/1 另行禁用。召唤 200/77 的四帧、每帧 100ms 是 Adventure 项目采用，不是 CMS079 已证原版映射。

这份 AdventureMobSkillPlan 是从经核验源数据、MobTemplate 引用、adoption 和资源派生出的运行计划，不是 MobSkill 原始 WZ/FSDB 表，也不是 lrss-msc 公共 MobSkillDefinition schema。最小 FSDB 应区分：

1. 原始 MobSkill 来源记录与资源（保留原字段、UOL、缺失、来源版本）；
2. MobTemplate 的有序技能引用及 sourceIndex/action 绑定；
3. 独立 MobSkillDefinition/等级或能力内容；
4. adoption 决定（ADOPT/DISABLE、能力语义、单位、时序、目标、几何、概率、资源分支）；
5. 经准入的派生运行计划及其 source/adoption/content stamp；
6. 每只 Mob 的运行时 cast、冷却、游标、RNG、召唤/区域状态（绝不写回静态 FSDB）。

MobSkill 与 PlayerSkill 的源域、定义、等级解释和 Registry 仍完全独立。M8.6 的 v2、v5 等版本号仅是 Adventure 当前兼容合同，不作为 lrss-msc 通用 schema 版本。

### 13.3 NPC 显示作为可选 MapPresentation profile

main 的 M8.7 已完成本地 DR-01 至 DR-08 验收，纯显示范围包括 122 张地图、176 个放置、175 可见/1 硬隐藏、132 个可见模板。源审计包含 3,071 条画布引用，971 条采用、2,100 条 SOURCE_ONLY；90 条身体帧缺 delay 以 180ms 作为项目采用。NPC 对话、商店、任务资格、脚本、点击热区、传送交互和自主 AI 均未包含。

NPC 的可选内容域应与 Actor/Mob 分开：

- 原始来源表：struct.npc.Npc、group.npc.Placement、group.npc.VisualFrame、struct.npc.Name、group.npc.UiFrame；
- 资源域：resource.Npc、resource.NpcUi；
- 派生定义：NpcMapPlan v1，按 mapId 组织放置、模板、clip、名称/标记/TV 计划、资源白名单及兼容戳；
- 运行显示状态：每个地图放置独立的身体/标记/媒体相位、显示覆盖与 revision；
- 视觉身份：sceneEpoch/visualSerial，仅供当前场景 Render owner 使用；
- 地图缓存：NPC 显示快照作为 Mob cache entry 的独立 sidecar，共享地图缓存名额和 TTL，不修改 MobSnapshot schema。

M8.7 的 WorldDepthPlan v2 与 Field capability/NPC plan v1 必须成套校验。它们是 Adventure 的派生发布合同；lrss-msc 可以借鉴“显示计划独立、资源白名单、稳定顺序、快照 sidecar”的关系，但不能照搬其组件字段或 Renderer ABI。

NPC body clip 是纯显示帧，不进入 Actor BodyDefinition、Hurtbox、ContactGeometry 或 ActionState。若未来 NPC 加入移动/碰撞/受击/交互，应另行建立能力和身份合同。

### 13.4 地图 Obj flow 与逻辑地形分离

main 的 Obj flow 采用 flow/rx/ry 和地图范围生成有界重复绘制。该过程是 MapPresentation 的视觉采样，不是 Movement、Foothold、Rope、碰撞或力。源数据可由地图适配器消费，但派生的 flowMotion 不得写入 Actor MovementState 或 Map Spatial Collision。

### 13.5 发布与证据状态

M8.6 与 M8.7 均有最终本地 CLOSED 记录，但都未部署、未 promotion 正式 FSDB。M8.7 最终包为 6,084 条 Content、2 个 executable，安装计量 196,278,250 bytes；正式 FSDB 仍为 6,310 文件且保持原整树摘要。未跟踪的 .work staging、候选和安装包不会因 main 分支同步而自动进入新的构建环境。

因此，最小内容包的可重复构建必须明确输入源、adoption、派生器版本和资源字节；不能将本地最终包的存在写成正式 FSDB 已包含 NPC/MobSkill 内容。


## 14. Map 内容模型：Definition、Spatial、Slot 与 Presentation

状态：PROPOSED — 最小内容模型草案；候选 Profile/Fixture 已物化，待导出与运行验证  
依据：本文件第 2–4、8、11、13 节；DESIGN.md 第 17、31、33 节；ADR-006；main 的 MapSimulationPlan、MapEnvironment、PortalLogicalIndex、Mob placement 与 NPC Plan

本节将 ADR-006 的 Map 所有权边界落实为内容层模型。它定义的是构建期/安装期可读取的稳定内容，不是 MapInstance 的运行状态 schema，也不是 LoomRealm Content API 或 AdventureFieldPlan 的替代品。

### 14.1 内容层分区

最小 Map 内容按以下层次组织：

| 内容层 | 核心定义 | 生命周期 | 是否可变 |
| --- | --- | --- | --- |
| Map identity / metadata | mapId、来源、内容兼容戳、地图边界/环境输入 | 安装内容 | 否 |
| Spatial Definition | Foothold、Rope/Ladder、Seat（仅 profile 启用时）、WorldBounds、MapEnvironment | 安装内容 | 否 |
| Map Interaction Definition | PortalDefinition、EntryPointDefinition、目标 mapId/entryPointId | 安装内容 | 否 |
| Population Definition | MobSlotDefinition、SpawnRule、MobTemplate 引用 | 安装内容 | 否 |
| Presentation Definition（可选） | Tile/Obj/Back/Portal visuals、NPC display placement/template、WorldDepth 输入 | 安装内容 | 否 |
| Runtime State | Slot occupancy、Mob、PortalState、NPC phase、对象执行状态 | MapInstance | 是，不写回内容 |

内容构建产物应将这些定义分别派生并以显式引用组合。可以在同一安装包中存放多个 definition record，但不能因为物理上放在一个 JSON 中就合并其身份、语义和版本。

MapDefinition 是某个 mapId 的内容根/组合定义。它引用 Spatial、Interaction、Population 以及可选 Presentation 定义；它不包含 Avatar 当前状态、Mob 实例、Slot 占用、Portal 当前可用状态或 Renderer RenderNode 树。

### 14.2 MapDefinition：稳定地图内容根

MapDefinition 至少表达：

- 稳定 mapId；bootstrap key 只作为启动/兼容读取别名，不参与身份。
- 来源和内容版本/兼容戳。
- 对应 SpatialDefinition 的逻辑引用。
- 对应 MapInteractionDefinition 的逻辑引用；没有 Portal 时可明确为空集合。
- 对应 PopulationDefinition 的逻辑引用；不支持 Mob 时可明确为空集合。
- 可选 PresentationDefinition 引用及 profile 能力声明。
- 地图边界和环境事实的来源引用；边界/环境的派生采用需可追溯。

概念形状（非冻结 JSON Schema）：

```ts
type MapDefinition = {
  mapId: MapId;
  contentStamp: ContentStamp;
  source: SourceReference;
  spatial: DefinitionReference<SpatialDefinition>;
  interaction: DefinitionReference<MapInteractionDefinition>;
  population: DefinitionReference<PopulationDefinition>;
  presentation?: DefinitionReference<MapPresentationDefinition>;
};
```

MapDefinition 的兼容戳必须覆盖会改变运行解释的空间、连接、人口准入和采用规则；纯视觉资源变化可以由 Presentation 自己的版本/兼容戳管理，不应无条件使 Mob 运行快照失效。若某个显示变化会改变逻辑身份或空间语义，则必须提升对应逻辑兼容戳，而不是仅更新显示戳。

### 14.3 SpatialDefinition：只描述地图空间

SpatialDefinition 的最小内容：

- WorldBounds：运行空间边界及其来源/采用方式。
- Foothold：稳定的地图内身份、layer/platform、端点、prev/next 和存在的物理属性。
- Rope/Ladder：稳定身份、端点、层/页关系及来源字段；仅当 profile 声明相应运动能力时要求闭包。
- MapEnvironment：例如 swim 等已采用环境事实及来源版本。
- 可选 Seat / 静态阻挡：只有首批场景确实消费时才加入。

Foothold 的身份只在所属 MapDefinition 内有效；Rope 同理。跨地图引用必须使用 mapId + 局部定义身份，不能只传一个可能冲突的数字 id。空间索引、长度、方向、支撑路线等可以派生，但必须可由锁定输入和采用规则重建。

SpatialDefinition 不包含：
- Avatar/Mob 当前坐标、速度、接触状态；
- Mob 巡逻当前进度；
- NPC 显示位置或 Obj flow 当前相位；
- PNG 图片边界推导出的碰撞框；
- Renderer 节点、相机状态或 DOM 布局。

地面战斗 profile 可以只要求 Foothold；portal-roundtrip profile 若要求自然绳梯往返，则必须同时选择 Rope 内容、攀爬能力采用和所需身体动作/资源。不能因为源表存在 Rope 就声称该 profile 支持攀爬。

### 14.4 MobSlotDefinition 与 SpawnRule：定义生成空间，不保存运行占用

MobSlotDefinition 表达地图中一个稳定的 Mob 生成位置/约束：

- slotId（仅在 mapId 内唯一）；
- spawn anchor / world position；
- 所在 layer/platform，以及可验证的 Foothold 支撑或明确采用的空间锚点；
- 可选活动范围/route reference；
- 允许的运动种类或空间约束；
- 来源身份：原生 FSDB placement，或明确的 fixture/author overlay。

SpawnRule 将 Slot 与一个或多个已准入 MobTemplate 关联，表达初始生成、再生策略及容量。首批 profile 收敛为一个 Slot 一个默认 Template、maxAlive = 1；首批不启用随机模板池、动态 Slot 创建或复杂波次系统。

概念形状（非冻结 JSON Schema）：

```ts
type MobSlotDefinition = {
  slotId: string;
  spawnAnchor: { x: number; y: number; facing: "left" | "right" };
  spatialAnchor: { footholdId: string; layer: number; platform: number };
  source: SourceReference | FixtureReference;
};

type SpawnRule = {
  slotId: string;
  defaultTemplateId: string;
  maxAlive: 1;
  initialSpawn: boolean;
  respawn: "disabled" | { policyId: string; parameters: unknown };
};
```

这里的 `respawn` 是内容策略，不是运行计时器；实际倒计时、当前占用、生成次数和当前 Mob Identity 属于 MapInstance 的 MobSlotState。Mob 退役释放占用；重新出生分配新的 Mob Identity 和 birth generation。

**当前双图没有原生 mob.Placement。** 因此 2230108 试验 Slot 必须通过显式 fixture overlay 提供。Overlay 要有自己的 fixture identity/version/sourceType，记录作者输入和理由；不得伪造 sourceIndex、原始 placement 行或 CMS079 原版事实。候选坐标已选为 map 222000000 的 (45,333)，位于 Foothold (layer 5, platform 0, id 312) 的水平线段 (0,333)–(90,333) 中点；这只证明静态支撑引用与几何居中，不代表身体净空、碰撞或运行生成已通过。正式准入仍需校验 Mob 身体/出生几何、空间约束和运行时 Spawn。无合法支撑或空间约束不匹配时拒绝 fixture，不能自动吸附到最近平台来掩盖输入错误。

### 14.5 MobTemplate：共享类型定义与运行能力

MobTemplate 是可被多个 Slot/MapInstance 引用的共享定义，至少包括：

- 稳定 templateId、来源身份和 contentStamp；
- Mob 自身的身体/动作定义引用；
- Mob 专属 Movement Definition（例如 stationary/ground/free 能力类别及其采用参数）；
- 明确准入的 Behavior Definition；
- 可选普通攻击定义引用；
- 可选 MobSkillSet / MobSkillBinding 内容引用；
- 实际使用的资源依赖闭包。

MobTemplate 不包含 Mob 实例身份、出生位置、当前运动、目标、仇恨、CombatState、Skill cooldown 或当前施放阶段。Mob 的外观/动作内容不要求复用 Avatar 纸娃娃 schema。MobSkillBinding 属于模板使用关系，MobSkillState 属于 Mob 实例，遵循 ADR-005。

首批 ground profile 选择 2230108 的已审查 Mob 身体动作和普通攻击能力；不因 main M8.6 有 MobSkill 正例，就自动将 MobSkill 纳入首批 Profile。首批 MobSkill 集合可明确为空。

### 14.6 Portal 与 EntryPoint 内容关系

PortalDefinition 由源 MapDefinition 拥有，至少引用：
- mapId + portal local identity；
- 原始 sourceOrder/source identity；
- 触发类型与坐标/范围；
- targetMapId；
- targetEntryPointId；
- profile 中的可用/不可用准入结果及原因。

EntryPointDefinition 由目标 MapDefinition 拥有，使用 mapId 内稳定 entryPointId 表示到达位置、朝向及所需空间条件。Portal 不直接引用目标 MapInstance，也不把目标启动 bootstrap key 当作身份。

源 Portal 的 `pn` 可能重复，不能假设它是全局唯一主键。最小 profile 可用已核对的 sourceOrder + 源记录身份解析候选，再由构建器绑定稳定的 portalId；目标入口 `tn` 也必须在目标 Map 的入口集合内解析为唯一 entryPointId。歧义、包外目标和缺失入口必须显式报告，不改写源目标、不静默回退默认出生点。

对已知双图往返：
- 222000000 的 in00 连接 222000001 的 st00；
- 222000001 的 out00 连接 222000000 的 in00；
- 首批 profile 保留其他包外 Portal 源记录，但将其标记为当前包不可用，不删除或改写源数据。

Portal 视觉资源是可选 Presentation 依赖，不是 Portal 逻辑连接存在的前提。

### 14.7 MapPresentationDefinition：可选且独立版本化

MapPresentationDefinition 是可选内容域。它可以引用地图布局、Tile/Obj/Back/Portal 的表现帧，以及 NPC display plan/template。其显示位置、显示相位、名称/标记、媒体、VisualFlow 和 WorldDepth 输入均属于表现语义。

Presentation Profile 可以关闭而不影响 Spatial、Actor、Gameplay 或 Interaction 的逻辑定义。若启用，则必须对其声明的资源依赖闭包；准备失败按消费者失败处理，不改变已提交的 Map/Actor/Combat 事实。

NPC placement identity、显示模板引用和每放置独立状态遵循 ADR-004。纯显示 NPC 不属于 MobSlot、MobTemplate、Actor Registry 或 Gameplay MapObject。WorldDepth 是这些可显示对象共同使用的投影，不是 MapDefinition 的业务身份层。

### 14.8 两图最小 Profile 的内容闭包

最小逻辑双图 Profile 建议声明：

| 根 | 222000000 | 222000001 |
| --- | --- | --- |
| MapDefinition | 必需 | 必需 |
| Spatial / Foothold | 必需 | 必需 |
| Rope | 地面 profile 不要求；roundtrip profile 按能力要求 | roundtrip profile 必需 |
| Portal / EntryPoint | in00 → st00 | out00 → in00 |
| MobSlot / SpawnRule | 一个显式 fixture Slot | 首批为空 |
| MobTemplate | 2230108 | 可为空 |
| Mob population initial state | 由 SpawnRule 在 MapInstance 创建时生成 | 空 |
| MapPresentation | 可关闭 | 可关闭 |
| NPC display | 可选 profile | 可选 profile |

两图自然往返 profile 需要 Rope 能力及对应 Avatar 身体动作资源；仅验证 Portal 事务时可以使用明确的测试到达策略，但不得将其结果描述为自然操作往返。

### 14.9 构建期验证顺序

构建器/适配器应按以下顺序拒绝不一致内容：

1. **来源与身份**：mapId、源记录存在性、sourceOrder、fixture identity/version、模板身份。
2. **局部定义**：Foothold/Rope 结构、边界、连接关系、Portal/EntryPoint 引用。
3. **人口闭包**：Slot 唯一性、SpawnRule 指向、Template 存在、运动类别兼容、出生点/活动范围满足空间约束。
4. **能力闭包**：所选 Mob 动作、Behavior、普通攻击和可选 MobSkill 定义完整；未选择的能力不隐式成为必需。
5. **资源闭包**：只扫描所选定义实际引用的资源，校验 namespace/key/contentVersion、尺寸/MIME 和最终包可读取性。
6. **兼容戳**：逻辑空间、连接、人口规则与派生定义形成 Map 逻辑 compatibilityStamp；Presentation 使用独立 stamp，避免纯视觉变化无条件使 Mob Snapshot 失效。
7. **运行样例**：实际创建 MapInstance、生成 Mob、退役/再生、Portal 往返及快照恢复。静态内容通过不能替代运行验收。

构建失败不得静默：
- 用最近 Foothold 修正非法 Slot；
- 用 pn 作为唯一 Portal identity；
- 删除包外 Portal 源行；
- 把缺少的 MobTemplate 当空人口；
- 将资源准备失败解释为 Presentation 已关闭；
- 将 Map bootstrap alias 写入 MapIdentity。

### 14.10 内容身份与版本依赖关系

建议按以下关系计算，而不冻结具体 hash 算法/序列化 ABI：

```text
MapDefinition stamp
  = mapId
  + source record stamps
  + SpatialDefinition stamp
  + InteractionDefinition stamp
  + PopulationDefinition stamp
  + adoption / adapter versions

Presentation stamp
  = selected layout / NPC display definitions
  + presentation adoption / adapter versions
  + actual presentation resource versions

MobTemplate stamp
  = source Mob records
  + selected actions / ordinary attack / optional MobSkill bindings
  + Mob-specific adoption / adapter versions
  + actual Mob resource versions
```

Map 逻辑兼容戳必须覆盖会改变 Mob 运动、生成空间、Portal 到达或 Gameplay 状态解释的输入。纯显示变化优先改变 Presentation stamp；若显示定义实际参与逻辑碰撞/交互，则该能力必须显式迁入对应逻辑定义并更新其兼容戳。

### 14.11 当前结论与待验证项

本节可以作为最小 Map 内容模型的 PROPOSED 基线；静态候选已生成，尚未完成资源准备和运行验证：
- MapDefinition 是 mapId 的稳定内容根；
- SpatialDefinition、InteractionDefinition、PopulationDefinition、PresentationDefinition 分离引用；
- MobSlotDefinition + SpawnRule + MobTemplate 决定 Mob 出生，SlotState 与 Mob 实例状态留在运行时；
- Portal 通过 mapId + entryPointId 连接，不依赖 bootstrap key 或可能重复的 pn；
- Presentation 可关闭且独立版本化；
- fixture 明确标记来源，不伪装原始 FSDB；
- 两图 Foothold 静态检查分别覆盖 376/18 条记录，无重复 ID、悬空 prev/next 或零长度段；VR 外端点保留，不作为硬裁剪。

仍待验证：
- 候选 fixture Slot (45,333)/Foothold 312 的 Mob 身体净空、碰撞和运行 Spawn；
- 两图 Portal 目标入口在最小导出包中的完整唯一性与兼容戳；
- Map 逻辑兼容戳与 Presentation stamp 的具体输入规范；
- 2230108 的 21 条 ActionFrame、1 条普通攻击、1 条攻击表现帧已形成 source-bound candidate，22 个资源 key 已经导出器实际字节校验与 PNG 解码，运行资源安装仍待验证；
- ground profile 与 portal-roundtrip profile 的实际导出、资源解码及运行轨迹。

候选数据文件位于 [minimal-map-content-v0](../examples/minimal-map-content-v0/README.md)，现已通过 scripts/export-map-content.py 导出 Map/Mob 内容切片，包括双图 Profile、MapDefinition 候选、两图完整 Foothold SpatialDefinition、MobSlot fixture、Mob 2230108 source-bound candidate/adoption 与含 UTF-8 SHA-256 的 source lock。它们仍不是完整资源 manifest 或可安装包。

本节不冻结 JSON Schema、TypeScript 接口、Builder 参数、运行方法、缓存预算或 Snapshot 序列化格式，也不声称已经生成/验证可运行内容包。
