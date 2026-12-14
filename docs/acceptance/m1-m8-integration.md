# M1–M8 目录迁移集成说明

集成候选分支为 `integrate/m1-m8-acceptance`。它保留 M8 已验收代码与文档分支后补的历史提交，通过仅修改文档的 merge commit 消除两条历史的分叉。目录迁移的代码验收见[最终记录](m1-m8-acceptance.md)，M2 尚未完成的公共入口见[当前进度](../architecture/migration-progress.md)。

## 分支与历史

以下是准备集成时核实的原始引用。它们用于追溯各阶段，集成候选不移动这些引用。

| 分支 | Head | 原始 PR / Base |
| --- | --- | --- |
| `main` | `c7efe956ce2ce79f679a2162754052126eebd600` | 迁移前主线 |
| `docs/core-architecture-and-layout` | `245b41fd2550f8d508b654397d55b6b902f755cd` | [#85](https://github.com/lithdoo-labs/lrss-msc/pull/85) / main |
| `refactor/m3-simulation` | `704cba17d459f0cea049a51702174714e4a7a46d` | [#86](https://github.com/lithdoo-labs/lrss-msc/pull/86) / docs |
| `refactor/m4-presentation` | `a825f09629b057e2e1ba5c8f9a95cbfee5df5e9b` | [#87](https://github.com/lithdoo-labs/lrss-msc/pull/87) / M3 |
| `refactor/m5-content` | `0ce2aa8dd69558b5eebbb751c127d9413e1dcdae` | [#88](https://github.com/lithdoo-labs/lrss-msc/pull/88) / M4 |
| `refactor/m6-world-travel` | `9a85701d271991d179fef6a7db351b3817f3fa7c` | [#89](https://github.com/lithdoo-labs/lrss-msc/pull/89) / M5 |
| `refactor/m7-engineering` | `21f1687ecdbace30149654c46ad051c195f19e93` | [#90](https://github.com/lithdoo-labs/lrss-msc/pull/90) / M6 |
| `refactor/m8-cleanup` | `851bfd04be0a6bcbc087f60ea8753a834eaae21f` | [#91](https://github.com/lithdoo-labs/lrss-msc/pull/91) / M7 |

M3 在 `a22f69495e7d813329c0c6999ba5cc2d0f0c1ec2` 从文档分支分出。随后文档分支增加 `d23324e5` 和 `245b41fd` 两个提交，新增 M4 预审并修改当时的迁移状态。这两个提交不在 M8 历史中，原 [#86](https://github.com/lithdoo-labs/lrss-msc/pull/86) 因此存在文档冲突。[两条分支的比较](https://github.com/lithdoo-labs/lrss-msc/compare/245b41fd2550f8d508b654397d55b6b902f755cd...704cba17d459f0cea049a51702174714e4a7a46d)可复核分叉。

集成 merge commit 的第一父提交为 M8 `851bfd04`，第二父提交为 docs `245b41fd`。两条历史均作为祖先保留，原阶段提交不经 squash 或 rebase 改写。

## 文档冲突的处理

| 文件或记录 | 处理方式 |
| --- | --- |
| `architecture/m4-presentation-plan.md` | 补回 docs 分支原文，在文首明确历史时点并链接当前进度 |
| `architecture/migration-progress.md` | 保留 M3–M8 最终进度，旧批次记录标为历史，明确 M2 公共入口仍未完成 |
| `architecture/core-layout.md` | 保留原架构提案和固定基线链接，更新当前状态、命令入口与验收链接 |
| `architecture/m8-cleanup.md` | 以实际成功 run 和提交身份替换最后的待验收描述 |
| `acceptance/m1-m8-acceptance.md` | 固定完整 PR 验收、补验、产物元数据和证据限制 |
| `acceptance/evidence/m1-m8-ci.json` | 保存可机器读取的 GitHub 元数据、测试统计和关键日志证据 |
| `acceptance/evidence/README.md` | 增加最终记录与结构化证据入口 |
| 本说明 | 记录合并历史和实际发布影响 |

相对 M8，集成候选的差分仅位于 `docs/`。源码、测试、工作流、锁文件、产品配置、内容和子模块引用保持相同 Git 对象。完整根树因文档变化而不同，已有成功 CI 仍明确归属于 M8 的原始提交。文档内容检查覆盖链接、结构化证据、Git 对象和父提交关系，集成 PR 则执行针对 main 的工作流检查并单独记录结果。

## 主线更新前的可审阅状态

集成草稿 PR 直接以 `main` 为 base，使完整迁移进入主线之前有对应的 PR 验收。相对 M8 的文档补充可以通过分支比较单独审阅。以 main 为 base 创建 PR 会命中现有 `pull_request` 分支过滤，执行完整产品与 Android Debug 检查。

必须记录当时的 main SHA、候选 head SHA、新 run ID、实际检出的 `refs/pull/<编号>/merge` SHA 及其 Git tree。若 main 或候选 head 在验收后变化，应重新生成并验证当前合并结果，已有 run 只证明它实际执行的对象。不要使用 `workflow_dispatch` 代替 PR 验收，现有非 PR 路径会进入正式签名与 `release-candidate` 步骤。

最终采用一次保留历史的普通 merge 更新 `main`。提交前重新核对 main 与候选 head，若任一引用变化，重新检查冲突、树和验收对象。不要依次将阶段性版本推入 main，因为每次 main push 均有进入发布链路的可能。主线集成完成后再统一整理原阶段 PR，保留原始验收引用。

PR 针对 main 的验收仍然只构建 Debug APK。普通 merge 后需要核实新 main 的父提交关系，以及其树与已验收 PR 树的对应关系。正式签名、站点组装和外部部署对应随后实际 main push 的新 SHA，需要各自观察结果，不能沿用原 PR 包来宣称新 main 已发布。

## main 的自动发布影响

源仓库当前的 [pwa-ci.yml](https://github.com/lithdoo-labs/lrss-msc/blob/851bfd04be0a6bcbc087f60ea8753a834eaae21f/.github/workflows/pwa-ci.yml)由 main push 触发，并在非 PR 事件中运行 Release 签名及 `release-candidate`。成功后会生成两款产品的签名 APK、组合站点与摘要，并创建非 Draft 的 `pages-<main SHA>` GitHub Release。该 Release 使用 `--prerelease --latest=false`。

独立站点仓库的 [Pages 工作流](https://github.com/lithdoo-labs/lithdoo-labs.github.io/blob/dd194ae1e82ae59297c438b3b6b9a0eda2306476/.github/workflows/pages.yml)目前启用，cron 为 `7,22,37,52 * * * *`，即每 15 分钟尝试检查一次。[publish.py](https://github.com/lithdoo-labs/lithdoo-labs.github.io/blob/dd194ae1e82ae59297c438b3b6b9a0eda2306476/publish.py)选择最新的非 Draft `pages-<40 位 SHA>` Release，接受 prerelease，验证其提交位于 source main 历史、相应 main push CI 成功且产物校验通过，再发布两款产品。

因此合入 main 会启动公开 Release APK 与双产品 Pages 的发布链路。源仓库旧 `pwa-deploy.yml` 的禁用条件仅影响旧部署任务，不会阻止上述独立站点工作流。此次集成准备不更新 main、不创建发布 Release、不派发正式发布工作流。实际推进 main 之前，需要明确确认允许这条现行自动发布链路执行。

发布完成应以本次新 main SHA 为准。除核对该 SHA 的 push run、`pages-<SHA>` Release 和独立 Pages job 外，还应核对线上 `/.deployment.json` 与 `/release.json` 的 `sourceSha` 均等于该 SHA。发布器允许 main 的历史祖先提交，仅有一次 Pages job 成功不足以证明新版本已上线。

### 时间预算与验收区别

当前产品任务只有 head 为 `refactor/m8-cleanup` 时使用 120 分钟预算，其他 PR 和 main push 的预算为 90 分钟。本次成功的 products job 耗时 80 分 21 秒，对 90 分钟预算只剩约 9 分 39 秒余量。文档整合不改变工作流预算，后续 main 验收需观察 runner 与缓存变化带来的影响。

现有源码证明逻辑只接受符合身份检查的特定成功 push 证明。M8 的 `pull_request` 成功记录不能让 main 自动免于完整源码回归。正式主线发布仍须等待自己的运行结果。

## 回退与追溯

集成候选不删除 M3–M8 或 docs 分支。若在 main 更新之前放弃集成，可以保留或关闭草稿 PR，原 M8 已验收引用不受影响。若主线已更新并进入发布流程，代码回退应以新的可审阅提交修复或 revert 相关改动，并跟踪新的 main CI、Release 与 Pages 结果；只移动开发分支不会撤回已经部署的产物。

完整 CI 的两份 artifact 将在香港时间 2026-12-21 凌晨 01:45 左右到期。固定提交、测试摘要、产物元数据和限制已写入本仓库，详见[验收记录](m1-m8-acceptance.md)。
