# Components — 当前与兼容组件

> `cms-*` 文档只维持历史兼容契约；本目录还包含正式 PWA 使用的 `ms-avatar`、`ms-field`、`ms-viewport` 等实现。当前设计入口见 [design/README.md](../design/README.md)。

## 旧组件路径

旧运行树由 `cms-scene-view`、`cms-back`、`cms-map-layer`、`cms-avatar-layer`、`cms-actor` 和 `cms-portal` 等标签组成。根目录 `presentation.json` 仍注册 `cms-actor` classic script；旧 PWA 测试继续覆盖该路径。

- [旧 RenderNode ABI v1](./RENDER-NODE-ABI-V1.md)：仅对旧 `cms-*` 树保持历史兼容效力，不约束新设计。
- [旧 MapScenePlanV1](./MAP-SCENE-PLAN-V1.md)：旧 Adapter / Field Runtime 的历史逻辑 Plan 草案。
- [cms-actor](./cms-actor/DESIGN.md) 与 [实施说明](./cms-actor/IMPLEMENTATION.md)：既有实现，不是 ms-avatar 的实现。
- 其他 `cms-*` 组件设计：旧运行路径的历史设计资料。

## 当前可审查的组件候选

- [ms-avatar V1](../design/ms-components/ms-avatar.md)
- [ms-action V1](../design/ms-components/ms-action.md)
- [ms-damage-number / M8.3 数字Paint Unit](../design/architecture/M8.3-DAMAGE-NUMBER-IMPLEMENTATION.md)：由ms-skill-visual包注册，场景直属单Canvas；闭集位图计划、业务elapsed-ms与共享字形资源。

这两份文档保留候选字段与行为；组件已有实现，ABI 尚未批准或冻结。它们不继承旧 `cms-*` 的产品级 ABI。不要通过改标签名、复用旧 AvatarPlan 或把 ms-avatar 塞入旧 cms-avatar-layer 来假设迁移兼容。

## 维护规则

- 旧组件只接受必要的兼容性修复；不以它们作为新功能的默认扩展点。
- 不从旧 ABI 推导新 Scene、World Layer、Camera 或 Entity 的接口。
- 新组件契约正式冻结前按 [当前设计入口](../design/README.md) 的批准门核对上游能力和实际实现。
