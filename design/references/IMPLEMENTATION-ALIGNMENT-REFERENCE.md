# 实现对齐参考：CMS079、GMS v62 重编译与 OpenMS

> **用途：实现研究与交叉核对，不是代码移植清单。** Adventure Island 的目标版本仍是 CMS079；只有本地 CMS079 逆向台账中已经验收的声明才能标为 `CMS079-PROVEN`。GMS v62 重编译工程和 OpenMS 只能生成假设、补充命名并展示可行实现，不能单独或联合替代目标版本证据。

## 1. 固定参考

| 标签 | 固定来源 | 主要用途 | 不能证明 |
| --- | --- | --- | --- |
| `CMS079-PROVEN` | [`research/source-of-truth`](../../research/source-of-truth/README.md)；内容审计见 [M8.0](../roadmap/M8.0-MOB-CONTENT-AUDIT-EVIDENCE.md) 与 [M8.1](../roadmap/M8.1-MOB-CONTENT-IMPORT-EVIDENCE.md) | 目标版本的控制流、数据、数值、资源事实和已闭合行为 | 未在 `claims.csv`/`evidence.csv` 中闭合的行为；WZ 字段存在也不能单独证明运行时语义 |
| `GMS062-RECOMP-REFERENCE` | [`colemancda/MapleStory-v62-Decomp@e7e4ca7`](https://github.com/colemancda/MapleStory-v62-Decomp/tree/e7e4ca75337fbb9581127614f7de8b6bfa83e4be) | 更接近目标时代的原客户端函数、调用关系、类形状、Wizet DLL 边界和 parity 方法 | CMS079 的同址、同数值或同行为；整个 v62 客户端已完成、已独立构建或全部通过 parity |
| `OPENMS-REFERENCE` | [`tensorfish/openms@07994de`](https://github.com/tensorfish/openms/tree/07994de02756356e3e025e3aca9e79433898d2c8) | 可运行的场景、动画、物理、Camera、Portal 和内容管线组织方式 | 原客户端内部结构；CMS079/GMS062 的数值、时序或协议事实 |

固定提交是复核边界。后续上游变更必须先单独审计，再更新本文件；不得在设计或代码注释中只引用会漂移的 `main`。

## 2. 权威顺序与冲突处理

实现某项行为时按以下顺序取证：

1. 先查 `research/source-of-truth/claims.csv`、`evidence.csv`、`gaps.csv`。已经闭合的 CMS079 证据优先于所有跨版本参考。
2. CMS079 尚有缺口时，可用 GMS v62 重编译工程定位候选类、函数、状态机和调用点，再回到 CMS079 二进制或运行时材料独立验证。
3. OpenMS 用于比较模块边界、数据流和工程实现；其中的常数、tick、碰撞、深度、AI、技能或协议值一律不直接提升为目标版本事实。
4. GMS v62 与 OpenMS 即使一致，也只形成跨版本假设。没有 CMS079 独立证据时，落地方案必须标为 `PRODUCT-DECISION`，并记录可替换点和回归测试。
5. 三方冲突时，不做多数表决：保留 CMS079 已证结论；否则保持 gap，或明确批准 Adventure Island 自己的产品行为。

证据和实现承担不同职责：目标版本证据回答“原版做了什么”，LoomRealm 合同回答“权威状态如何传输和投影”，产品决策回答“证据不完整时本项目选择什么”。

## 3. GMS v62 客户端重编译工程的使用边界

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

## 4. OpenMS 的使用边界

OpenMS 固定在 `07994de02756356e3e025e3aca9e79433898d2c8`，对应 GMS083 相关的公开实现。它适合回答“一个可运行客户端如何拆分模块和更新状态”，不适合回答“CMS079 原版的精确行为是什么”。场景排序、动画对象复用、Camera、固定步长、Portal 事务等专题入口与具体禁用项见 [OpenMS 开发参考](./OPENMS-DEVELOPMENT-REFERENCE.md)。

采用规则：

- 引用时记录 commit、文件路径、相关函数/行为和对应 CMS079 claim/gap；
- 只把结构和工程经验标为 `OPENMS-REFERENCE`；任何数值都必须另有 CMS079 证据，或明确标为 `PRODUCT-DECISION`；
- OpenMS 使用 GPL-3.0。本项目不复制、vendor 或链接其源码，只研究公开行为和工程结构。

## 5. CMS079 当前逆向资料的使用边界

`research/source-of-truth` 是 CMS079 逆向结论的唯一权威基线：

- `claims.csv` 记录声明、状态和等级；
- `evidence.csv` 记录源文件哈希、地址、指令/数据和复现信息；
- `gaps.csv` 记录尚未闭合的静态或运行时问题；
- `issue-crosswalk.csv` 连接研究缺口与运行时问题；
- `documents.csv` 区分当前、历史、已替代和冻结文档。

证据等级 `A/B/C/D/R` 与闭合状态必须原样引用，不能因为实现测试通过或跨版本资料吻合而擅自升级。专题任务文档和生成报告用于复现过程；若它们与 `source-of-truth` 冲突，以台账为准并先修正台账，不在设计文档中自行挑选结论。

内容证据与运行时证据必须分开：CMS079 WZ 能证明字段、资源、顺序及显式缺失，不能单独证明 AI、生成、碰撞、伤害或技能时序。M8.1 中动物园五种怪物的 39 帧 `lt/rb` 缺失继续保持 `source-absent`；任何跨版本矩形都不能回填成 CMS079 原始数据。

原始客户端、WZ 和其他专有文件继续留在 gitignored 工作目录；仓库只提交允许发布的派生台账、脚本、清单和独立实现。

## 6. 功能实现的引用模板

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

## 7. M8 怪物阶段的对齐重点

怪物全链路的逐项分析、函数入口、证据边界、禁用清单和研究门统一见[怪物运行时三源对齐分析](./MOB-RUNTIME-ALIGNMENT-ANALYSIS.md)。本节只保留使用顺序；实现或取证不得跳过该专题中的来源分类。

M8.2 及后续怪物运行时应优先按以下问题使用三方资料：

1. 从 CMS079 台账和 WZ 审计确定内容事实、现有 gap 与不能推断的范围；
2. 在 GMS v62 重编译工程中定位 Mob 状态、移动控制、Foothold/飞行约束、受击、死亡和技能调度的候选调用链，并记录每个相关函数的状态；
3. 用 OpenMS 比较运行时模块边界、更新循环和渲染投影，但不复制其 AI、碰撞框、伤害或 cadence 常数；
4. 只有在功能要求 CMS079 parity/联机兼容、与目标证据冲突或无法安全实现时，才回到 CMS079 做地址、调用点、字段和运行时取证；其他无法闭合的部分作为显式 `PRODUCT-DECISION` 或保持禁用；
5. 先建立无战斗或关闭不完整能力的安全切片，再逐项开放碰撞、伤害和技能，禁止用 PNG 边界或跨版本数据伪造 39 个缺失身体框。

这套对齐只提高研究效率，不改变 M8.1 的结论：内容已经导入，怪物运行时尚未完成。

R3 已批准具体停止条件和 M8.2a 范围，见 [M8.2 怪物运行时来源采用决策](../architecture/M8.2-MOB-RUNTIME-SOURCE-ADOPTION.md)。`G42`–`G49` 继续记录 CMS079 原版等价缺口，但不再整体阻塞无战斗静态呈现；任何实现 Evidence 必须同时说明采用的产品决策和仍禁用的能力。
