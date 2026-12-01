# FSDB 内容模型

> **来源状态：FSDB-FACT + 设计边界。**
> 本文描述当前 `content/[FSDB]adventure` 已有结构以及它怎样服务设计。M8.1 Mob 四表已由 M8.2 运行时和 PWA 消费；§12 的 CMS079 Skill／Morph／反馈原素材仍是待导入范围，当前程序化产品视觉不冒充来源内容。详细字段仍以 `content/adventure_design.md` 和实际内容为准；本文件不把内容库提升为 Renderer ABI。

## 1. 两层 FSDB

仓库中应区分：

- `content/[FSDB]cms`：WZ 转换和逆向研究使用的原始/通用内容层；
- `content/[FSDB]adventure`：Adventure Island 自研、规范化、按产品选择收敛的游戏内容层。

运行时新设计应读取 `adventure` 逻辑内容，不直接依赖 `cms` 转换树或 WZ 路径。

## 2. 当前内容范围

`[FSDB]adventure` 的原始 13 图验收集如下；当前发布清单已扩展至 `scripts/wz_fsdb/village-walk-map-ids.txt` 中的 122 图。下列统计是原始 13 图快照，不是当前全库计数：

```text
222000000  222000001
230000000  230000001  230000002  230000003
230020000  230020100  230020200  230020300
230030000  230030100  230030200
```

按 metadata 文件之外的内容文件计：

- Map：13；
- Back / Obj / Foothold / Portal：13 图都有 group 文件；
- Tile：9 图有 group 文件；
- Rope：7 图有 group 文件；
- Seat：3 图有 group 文件；
- Avatar Part：34 条 struct；
- Avatar、Map 资源分别位于独立 namespace；
- 当前 `resource.Map` 目录包含 905 个资源文件。

缺少 Tile/Rope/Seat 文件是来源存在性事实，不能不经 manifest 解释为“空数组”。

## 3. 命名与资源规则

自研记录使用带章节前缀的逻辑 key：

```text
map.222000000
map.back.grassySoil
avatar.part.body.00002000
avatar.equip.cap.01002913
```

资源与结构记录分离：

```text
[resource]Avatar/part/body/00002000/0.png
[resource]Avatar/equip/weapon/01422000/0.png
[resource]Map/back/grassySoil/back/0.png
[resource]Map/tile/woodMarble/bsc/0.png
[resource]Map/obj/acc5/aquaRoad/fish/0/0.png
[resource]Map/helper/portal/game/pv/0.png
```

组件通过 LoomRealm Content capability 使用逻辑 namespace/key/contentVersion 读取，不能接收物理路径、URL 或 bearer。

## 4. Avatar 内容模型

### 4.1 `struct.avatar.Part`

描述身体、头、脸、头发和装备的内容身份与选择元数据，包括来源分类、slot/遮挡相关字段和 weapon stance 等。

同编号但来源/内容不同的 alias 使用稳定后缀保留，Adapter 不能只按数字编号假设全局唯一。

### 4.2 `group.avatar.PartFrame`

一行一个动作帧，保留：

- `action` / `frame`；
- `delay` 与源 delay 符号；
- redirect；
- 局部 layer；
- resource；
- origin；
- anchors；
- 需要时的变体信息。

这些是局部纸娃娃组合事实，不是最终 AvatarPlan。

### 4.3 `struct.avatar.DrawOrder`

保存 149 层 zmap 顺序，方向为人物层从前景到背景。实际 Canvas 绘制通常按相反方向进行。

### 4.4 `struct.avatar.LayerSlot`

保存每个人物 z layer 对应的槽位，用于和 Part 的 `islot/vslot` 一起执行遮挡：

- `priority` 来自占用槽在 DrawOrder 中的优先级；
- `tag` 来自 `vslot ∩ LayerSlot[z]`；
- 输掉任一占用槽时整张局部画布不画；
- 相同 priority 可以共存；
- face 不参加普通槽位占用。

