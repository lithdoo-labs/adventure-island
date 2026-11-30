# 怪物运行时三源对齐分析：CMS079、GMS v62 重编译与 OpenMS

> **状态：M8.2 研究基线，2026-11-30。** 本文分析当前可获得资料中的怪物内容加载、生成、控制、动作、移动、碰撞、伤害、状态、死亡、奖励、协议与渲染链路。它不声明 Adventure Island 已实现怪物运行时，也不批准新的组件或数据 ABI。
> **现行实施导航：** 本轮已扩展三技能、玩家 Morph、测试受击和三次死亡范围，见 [来源采用决策](../architecture/M8.2-MOB-RUNTIME-SOURCE-ADOPTION.md) 与 [M8 总体设计](../architecture/M8-RENDER-AND-SKILL-RUNTIME-DESIGN.md)。阶段顺序仅在 [路线图 §3.2](../roadmap/IMPLEMENTATION-ROADMAP.md#32-m8-的现行实施切片) 维护；下面的来源分析和 R1–R3 结果保留其证据层级。
> **定向复核补充：** [M8 受击、技能与变身源码证据](./M8-COMBAT-AND-FORM-SOURCE-EVIDENCE.md) 记录本轮已直接核到的 OpenMS 实现与 v62 原指令。新增结论不改写历史 Evidence；正文中的现行设计指引按该证据纠正。

## 1. 结论先行

目前没有任何一个来源可以单独回答“CMS079 怪物运行时完整行为是什么”：

- **CMS079 本地资料**是目标版本唯一权威。它已经闭合 122 张地图中的怪物内容来源、部分世界排序和若干相邻机制，但尚未闭合 `CMob`/MobPool 生命周期、控制权、移动包、攻击、受击、状态和死亡协议。
- **GMS v62 重编译工程**来自相邻年代的原客户端，保留大量匿名 RAW 函数。它可以用于候选导航；本轮还经 lifted 原指令独立核到了玩家正负受击保护、条件性闪灰／表情／冲量及金手指的超级变身资格。局部静态证据不等于“已语义恢复的完整怪物源码”，但也不能一概降为只有导航价值。
- **OpenMS**已经形成一套可运行的怪物工程链路，适合参考模块边界、确定性更新、服务器权威和渲染投影；但其中同时存在 GMS083 原客户端恢复行为、Cosmic 服务端参考、现代伤害规则和 OpenMS 自己的产品策略，不能整体平移为 CMS079 行为。

因此，M8.2 的正确前置工作不是立即照抄某一套 AI，而是把每项行为放进以下四种结论之一：

1. `CMS079-PROVEN`：已由 `research/source-of-truth` 闭合；
2. `FSDB-FACT`：只证明 CMS079 内容中存在某字段或资源；
3. `CROSS-VERSION-HYPOTHESIS`：由 v62/OpenMS 帮助定位、仍需在 CMS079 独立复证；
4. `PRODUCT-DECISION`：目标证据不足时由 Adventure Island 明确选择，并保持可替换与可测试。

## 2. 固定来源与证据标签

### 2.1 固定版本

| 来源 | 固定版本 | 本文用途 |
| --- | --- | --- |
| CMS079 台账 | [`research/source-of-truth`](../../research/source-of-truth/README.md) 当前工作区 | 目标版本声明、证据、缺口和文档状态的唯一权威 |
| CMS079 M8 内容 | [`mob-import-manifest.json`](../../research/result/m8/mob-import-manifest.json) | 地图、放置、模板、动作帧、PNG 和显式缺失事实 |
| GMS v62 | [`colemancda/MapleStory-v62-Decomp@e7e4ca7`](https://github.com/colemancda/MapleStory-v62-Decomp/tree/e7e4ca75337fbb9581127614f7de8b6bfa83e4be) | 相邻版本原客户端函数体、字符串、地址和 parity 方法 |
| OpenMS | [`tensorfish/openms@07994de`](https://github.com/tensorfish/openms/tree/07994de02756356e3e025e3aca9e79433898d2c8) | 完整工程链路、GMS083 恢复记录和明确标记的本地策略 |

外部仓库仅用于研究公开事实。引用固定提交，不复制、vendor 或链接其源代码进入本项目。GMS v62 仓库当前未检测到明确许可证；OpenMS 是 GPL-3.0 项目，后续实现必须保持独立实现边界。

### 2.2 本文使用的细分标签

| 标签 | 含义 | 可否直接决定实现 |
| --- | --- | --- |
| `CMS079-PROVEN` | CMS079 台账中已登记并达到对应闭合状态的声明 | 可，但仍不等于 ABI 已批准 |
| `CMS079-NAVIGATION` | CMS079 的历史任务报告、atlas、字符串或候选地址 | 不可；只用于继续取证 |
| `FSDB-FACT` | CMS079 WZ 经审计导入后实际存在或显式缺失的数据 | 可决定内容读取，不可自动赋予运行时语义 |
| `GMS062-RAW` | v62 匿名反编译体或 `RAW-draft`/`RAW-src` | 不可仅凭名字、可编译状态或反编译伪变量赋予语义；需核对具体分支 |
| `GMS062-INSTRUCTION-CHECKED` | RAW 与 lifted 指令交叉核对的局部静态结论 | 可作为明确的跨版本采纳依据；不是完整运行 parity 或 CMS079 证明 |
| `GMS062-PARITY` | v62 工程中函数级 parity/match 结果 | 只证明 v62 自身，仍需处理 62→79 差异 |
| `OPENMS-CODE` | 固定 OpenMS 提交中实际读取的实现及测试断言 | 可记录工程行为并显式采纳；仍须区分本地政策与原客户端归因 |
| `OPENMS-RECOVERED` | OpenMS 文档明确追溯到其 GMS083 原客户端地址/资源的行为 | 不可直接升级为 CMS079；可指导复证 |
| `OPENMS-SERVER-REFERENCE` | OpenMS 依据 Cosmic 等服务端资料实现的行为 | 不可作为原客户端或 CMS079 事实 |
| `OPENMS-POLICY` | OpenMS 明确选择的 AI、时序、随机、复活或产品规则 | 不可直接采用，除非另立 `PRODUCT-DECISION` |

两个跨版本来源相互吻合，也只能提高候选优先级，不能合成 `CMS079-PROVEN`。

## 3. 怪物端到端职责图

怪物功能不是单个 Renderer，而是六个边界清晰的阶段：

```text
CMS079 WZ / FSDB 内容
  ├─ 模板：属性、动作、帧、origin、lt/rb、攻击资源、技能引用
  └─ 放置：mapId、sourceIndex、id、x/y、fh、cy、rx0/rx1、f、hide、mobTime
          ↓
运行时实例池 / 生成协议
  ├─ 唯一实例身份、generation、HP/MP、控制者
  └─ spawn / remove / respawn / map transition
          ↓
权威模拟
  ├─ 动作状态机与定时
  ├─ 地面/飞行移动和 foothold 约束
  ├─ AI、仇恨、技能与攻击选择
  └─ 受击、状态、死亡、奖励事务
          ↓
可复制状态
  ├─ position/facing/action/frame/elapsed
  ├─ hp/phase/status/generation
  └─ presentation events
          ↓
Renderer 投影
  ├─ 资源驻留、动画、翻转、透明度、名称/血条
  └─ 世界排序；不得反向决定 HP、碰撞、AI 或动作
```

Adventure Island 现有 LoomRealm 原则要求 Subsystem 持有业务权威，Renderer 只投影副本。OpenMS 的当前在线架构印证了这种拆分可行，但不能据此断言 CMS079 原客户端或服务端也采用相同内部类边界。

## 4. CMS079 当前已经确定的事实

### 4.1 M8.1 内容闭包

[`mob-import-manifest.json`](../../research/result/m8/mob-import-manifest.json) 固定了以下 `FSDB-FACT`：

- 122 张已发布地图，其中 87 张存在怪物；
- 2,133 条怪物放置记录；
- 68 种怪物模板；
- 1,888 条动作帧；
- 1,819 张唯一 PNG；
- 内容闭包 SHA-256：`29b68fef8d3a355011f456a0984d14b17d3e7870fb2c716f90ea0df0d8900bdf`。

模板目前保留：

- `mobId`、名称、`artworkId` 和 link 链；
- `bodyAttack`、等级、HP/MP、速度、物理/魔法攻击与防御、命中、回避、EXP；
- `pushed`、HP/MP recovery、元素属性、boss、飞行/召唤/移除等源字段；
- 可用动作名及模板级身体框完整性。

动作帧目前保留：

- 动作名、帧号、宽高与稳定资源引用；
- `origin`、`delay` 和源中实际存在的 `lt/rb`、`head` 等属性；
- `bodyRectStatus`，明确区分源矩形和源缺失。

放置目前保留：

- `sourceIndex`、类型、模板 ID、`x/y`；
- `mobTime`、朝向 `f`、`hide`；
- `fh`、`cy`、`rx0/rx1`。

这些字段的存在不自动证明其运行时解释。例如 `mobTime` 是源值，不足以自行推导刷新周期；`speed` 是源属性，不足以自行推导每 tick 位移公式；`bodyAttack` 也不定义完整接触伤害准入和保护时序。

### 4.2 39 帧身体框缺失是不可覆盖的源事实

地图 `230000003` 中 `9500200`–`9500204` 五种动物园怪物的 `stand/move/hit1` 共 39 帧没有 `lt/rb`。M8.1 已将帧标为 `source-absent`，模板标为 `source-incomplete`。

这带来四条硬约束：

1. 不得用 PNG 外框、非透明像素边界或别的版本矩形冒充 CMS079 数据；
2. 不得让 Renderer 生成碰撞事实；
3. 在单独产品规则获批前，这五种怪物不得开启依赖身体框的接触伤害和受击判定；
4. 即使以后定义产品 fallback，也必须保留 `source-absent`，并把派生矩形标为不同来源。

### 4.3 世界排序：有可用的目标版本证据，但不是完整怪物公式

台账 `C-097`/`EV-82` 已闭合 gr2d 有序树插入和比较器：主键、payload 链和相等键二级比较已经恢复。`C-099`/`EV-85` 已闭合 CMS079 角色插入键及同一 key space 的多个对象族常数，且指出部分值与 OpenMS/GMS083 假设数值相同。

可采用的结论是：

- 怪物最终应进入同一可比较世界排序空间；
- 不能只按 DOM 插入顺序、世界 Y 或模板 ID 任意排序；
- 仍需从 `EV-85` 的 sibling sites 中独立确认哪一个公式和偏移属于 Mob，再把该公式标为怪物专用 `CMS079-PROVEN`。

在 Mob site 未单独闭合前，不能把 OpenMS 的 grounded/flying depth 常数直接写成 CMS079 怪物规则。

### 4.4 攻击和协议证据的真实边界

台账中现有 Combat A 级声明 `C-035`、`C-039` 证明的是玩家攻击变体选择、RNG writer 及用户对象中的加密 `{random,key}` 对。它们与玩家攻击分派相邻，不证明怪物实例生命期、AI 或怪物伤害公式。

协议方面：

- `C-095` 已追溯协议语料中的数值来源，并静态绑定客户端 `0x20..0x80` 范围的 97 个 message id；
- `protocol-opcodes.csv` 中 `SPAWN_MONSTER=0xEE`、`SPAWN_MONSTER_CONTROL=0xF0`、`MOVE_MONSTER=0xF1`、`MOVE_MONSTER_RESPONSE=0xF2`、`APPLY_MONSTER_STATUS=0xF4`、`DAMAGE_MONSTER=0xF8` 等数值来自 server079.jar 的 server properties；
- 上述怪物 send opcode 均不在已经静态绑定的 `0x20..0x80` 客户端 switch 区间内，因此“服务端属性值存在”不等于“CMS079 客户端对应 handler 已绑定并解析完成”。

历史 [`task050-mob-combat.md`](../../research/result/task050-mob-combat.md) 把 `0xEE..0x103` 多个不同语义 opcode 全部指向相同 leaf 和相同读取序列。该报告未登记为当前 source-of-truth 文档，且其同形结果不足以证明完整 Mob 分派；只能作为待复核导航，不可作为协议实现规格。

历史 [`task046-mob-combat.md`](../../research/result/task046-mob-combat.md) 自身也明确列出：`CMob` 布局/生命周期、怪物 HP 条、buff 对输出的影响和精确 s2c 怪物伤害 opcode 尚未解决。本文保留这些缺口，不以跨版本资料关闭它们。

### 4.5 MobSkill 的 CMS079 导航证据

历史 atlas 在 `FUN_0076fa33` 附近识别到：

```text
Skill/MobSkill.img/%03d/level/%d/affected
Skill/MobSkill.img/%03d/level/%d/tile
```

这能把后续静态工作导航到怪物技能视觉资源管线，但 [`MOBSKILL-PIPELINE.md`](../../research/result/atlas/MOBSKILL-PIPELINE.md) 未进入 source-of-truth 文档登记，不能凭字符串和大函数体推导技能冷却、目标选择、MP 消耗、状态效果或服务端授权。

## 5. GMS v62 重编译工程分析

### 5.1 工程完成度必须按函数理解

固定提交的 [README](https://github.com/colemancda/MapleStory-v62-Decomp/blob/e7e4ca75337fbb9581127614f7de8b6bfa83e4be/README.md) 记录：GMSv62.exe 有 8,854 个反编译函数，其中 6,915 个标为 `RAW-src`、1,939 个标为 `RAW-draft`。`RAW-src` 仅表示能通过 MSVC 7.1 语法编译，不代表参数、寄存器调用约定、对象布局或行为正确。

[PLAN](https://github.com/colemancda/MapleStory-v62-Decomp/blob/e7e4ca75337fbb9581127614f7de8b6bfa83e4be/PLAN.md) 把 Field、mobs、skills、UI windows 和 cash shop 放在 exe leaf subsystems 的后续阶段；C++ 类仍需由 vtable、构造函数和布局逐步恢复。仓库中还保留大量放宽参数声明的调用目标，原 EXE/WZ 和 host runtime 也不包含在仓库中。

所以这份工程的准确描述是“覆盖面很广的原客户端反编译/重编译骨架”，不是“已经完成并命名的 v62 客户端源码”。截至固定提交，未找到足以组成 `CMob`、MobPool、控制器和战斗链路的稳定语义类名集合。

### 5.2 与怪物相关的已定位函数

以下函数均来自 [PROGRESS.csv](https://github.com/colemancda/MapleStory-v62-Decomp/blob/e7e4ca75337fbb9581127614f7de8b6bfa83e4be/PROGRESS.csv)，状态均为 `RAW-draft`：

| 地址/文件 | 大小 | 可直接观察的行为 | 当前边界 |
| --- | ---: | --- | --- |
| [`FUN_0085f495.c`](https://github.com/colemancda/MapleStory-v62-Decomp/blob/e7e4ca75337fbb9581127614f7de8b6bfa83e4be/src/c/gmsv62/FUN_0085f495.c) | 2,208 | 读取 `Map/Physics.img` 的 walk、slip、float、swim、fly、gravity、fall、jump、friction 系列属性 | 只证明 v62 全局物理词汇；尚未闭合怪物控制器具体消费点和数值 |
| [`FUN_006512c0.c`](https://github.com/colemancda/MapleStory-v62-Decomp/blob/e7e4ca75337fbb9581127614f7de8b6bfa83e4be/src/c/gmsv62/FUN_006512c0.c) | 3,055 | 遍历 level，写入每级 `0x5c` 字节记录；部分值乘 1000；读取两个可选资源/几何分支和一个列表 | 字段名、结构类型、调用约定未审定；只能称 MobSkill loader 候选簇 |
| [`FUN_005d92df.c`](https://github.com/colemancda/MapleStory-v62-Decomp/blob/e7e4ca75337fbb9581127614f7de8b6bfa83e4be/src/c/gmsv62/FUN_005d92df.c) | 8,454 | 引用 `fixedDamage`、`onlyNormalAttack` 等技能属性 | 更像技能模板装载候选，不能只凭字符串归为怪物伤害运行时 |
| [`FUN_00651efa.c`](https://github.com/colemancda/MapleStory-v62-Decomp/blob/e7e4ca75337fbb9581127614f7de8b6bfa83e4be/src/c/gmsv62/FUN_00651efa.c) | 1,006 | 引用 `Skill/MCSkill.img` | Monster Carnival 数据，不等同普通怪物 AI |
| [`FUN_00652384.c`](https://github.com/colemancda/MapleStory-v62-Decomp/blob/e7e4ca75337fbb9581127614f7de8b6bfa83e4be/src/c/gmsv62/FUN_00652384.c) | 1,006 | 引用 `Skill/MCGuardian.img` | Monster Carnival Guardian 数据，不等同普通怪物控制器 |

v62 全局符号还保留两个 `Skill/MobSkill.img/%03d/level/%d/...` 宽字符串，lifted 指令在 `0x651BBB`、`0x651C4F` 附近压入对应地址。这与 CMS079 atlas 的路径形状相互呼应，说明它是很有价值的函数指纹；但二者仍然都是跨版本/导航证据，尚未给出 CMS079 技能运行时语义。

### 5.3 物理词汇可以对齐，控制算法不能据此对齐

`FUN_0085f495` 可见的属性包括：

```text
walkForce, walkSpeed, walkDrag
slipForce, slipSpeed
floatDrag1, floatDrag2, floatCoefficient
swimForce, swimSpeed, swimSpeedDec
flyForce, flySpeed
gravityAcc, fallSpeed, jumpSpeed
maxFriction, minFriction
```

这支持后续在 CMS079 中按相同字符串/访问器搜索 Physics loader 和消费者，也能帮助给 OpenMS 的移动模块分类。但它不能证明：

- 哪一种 Mob controller 使用哪组参数；
- `speed` 如何映射到最终速度；
- 地面怪物如何跨 foothold、遇边缘或追逐；
- 飞行目标如何选择、多久重选；
- CMS079 与 v62 的常数完全相同。

### 5.4 正确使用 v62 工程的方法

后续每个候选函数应记录：

1. v62 地址、文件、固定 commit 和 `PROGRESS.csv` 状态；
2. 字符串、常数、调用者、被调者和对象偏移；
3. 是否有函数级 parity，而不是只看全仓编译率；
4. 62→79 在字符串、结构偏移、opcode、资源分支上的差异；
5. 在 CMS079 中独立找到的指令、xref 或运行时观察。

未完成第 5 项时，结论只能是 `CROSS-VERSION-HYPOTHESIS`。

这里的 `CROSS-VERSION-HYPOTHESIS` 限定“映射到 CMS079”的主张，不否定已在 v62 指令中直接观察到的局部事实。2026-11-30 定向复核补充了以下证据：

- `FUN_007ad352` / lifted `chunk_001eb.c`：计时非零拒绝本路径下一次受击；非正伤害写 −1500、正伤害写 +1500；表情、alert 类字段、冲量和技能专属取消分别处理。
- `ptr_0078e9e0` / lifted `chunk_001e3.c`：正负计时每次向零推进 30，普通闪灰仅取正计时；外层调度链尚未完整闭合。
- `FUN_0043f7b6`：Morph ID 存在时不执行普通脸部表情路径。
- `FUN_007b9df7` / lifted `chunk_001ee.c`：金手指相关资格分支同时检查 Morph 能力及技能状态 5121003，不只是检查当前是否显示某个 Morph。

固定链接、原指令地址、来源为空的冲量例外以及未恢复属性名见 [定向源码证据](./M8-COMBAT-AND-FORM-SOURCE-EVIDENCE.md)。本轮 RAW 中不同技能立即数被别名为相同符号的现象说明必须交叉核对；不能由匿名 C 条件直接制定整个技能族的行为。

## 6. OpenMS 内容装载链路

OpenMS 的怪物数据入口主要在 [`client/tools/life-data.js`](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/tools/life-data.js) 和 [`content/src/compile-mob.js`](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/content/src/compile-mob.js)。它提供了目前三源中最完整的“内容事实 → 可执行模板”示例。

### 6.1 link、帧与缺失语义

OpenMS 的装载器：

- 沿 Mob link 链解析实际 artwork，检测循环，并限制最多 32 跳；
- 保存动作、帧、origin、alpha、尺寸和身体矩形；
- Mob 帧没有 `delay` 时返回未知，而不是像 NPC 那样补默认 180ms；
- 任一 `lt` 或 `rb` 不存在时，身体矩形返回 `null`；
- timing 未知时只冻结第一帧用于呈现，不声称已经恢复游戏时序；
- 对有攻击动作的怪物禁止用 appearance replacement 隐式替换资源；
- 编译怪物动作时要求显式身体框，避免以图片尺寸伪造 gameplay geometry。

其中“缺失就保持缺失”和 M8.1 的 `source-absent` 原则一致。这是一种可采用的 fail-closed 工程结构，不是 CMS079 原版在缺框时的行为证明。

### 6.2 攻击内容的支持范围

`mobCombat` 提取：

- `damagedBySelectedSkill` 限制；
- 所有 `attackN` 动作；
- 攻击 MP、magic 标志、`attackAfter`、范围和动作 timing。

OpenMS 只把具备完整范围和 timing 的 type-0 区域攻击标为支持；其他攻击类型不合成 projectile、summon 或虚构几何。这个“能力显式关闭”模式适合 M8.2：FSDB 中有动作或字段，不等于运行时已支持该技能/攻击类型。

## 7. OpenMS 怪物实例与状态机

核心文件是 [`offline-mobs.js`](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/combat/offline-mobs.js)、[`offline-mob-flight.js`](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/combat/offline-mob-flight.js) 和 [`offline-field.js`](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/combat/offline-field.js)。OpenMS 文档明确说明旧 offline client 已移除，当前线上权威位于 server；这些文件仍保留并被服务器共享模拟复用。

### 7.1 创建实例

`createMobs`/`createMob` 将内容模板与地图放置组合成可变实例，主要状态包括：

- 稳定实例、模板和放置身份；
- `hp/mp/maxHP/maxMP`；
- `x/y/facing`、foothold、patrol 范围和移动类型；
- 当前 action、frame/action elapsed、状态阶段；
- body、previous position、速度、recoil；
- aggro、controller、attack/cooldown；
- skill statuses、DOT、recovery；
- death/respawn、opacity、presentation flags。

只有 artwork、正 HP、可用位置/接触条件满足的实例才会激活。地面怪物会把出生 X 限制到有效 foothold 段并投影 Y；controller3 飞行怪物不使用 authored foothold 接触。这个数据形状可作为 M8.2 状态职责清单，但不是拟定 ABI。

### 7.2 每步更新顺序

`stepMob` 的顺序大致是：

1. 保存 previous position；
2. 推进状态计时和出生透明度；
3. 处理死亡/复活分支；
4. 推进 status 与 DOT；
5. 推进 hit deadline、aggro 和 cooldown；
6. 结束 hit/attack 等 pose；
7. 推进地面或飞行运动；
8. 推进恢复计时；
9. 推进动作帧；
10. 重新计算当前身体矩形。

OpenMS 固定按 30ms quantum 更新，Renderer 只 `seek` 到已经决定的 action time。该“固定模拟时钟与渲染时钟分离”的架构可以沿用项目原则；30ms 的目标版本等价仍需 CMS079 证据或明确采纳。`SkillSystem` 还区分推进时间与部分到期检查用的 `wallTime`；不得把本项目现有 20ms tick、丢弃积压或浏览器帧时间自动视为全部动作、保护和形态期限的等价时钟，见 [时间证据 T1–T2](./M8-COMBAT-AND-FORM-SOURCE-EVIDENCE.md)。

### 7.3 OpenMS 明确属于策略的常数

`MOB_POLICY` 中至少下列值不是 CMS079 事实：

- `speed=0` 的基础速度 60 px/s；
- 攻击冷却 2,400ms；
- 被动恢复周期 5,000ms；
- 复活至少 10,000ms；
- 每步最多 32 次状态迁移；
- `mobTime` 只保留、不解释。

此外，单机仇恨准入、确定性随机种子、某些追逐行为和本地 progression 都由 OpenMS 策略拥有。这些数值不得进入 CMS079 数据适配器。

## 8. OpenMS 移动与地形逻辑

### 8.1 移动类型分类

[`mob-movement-metadata.js`](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/combat/mob-movement-metadata.js) 按资源和字段推导：

- 有 fly artwork：type 3，自由飞行优先；
- 有 move+jump：type 2；
- 只有 move：type 1；
- 否则：type 0，静止。

这是一种 OpenMS 分类，不是 CMS079 已证 controller 枚举。M8.2 可以复用“先显式分类再分派控制器”的结构，但 controller 值和准入必须重新证明。

### 8.2 地面怪物

OpenMS 地面控制器：

- 沿当前 foothold 的归一化切线移动；
- 在 `rx0/rx1` 巡逻范围内行走；
- 追逐时仍受连续 foothold 链约束；
- 只跨同层/同组且端点相连的段；
- 遇到断崖停止并转向，不凭空跳过 gap；
- recoil 沿坡面标量距离积分，不能误用世界 X；
- 击退可越过 patrol 边界，但不能越过无支撑 floor end。

这套行为兼顾地图几何与确定性，适合作为产品候选。CMS079 是否允许跨层、跳跃、追逐和边缘掉落，必须逐 controller 取证。

### 8.3 飞行怪物

OpenMS 飞行控制器使用 `flyForce/flySpeed/swimForce/swimSpeed/floatDrag1/baseDrag` 等 Physics 参数：

- 质量取 100，使用目标带和 drag 限速；
- 选择 foothold group/segment 附近的 roaming waypoint；
- 追逐时按目标偏移形成 waypoint；
- 以 180–240 秒 lease 重选目标；
- 使用 midpoint integration；
- 限制地图 bounds，不参与 foothold 碰撞；
- `rx0/rx1` 不限制飞行。

其中 Physics 参数族得到 v62 loader 词汇的跨版本呼应；质量、lease、waypoint 选择、随机种子和具体积分仍不能作为 CMS079 事实。

## 9. OpenMS 攻击、接触与受击链路

### 9.1 玩家攻击选怪

`offline-field.js` 的候选流程是：

- 检查怪物 alive/active、资源/控制 fault、invincible 和 selected-skill 限制；
- 近战用 authored attack rectangle 与当前 mob body 相交；
- 候选按距离稳定排序并限制数量；
- 远程用 ray 与 body 相交，并按距离形成 projectile arrival；
- 命中后先计算授权 damage，再调用 `damageMob`、投影数字和处理 kill。

结构上应保留“选择目标 → 权威结算 → presentation event”三步，不能让 Canvas hit test 直接扣 HP。目标数量、距离公式、projectile 时间和排序规则需要 CMS079 取证。

### 9.2 怪物主动攻击

OpenMS 仅在怪物活跃、非 hit、未被 doom/stun/freeze/seal 等状态阻止、冷却结束且有支持的攻击时尝试：

1. 从 authored attacks 的滚动索引开始选择；
2. 检查攻击 type、MP 和攻击矩形；
3. 进入 attack action，扣 MP，设置 cooldown；
4. 到第一个达到 `attackAfter` 的固定 tick 时只触发一次 impact；
5. 通过统一 incoming-hit 边界向玩家提出伤害。

这种 timing 分层可作为实现结构。攻击选择顺序、冷却、MP 权威、被状态打断规则和 `attackAfter` 精确含义仍需目标版本证据。

### 9.3 身体接触

OpenMS 只有 `bodyAttack===1` 时才使用 swept body 做接触攻击；同一个 incoming-hit boundary 处理保护时间、MISS、伤害、位移和表现。该做法避免高速穿透，也避免把静态图片 overlap 直接当伤害。

对 Adventure Island 的要求：

- 接触检测必须消费 Subsystem 中的 gameplay body，不得消费 PNG bounds；
- 需要定义 previous/current body 的 swept 规则和边缘包含关系；
- 区分本地/服务器授权；重复本地接触保护采用已核正负受击计时语义，不把 MISS 定义成无保护；
- `source-incomplete` 五种怪物必须 fail closed。

### 9.4 怪物被击与击退

OpenMS 将 HP 损失、动作反应和位移分开：

- `pushed` 是是否触发 reaction 的阈值输入，不是免伤；
- 零伤害不能触发 recoil；
- 反应需要 `hit1` artwork，缺失时不合成动作；
- hit deadline 内仍可继续受伤，但不重复启动 recoil；
- 攻击动作中受击会保留 attack pose 和 pending impact；
- 普通 recoil 速度/制动力和 strong recoil 使用不同参数；
- 地面和飞行分别走 foothold 标量与自由空间积分。

OpenMS 文档把其中一部分追溯到 GMS083 地址；玩家普通本地受击 90% 反冲则明确是本地策略，不应混称怪物反应的原版概率。M8.2 逐条采纳已核行为，记录原客户端归因与本地政策，不能整段移植。

### 9.5 玩家受击与逐伤害行处理的补充

本轮直接核读 `OfflineField.applyHitPresentation`、`rejectsHit`、`advanceHitPresentation`，并用 v62 原指令独立确认了正负保护和条件性闪灰。玩家身体动作、表情、alert、颜色、冲量与技能专属取消是不同维度；不能用统一 `hurt` phase、统一动作优先级或“施法一律不中断”代替。

`SkillAttack.resolve` 对 `shot.count` 逐行调用 `damageTarget`。因此当前 M8 的三次测试死亡应按被接受的正伤害应用计数；同一多段施放可达到三次。未播放新受击反应仍能接受正伤害。拒绝死亡后的新伤害，也不要求删除同一已生成批次尚未出现的数字。

数字由 `onSkillDamageLine` 排队，到各行激活时才采样目标当时位置／当前帧几何，之后固定世界锚点。业务伤害行、展示排列和视觉回调不共用授权语义。逐行处理本身不证明原版 MISS 的跨行相关性，随机 MISS／1–100 仍是显式测试提供器。

以上源入口、行区间、测试断言与局限见 [P1–P5、M1–M4、S1–S5 证据](./M8-COMBAT-AND-FORM-SOURCE-EVIDENCE.md)。

## 10. OpenMS 状态、技能与数值公式

[`mob-skill-status.js`](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/combat/mob-skill-status.js) 维护 18 类 slot：

```text
stun, freeze, seal, speed, watk, wdef, mdef, accuracy,
poison, web, showdown, doom, inert, imprint, venom,
sealSkill, ambush, demon
```

主要结构是：

- 每种状态一个 slot，重施替换；
- 依据 boss、元素免疫/抗性、prop 和 duration 判定准入；
- stun/freeze 可取消 pending attack；
- poison/ambush 按秒 tick，并将 HP 下限保持为 1；
- 投影阶段生成修改后的移动、攻击、防御和命中属性；
- Crash 类效果可清除怪物 buff。

状态槽名称、技能 ID 集合和数值都来自 OpenMS 的 GMS083/Cosmic 内容域，不能成为 CMS079 的 schema 枚举。可借鉴的是“源效果 → 状态 slot → projected stats → expiry/DOT”四段结构，以及状态不得直接污染原始 FSDB 属性。

尤其要排除 OpenMS 的伤害公式：[`combat-formulas.md`](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/docs/combat-formulas.md) 明确说明项目按用户选择采用现代公式，并有意替换恢复出的 v83 伤害方程。现代 percentage DEF、IED、final damage、现代暴击和等级缩放只能说明 OpenMS 产品行为，不能用于 CMS079 对齐。

本轮点名的玩家形态需单独处理：OpenMS `SkillForms` 保留普通装备所有权，使用独立 Morph 身体并将形态描述接入移动系统；v62 的金手指资格实际检查 Morph metadata 和 5121003 技能状态。不能只切 render 图片后推断业务能力，也不能仅凭 `superman` 等名字推断无敌。`SkillForms.cancel` 未直接清除 `SkillAttack.shots`，故形态期限与已接纳攻击的生命周期必须分开，不再采用“形态结束取消所有未提交结果”。目标资源和实际消费者的未闭合项见 [F1–F5 证据](./M8-COMBAT-AND-FORM-SOURCE-EVIDENCE.md)。

## 11. OpenMS 死亡、复活、奖励和掉落

### 11.1 死亡与复活

OpenMS 在 lethal hit 后：

- 清除 aggro 和状态；
- 只启动一次 `die1`；
- 关闭 gameplay body；
- 让 authored alpha/action 控制消失呈现；
- 在 `max(10s, death action duration)` 后重置实例并增加 generation。

10 秒和本地重生是 OpenMS policy，不是原服务端行为。CMS079 必须区分 kill presentation、实例 remove、服务端 respawn/new object id，不能因为复用 Renderer 对象就复用业务实例身份。

### 11.2 权威奖励事务

[`server/src/combat-rewards.js`](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/server/src/combat-rewards.js) 使用 generation guard 保证一代怪物只有一个奖励 producer，并把 EXP、任务击杀、family 和 loot escrow 纳入同一 receipt。掉落由 [`field-drops.js`](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/server/src/field-drops.js) 预留容量、生成计划、持久化授权，再发布到 Field。

这是很有价值的服务端一致性模式：

- lethal admission 与奖励只提交一次；
- stale generation 不能重复发奖；
- 掉落发布失败不能留下半完成的持久奖励；
- owner/party/expiry 属于权威状态，不由客户端图像决定。

但 OpenMS 的具体掉落表、EXP 分配、任务、ownership 时间和 Cosmic 参考均不证明 CMS079 服务端行为。M8.2 的首个呈现切片不应偷偷实现奖励系统。

## 12. OpenMS 线上权威、网络副本与渲染

### 12.1 服务器共享实例

[`server/src/field-combat.js`](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/server/src/field-combat.js) 为一个 Field 创建一份共享怪物列表，而不是每个角色各建一份。每个服务器 tick 大致按以下顺序：

1. 所有怪物各推进一次，并选择最近可用 actor；
2. 角色更新 hitbox、技能与 outgoing attacks；
3. 怪物攻击；
4. 角色完成本 tick 表现状态。

命中提交带 Field/generation guard，area recipients 先捕获再提交；输入延迟补偿限制在有限 rewind window。浏览器不能提交伤害数值或 critical 结果，只提交可验证的 action/input。

这些是 OpenMS 服务器权威产品架构。Adventure Island 若先做纯本地单机切片，也应把 authority 接口和 generation 留成可替换边界，不能把 DOM 实例身份当最终网络 object id。

### 12.2 复制状态

OpenMS 向客户端投影的 mob state 包含：

- HP/maxHP、opacity、body/name visibility；
- generation、movement type；
- phase、elapsed time；
- statuses；
- position/velocity 等运动副本。

客户端 [`online/remote-motion.js`](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/online/remote-motion.js) 依据 generation 和 movement type 重置/外推远端运动；[`online/scene.js`](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/online/scene.js) 只消费 mob state 驱动 action、alpha、body/name visibility。generation 改变时不会把旧动作或命中表现泄漏到新实例。

### 12.3 Renderer 与资源驻留

[`offline-mob-renderer.js`](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/combat/offline-mob-renderer.js) 的关键原则：

- 游戏状态与资源对象分离；
- 只为 viewport 附近怪物按需加载模板；
- 限制并发加载并允许远处资源释放；
- 资源 eviction 不重置 HP、位置、动作时间或仇恨；
- Renderer 使用模拟决定的 action/elapsed，不自行推进 gameplay clock；
- spawn/hit/attack/death 是一次性 phase，stand/move 是循环动作。

OpenMS 使用的 flying/grounded depth 常数来自其 GMS083 研究，不能直接写入 CMS079。Adventure Island 应先完成 EV-85 中 Mob key site 的独立分类，再决定世界排序。

### 12.4 协议 schema 与权威提交

[`shared/combat-protocol.js`](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/shared/combat-protocol.js) 把 combat entity、`mobState`、状态名、attack/reward event 和 operation result 做运行时校验；[`server/src/combat-controller.js`](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/server/src/combat-controller.js) 则把浏览器 attack preview 只当 telemetry，由服务器重新准入：

- incoming source 被快照时保存 generation、body、swept body、attack body、aggro 和 status projection；
- 提交前重新检查实例仍存活、仍在 Field 且 generation 未改变；
- 客户端报告的 damage/critical 不成为结算输入；
- 一次权威 operation 的 receipt 决定是否发布 hit/reward；
- kill reward 使用 generation guard 和串行 reward tail，避免重复提交。

这里可借鉴的是“消息 schema、提案、权威提交、结果事件”分层。OpenMS 的 schema 字段、status 枚举和 event 名称属于自己的协议，不能映射成 CMS079 opcode 或 packet grammar。

### 12.5 测试覆盖告诉了什么

固定提交中三个直接相关测试文件合计包含 31 个用例：

- [`offline-mobs.test.js`](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/test/offline-mobs.test.js) 覆盖飞行分类、地面边缘、追逐/仇恨、击退、selected-skill、死亡/复活和 regen presentation；
- [`flying-mob-motion.test.js`](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/test/flying-mob-motion.test.js) 覆盖 roaming waypoint 和 chase lease；
- [`field-combat.test.js`](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/server/test/field-combat.test.js) 覆盖服务器重算、拒绝伪造伤害、projectile action identity、有限 rewind 和 swept body。

这些测试使 OpenMS 自身的行为更易复核，却不把测试 fixture、现代公式或 policy 升级为 CMS079 parity。Adventure Island 后续测试应明确区分：内容闭包、产品规则确定性、CMS079 指令/捕获 parity 和 Renderer 投影回归。

## 13. 三源逐功能对齐矩阵

| 功能 | CMS079 当前状态 | GMS v62 价值 | OpenMS 价值 | M8.2 结论 |
| --- | --- | --- | --- | --- |
| 模板/link/动作/帧 | M8.1 强内容事实 | 可寻找 v62 loader | 完整装载和 fail-closed 示例 | 可以先做纯读取与诊断 |
| `lt/rb` 身体框 | 1,888 帧已审计；39 帧源缺失 | 不可回填 079 内容 | 缺失返回 null | 保持缺失，依赖该几何的碰撞关闭；指定目标测试另标产品策略 |
| 放置 | 2,133 条，字段和顺序已保留 | 可寻找原 actor 构造 | placement→instance 示例 | 可建立稳定 projection identity |
| MobPool/生成/移除 | 未闭合 | 应用于候选定位 | 共享实例+generation 示例 | 从首片建立本地权威实例；不宣称原版 |
| 控制权/移动包 | 未闭合 | 重点寻找 handler/controller | 服务器权威模型 | 必须先定义 authority 边界 |
| 地面移动 | foothold 内容已存在，Mob 算法未闭合 | Physics/控制器候选 | 连续 foothold 产品候选 | 需 CMS079 复证或产品 ADR |
| 飞行/游泳 | 字段/资源可能存在，算法未闭合 | Physics 词汇强导航 | 完整 force/drag 示例 | 不进入第一运行切片 |
| 动作 timing | 帧 delay 是内容事实 | 可寻找状态机 | 固定 tick + action elapsed | 源 timing 与权威动作时间分离；tick／迁移按产品决定，不照搬数值 |
| 玩家选怪/命中 | 玩家攻击相邻证据，Mob receiver 未闭合 | 可追踪 target receiver | rectangle/ray 分层示例 | 不让 Renderer 授权伤害 |
| 怪物主动攻击 | WZ attack 资源不是运行时证明 | MobSkill/attack 候选 | type-0 支持链路 | 首切片关闭主动伤害 |
| 身体接触 | `bodyAttack` 是内容字段 | 玩家正负保护已有局部原指令证据 | swept body 与统一受击入口 | 39 缺框模板 fail closed；MISS 保留保护，不以渲染帧重复接纳 |
| 受击/击退 | `pushed`/hit1 是内容字段 | 玩家条件性冲量已核，CMob receiver 未闭合 | 伤害、反应期限、攻击姿态与运动分离 | 按已核行为采纳；测试数值不删减反应条件，不把期限做成免伤 |
| 状态/MobSkill | 路径和视觉候选，未闭合 runtime | 金手指 Morph 能力＋5121003 资格已核；通用 loader 仍属指纹 | 形态、effect 与攻击队列分离 | 玩家 Morph 按点名范围设计；到期不统一清 shots，通用 MobSkill/status/DOT 后续独立开放 |
| 死亡/复活 | die 资源存在，实例协议未闭合 | 待找 pool remove | 逐伤害行、死亡清理、generation/respawn | 三次被接受的正应用触发测试死亡；同批数字独立收尾，自动复活不随之开放 |
| EXP/任务/掉落 | 内容字段不等于授权 | 客户端不足以证明服务端 | 事务模式示例 | M8.2 第一切片不实现 |
| 世界排序 | 共用 key space 已证，Mob site 待分类 | 可交叉搜公式 | GMS083 depth 候选 | 普通 Mob 采用可替换产品策略；目标原版 gap 保留 |
| 协议 opcode/grammar | server 数值有来源；Mob client binding 未闭合 | 可做相邻版本指纹 | 自有协议仅作架构示例 | 禁止照抄 task050/OpenMS wire |

## 14. 明确禁止直接采用的内容

以下内容不能因为“OpenMS 能运行”或“v62 源码中出现”就进入 CMS079 实现：

- OpenMS 的 60 px/s、2.4s attack cooldown、5s recovery、10s respawn；
- OpenMS 的仇恨时限、确定性 seed、waypoint lease 和本地 AI；
- OpenMS 的玩家普通本地受击 90% 反冲概率；
- OpenMS 的现代伤害、percentage DEF、IED、final damage、暴击和 dodge 规则；
- OpenMS/Cosmic 的技能 ID 表、状态集合、掉落和任务逻辑；
- OpenMS 的 GMS083 depth 常数、地址和 controller 数值；
- v62 `RAW-draft` 中尚未恢复的字段名、结构偏移和函数签名；
- server079.jar properties 中没有 CMS079 客户端 handler 绑定的怪物 opcode grammar；
- `task050` 的整段怪物 opcode→同一 leaf 映射；
- PNG bounds、alpha bounds、其他版本 `lt/rb` 对 39 个源缺失帧的填补。

产品先行采用的行为应在来源采用决策或专门 ADR 中标为 `PRODUCT-DECISION`，配置可替换，并用测试证明不会污染 FSDB 原始事实。本轮三技能、玩家 Morph 与测试结果范围已记录在 [现行采用决策](../architecture/M8.2-MOB-RUNTIME-SOURCE-ADOPTION.md)；这不构成对跨版本技能表或数值规则的整体采用。

## 15. M8.2 前置研究清单

在开始怪物业务代码前，建议把 M8.2 分成研究门和实现门。

### 15.1 R0：冻结本文和来源清单

- 固定三方 commit/台账版本；
- 文档引用固定路径，不引用漂移的 `main`；
- 保持历史 task/atlas 与 source-of-truth 的等级差异。

### 15.2 R1：CMS079 静态闭合

正式缺口已于 2026-11-30 登记为 `G42`–`G49`。后续应直接更新这些条目和对应 claim/evidence，而不是继续在历史报告中追加未经登记的结论：

1. Mob template/link/action/body loader；
2. MobPool add/remove、object id、generation；
3. spawn/control/move/response/damage/status/kill 客户端 dispatch；
4. controller 枚举与 ground/fly 分支；
5. foothold 边缘、跨段、追逐、跳跃和 recoil；
6. attack action、`attackAfter`、body contact 与玩家保护；
7. selected-skill、status、MobSkill visual/runtime 分界；
8. hit/death/name/HP gauge presentation；
9. EV-85 sibling sites 中 Mob 世界 key 的准确分类。

每个闭合项都应进入 `claims.csv`/`evidence.csv`/`gaps.csv`，不能只生成新的孤立 Markdown。

其中 `G42` 保持 `PARTIAL-STATIC`：`EV-85/C-099` 已将 `29991` 常量族列为 Mob 候选，但当前正式 claim 的主体仍是 avatar 公式；在包含函数、对象 holder、controller/state 分支没有独立绑定前，不把候选常量直接升级为 CMS079 Mob 深度公式。`G43`–`G49` 保持 `OPEN-STATIC`。

### 15.3 R2 阶段结果：候选收窄与历史材料纠错

[M8.2 R2](../roadmap/M8.2-MOB-RUNTIME-RESEARCH-R2-EVIDENCE.md) 对两个优先入口增加了可复核边界：

- GMS062 `FUN_005c6499` 与 CMS079 `0x693713` 在 null-safe move holder、`[move+0x238]==3`、`0xC0041F14`、`29991` 公式、render holder `+0xB4` 消费和 `29983`–`29991` 姊妹带上形成精确结构指纹；OpenMS 的 GMS083 `0x00664e35` 又独立记录普通 Mob 的 `29991` 公式。这把 `0x693713` 收窄为 G42 首选候选，但没有 CMS079 构造器/vtable/pool 绑定，仍然只能标为跨版本导航。
- 历史 `task049` 只把 `0xEE`–`0x103` 指向共同 band dispatcher `0x2A6AB0`；`task050` 把同一个 `0x2A6B0F` 合并读取序列复制给不同消息。该结果不能作为逐 opcode handler/grammar，相关 spawn/kill/move/status 伪代码禁止进入实现。G44 的下一步必须从 `0x2A6AB0` 恢复真实 case→callee。
- 目标 `Shape2D.dll` 与 `Gr2D_DX8.dll` 已从原始归档按固定 SHA-256 恢复，研究测试中的 DLL 项重新通过；canonical unpacked EXE 仍缺失，不能用 packed `MapleStory.exe` 代替。

### 15.4 R3 阶段结果：实施采用决策与研究停止条件

[M8.2 R3](../roadmap/M8.2-MOB-RUNTIME-RESEARCH-R3-EVIDENCE.md) 复核了 OpenMS 实例/动作/资源/生命周期代码、GMS062 固定函数状态以及 M8.1 全部动作 timing。以下记录 R3 **当时的首片范围**；现行采用决策已在本轮补充 M8 后续三技能、Morph 和测试受击范围：

- `G42`–`G49` 继续描述 CMS079 parity，不因跨版本一致而关闭；
- M8.2a 不再等待这些缺口全部静态闭合，可用显式 `PRODUCT-DECISION` 开始无战斗静态呈现；
- 协议、AI、combat、status、奖励和 39 帧源缺失身体框相关能力保持禁用；
- 1,888 个动作帧中 1,866 帧有正 delay、22 帧缺 delay。完整动作按源 delay 循环，缺 timing 的动作冻结首帧并诊断，不补默认值；
- 只有要求 CMS079 联机兼容/parity、实现与目标证据冲突、取得能直接关闭缺口的新材料或无法安全实现时，才重新开启目标静态恢复。

这一区分同时避免两种错误：既不把产品实现冒充 CMS079 事实，也不让原版等价研究无限期阻塞独立产品开发。

2026-11-30 的后续产品决定允许指定三技能、持续 Morph、双方 MISS／1–100 反馈及三次有效命中死亡。其输入需要定向 CMS079 Skill／String／Morph 与字形资源审计，具体状态和呈现边界见 [M8 总体设计](../architecture/M8-RENDER-AND-SKILL-RUNTIME-DESIGN.md)。该扩展不改写 R3 Evidence，也不关闭 G47–G49 的原版等价缺口。

### 15.5 按需取证：跨版本指纹与运行时捕获

若未来明确要求 CMS079 parity 或兼容服务端，再从 v62 `Map/Physics.img` loader、MobSkill 字符串簇、候选 vtable/pool 和 packet reader 恢复调用图，并在 CMS079 中独立重定位。若授权运行原客户端与兼容服务端，应采集：

- spawn/despawn/object id/controller handover；
- 静止、巡逻、追逐、边缘、斜坡、飞行；
- attack start/impact/end 和 movement fragment；
- 普通命中、MISS、阈值击退、连续命中保护；
- status apply/cancel、death、remove、respawn；
- name/HP gauge/depth 和离屏再进入。

捕获必须记录客户端哈希、服务端版本、地图、怪物 ID、时间基准和原始 packet；不能用视频观感代替协议/状态证据。该捕获不再是 M8.2a 的前置条件。

## 16. 研究到总体设计与实施的交接

后续实施顺序唯一见 [实施路线图 §3.2](../roadmap/IMPLEMENTATION-ROADMAP.md#32-m8-的现行实施切片)。本文不再维护另一份 a–e 清单，也不将已进入当前 M8 范围的玩家技能、Morph、测试命中与死亡统一推迟到 M8.3+。

[M8 总体设计](../architecture/M8-RENDER-AND-SKILL-RUNTIME-DESIGN.md) 把本研究转换为本项目的状态所有权、内容输入、视觉组件、身份／时钟、世界排序和场景生命周期。任务必须由这些决策推导，并说明其首次建立的基础与后续增加的行为；首片就建立后续沿用的实例身份与动作时间。

各实现切片必须满足：

- 相同内容、初始状态、输入和模拟时钟得到相同结果；
- 资源卸载/重载不改变业务状态；
- `source-absent` 不会被默默补全；
- 不支持的 controller/attack/skill 产生诊断而不是猜测；
- DOM/Canvas/Pixi 不拥有 HP、AI、碰撞、动作迁移或复活；
- 测试名称和 Evidence 不把产品策略写成 CMS079 parity。

本轮特别要求区分 `castId`、`impactId`、目标 generation、真实 `damageLineOrdinal`、反馈计划与 Hit Clip。三次死亡是本地测试致死判据，按目标接受的正伤害应用计数；不能合并为每 cast-target 一次，也不能由展示数字或 Clip 帧数触发计数。反馈可包含同批次致死后仍需出现的已生成数字。研究发现的未消费资源分支进入定向核对清单，组件不能根据路径名称猜测语义。

玩家保护、怪物反应和形态生命周期的状态所有权与具体验收以 [M8 总体设计](../architecture/M8-RENDER-AND-SKILL-RUNTIME-DESIGN.md) 为准；可复核源条目见 [新增源码证据](./M8-COMBAT-AND-FORM-SOURCE-EVIDENCE.md)。只替代数值和测试致死判据，不用统一简化行为代替缺少的实现。

## 17. 复核入口

### CMS079

- [唯一权威研究台账](../../research/source-of-truth/README.md)
- [M8.0 内容审计](../roadmap/M8.0-MOB-CONTENT-AUDIT-EVIDENCE.md)
- [M8.1 内容导入](../roadmap/M8.1-MOB-CONTENT-IMPORT-EVIDENCE.md)
- [M8.1 导入清单](../../research/result/m8/mob-import-manifest.json)
- [M8.2 来源采用决策](../architecture/M8.2-MOB-RUNTIME-SOURCE-ADOPTION.md)
- [M8.2 R3 研究记录](../roadmap/M8.2-MOB-RUNTIME-RESEARCH-R3-EVIDENCE.md)
- [M8 受击、技能与变身源码证据](./M8-COMBAT-AND-FORM-SOURCE-EVIDENCE.md)
- [历史 Mob/Combat 导航](../../research/result/task046-mob-combat.md)
- [需谨慎使用的历史协议报告](../../research/result/task050-mob-combat.md)

### GMS v62

- [工程 README](https://github.com/colemancda/MapleStory-v62-Decomp/blob/e7e4ca75337fbb9581127614f7de8b6bfa83e4be/README.md)
- [重编译计划](https://github.com/colemancda/MapleStory-v62-Decomp/blob/e7e4ca75337fbb9581127614f7de8b6bfa83e4be/PLAN.md)
- [函数状态表](https://github.com/colemancda/MapleStory-v62-Decomp/blob/e7e4ca75337fbb9581127614f7de8b6bfa83e4be/PROGRESS.csv)
- [Parity harness](https://github.com/colemancda/MapleStory-v62-Decomp/blob/e7e4ca75337fbb9581127614f7de8b6bfa83e4be/docs/PARITY.md)

### OpenMS

- [怪物/NPC 内容与运行时边界](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/docs/ingame-life.md)
- [历史 offline combat 与来源分类](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/docs/offline-combat.md)
- [明确替换 v83 的现代伤害规则](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/docs/combat-formulas.md)
- [怪物实例状态机](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/combat/offline-mobs.js)
- [服务器 Field combat 权威](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/server/src/field-combat.js)
- [怪物渲染器](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/combat/offline-mob-renderer.js)

本文按行为记录 OpenMS 的实际实现、v62 的局部原指令事实及尚待导航的部分；CMS079 台账继续限定目标版本已经证明的范围。跨版本采用可以推进实现，但不能抹去版本差异，也不能把明确的原指令证据降为仅有结构参考。
