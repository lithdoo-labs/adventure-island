# 实现对齐参考：CMS079、GMS v62 重编译与 OpenMS

> **用途：实现研究与交叉核对，不是代码移植清单。** Adventure Island 的目标版本仍是 CMS079；只有本地 CMS079 逆向台账中已经验收的声明才能标为 `CMS079-PROVEN`。GMS v62 重编译工程和 OpenMS 只能生成假设、补充命名并展示可行实现，不能单独或联合替代目标版本证据。

## 1. 固定参考

| 标签 | 固定来源 | 主要用途 | 不能证明 |
| --- | --- | --- | --- |
| `CMS079-PROVEN` | [`research/source-of-truth`](../../research/source-of-truth/README.md)；内容审计见 [M8.0](../roadmap/M8.0-MOB-CONTENT-AUDIT-EVIDENCE.md) 与 [M8.1](../roadmap/M8.1-MOB-CONTENT-IMPORT-EVIDENCE.md) | 目标版本的控制流、数据、数值、资源事实和已闭合行为 | 未在 `claims.csv`/`evidence.csv` 中闭合的行为；WZ 字段存在也不能单独证明运行时语义 |
| `GMS062-RECOMP-REFERENCE` | [`colemancda/MapleStory-v62-Decomp@e7e4ca7`](https://github.com/colemancda/MapleStory-v62-Decomp/tree/e7e4ca75337fbb9581127614f7de8b6bfa83e4be) | 更接近目标时代的原客户端函数、调用关系、类形状、Wizet DLL 边界和 parity 方法 | CMS079 的同址、同数值或同行为；整个 v62 客户端已完成、已独立构建或全部通过 parity |
| `OPENMS-REFERENCE` | [`tensorfish/openms@07994de`](https://github.com/tensorfish/openms/tree/07994de02756356e3e025e3aca9e79433898d2c8) | 可运行的场景、动画、物理、Camera、Portal 和内容管线组织方式 | 原客户端内部结构；CMS079/GMS062 的数值、时序或协议事实 |

固定提交是复核边界。后续上游变更必须先单独审计，再更新本文件；不得在设计或代码注释中只引用会漂移的 `main`。

## 2. 实测访问入口（2026-12-02）

本节区分“公开固定入口”“当前工作站只读检出”和“仓库内权威资料”。本机绝对路径不是产品 ABI；可复现文档和代码注释应优先写仓库相对路径与固定 commit。外部仓库只能放在 gitignored 的 `.work/references/`，不得作为 submodule、vendor 目录或运行时依赖提交。

### 2.1 OpenMS 逆向资料与实现代码

公开固定入口：

- 源码固定提交：[`tensorfish/openms@07994de`](https://github.com/tensorfish/openms/tree/07994de02756356e3e025e3aca9e79433898d2c8)；
- 原客户端/Ghidra 证据页：固定源码 [`docs/client-evidence.md`](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/docs/client-evidence.md)；渲染站点入口为 [`docs.openms.dev/client/client-evidence`](https://docs.openms.dev/client/client-evidence)。固定源码用于复核，站点可能随 `main` 更新；
- 实现专题入口：仓库内 `client/src/rendering/`、`client/src/physics/`、`client/src/world/`、`client/src/character/`；详细固定文件见 [OpenMS 开发参考](./OPENMS-DEVELOPMENT-REFERENCE.md)；
- 许可证：固定提交中的 [`LICENSE`](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/LICENSE)，GPL-3.0。

当前 Windows 工作站已经存在 detached、干净的只读检出：

```text
.work/references/openms
HEAD = 07994de02756356e3e025e3aca9e79433898d2c8
origin = https://github.com/tensorfish/openms.git
```

主要本地入口为 `.work/references/openms/docs/client-evidence.md`、`.work/references/openms/docs/ghidra-physics-motion/`、`.work/references/openms/docs/ghidra-quests/` 和 `.work/references/openms/client/src/`。证据页提到的 `ghidra-client/` 原始日志目录不在当前固定公开检出中，因此不能把它列为本地可访问输入。若本地检出缺失，只允许恢复固定提交：

```powershell
git clone --filter=blob:none https://github.com/tensorfish/openms.git .work/references/openms
git -C .work/references/openms switch --detach 07994de02756356e3e025e3aca9e79433898d2c8
```

### 2.2 GMS v62 客户端重编译研究工程

公开固定入口：

- 源码固定提交：[`colemancda/MapleStory-v62-Decomp@e7e4ca7`](https://github.com/colemancda/MapleStory-v62-Decomp/tree/e7e4ca75337fbb9581127614f7de8b6bfa83e4be)；
- 工程/输入哈希说明：[`README.md`](https://github.com/colemancda/MapleStory-v62-Decomp/blob/e7e4ca75337fbb9581127614f7de8b6bfa83e4be/README.md)；
- 函数状态：[`PROGRESS.csv`](https://github.com/colemancda/MapleStory-v62-Decomp/blob/e7e4ca75337fbb9581127614f7de8b6bfa83e4be/PROGRESS.csv)；
- 重编译层级与计划：[`PLAN.md`](https://github.com/colemancda/MapleStory-v62-Decomp/blob/e7e4ca75337fbb9581127614f7de8b6bfa83e4be/PLAN.md)；
- 行为比对方法：[`docs/PARITY.md`](https://github.com/colemancda/MapleStory-v62-Decomp/blob/e7e4ca75337fbb9581127614f7de8b6bfa83e4be/docs/PARITY.md)。

当前 Windows 工作站已经存在 detached、干净的只读检出：

```text
.work/references/maplestory-v62-decomp
HEAD = e7e4ca75337fbb9581127614f7de8b6bfa83e4be
origin = https://github.com/colemancda/MapleStory-v62-Decomp.git
```

主要本地入口为 `README.md`、`PROGRESS.csv`、`PLAN.md`、`docs/SURVEY.md`、`docs/PARITY.md`、`src/lifted/` 与 `tools/ghidra/`。若本地检出缺失，只允许恢复固定提交：

```powershell
git clone --filter=blob:none https://github.com/colemancda/MapleStory-v62-Decomp.git .work/references/maplestory-v62-decomp
git -C .work/references/maplestory-v62-decomp switch --detach e7e4ca75337fbb9581127614f7de8b6bfa83e4be
```

固定提交根目录没有 `LICENSE` 或 `COPYING`。因此本文称其为“公开可读的重编译研究工程”，不把“GitHub 可访问”误写成已经明确授权的开源许可证；只允许阅读、建立文件/地址级引用和独立实现，不复制、vendor、链接或发布其派生代码。

### 2.3 CMS079 当前逆向资料

仓库内的权威入口始终是 [`research/source-of-truth`](../../research/source-of-truth/README.md)。实现者应先读取 `claims.csv`、`evidence.csv`、`gaps.csv`、`issue-crosswalk.csv` 和 `documents.csv`，再按其中登记的文档进入 `research/result/` 或 `research/task/`。`research/result/` 的单篇报告不能绕过台账自行升级结论。

当前 Windows 工作站实测存在以下 gitignored、只读输入：

```text
.work/task-001/extracted/冒险岛online/
  MapleStory.exe + 目标 DLL；MapleStory.exe SHA-256
  5d280cf1c5663e925104736e73e5715a5a529d25420babf410cc411b37940f4d

.work/m8-wz/冒险岛online/
  Map.wz, Mob.wz, Morph.wz, Skill.wz, String.wz, TamingMob.wz
  Skill.wz SHA-256 = c23c1409ec801c89b5bbc13308014c202efbfb3002efb4da7f33359f0430323f
  Morph.wz SHA-256 = e9461b90aae1a46e1f41b527a1232974408b8bbb802a5df36868df10f24efe90
  String.wz SHA-256 = 76aa28a540296c91633f097c9429caa2f16e0f7d0a8d9d0f449192ec51abc510
```

`MapleStory.exe`、DLL、WZ 与启动器只能作为静态只读输入；禁止执行、修改或提交。M8.1 的三个技能先从 `.work/m8-wz/冒险岛online/Skill.wz`、`Morph.wz` 和 `String.wz` 重新提取，并把源文件哈希、WZ 节点路径、显式缺失、帧顺序、origin 与 delay 写入新的 Evidence；不得读取已删除 M8 分支的派生代码或把旧输出当作权威。

[`docs/cms079-shared-inventory.md`](../../docs/cms079-shared-inventory.md) 中 `/shared/CMS079/...` 是 2026-11-04 Linux runner 的历史只读路径，当前 Windows 工作站不存在该挂载。`research/README.md` 曾记录的 `E:\ghidra-projects`、`E:\t055-decompiled` 与 `E:\vm-store` 在当前工作站也不存在；它们只能按历史报告中的来源身份引用，不能写成当前可访问入口。

### 2.4 可达性验证与失败处理

开始研究前先运行：

```powershell
git -C .work/references/openms rev-parse HEAD
git -C .work/references/maplestory-v62-decomp rev-parse HEAD
git -C .work/references/openms status --short --branch
git -C .work/references/maplestory-v62-decomp status --short --branch
Test-Path -LiteralPath '.work/task-001/extracted/冒险岛online/MapleStory.exe'
Test-Path -LiteralPath '.work/m8-wz/冒险岛online/Skill.wz'
Test-Path -LiteralPath '.work/m8-wz/冒险岛online/Morph.wz'
Test-Path -LiteralPath '.work/m8-wz/冒险岛online/String.wz'
```

commit 不一致、检出有修改、原始输入缺失或哈希不符时，必须停止该来源的提升使用并记录 `SOURCE-UNAVAILABLE`/`SOURCE-MISMATCH`；不得自动退回浮动 `main`、搜索结果摘要、旧分支输出或第三方镜像。

## 3. 权威顺序与冲突处理

实现某项行为时按以下顺序取证：

1. 先查 `research/source-of-truth/claims.csv`、`evidence.csv`、`gaps.csv`。已经闭合的 CMS079 证据优先于所有跨版本参考。
2. CMS079 尚有缺口时，可用 GMS v62 重编译工程定位候选类、函数、状态机和调用点，再回到 CMS079 二进制或运行时材料独立验证。
3. OpenMS 用于比较模块边界、数据流和工程实现；其中的常数、tick、碰撞、深度、AI、技能或协议值一律不直接提升为目标版本事实。
4. GMS v62 与 OpenMS 即使一致，也只形成跨版本假设。没有 CMS079 独立证据时，落地方案必须标为 `PRODUCT-DECISION`，并记录可替换点和回归测试。
5. 三方冲突时，不做多数表决：保留 CMS079 已证结论；否则保持 gap，或明确批准 Adventure Island 自己的产品行为。

证据和实现承担不同职责：目标版本证据回答“原版做了什么”，LoomRealm 合同回答“权威状态如何传输和投影”，产品决策回答“证据不完整时本项目选择什么”。

## 4. GMS v62 客户端重编译工程的使用边界

固定提交 `e7e4ca75337fbb9581127614f7de8b6bfa83e4be` 将 GMS v62 EXE 和 Wizet DLL 的静态提升代码、Ghidra 工程、工作清单与 parity harness 公开出来，并在 README 中固定原始输入文件哈希。它是原客户端派生的研究材料，比服务端模拟器更适合辅助定位客户端怪物、场景、输入、网络和渲染控制流。

但该仓库不是已经闭合的独立客户端源码：

- `build.sh` 仍需要仓库外的 Win32/D3D8/Winsock host runtime 和用户自备的原始专有文件；
- GMS v62 EXE 的 raw C 层为 8,854 个反编译函数，其中 6,915 个标为可编译；`RAW-src` 只表示语法编译通过，不表示行为正确；
- 1,904 个调用目标仍以未指定参数的声明放宽，寄存器参数尚待审计；
- `PROGRESS.csv` 的 `TODO`、`RAW-src`、`PARITY-*`、`MATCH-*` 是函数级状态，不能把少量 parity 结果推广到整个客户端；
- v62 与 CMS079 存在版本、区域和内容差异，地址、类布局、opcode、常数及资源分支都必须重新核对。

采用规则：

- 设计引用至少记录固定 commit、模块、函数地址或文件、`PROGRESS.csv` 状态以及对应 CMS079 claim/gap；
- `MATCH-*`/`PARITY-*` 可作为较强的 v62 自身证据，`RAW-src` 仅作导航，`TODO`/draft 不得承载实现结论；
- 如从 v62 获得命名或结构假设，代码与文档必须标记 `GMS062-RECOMP-REFERENCE`，直到 CMS079 独立闭合后才可改标 `CMS079-PROVEN`；
- 当前 GitHub 仓库未声明可检测的开源许可证，因此只研究公开事实和行为，不复制、vendor 或链接其中源码。

固定入口：

- [README 与输入哈希](https://github.com/colemancda/MapleStory-v62-Decomp/blob/e7e4ca75337fbb9581127614f7de8b6bfa83e4be/README.md)
- [PROGRESS.csv](https://github.com/colemancda/MapleStory-v62-Decomp/blob/e7e4ca75337fbb9581127614f7de8b6bfa83e4be/PROGRESS.csv)
- [重编译计划与验证层级](https://github.com/colemancda/MapleStory-v62-Decomp/blob/e7e4ca75337fbb9581127614f7de8b6bfa83e4be/PLAN.md)
- [Parity harness 说明](https://github.com/colemancda/MapleStory-v62-Decomp/blob/e7e4ca75337fbb9581127614f7de8b6bfa83e4be/docs/PARITY.md)

## 5. OpenMS 的使用边界

OpenMS 固定在 `07994de02756356e3e025e3aca9e79433898d2c8`，对应 GMS083 相关的公开实现。它适合回答“一个可运行客户端如何拆分模块和更新状态”，不适合回答“CMS079 原版的精确行为是什么”。场景排序、动画对象复用、Camera、固定步长、Portal 事务等专题入口与具体禁用项见 [OpenMS 开发参考](./OPENMS-DEVELOPMENT-REFERENCE.md)。

采用规则：

- 引用时记录 commit、文件路径、相关函数/行为和对应 CMS079 claim/gap；
- 只把结构和工程经验标为 `OPENMS-REFERENCE`；任何数值都必须另有 CMS079 证据，或明确标为 `PRODUCT-DECISION`；
- OpenMS 使用 GPL-3.0。本项目不复制、vendor 或链接其源码，只研究公开行为和工程结构。

## 6. CMS079 当前逆向资料的使用边界

`research/source-of-truth` 是 CMS079 逆向结论的唯一权威基线：

- `claims.csv` 记录声明、状态和等级；
- `evidence.csv` 记录源文件哈希、地址、指令/数据和复现信息；
- `gaps.csv` 记录尚未闭合的静态或运行时问题；
- `issue-crosswalk.csv` 连接研究缺口与运行时问题；
- `documents.csv` 区分当前、历史、已替代和冻结文档。

证据等级 `A/B/C/D/R` 与闭合状态必须原样引用，不能因为实现测试通过或跨版本资料吻合而擅自升级。专题任务文档和生成报告用于复现过程；若它们与 `source-of-truth` 冲突，以台账为准并先修正台账，不在设计文档中自行挑选结论。

内容证据与运行时证据必须分开：CMS079 WZ 能证明字段、资源、顺序及显式缺失，不能单独证明 AI、生成、碰撞、伤害或技能时序。M8.1 中动物园五种怪物的 39 帧 `lt/rb` 缺失继续保持 `source-absent`；任何跨版本矩形都不能回填成 CMS079 原始数据。

原始客户端、WZ 和其他专有文件继续留在 gitignored 工作目录；仓库只提交允许发布的派生台账、脚本、清单和独立实现。

## 7. 功能实现的引用模板

每个新的行为切片在设计、Evidence 或 PR 说明中至少记录：

```text
功能问题：<需要实现或判定的行为>
CMS079：<claim/gap/evidence ID；状态与等级>
GMS062-RECOMP-REFERENCE：<commit；模块/地址/文件；PROGRESS 状态；仅在使用时填写>
OPENMS-REFERENCE：<commit；文件/函数；仅在使用时填写>
采用结论：<CMS079-PROVEN | PRODUCT-DECISION>
差异与降级：<版本差异、未证项、关闭的能力>
验证：<确定性测试、回归、真实运行或 parity 入口>
```

若没有 CMS079 闭合证据，`采用结论` 不得填写 `CMS079-PROVEN`。若实现临时采用跨版本行为，必须有单独开关或清晰替换边界，不能污染 FSDB 源事实。

## 8. M8 怪物阶段的对齐重点

怪物全链路的逐项分析、函数入口、证据边界、禁用清单和研究门统一见[怪物运行时三源对齐分析](./MOB-RUNTIME-ALIGNMENT-ANALYSIS.md)。本节只保留使用顺序；实现或取证不得跳过该专题中的来源分类。

M8.2 及后续怪物运行时应优先按以下问题使用三方资料：

1. 从 CMS079 台账和 WZ 审计确定内容事实、现有 gap 与不能推断的范围；
2. 在 GMS v62 重编译工程中定位 Mob 状态、移动控制、Foothold/飞行约束、受击、死亡和技能调度的候选调用链，并记录每个相关函数的状态；
3. 用 OpenMS 比较运行时模块边界、更新循环和渲染投影，但不复制其 AI、碰撞框、伤害或 cadence 常数；
4. 只有在功能要求 CMS079 parity/联机兼容、与目标证据冲突或无法安全实现时，才回到 CMS079 做地址、调用点、字段和运行时取证；其他无法闭合的部分作为显式 `PRODUCT-DECISION` 或保持禁用；
5. 先建立无战斗或关闭不完整能力的安全切片，再逐项开放碰撞、伤害和技能，禁止用 PNG 边界或跨版本数据伪造 39 个缺失身体框。

这套对齐只提高研究效率，不改变 M8.1 的结论：内容已经导入，怪物运行时尚未完成。

R3 已批准具体停止条件和 M8.2a 范围，见 [M8.2 怪物运行时来源采用决策](../architecture/M8.2-MOB-RUNTIME-SOURCE-ADOPTION.md)。`G42`–`G49` 继续记录 CMS079 原版等价缺口，但不再整体阻塞无战斗静态呈现；任何实现 Evidence 必须同时说明采用的产品决策和仍禁用的能力。