Adapter 从 FSDB 导出 priority/tag/zOrder 等 render-ready metadata；`ms-avatar` 根据这些数据执行当前帧的局部遮挡，不重新遍历 FSDB 或解析原始 slot 字符串。

### 4.5 `group.avatar.Resource` 与 `resource.Avatar`

`group.avatar.Resource` 把逻辑小图名映射到 atlas 页和矩形：

```text
name → image page + x/y/w/h
```

PartFrame 保留 origin/anchors，Resource 负责 atlas rectangle。Adapter 联合两者产生 render-ready layer。

## 5. Map 内容模型

### 5.1 `struct.map.Map`

保存：

- `mapId`；
- 实际存在的 `info` 标量；
- VR；
- miniMap width/height/center/mag/resource；
- 0–7 layer 的 `tileSet` / `tSMag` 等内容事实。

没有完整 VR 或 miniMap 字段时，库不自行合成 bounds。`effectiveBounds` 属于 Adapter/Product projection。

### 5.2 `group.map.Back`

行序是 WZ 子节点的十进制名字，不是属性列表里的存放顺序。客户端用这个名字作为深度序号。字段仍按源数据保留，例如：

- `bS` / frame branch；
- `x/y`；
- `type`；
- `rx/ry`；
- `cx/cy`；
- `front`；
- opacity / flip 等实际存在字段。

BackFrame 提供 frame、delay、origin、尺寸和 resource。FSDB 不在库内运行视差或 auto-scroll。

### 5.3 `group.map.Tile`

placement 典型字段：

```json
{"layer":"1","x":2880,"y":-240,"u":"enH1","no":0,"zM":42}
```

`group.map.TileFrame` 使用 tileSet、`u/no` 关联到：

- source resource；
- origin；
- Canvas z；
- width/height。

Tile 世界排序需要 placement 和 frame 两侧信息，不能让 Renderer 只看 placement 自行猜测。

### 5.4 `group.map.Obj`

placement 典型字段：

```json
{"layer":"0","oS":"acc6","l0":"folkvillige","l1":"nature","l2":"4","x":-2601,"y":-208,"z":9,"f":0,"zM":39}
```

`group.map.ObjFrame` 通过 `oS/l0/l1/l2` 关联 frame、delay、origin、resource 和尺寸。

静态 Obj 可进入 `ms-map-batch`；需要独立动画、更新或深度身份的 Obj 才投影为 `ms-map-object`。

### 5.5 `group.map.Foothold`

保存：

- layer/platform/id；
- x1/y1/x2/y2；
- prev/next。

Foothold 属于 Movement 和世界深度权威输入，不是可视组件自己的碰撞数据。

### 5.6 `group.map.Portal`

placement 典型字段：

```json
{"pn":"sp","pt":0,"x":-92,"y":294,"tm":999999999,"tn":""}
```

注意：

- 同一图可以有多个相同 `pn`，例如多个 `sp`；
- 记录本身没有额外全局 id；
- source order 因而是稳定身份和诊断的重要输入；
- `tm/tn` 属于 Portal target 内容，不属于 `ms-portal-visual`；
- `pt=3` 等无画面 Portal 仍可能有业务意义。

Adapter 应产生稳定 portal identity 和目标索引，不能只用 `pn` 作为唯一 key。

### 5.7 Rope 与 Seat

Rope 保存端点和来源身份；Seat 保存 index/x/y。CMS079 的命中范围、爬行步进和状态转换属于 Movement 逻辑，不写入 FSDB 记录。

## 6. JSONL 顺序

Map placement group 的行序就是 Adapter 的 `sourceOrder`（JSONL 行号）。记录里没有单独的 `sourceOrder` 字段。

Back 不使用属性列表顺序。客户端把序号 `i` 格式化成十进制名字，取出 `back/<i>`，再用 `i` 计算深度。`WzSubProperty.children()` 给出的是文件里的存放顺序，两者经常不同。已核对到 WZ 里的位置：

