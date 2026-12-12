# WZ 源构建、双项目 PWA/TWA 与 main 集成交付计划

日期：2026-12-12。状态：计划已制定，尚未开始集成、提交本轮改动、推送、合并或部署。

本计划覆盖从当前隔离工作区到可合入 main 的完整发布链。它不重新打开已验收的 LRSS/MSC 大规模泛化任务，不引入 Boss 战玩法，也不替代历史 D1–D8 的原行为约束。

## 交付目标

1. Git LFS 中固定的 CMS079 WZ 是正式资源构建输入；从 WZ 生成内容、执行准入检查，再构建产品。
2. World Travel 保持原 123 图、玩法、数值、技能时序及提交/回滚顺序；Boss Battle 仅自由市场、基础角色动作、原 NPC，无人物技能和地图怪物。
3. 一个 Pages 站点发布 `/pwa/world-travel/`、`/pwa/boss-battle/`、`/twa/world-travel.apk`、`/twa/boss-battle.apk`，域名根目录提供 `/.well-known/assetlinks.json`。
4. 两个 PWA 可以在同源下分别安装、并发启动、更新和恢复，不互相破坏安装记录或清理对方资源。
5. 两个 APK 可安装、独立共存并打开对应 PWA；World Travel 继续使用原包名与签名以保持升级连续性。
6. 一个完整集成 PR 在验收通过后合入 main；远程部署由独立发布门控制，合并代码本身不隐式切换现有服务。

## 已核实的起点

