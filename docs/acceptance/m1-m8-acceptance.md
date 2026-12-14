# M1–M8 目录迁移验收与剩余范围

本记录固定 M3–M8 最终目录布局的验收证据，并保留 M1、M2 的范围说明。目录迁移已完成，M2 的 Presentation 公共入口仍未交付，不能将本记录解释为所有拟议公共子路径均已发布。当前阶段状态见[迁移进度](../architecture/migration-progress.md)，分支整合与发布影响见[集成说明](m1-m8-integration.md)。

## 验收对象与提交身份

| 对象 | 固定值 |
| --- | --- |
| 迁移前主线基线 | `c7efe956ce2ce79f679a2162754052126eebd600` |
| M8 最终 head | `851bfd04be0a6bcbc087f60ea8753a834eaae21f` |
| 最终 PR CI 实际检出提交 | `732286737fc39f88e7d15cf2d22df47f761b1692` |
| 两个提交共同的 Git tree | `1fded64de49709611ae2d8a5220cc4ca7cb87786` |
| 完整验收 | [WZ dual-product delivery · 49133941400](https://github.com/lithdoo-labs/lrss-msc/actions/runs/49133941400) |
| 事件与轮次 | `pull_request`，run 140，attempt 1，`success` |
| 时间，Asia/Hong_Kong | 2026-12-14 00:25:33 至 01:45:59，共 80 分 26 秒 |

GitHub 的 [M8 commit](https://github.com/lithdoo-labs/lrss-msc/commit/851bfd04be0a6bcbc087f60ea8753a834eaae21f) 和[实际检出 commit](https://github.com/lithdoo-labs/lrss-msc/commit/732286737fc39f88e7d15cf2d22df47f761b1692)具有相同的树。实际检出提交的父提交是 M7 `21f1687ecdbace30149654c46ad051c195f19e93` 与上述 M8 head。因此 CI 产物中的 `gameCommit` 使用 PR 合成提交时，可以通过树身份将结果对应到 M8 代码。后续文档整合提交的完整树会改变，不能把本次运行记录改写为新提交已经运行过 CI。

[结构化证据](evidence/m1-m8-ci.json)保存 run、jobs、两份 artifact 元数据、实际检出树、测试结果、关键日志行及证据限制。以下结果来自 [products job](https://github.com/lithdoo-labs/lrss-msc/actions/runs/49133941400/job/151143261908) 与 [android job](https://github.com/lithdoo-labs/lrss-msc/actions/runs/49133941400/job/151143262158)。

## 完整 PR 验收结果

| 检查 | 结果 | 覆盖范围或限制 |
| --- | --- | --- |
| Python 内容转换 | 20 通过 | 内容工具与转换检查 |
| 迁移回归 | 91 通过，0 跳过 | 路径、入口、兼容与工程装配 |
| Boss 初始化、Pages 装配与源码证明 | 7 通过，0 跳过 | 构建与验证代码测试，不代表部署 |
| v1 公开合同 | 8 通过，0 跳过 | 运行时与行为合同 |
| TypeScript 公开入口合同 | 检查通过 | 独立执行 `test:entrypoints:types`，不计入上述 8 项 |
| 独立逻辑宿主 | 6 通过，0 跳过 | 共享逻辑与宿主边界 |
| Presentation，真实 Actor fixtures | 252 通过，0 跳过 | 组件、资源、绘制与投影行为 |
| 冻结原版运行时 | 544 项，543 通过，1 跳过 | DR-07 需隔离安装包，详见下文 |
| WZ 源码构建回归 | 681 通过，0 跳过 | 包含 DR-07 的实际补验 |
| 历史 Skill、NPC 与 Hub 里程碑 | 90 通过，0 跳过 | 在源码构建结果上验证 |
| Boss PWA 与双产品共存 | 2 通过，0 跳过 | Chromium 产品验收 |
| Aqua Link 预算 | 1 通过，0 跳过 | Chromium 运行预算 |
| World Travel Hub 与有限循环 soak | 2 通过，0 跳过 | 6 轮，`qualification=false` |
| World Travel Android 壳 | `assembleDebug` 成功 | Gradle 构建 42 秒 |
| Boss Battle Android 壳 | `assembleDebug` 成功 | Gradle 构建 18 秒 |

这些测试集合存在交叠，不将各行数字相加作为独立覆盖量。两款 Android 结果覆盖 Debug 构建；PR 事件跳过了 Release 签名、`signed-apks` 上传和 `release-candidate` job。

### DR-07 跳过项的补验

冻结原版运行时在 UTC 16:41:37 输出测试 506，名称为 `DR-07 isolated packaged worker waits for target readiness and rolls back both portal directions`。跳过原因是该阶段没有所需的隔离 handoff 安装包。

随后 WZ 源码构建阶段在 UTC 16:49:38 实际执行同名测试 596，并通过。最终 WZ 套件的 681 项全部通过、没有跳过。两个时间点和原始日志文本均保存在[结构化证据](evidence/m1-m8-ci.json)中。因此保留冻结运行时的 1 次跳过，同时明确其在后续产品环境中已经补验。

## 真实数据与产品一致性

[products job](https://github.com/lithdoo-labs/lrss-msc/actions/runs/49133941400/job/151143261908)记录 WZ 生成的源码视图与提交中的视图一致，比较 6,916 个文件，`identical=true`，其中 `regenerated=6452`、`fromCommit=41`。

| 项目 | 最终记录 |
| --- | --- |
| World Travel 地图数 | 123 |
| World Travel 内容记录数 | 6,257 |
| World Travel executable 记录数 | 2 |
| World Travel 初始地图 | `910000000` |
| Boss Battle 地图数 / NPC 数 | 1 / 11 |
| Boss Battle 内容记录数 / executable 记录数 | 333 / 2 |
| 原版差分中的内容记录 | 6,249 项未变化 |
| 原版差分浏览器场景 | 7 项 |
| 浏览器 | Chromium `153.0.8010.12` |

本次 Boss Battle 验收覆盖现有产品及双产品共存，没有新增战斗玩法。有限循环 soak 的日志明确为 6 轮且 `qualification=false`，不能作为长时发布资格验收。

三个独立逻辑宿主场景均完成 160 ticks，以下摘要用于追溯该次运行。

| 场景 | Trace SHA-256 |
| --- | --- |
| 主链路 | `46ae843600193d2f326b9186645392c27328d1a75fb23289cf6cfaea79a36aba` |
| 迁移往返 | `a85638ab09b6636d4876897d5fc7cd4b47ae883f8f0916e6fa55bb04af00c733` |
| Portal 逻辑宿主 | `25d99a18817ce655b2a6c11cd8dac40609c26a91d3cef0703aad697757eaec22` |

## 产物与保留期

以下 archive 摘要来自 GitHub Actions artifact 元数据，并与上传成功日志交叉核对。没有下载 ZIP 字节或逐项核查 archive 成员，也没有独立重算 archive SHA-256。产品证据上传日志记载 22 个文件，不将此记载表述为独立文件清单审计。

| Artifact | 大小，bytes | GitHub 报告的 SHA-256 | 到期时间，Asia/Hong_Kong |
| --- | --- | --- | --- |
| [qualified-products · 16687952500](https://github.com/lithdoo-labs/lrss-msc/actions/runs/49133941400/artifacts/16687952500) | 132,945,082 | `f86b016197806680aa7c7e70d1da452c9a2137b3071110c79d31b28f2c825db3` | 2026-12-21 01:45:47 |
| [product-evidence · 16687689807](https://github.com/lithdoo-labs/lrss-msc/actions/runs/49133941400/artifacts/16687689807) | 9,828,711 | `9e4750600c9072f0b40aac9b58075bb9fdc59c234f38c1e77a3a86a34584df9d` | 2026-12-21 01:45:52 |

World Travel 构建日志还给出以下产品身份。它们与 archive 摘要用途不同。

| 身份 | 值 |
| --- | --- |
| Bundle | `loomrealm-pwa-sha256-587bb963d6bfddec6e7429645d5e0c2d4e552c490a84e91957af5728236389d2` |
| Installation SHA-256 | `10e568636bc4824f468e13071bfdcb6372675ebfdd75bcfead5bbb21264c8236` |
| Worker SHA-256 | `050784f139275c0c779a34d48a6cb90d92897da14dede9c6598257b3d4a6baa9` |

Artifact 的保留期为 7 天。本记录与结构化证据用于保留核验结果，无法替代到期后的完整二进制产物。

## M7、M8 的收敛结果

工程路径迁移和兼容清理的实施细节分别见 [M7 工程目录](../architecture/m7-engineering.md)与 [M8 清理](../architecture/m8-cleanup.md)。最终删除 41 个旧路径，移除 10 个根命令别名和 4 个产品命令别名，并更新隔离源码视图、生成器、工作区及 CI 引用。

仍有使用者的 `lrss/index.mjs`、`lrss/index.d.ts`、`lrss/PUBLIC-CONTRACT.md`、`msc/components/ms-map-adapter/` 和 `msc/compat/content-database.mjs` 保留。保留公开入口与地图兼容层是有意的兼容决定，不作为遗漏删除项。

LoomRealm 子模块位于 `frameworks/loom-realm/`，gitlink 仍为 `26856377f72d6fd6725e630294ef42616318a2c3`。最终 CI 在干净检出中初始化此提交并构建两款产品。

辅助验收包括 [M8 快速检查 49133941250](https://github.com/lithdoo-labs/lrss-msc/actions/runs/49133941250)，266 项 Node、5 项 Python 通过，以及[清理前干净检出 49132420927](https://github.com/lithdoo-labs/lrss-msc/actions/runs/49132420927)，114 项 Node、20 项 Python 通过。最终清理结果以本记录的 `851bfd04` 与完整 CI 为准。

## 尚未交付的范围

M2 已有根包与 `lrss-msc/simulation` 的运行时、类型和身份合同。`lrss-msc/presentation` 尚未实现，Content、Content/Node 和 LoomRealm 公共子路径也尚未发布。两个产品当前使用相对导入，尚未声明对核心包的工作区依赖；根包自引用用例不能替代产品裸包解析验收。后续工作见[当前 M2 状态](../architecture/migration-progress.md#m2-决策与当前状态)。

本次 PR 结果没有覆盖 Release APK 签名、Android 真机运行、长时 soak、最终签名站点装配或公开部署。更新 `main` 将触发独立的完整交付与自动发布链路，详见[集成说明](m1-m8-integration.md)。