- `Map/Map2/222000000.img`，偏移 754188699。湖是 `back/11`（`folkvillige` 2，front 0）。属性列表把它放在 `0..10, 12, 13, 14, 15` 之后。按存放顺序导出时，湖盖住近处草地 `back/12`。
- `Map/Map2/222020100.img`，偏移 766467275。浮云是 `back/2`（`toyCastle` 6，type 4，front 0，x -223，y 349）。属性列表把它放在第 25 个，于是云画到从 `back/6` 开始的砖墙前面。

`scripts/wz_fsdb/convert_cms.py` 因此只在名字正好是无前导零的 `0..n-1` 时按名字写出 Back。空号、重号、前导零或非数字名字直接失败，不能退回属性列表顺序。Tile 和 Obj 仍按属性列表顺序写出：它们的深度键用 `z`、`layer` 和 `zM`，不用这个序号。`100000000.img` 的 tile 子节点可以从 `35,34,2` 开头。

导入 `content/[FSDB]adventure` 时原样保留 Back 行序，不再按 `no`、`type` 或其他字段排序。用按存放顺序转换的旧库重新导入，会把这个问题写回去。

使用方必须保证：

1. Content API 对 group 的迭代顺序明确且可复现；
2. Adapter 在读取时捕获行号/source index；
3. 投影生成稳定 identity 和 tie key；
4. batch、region、异步加载不得丢失该顺序；
5. diagnostic 能映射回 mapId、group、source index 和资源。

未来是否把 source index 显式写入 FSDB 应由内容 schema 评审决定，不能只为 DOM key 临时增加字段。

## 7. FSDB 中明确不保存的内容

- RenderNode tree；
- DOM tag、attribute 和 child order；
- Canvas batch；
- `stack-rank`；
- 当前 Actor position/velocity；
- Camera state；
- Portal travel token；
- scene generation/epoch；
- decoded ImageBitmap；
- Renderer-local frame phase；
- product-specific transition mask。
- 当前 FormState、SkillCastState、测试 seed／MISS 概率／命中结果、有效受击次数与死亡阶段。

这些都是运行时 projection 或 presentation 状态。

## 8. 内容到组件映射

| FSDB 内容 | Adapter/Subsystem 产物 | Renderer 候选 |
| --- | --- | --- |
| map.Map + Back/BackFrame | resolved Back plan、rank、Camera inputs | `ms-map-back` |
| Tile + TileFrame | sorted placement、resource rectangle、batch | `ms-map-batch` |
| Obj + ObjFrame | static batch 或 independent object | `ms-map-batch` / `ms-map-object` |
| Foothold/Rope/Seat | Movement contacts、Actor depth | `ms-world-item` 最终位置/rank |
| Portal + HelperFrame | Portal index、travel state、visual plan | `ms-portal-visual` 仅画面 |
| avatar Part/Frame/Resource | resolved appearance/actions | `ms-avatar` / `ms-action` |
| mob Mob/Placement/ActionFrame/Resource | M8.2 按 FieldPlan 生成地图实例、generation、动作与来源矩形计划；缺失事实 fail closed | `ms-mob` / `ms-nameplate`；已接入唯一 Field Publisher |
| Skill／Morph／数字字形与独立效果（§12 来源素材仍待导入） | 当前为明确 `PRODUCT-DECISION` 的 Form/Effect/Feedback 计划，不新增伪 FSDB 表 | `ms-morph`、`ms-effect`、`ms-combat-number`；已接入但不构成 CMS079 素材闭包 |

## 9. 已知内容闭包边界

CMS079 WZ → FSDB 验证不是“全客户端无损转换”证明。现有报告记录：

- dangling UOL；
- cycle；
- 未解析 Canvas decode；
- converter omission；
- 少量 Avatar look 闭环不能推广为所有装备和动作均完整。

组件和 Adapter 的错误语义必须能区分这些内容问题，不能为了画出画面而静默补默认值。