- 当前工作区：`C:\Users\lithd\.codex\worktrees\isolated-20261211\adventure-island`，分支 `design/lrss-msc`，HEAD `0389d44d7108b3d4c41f50359982bef301fc7fe8`。
- 当前工作区还有未提交的 Boss Battle 初始化及 MSC 共享投影改动。必须先保存为可追溯提交，不能 reset、覆盖或丢弃。框架子模块原有未跟踪测试目录不纳入提交。
- 固定原实现验收基线仍为 `84d6b873cb6504afe65f15163bbeb595d68fb889`，不刷新原实现快照或提高预算。
- 源构建分支：`codex/wz-source-ci`，远端提交 `2e116851f5557b9434eb1773cde52e204381c737`。与当前隔离分支共同祖先为 `1864aa242c60e68051ee1c59b67bed1e4ae7c1f7`，不是当前 HEAD 的祖先。
- `source-assets/cms079/` 已有 17 个 LFS WZ，合计 3,460,348,471 字节。已核实所有远端对象的范围读取与长度，本地完整实体 SHA-256 与清单一致；没有重新全量下载远端对象。
- 源分支的 [CI 48888613340](https://github.com/lithdoo-labs/adventure-island/actions/runs/48888613340)通过了所需 11 个 WZ 的获取、源内容生成、123 图打包、预算和 Chromium 验收、源生成夹具测试及签名 APK 构建。该成功属于旧目录结构，不能替代集成后的验收；APK 上传被跳过。
- 当前 LRSS/MSC 分支未接入上述源构建。Boss Battle 当前仍在构建时读取 World Travel 已准入内容，后续改为读取当次源构建产物。

## 必须保持的边界

- 全程使用现有隔离工作区；其他工作区仅在必要时只读核对，不修改、不整理其未提交文件。
- LRSS/MSC 保持根级共享实现；World Travel 的玩法采用策略留在 `projects/world-travel`，Boss Battle 的内容选择留在 `projects/boss-battle`。
- 不恢复封存的双图试验，不从原始 WZ 中自动启用当前产品未采用的玩法或技能。
- 不把全部 WZ 或全量转换资源发布到 Pages；只发布各产品声明的内容闭包与 APK。
- 不更新验收快照、预算或源哈希来消除失败。发现差异时修复生成器、装配或兼容适配，并保留失败证据。
- 源 WZ、解析器、压缩工具链、产品策略、MSC/LRSS 与输出产物都必须能追溯到确定版本。
- 不改动原 Android 私钥，不生成新密钥冒充既有签名；密钥只通过已授权的签名环境使用，不能进入仓库和发布目录。
- 用户在后续消息“一次性逐步完成以上内容”中要求执行整体交付。本次依次完成本地验收、远程 CI、main 合并与正式发布；不得跳过验收。旧 Docker 服务不下线。

## 阶段与通过条件

### P0 — 保存起点，确定发布身份

交付：保存 Boss Battle 与 MSC 共享函数改动的本地检查点；记录当前证据；从该检查点创建 `codex/wz-pages-delivery` 集成分支，仍使用本工作区。进入集成前刷新远端分支状态并固定实际输入 SHA。

明确配置：最终 HTTPS 域名、两个产品的 appId/路径/名称/Android 包名、签名证书指纹、版本号来源。采用 GitHub 默认域名 `https://lithdoo-labs.github.io`，站点仓库为 `lithdoo-labs/lithdoo-labs.github.io`；不修改自定义 DNS。World Travel Android 包名保留 `ltd.lithd.adventureisland`，Boss Battle 包名另定。最终域名未确定前，可以推进不依赖域名的源构建工作。

通过：检查点可恢复；变更归属清楚；本地构建与现有针对性回归通过；没有混入其他工作区或子模块临时文件。域名、签名与版本身份在 P4 正式打包前确定。

### P1 — 集成已经验证过的 WZ 源构建

交付：迁入 LFS 清单与属性规则、解析器锁定、源生成、准入和可复现环境配置。以重构后的布局处理冲突：组件指向根级 MSC，产品源码指向 `projects/world-travel`，框架仍指向现有固定子模块。不能用旧分支文件整棵覆盖当前目录。

通用的源获取、哈希核验和工具链管理与 World Travel 的产品生成/准入编排分开。已有生成器先复用，不开展与本次交付无关的全面重写。保留已有人工维护项及采用规则的明细；WZ 是资源数据源，不取代项目业务策略。

通过：在独立、可丢弃的输出目录完成一次无生成缓存的 World Travel 构建；WZ 大小与 SHA-256 正确；解析器和 Python/Pillow/zlib 环境锁定有效；生成内容通过既有准入、受保护快照和预算；浏览器可进入原自由市场。原内容差异必须逐项解释，不能自动提升新内容为基线。

### P2 — 同一批源内容构建两个项目

交付：两个项目的构建输入显式接收当次源内容目录与来源清单。第一版共用一次已经验证的源内容生成结果，各项目分别选择其内容闭包，避免重复下载和重复全量转换。World Travel 保持原内容选择，Boss Battle 只选择自由市场、基础 Avatar 与原 NPC。

Boss Battle 去除生产构建对冻结基线包的依赖；冻结包仍可用于测试对照。缓存键包括源清单、解析器/工具链、生成器、产品配置与相关组件版本；命中缓存仍验证清单和输出摘要。

通过：两个安装包均可追溯到同批 WZ 与代码版本；Boss Battle 运行时依赖图不导入 World Travel 产品子系统；唯一地图、无技能/怪物内容检查通过；两个产品的构建、数值/时序对照及内容预算通过。

### P3 — 正式路径、同源安装与更新隔离

交付：World Travel 正式路径改为 `/pwa/world-travel/`；Boss Battle 保持 `/pwa/boss-battle/`。统一校验 manifest 的身份、start_url、scope、资源路径与 Service Worker 注册路径。明确旧 `/pwa/adventure-island/` 的过渡入口及已安装 PWA 的迁移行为。

必须审计同源共享的 IndexedDB、OPFS、安装状态、localStorage 标记与 GC。当前 `collectInstallationGarbage()` 会处理同源 staging/invalid 安装，不能只用不同 Service Worker scope 宣称隔离完成。实现可靠的安装/清理协调或归属隔离，并验证中断和并发路径。若必须修复框架，单独提交、验收并显式更新 gitlink，不直接修改固定依赖产物或绕过 pin 检查。

通过：两应用同时首次安装、一个安装时另一个刷新、一个更新时另一个运行、失败重试、关闭与中断恢复均通过；不存在误删对方 staging 或已提交资源。旧根作用域 Service Worker 交接通过，不以清空存储或换域名掩盖问题。跨域迁移明确说明浏览器数据不会自动迁移。

### P4 — 两个 TWA 与一个完整 Pages 发布包

交付：复用 Android 壳形成两个产品配置或 flavor；各自设置启动 URL、链接路径、图标和名称。World Travel 使用原包名/签名，versionCode 高于已发布版本；Boss Battle 使用独立包名。若改用新的版本号生成方式，不能从比历史版本更小的值开始。

站点目录一次汇总两个 PWA、两个 APK、根级 assetlinks.json 和下载入口。assetlinks 使用 APK 实际签名证书指纹；为隐藏目录启用上传支持。只收录明确允许的发布文件，检查没有 WZ、私钥、源工具目录或测试夹具。生成发布清单记录 Git SHA、WZ 清单摘要、两个 bundleId、APK 摘要和版本号。

新增 Pages 工作流：构建/验收与部署分开，PR 负责无密钥检查，受信分支的任务负责签名与发布。一个工作流上传完整 Pages 站点，禁止两个项目各自部署并覆盖同一站点。保留旧 Docker/Caddy 服务，先将新发布置于默认关闭或手动触发状态；不要在合并过程中意外触发旧发布器。

通过：发布目录根路径、manifest、APK 签名/启动 URL、assetlinks、文件白名单、体积和站点装配测试通过；两个应用在同一个本地站点下完成浏览器测试。Android 真机或等效受支持环境中的安装、共存和升级结果单独记录，不用桌面 Chromium 代替。

### P5 — 集成版本的远程 CI 与发布候选验收

交付：集成分支的完整 CI。至少包含 WZ 获取与校验、一次无生成缓存的内容重建、当前共享框架/MSC 构建、双项目测试、固定原实现差分、预算、真实 Chromium、同源并发回归、签名 APK 与站点产物检查。

CI 路径过滤覆盖 root `lrss/`、`msc/`、源构建脚本、`source-assets/`、两个项目与工作流；不沿用旧根级目录过滤而漏跑。将源生成夹具接入需要真实 WZ 的历史测试；逐项记录仍未覆盖的系统或设备条件，不直接继承旧分支“零跳过”的结论。

通过：同一最终候选提交的必需检查通过，产物身份一致；分支上后续代码修改会使相关验收失效并重跑。保留 CI 日志、内容差分、预算报告、浏览器证据和 APK 签名报告。最终 HTTPS 域名的真实 TWA 验证留到 P6，明确区分“可发布”与“已上线”。

### P6 — 合入 main，再执行独立上线验收

交付：一个面向 main 的集成 PR，包含阶段提交与完整说明。合并前再次核对 main 是否变化；有冲突时在集成分支解决，针对实际差异重跑必要验收。合并后的 main SHA 重新产出或核验其对应发布产物，不能发布无法对应 main 的临时 PR merge-ref 产物。

先完成 main 合并，随后在明确执行发布时配置 Pages/DNS/HTTPS 并发布完整站点。上线检查四个产品路径和根级 assetlinks；验证 Android 真实打开对应 HTTPS 地址并通过 TWA 关联验证，再宣布上线完成。旧入口和旧服务的下线作为独立操作，不随 DNS 或代码合并静默执行。

通过：main 状态与所发布的产物可追溯；两 PWA 冷启动/刷新/更新正常；两个 APK 下载、签名、安装、对应启动与 TWA 验证通过。缺少域名、签名访问或 Android 设备时准确记录阻塞项，不能用构建成功代替上线验收。

## 分支与提交策略

- 继续使用当前隔离目录保存检查点，随后在 `codex/wz-pages-delivery` 集成。
- 对 `codex/wz-source-ci` 做保留来源的整合，针对重命名与路径冲突逐项解决；不直接将两个旧分支依次合入 main 留下中间损坏状态。
- P0–P5 各自形成目的清楚的提交，必要修复归入相关阶段；一个最终集成 PR 完整交付。默认先建 Draft，最终验收后转为可合并。
- 每阶段报告：完成的验收项、实际结果、剩余/未覆盖项、下一阶段。按 P0–P6 有限范围推进，不以临时子任务数量或无依据百分比报告进度。
- 用户可按阶段安排工作；阶段内部连续推进到该阶段通过，不为每个文件、测试或常规冲突反复等待“继续”。

## 回滚与发布连续性

- 保留最后一份通过验收的完整站点产物与发布清单；回滚站点时两个产品及 assetlinks 作为一个经过校验的集合发布。
- Pages 文件回滚不保证已经运行的 Service Worker 会立即切换；必须验证旧会话、下次启动与更新交接。不得以删除用户浏览器存储作为常规回滚手段。
- Android 不保证允许覆盖安装较低 versionCode。需要回退壳行为时，以更高 versionCode、原包名和原签名重新构建修复包。
- main 代码使用明确 revert 提交恢复，避免强推历史。旧 Docker/Caddy 站点保留至新域名和真实 TWA 完成验收。

## 最终交接清单

- 源清单、解析器/工具链锁定、可复现构建命令与产物身份。
- 两项目配置、共用内容构建接口、项目内容闭包与运行时依赖证明。
- 同源安装/GC/Service Worker 的并发、失败与迁移证据。
- 两个签名 APK、根级 assetlinks、完整 Pages 发布产物与大小检查。
- 当前提交的本地/远程验收结果、main PR/提交、实际发布 URL 与 Android 验证结果。
- 旧入口迁移说明、回滚命令与保留产物、确切未覆盖范围。

## 参考

- [已通过源构建 CI](https://github.com/lithdoo-labs/adventure-island/actions/runs/48888613340)
- [已推送的源构建分支](https://github.com/lithdoo-labs/adventure-island/tree/codex/wz-source-ci)
- [GitHub Pages Actions 工作流](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)
- [Pages 大小与带宽限制](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits)
- [TWA 与 Digital Asset Links](https://developer.chrome.com/docs/android/trusted-web-activity/quick-start)


## 本次实施记录（2026-12-12）

- 集成分支：`codex/wz-pages-delivery`；起点检查点 `9d9df469`；WZ 合并 `87c20f567`。
- 框架安装/清理协调独立提交：`e43a7748b8f4df82ab7274c0240df04e316c3976`，产品显式 pin 提交 `cad6c5c4`。46 项单元测试、12 项真实 Chromium 安装测试通过，含并发暂停安装与另一标签页启动 GC。
- WZ 无缓存内容生成准入通过：6493 文件，6306 精确相同、146 仅换行差异、11 保留审核行顺序、6 人工维护、24 已审核保留项；无新增差异。正式 FSDB 6310 文件身份保持不变。
- 版本方案：原 `pwa-ci.yml` 最高已见 run_number 为 114；新 APK 使用 `1000000000 + github.run_number`，保留原 World Travel 包名及签名，Boss Battle 独立包名。版本不得达到 Android 上限 2100000000。
- 发布配置统一在 `delivery/products.json`。源仓库生成完整 release artifact；站点仓库读取公开成功 main 产物，避免新增跨仓库写权限或复制签名密钥。
- 后续各验收结果以本次实际报告为准；以上局部通过不代表完整交付完成。
