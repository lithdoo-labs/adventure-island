# M8 本地 Codex 开发交接

> **归档状态：2026-12-01。** 本文记录 M8.2a1 启动时的分支与操作约束；A1 及 M8.2a2–e 现已连续完成，当前结果见 [M8.2 完整实施 Evidence](./M8.2-COMPLETE-RUNTIME-EVIDENCE.md)。下文的“待实施”和“下一片”描述仅保留历史上下文，不再是现行任务入口。
> 本文负责分支、阅读顺序和启动方式；实现范围以 [M8.2a1 任务卡](./tasks/M8.2a1-FIELD-RENDER-PUBLISHER.md) 为准，M8 后续依赖以[路线图 §3.2](./IMPLEMENTATION-ROADMAP.md#32-m8-的现行实施切片)为准。

## 1. 分支与基线

仓库：[`lithdoo-labs/adventure-island`](https://github.com/lithdoo-labs/adventure-island)。以下提交和差异数量是本次整理时的快照，开始开发时仍须 fetch 后核对；不要按本文强行回退已经前进的分支。

| 分支 | 整理时基线与角色 | 后续使用方式 |
| --- | --- | --- |
| `main` | `8a25922a43d623b718f1b6f1f8b002737ce9643c`；当前集成基线 | 本次整理不移动 main；尚未合并的 M8 设计不能假定已经在 main 中 |
| `review/m8.2-monster-runtime-design` | 核心设计提交 `073f0efc707efbd3cfeeb1318c5bd6de5d224d9f`，本轮继续加入交接说明与任务卡；对应 draft [PR #71](https://github.com/lithdoo-labs/adventure-island/pull/71) | 继续承载设计审阅与本轮文档整理 |
| `feat/m8.2a1-field-render-publisher` | 从包含本文及任务卡的交接提交建立；初始不含新的运行时代码 | 本地 Codex 的首个实现分支；已有后续提交时先读差异再继续 |
| `feature/m8-monsters-hit-skill-effects` | `f656e491f43a2a484c38f57d59974ae5570d80b5`；相对上述 main 为 ahead 1 / behind 7，独有提交是早期 M8.0 审计 | 保留为历史参考，不作为当前设计之后的新开发起点；不依据分支名称自动合并、删除或重置 |
| `feat/shared-pwa-publisher` | 另一个开放 PR [#65](https://github.com/lithdoo-labs/adventure-island/pull/65) | 与本轮 M8 交接分开，保留现状 |

固定 LoomRealm gitlink 为 `ab47fcb0b6b5ac9e20bf455a7efb55e201f7263e`。本任务使用该版本已提供的 RenderDomain 合同，不升级子模块或平台接口。这里的设计提交固定研究和决策来源；本轮交接提交还包含开发入口，不能只取旧设计 SHA 后就认为任务卡已经存在。

## 2. 在本地安全取得开发起点

先查看仓库根、实际适用的 `AGENTS.md`、`git status`、当前分支、remote、submodule 和 `git worktree list`。本次远端目录中未发现 `AGENTS.md`，本地执行时仍应遵守实际存在的指引。

确认 remote 指向本仓库后，先核对远端引用，只 fetch 实际存在的设计或实现分支。使用实际 remote 名；下面仅示意 remote 为 `origin` 且两条引用都存在的情况：

```bash
git fetch origin review/m8.2-monster-runtime-design feat/m8.2a1-field-render-publisher
```

若设计 PR 已合并且源分支删除，从仍存在的实现分支或已合并的集成分支取得文档，对照交付时的最终交接提交及相关文件差异确认完整性。不能仅因原分支不存在或 squash 后旧提交不是祖先就判定缺少设计，也不因此自动合并 main。

后续根据本地状态选择工作区：

| 本地情况 | 处理 |
| --- | --- |
| 工作区干净，目标本地分支不存在 | 从已核对的远端实现分支建立本地 tracking branch |
| 同名本地分支存在 | 检查 ahead/behind、提交图和已有实现；只有可以安全快进时才快进，不用 reset 覆盖独立提交 |
| 有无关未提交改动 | 保持原工作区，优先在独立 worktree 中开发；不自动 stash、clean 或丢弃文件 |
| 已有与 A1 相关改动 | 先理解已有工作并尽量接续；不能为追求干净工作区而忽略或覆盖它们 |
| 目标分支已在另一个 worktree 使用 | 核对那个工作区是否合适；必要时从已确认的基线建立另一个具名分支，说明实际路径和分支 |
| 远端分支已有新提交，或设计 PR 后来合并 | 查看实际祖先关系、差异和任务卡内容；squash 后 SHA 不同不能单独作为文档缺失依据，也不默认合并 main |
| 指定基线或任务卡无法取得 | 完成能做的只读核查并报告具体阻塞；不要从缺少设计的 main 猜测实现 |

不得使用强制推送、强制移动已有分支或破坏工作区的命令来“整理”。本轮默认交付到**本地 git 提交**；推送、创建实现 PR、合并和部署留待后续明确要求。

## 3. 文档职责与必读顺序

| 顺序 | 文档 | 用途 |
| --- | --- | --- |
| 1 | [M8.2a1 实施任务卡](./tasks/M8.2a1-FIELD-RENDER-PUBLISHER.md) | 本次要修复的行为、代码入口、四项验收和提交条件 |
| 2 | [M8 总体设计](../architecture/M8-RENDER-AND-SKILL-RUNTIME-DESIGN.md) | 了解主体、技能、形态、场景和发布状态的关系，重点 §3、§7–9 |
| 3 | [Field 投影管线](../architecture/FIELD-PROJECTION-PIPELINE.md) | 重点 §8.3–8.4、§11；明确 update/replace 和跨图 authority 安装边界 |
| 4 | [LoomRealm 运行时与渲染架构](../architecture/LOOMREALM-RUNTIME-AND-RENDERING.md)及固定子模块实际代码 | 核对 RenderDomain、只读 replica、WebProjector 与 PWA executable 的真实合同 |
| 5 | [M8 来源证据](../references/M8-COMBAT-AND-FORM-SOURCE-EVIDENCE.md)、[来源采用决策](../architecture/M8.2-MOB-RUNTIME-SOURCE-ADOPTION.md) | 后续受击、技能、Morph 的约束；A1 不重复展开战斗恢复研究 |
| 6 | [路线图 §3.2](./IMPLEMENTATION-ROADMAP.md#32-m8-的现行实施切片) | A1 完成后的依赖顺序；不把其它切片自动加入本次范围 |

实际代码决定“已实现什么”；设计和任务卡决定“本片应达到什么”；来源证据说明“为什么这样设计及哪些仍未知”。出现不一致时先定位证据和调用链，修正必要的局部衔接并记录差异，不把候选设计或静态阅读直接记成运行时通过。

当前 `task/dev/README.md` 描述另一套远端设计 PR 自动执行流程。本交接用于本地 Codex，任务卡放在 `design/roadmap/tasks/`，不修改或触发该自动化目录。

## 4. 本次做什么，之后做什么

**首片 M8.2a1：Field 呈现发布一致性。** 现有玩家位置、深度、Avatar 与 Camera/Portal 的发布缓存并未统一维护完整树。先修复成功 update 后再 replace 会回退旧值的集成缺口，再接入会频繁增删节点、替换身体的 M8 能力。A1 必须产出代码与验证，不能只添加接口、计划或更多设计说明。

随后按路线图推进：M8.2a2 接入 Mob 与主体基础；M8.2b 接入三技能内容和超级变身；M8.2c 接入金手指与潜龙出渊；M8.2d 接入双向受击与数字；M8.2e 完成三次死亡与场景完整性验收。各片继续使用同一 Field 权威和发布路径。

既定范围保持：超级变身 `5121003`、金手指 `5121004`、潜龙出渊 `5121001`；只用 MISS／随机 1–100 数值提供器与第三次被接纳正伤害致死作为测试替代。三次按伤害行应用计数，同一多段 cast 可以达到三次；玩家保护、怪物反应、物理、技能资格和形态生命周期依据已核来源设计。

M8 固定键位也已确定：Controls `west`（键盘 C / 标准手柄西键）切换超级变身；`east`（键盘 X / 标准手柄东键）请求金手指；`north`（键盘 V / 标准手柄北键）请求潜龙出渊。后两个仅超级变身状态下有效，其中潜龙的变身门槛是本项目产品决定。一次性请求只消费 `controls.event` 的非重复 down edge，Movement 仍消费 `controls.state`。不新增用户改键、不改 Controls v1 ABI、不直接监听 DOM 键盘事件。

A1 仍只做 Field 发布一致性，不实现这些技能绑定或建立占位 FormState；West 在 M8.2b 实施，East/North 在 M8.2c 实施。

## 5. 可复制的本地 Codex 提示词

下列提示词可以在项目目录直接使用。本轮交付消息还会提供最终交接提交 SHA；如使用该 SHA，以它和实际文件内容核对基线，不能用分支名称代替核查。

```text
请在当前 adventure-island 项目中继续开发，实际完成 M8.2a1：Field 呈现发布与缓存一致性。

仓库是 lithdoo-labs/adventure-island。
目标分支是 feat/m8.2a1-field-render-publisher。
设计分支是 review/m8.2-monster-runtime-design，对应 PR #71。
核心设计基线是 073f0efc707efbd3cfeeb1318c5bd6de5d224d9f；
本次起点还必须包含后续加入的这两份文档：
- design/roadmap/M8-LOCAL-CODEX-HANDOFF.md
- design/roadmap/tasks/M8.2a1-FIELD-RENDER-PUBLISHER.md

先读取适用的 AGENTS.md，确认仓库、remote、工作区改动、本地/远端分支、
worktree 和 LoomRealm 子模块状态。核对 remote 及引用后 fetch 实际存在的相关分支；
若设计分支已合并删除，核对实现分支或集成分支中的完整文档及其差异。
不要假定 main 已包含尚未合并的设计和任务卡，也不要为了启动而合并 PR。
工作区有无关改动时优先使用独立 worktree；已有相关工作先检查并接续。
保留已有提交，不自动 reset、clean、stash、强制移动分支或默认 rebase。
同名分支已被占用或有独立提交时，选择安全工作区或另一个具名实现分支。

读完交接说明与 A1 任务卡，再按其中的阅读顺序核对代码和平台合同。
先给简短执行计划，随后直接实施；不要停在分析、计划或只修改文档。
只做 A1，不展开 Mob、Morph、技能或战斗状态机，不升级 LoomRealm。

统一维护最后成功提交给 RenderDomain 的完整应用投影。覆盖已有位置、
深度、Avatar、Camera、viewport、Back/Obj flow、隐藏 Portal 发布路径。
使用真实 attrs/data set/remove 语义，覆盖 root、嵌套节点与错误边界。
候选和可能抛错的派生先完成，Domain 成功后才推进投影和发布去重缓存；
跨图成功 replace 后才安装准备好的新 authority。保留 scene epoch/token
隔离及既有失败清理，不新增第二套 Render Store、ACK 或游戏权威。

按任务卡验证：update 后同图结构替换不回退；交错更新及 remove 不丢失；
update/replace 失败不推进成功缓存或目标 authority；成功跨图后旧工作失效。
至少一组集成测试实际应用变化并断言最终树，不能只数 update 调用次数。
查看当前 package.json 和 CI，执行定向测试、根 npm test 及必要的 PWA
bundle 验证；按真实环境记录结果。不要虚报未执行检查或扩大成整轮 soak。

完成后更新本片任务状态和真实实施证据，运行 git diff --check。
只暂存本次相关文件，保存本地 git 提交，无需为本地提交再次确认。
本次不自动推送、不创建 PR、不合并、不部署。M8.2a1 任务不得顺带实现 West/East/North 技能绑定；后续 b/c 必须复用现有 Controls consumer 和固定逻辑按键，不修改 LoomRealm Controls ABI。
可自行解决的实现和测试问题继续处理；确有阻塞时说明具体原因及保留的工作。
最后报告实际工作区/分支、改动行为、四项验收结果、测试结果与未验证项、
本地提交 SHA，以及下一片 M8.2a2 的入口。
```

## 6. 本轮交接完成边界

本轮只整理分支、文档入口和首片实施任务；未改变运行时代码、LoomRealm gitlink、内容资源或历史 Evidence。文档检查和分支核验不代表 M8.2a1 已完成，更不代表全部 M8 或正式 ABI 通过。实施后应建立有实际命令与结果的新 Evidence，再更新路线图状态。