## 10. 设计检查清单

新增或修改 FSDB 字段前确认：

1. 它是否是来源内容事实，而不是当前运行时状态；
2. 是否有 CMS079/WZ/导入来源可追溯；
3. 缺失与空值是否可区分；
4. 是否保持逻辑资源 namespace，而不是物理路径；
5. 是否会把组件 ABI 反向固化进内容库；
6. 是否有 validator、fixture 和真实内容审计；
7. 是否需要更新 `content/adventure_design.md` 作为 FSDB 规范。

## 11. M8.1 怪物源内容

122 张已发布地图引用的 68 种 CMS079 怪物存于四个独立表：

| FSDB namespace | 内容键 | 说明 |
| --- | --- | --- |
| `struct.mob.Mob` | `mob.<mobId>` | `String.wz/Mob.img` 原名、`Mob.wz/info` 原属性、画布链接链及身体框缺口计数。 |
| `group.mob.Placement` | `map.<mapId>` | `Map.wz/life` 中 `type=m` 的原始放置行。仅有怪的 87 张地图写文件；没有该文件表示原始地图没有怪物行。 |
| `group.mob.ActionFrame` | `mob.<mobId>` | 动作、原帧名、Canvas 原属性、尺寸、资源 key 与 `bodyRectStatus`。保留非连续帧名。 |
| `resource.Mob` | `mob/<artworkId>/<action>/<frame>` | 解码 PNG，`link` 指向同一画布时共享资源。 |

`group.mob.Placement` 的 `sourceIndex` 是原始 `life` 中混合 NPC/怪物列表的位置，不是怪物专用行号，也不是运行时刷新顺序。`bodyRectStatus=source-absent` 表示原画布没有 `lt/rb`；不能把 Canvas 尺寸或不透明像素推导的矩形当作原始游戏身体框。动物园五种怪物有 39 个这类可行动作帧，模板 `gameplayBodyRectStatus=source-incomplete`。M8.2 已把绘制、来源矩形接触／目标判定、测试伤害、反应和死亡接入产品运行时，并通过 `resource.MobPack` 进入 PWA 白名单；完整巡逻／追逐 AI、掉落和 EXP 仍未启用。来源缺失的身体框继续 fail closed。

逐行原始 WZ 比对、源文件哈希、生成内容哈希与验证记录见 [M8.1 证据](../../design/roadmap/M8.1-MOB-CONTENT-IMPORT-EVIDENCE.md)。

## 12. M8 三技能、Morph 与反馈来源资源计划

**本节仍是 CMS079 来源素材的待导入合同，不是已有 FSDB namespace 清单，也不是 M8.2 运行时未完成声明。** M8.2 已使用明确产品决定和已核对的 OpenMS/GMS062 行为完成可运行 Form、效果和反馈；由于目标版素材闭包缺失，它们没有被回填成新 FSDB 事实。M8.1 的四表、内容哈希与验收范围保持原样。未来来源内容完成审计、导入和打包后，应形成独立 manifest 与 Evidence；当前实现边界见 [M8.2 最终 Reconciliation Evidence](../roadmap/M8.2-RUNTIME-RECONCILIATION-EVIDENCE.md)。

### 12.1 定向源范围

