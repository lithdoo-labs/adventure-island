# M8 兼容路径清理

从 [M7 工程目录](m7-engineering.md)的 [21f1687e](https://github.com/lithdoo-labs/lrss-msc/commit/21f1687ecdbace30149654c46ad051c195f19e93) 继续。两款产品的配置、安装身份、内容锁、LoomRealm 提交和 v1 API 沿用迁移前的定义。

## 清理顺序和证据

1. [迁移消费者](https://github.com/lithdoo-labs/lrss-msc/commit/26c1c2a6959de1aa27db3039388d64ae3fc215d2)。产品宿主、工作线程、内容编译器、测试、CI 和交付工具直接使用规范路径。保留旧模块供对照，记录 M6 所有 30 个内部转发模块和 v1 公开入口的符号集合。
2. 清理前在 [a906ee4a](https://github.com/lithdoo-labs/lrss-msc/commit/a906ee4aa81a824b558d7eb260db839a2ee42f6c) 上执行[双产品干净检出](https://github.com/lithdoo-labs/lrss-msc/actions/runs/49132420927)。核验子模块、两层 npm 安装、WZ 重建、内容准入、123 图、两个产品、类型、独立宿主、Chromium 安装与共存。该阶段的临时工作流仅用于保留旧路径时的检查。
3. 对候选树做静态导入、动态导入、URL、模板路径、测试发现、npm、脚本和工作流搜索。清理时检查每个待移除入口的目标。七份浏览器脚本的原始 Git blob 与 M6 一致。World Travel 的工作线程与 Boss Battle 的工作线程没有跨产品相对导入。旧路径字符串只允许出现在固定 Git 版本读取、原始证据、历史资料、classic 源标签及防回归断言等非运行时位置。
4. 最终提交 `851bfd04` 的[完整工作流](https://github.com/lithdoo-labs/lrss-msc/actions/runs/49133941400)已通过，见[完整验收记录](../acceptance/m1-m8-acceptance.md)。实际检出的 PR 合并提交 `73228673` 与 M8 head 的 Git tree 相同。完整 [PWA CI](../../.github/workflows/pwa-ci.yml)在最终目录下再次冷构建，运行冻结夹具、WZ 全量回归、11 项历史夹具、浏览器对照、预算校验和两款 Android Debug 壳构建。没有在 PR 中签名或部署。

## 路径去向

| 清理对象 | 使用位置 |
| --- | --- |
| `lrss/` 的 30 个私有转发模块 | [Simulation](../../src/simulation/)。外部调用使用根包或 `lrss-msc/simulation`，内部目标和原导出列表见[入口测试](../../tests/architecture/entrypoints.test.mjs) |
| `src/simulation/contracts/skill-registry.mjs`、`execution/skill-execution.mjs` | 直接使用 [skills](../../src/simulation/skills/) 下的同名模块 |
| `msc/components/` 下七个目录链接 | [规范组件](../../src/presentation/components/)。隔离构建不再生成副本或旧路径。拒绝遗留链接和被检出为文本的链接 |
| `msc/appearance.mjs` | [Appearance](../../src/presentation/appearance/appearance.mjs) |
| `msc/test/world-travel-fixture.mjs` | [跨产品测试夹具](../../tests/helpers/world-travel-fixture.mjs) |

保留 [lrss/index.mjs](../../lrss/index.mjs)、[类型](../../lrss/index.d.ts)和 [v1 合同](../../lrss/PUBLIC-CONTRACT.md)，供历史公开调用方使用。地图内容对照和组件夹具继续依赖 [ms-map-adapter](../../msc/components/ms-map-adapter/)，在替换其兼容测试前保留。浏览器脚本与 FSDB 读取仍依赖 [Adventure 命名空间](../../msc/compat/content-database.mjs)，待解耦并验证原内容后再评估。

## 命令迁移

| 旧 npm 命令 | 当前入口 |
| --- | --- |
| `build:msc`、`check:msc` | `build:components`、`check:components` |
| `test:msc`、`test:lrss` | `test:presentation`、`test:simulation` |
| `lrss:host`、`lrss:host:roundtrip`、`lrss:host:portals` | `simulation:host`、`simulation:host:roundtrip`、`simulation:host:portals` |
| `lrss:client:build`、`lrss:client:serve` | 从仓库根执行 `npm run build`、`npm run dev` |
| `test:lrss:browser` | `test:client:browser` |
| World Travel 的 `test:lrss:combat` | `npm run test:combat --workspace adventure-island`，根包的 `test:combat` 另含接触与受击断言 |

`npm run test:migration` 检查入口、命令、组件、隔离视图、测试发现和依赖边界。移除四组已失去对照路径的对象断言，保留 v1 入口身份检查，新增 30 个模块的符号对照、完整 v1 名称、目录和工程检查。没有修改原游戏测试清单或历史跳过条件。

`npm run test:host:traces` 将普通场景、跨图往返、自动和按键传送的 160 Tick 结果与[交付记录](../../lrss-msc/evidence/delivery-20261212/comparisons/)逐项核对，包含准入结果、检查点、传送顺序与轨迹 SHA-256。原 `test:delivery` 仍绑定历史分支和固定差分，当前验收使用分项命令。

## 回滚

先回退最终验收接线和清理提交，恢复兼容入口、七个链接、旧命令以及同版隔离视图。保留规范实现和消费者迁移即可回到清理前的检出状态。若还需退回 M7，再逆序回退消费者迁移。重新检出后按相同的子模块、内容和测试命令比对，不改动冻结证据。
