# MSC 组件

七个通用表现组件的源码位于 [`src/presentation/components/`](../src/presentation/components/)，地图投影位于 [`src/presentation/projection/map-adapter/`](../src/presentation/projection/map-adapter/)。产品通过构建映射使用同一份浏览器脚本。组件共享[读取和解码服务](../src/presentation/resources/)以及[渲染准备和绘制协调](../src/presentation/rendering/)。

- `components/`：`ms-map-adapter` 保留原测试和兼容入口，离线装配已移至 [`build.node.mjs`](../src/presentation/projection/map-adapter/build.node.mjs)，地图内容、排序与 FSDB 读取已移至 [`src/content/`](../src/content/)。公开标签、Content 逻辑键、锚点、资源准入和表现行为沿用原实现。
- `legacy/`：9 个历史组件或试验模块，不由当前 `presentation.json` 注册。
- `compat/content-database.mjs`：原 Adventure FSDB 命名空间的兼容常量；没有反向导入游戏代码。
- [`tests/helpers/world-travel-fixture.mjs`](../tests/helpers/world-travel-fixture.mjs)：组件集成测试使用的原游戏数据路径，生产组件不依赖它。
- `legacy-docs/`：迁入的历史说明，文中的旧路径仅供历史追溯。

在仓库根目录执行 `npm run build:components`、`npm run check:components`、`npm run test:presentation`。生成产物保留在各组件的 `browser/`，游戏构建通过显式绑定读取这些文件。

[`src/presentation/appearance/appearance.mjs`](../src/presentation/appearance/appearance.mjs) 提供 v1 Appearance 的 Body/Action 到 clip/资源绑定合同；World Travel 的 Mob 表现实际由此投影。资源/NPC sidecar 仍按原准入与发布顺序协调。此合同不宣布所有历史 MSC 标签 ABI 冻结，不扩大原技能/NPC 闭集。

NPC 目录生成器共享相同资源三元组，生成后的完整目录与固定原提交深度相等；减少 worker 中重复记录，不删内容或放宽预算。最终验证见 [完整交付验收](../lrss-msc/DELIVERY-ACCEPTANCE.md)。

[Boss Battle](../projects/boss-battle/README.md) 是第二个独立产品宿主：仅自由市场、基础角色动作和原 NPC，不接入 World Travel 战斗或技能系统。两个产品共享 `ms-field/src` 下的相机/视口投影函数，以及 `ms-viewport/src` 下的场景准备握手和视口包装；产品侧仅保留兼容导出。NPC 准入目录和兼容命名空间仍沿用原合同。