| 内容族 | 定向审计输入 | 必须保留的事实 | 候选消费产物 |
| --- | --- | --- | --- |
| 三个玩家技能 | CMS079 Skill／String；参考入口为超级变身 `5121003`、金手指 `5121004`、潜龙出渊 `5121001` | 原始 ID、名称、等级分支、动作名、形态引用、伤害行/触发相关源参数、link／UOL 与缺失分类 | 选定等级的执行定义与呈现输入；不含当前 cast 或随机结果 |
| Morph 身体 | 由目标版技能引用解析的 Morph 模板 | 实际形态 ID、动作、帧、origin、delay、引用链及能力/移动源属性，记录真实消费者与未恢复字段语义 | Form/Movement 适配输入与独立形态 Sprite Clip |
| Mob 反应与攻击条件 | 已导入 Mob/ActionFrame 及对应原件 | `pushed`、动作时长、攻击触发字段、运动类型与显式缺失；不得默认补齐 | 受击、攻击和物理模块的定义，组件只消费投影结果 |
| 技能视觉序列 | 三技能实际可达的效果分支 | 完整分支路径、帧顺序、来源 delay／alpha／origin／位置提示及缺失情况 | 有界的 render-ready 效果 Clip 与资源引用 |
| MISS／伤害字形 | 目标版实际使用的反馈资源族 | 字形身份、尺寸、origin、排列所需源信息、变体与缺口 | 数字组件需要的字形目录；不生成伤害数值 |
| 名称／血条样式 | 已导入的同版名称及实际存在的样式资源 | 文本、源样式字段与缺失情况 | nameplate 内容；程序化绘制样式另标产品策略 |

新表名和资源 namespace 在导入实现中确定，并同步更新 `content/adventure_design.md`；这里的内容族名称不能被客户端当作已经存在的读取路径。资源可使用应用逻辑 `namespace/key/contentVersion`，由显式数据库绑定补齐当前资源 client 所需 `databasePath`，详见[共享合同](../ms-components/FIELD-PAINT-UNIT-ABI-DRAFT.md)。Renderer 不读取原始 WZ 或沿业务表自行查技能／装备关系。

### 12.2 不能省略的三技能核对

- 中文名称、ID、等级选择、Morph 引用与性别形态映射以 CMS079 源记录核对；OpenMS／邻近版本的 `1001/1101` 等入口不自动成为本项目内容事实。
- 潜龙出渊应把实际存在的 `tile` 等分支纳入清单；金手指应核对 `mob` 等目标相关分支。分支被通用提取器编译，不证明其运行时锚定、重复或播放规则已经确定；具体消费关系由技能呈现定义记录。
- 超级变身不预设存在独立 `Skill/effect`；持续 Morph 身体与可能存在的转换效果分别核对。
- 身体动作、形态动作、技能效果、命中效果、数字字形分属不同内容输入。怪物自身 `hit1` 帧不替代独立命中特效。
- 核对真实伤害行数、攻击触发与显示延迟的来源；多行数字不能取代逐行伤害定义，显示延迟不承担业务命中时间。当前保护、反应期限、随机结果和测试计数属于运行时，不导入为源字段。
- 金手指资格需要核对超级变身来源状态及 Morph 能力，不能用“有 Morph 图片”代替。源 `speed/jump/superman` 等字段按实际消费者恢复，不因名称猜无敌，也不未经核对就统一忽略。
- 保留非连续帧名、link／UOL、缺失 delay 与缺失身体框；不能把 OpenMS 的缺省 timing、图片边界或其他版本画布当成 CMS079 源值。

受击、逐行伤害、Morph 资格和反馈时序的已核对来源见[证据索引](../references/M8-COMBAT-AND-FORM-SOURCE-EVIDENCE.md)；其中 OpenMS 代码事实与 GMS062 原指令不自动升级成同版内容事实。

### 12.3 来源素材导入与发布完成条件（M8.2 之后）

1. 为三个技能固定源文件哈希、选定等级及每个可达分支，输出逐项支持／缺失／未消费诊断；Morph 和字形资源包含在同一可追踪闭包中。
2. 逐项核对身体／Morph 动作映射、帧资源引用、origin、timing 与别名；来源缺失保留可区分的状态。
3. 在独立输出目录生成新内容，与来源重新对账后发布；不通过修改 M8.1 manifest 掩盖其原范围。
4. 扩展 PWA 白名单、内容包、离线缓存与资源收集；FSDB 中可读不等于当前浏览器构建已经包含。
5. 生成新 manifest／Evidence，分别记录内容闭包和实际渲染验证。测试结果策略、形态剩余时间、数字值与有效命中计数留在运行时或测试配置，不写入源内容表。
