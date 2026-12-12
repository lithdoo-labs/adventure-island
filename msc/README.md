# MSC 组件

通用表现组件的唯一源码位置是本目录。游戏中不保留 `components/` 副本。

- `components/`：正式入口使用的 cms-actor、ms-avatar、ms-field、ms-map-adapter、ms-mob、ms-npc、ms-skill-visual、ms-viewport。公开标签、Content 逻辑键、锚点、资源准入和表现行为沿用原实现。
- `legacy/`：9 个历史组件或试验模块，不由当前 `presentation.json` 注册。
- `compat/content-database.mjs`：原 Adventure FSDB 命名空间的兼容常量；没有反向导入游戏代码。
- `test/world-travel-fixture.mjs`：组件集成测试使用的原游戏数据路径，生产组件不依赖它。
- `legacy-docs/`：迁入的历史说明，文中的旧路径仅供历史追溯。

在仓库根目录执行 `npm run build:msc`、`npm run check:msc`、`npm run test:msc`。生成产物保留在各组件的 `browser/`，游戏构建通过显式绑定读取这些文件。

本次是保留行为的目录迁移，不代表新的 MSC ABI 已冻结。技能/NPC 的既有闭集准入目录仍为兼容契约；扩展通用接口须另行设计，不能随迁移扩大资源或玩法准入。
