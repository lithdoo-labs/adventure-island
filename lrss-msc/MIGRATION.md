# World Travel 工程迁移

> 2026-12-12 修复更新：原默认 PWA 已恢复，组件位于根级 MSC，原运动内核接入 LRSS。自编玩法试验已封存，不参与产品或验收。最新状态见 [修复记录](REPAIR-20261212.md)；下方旧试验描述和命令不代表当前实现。

> 2026-12-12 核查纠正：撤回此前“三批完成 / 约 80%”结论。MSC 组件抽取与原游戏行为迁移未完成，并发现已复现缺陷；当前状态以 [完整核查](AUDIT-20261212.md) 为准。下文仅保留历史阶段记录，不作为迁移验收。

日期：2026-12-11。状态：目录与配置迁移已完成；原有内容摘要阻塞已在后续阶段修复，最新构建与验证见 [内容基线记录](CONTENT-BASELINE.md)。

## 项目边界

根目录为 lrss-msc 项目。设计文档和最小内容候选暂留 `lrss-msc/`；游戏 npm workspace 位于 `projects/world-travel/`。游戏包名、appId 和发布 URL 保留 Adventure Island 标识，目录调整不改变产品身份。

游戏入口、android、apps、components、content、design、docs、glm-work、libs、research、scripts、subsystems、systems、task、test、tests 以及旧游戏 DESIGN.md 已整体迁入。历史研究和验收资料按游戏相对布局保留；其固定提交链接仍指向历史版本。LoomRealm 子模块迁入游戏目录，gitlink 版本保持 069ae58ec8ce11bbbc15a10ad9919d8c0d395d59。

根目录管理 npm workspace、锁文件、Git 属性及 GitHub workflows。原游戏 npm 命令在根目录转发，实际工作目录与输出均属于游戏。游戏内部已有相对引用保持其布局，Git HEAD 文件读取改为游戏相对路径；迁移提交前构建器仍可读取 HEAD 中的原 gitlink。

LRSS 候选 JSON 的源路径已更新，Git blob 身份与既有摘要保留。sourceCommit 仍代表迁移前来源提交，应按 gitBlobSha 查找固定来源；工作区 path 是当前定位。先前发现的 12 条 LRSS SHA-256 不匹配问题属于后续内容闭包工作。

## 目录迁移阶段的验证与环境（历史记录）

迁移完整性核对：10,408 个移动对象的 Git blob 保持不变；7 个运行/校验文件有预期路径调整，原跟踪文件无遗漏。7 份 workflow YAML 解析通过。

根 workspace 与独立框架依赖已安装。Windows core.autocrlf 会改变游戏按字节校验的内容输入，本轮增加 `.gitattributes` 固定文本 LF，并恢复工作副本的 LF 字节。M8.7 本地归档从原工作区只读复制到隔离目录，复制前核验固定 SHA-256；没有修改原工作区归档。

已验证：根 workspace 依赖安装、LoomRealm 框架及 Controls 构建、地图实例/缓存专项 23/23、游戏入口/表现清单/TWA 专项 14/14、备份测试 9 通过/1 平台跳过；LRSS 本地文档链接均存在。完整 Node 回归共 557 项：479 通过、27 失败、51 跳过，耗时约 358 秒。失败集中于普通攻击源摘要准入，另有四图投影耗时超预算；不能宣称全量回归通过。跨图目标加载、取消准备、失败恢复和水图返图用例已通过。

当前 PWA 构建被原分支内容准入阻塞：`content/test-hub/back-layout.json` 的 Git 原始字节 SHA-256 为 `81d554fb5c6230accd568b173b320f934ea55cb04f56e322752dd016e4ed33bc`，清单期望 `b3c575b04f1876161902304ffe39a4f183a5e3976c07f0dbfabd17ab1ef7a2c3`。怪物普通攻击源码核验也拒绝 `mob.3000006.jsonl`，已确认工作区文件与迁移前 HEAD 字节一致。这些失败需要单独重建来源与采用依据，不能仅改期望摘要绕过门禁。

Issue Agent 测试在本机临时目录创建 Git 仓库失败（16 项），转换测试存在 Windows 日志文件占用失败（1 项）。Linux CI 尚未执行，浏览器安装、启动及部署均未宣称通过。目录迁移不代表 LRSS 通用 Runtime 已完成。

本地日志位于仓库 `.work/migration-*.log`；构建输入和依赖未提交。

## 后续阶段更新

上述内容摘要失败已确认为 10 个历史输入的 CRLF 字节合同，并恢复原审核摘要。PWA 构建和包核验现已通过。原始失败记录保留作迁移过程证据，当前状态以 [内容基线记录](CONTENT-BASELINE.md) 为准。

## 后续

目录迁移、LRSS 源摘要修正与 Map/Mob 静态可重复导出已落地。接下来先完成 Avatar/Morph/玩家技能资源闭包与 Spawn 身体净空定义，再贯通最小 Handler/Avatar/Map/Slot/Mob 运行链、跨图与快照、表现 sidecar 和单个 MobSkill 控制样例。游戏浏览器跨图与完整回归的剩余验收见内容基线记录，不能用静态导出通过替代运行时验收。

2026-12-12 后续：普通 Avatar/技能内容已补齐，根 `src/` 的最小无绘制运行链与独立宿主已实现；最新边界见 [运行样例](RUNTIME-PILOT.md)。游戏目录继续使用原实现，尚未替换为 LRSS。

2026-12-12 客户端阶段：游戏新增 `apps/lrss/` 实验入口，已消费根 LRSS Runtime 并复用既有资源缓存、地图绘制和 Avatar 排版。原 PWA 与实验客户端并存；未迁移的完整游戏能力及整体进度见 [客户端验收](CLIENT-PILOT.md)。

2026-12-12 绳梯阶段：普通 Avatar 的抓绳、攀爬、悬停和跳离已接入。童话村—井口真实键盘往返通过，客户端和独立示例已移除定位依赖。下一阶段转向单个 MobSkill/Reaction；详见 [绳梯验收](ROPE-PILOT.md)。
