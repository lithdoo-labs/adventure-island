# M3 static Field + M4 Avatar + M5 Movement/Camera integration

2026-12-11：Obj flow=2/3 已按固定 GMS062/场景矩形采用集成，Back 自动滚动相位与 camera 项按固定 OpenMS 校正。Camera、resize、帧序、4096 副本门、退役及正式 PWA 联合证据见 [#70/#78 采用合同](../../design/architecture/ISSUE-70-78-REFERENCE-ADOPTION-VERIFICATION.md)。flow=1 保持单锚点动画；CMS079 实机像素等价及正式组件 ABI 未批准。

> **状态：M3–M6 路线图验证通过（见 `design/roadmap/M3-FIELD-EVIDENCE.md` … `M6-PORTAL-EVIDENCE.md`）/ 实验实现 / NOT APPROVED / 不是正式组件 ABI。**
> 把 `components/ms-map-adapter/` 的纯投影接入真实 `RendererRenderStore` + `WebProjector`。根 `presentation.json` 注册 `ms-field`；`adventure-map` Frame 以 FieldPlan 为 seed，在 Subsystem 内维护 Movement/Camera 权威并投影 `222000000` 场景树。

资源读取由 Renderer resource client 作用域内的共享池负责：同一 `namespace/key/contentVersion` 只读取一次，并以 8 路并发向 LoomRealm Content 请求。每个 Paint Unit 仍独立解码和绘制自己的有限 Canvas；组件断开只取消自身等待，不会中断其他组件共享的 immutable Content 读取。

## 高分辨率画布

`ms-map-back`、`ms-map-object` 和 `ms-reactor` 按图层选择实际绘制倍率。首选倍率由视口缩放和设备像素比决定。放大后超过单边 2048 或总计 4,194,304 像素时，该图层回退到 1 倍，由视口完成缩放。逻辑尺寸、相机坐标和重复间距保持不变。仅滚动缓冲区超限时，优先取消额外边距，保留基础画布倍率。

分配画布和绘制变换必须使用同一倍率，包括动画换帧和重新布局。逻辑画布本身超限、设备倍率无效或资源加载失败时，仍由场景准备流程报告错误。`ms-map-batch` 继续使用分片绘制。

## M4 Avatar 接入路径

- 玩家宿主：`ms-world-item`（世界坐标 + `stack-rank` + 可选`body-tint`）。

M8.3 DR-05的`body-tint`仅允许在`ms-world-item`，省略为`#ffffff`，显式值必须匹配`^#[0-9a-f]{6}$`。私有身体容器以sRGB矩阵乘RGB并保持alpha，覆盖当前身体和交接Canvas；状态文字及独立效果不调色。通用世界属性闭集不放行此字段。Avatar可选opacity为0…255整数字符串，选中expression必须在其目录中存在。见[DR-05实施与验证](../../design/architecture/M8.3-CONTACT-FEEDBACK-IMPLEMENTATION.md)。
- 玩家子节点：`ms-world-item` → `ms-avatar` + `ms-action`（`avatar-field-projection.mjs` / `plan-projection.mjs`）。
- Renderer 消费 Subsystem 投影的 `action` / `facing` / `frame-index` / `elapsed-ms`；世界坐标仍在 `ms-world-item`。

## M5 Movement / Camera 接入路径

- `adventure-map` Subsystem 独占 position、velocity、mode、contact、CameraState 和 20ms 业务 tick；输入只更新 intent。
- `AdventureFieldPlan` 携带有界 Foothold collision plan，以及从 `struct.physics.Default/physics.default` 派生并带源 SHA-256 身份的 MovementConfig。
- 高频投影只更新 Player world-x/y、Avatar action/facing/视觉帧与 scene camera-x/y；Foothold 深度变化只更新受影响宿主的 stack-rank，不重发静态画面数据。
- 首个可见快照已经使用吸附后的权威坐标、Camera 和 Player 深度，避免旧 bootstrap 坐标闪帧。
- 证据、预算和未批准边界见 `design/roadmap/M5-MOVEMENT-EVIDENCE.md`。

## M6 Portal 接入说明（实验）

- `AdventureFieldPlan` 额外携带 `portalLogicalIndex` 与 `sceneEpoch`；`struct.AdventureFieldPlan/map222000001` 与 `bootstrap` 并列发布。
- Portal trigger/target/travel 仅在 `systems/adventure-map` Subsystem；`ms-portal-visual` 不参与业务提交。
- 跨图事务经 `domain.replace` + 场景 epoch 静态键后缀；同图仅 Player/Movement/Camera 更新。
- 证据见 `design/roadmap/M6-PORTAL-EVIDENCE.md`（**非 ABI 批准**）。

## 命令

```powershell
node src/presentation/components/ms-field/scripts/build.mjs --check
node --test src/presentation/components/ms-field/test/back-slide-canvas.test.mjs
node --test src/presentation/components/ms-field/test/field-project.test.mjs src/presentation/components/ms-field/test/map-222-field.test.mjs src/presentation/components/ms-field/test/map-222-canonical.test.mjs src/presentation/components/ms-field/test/validate.test.mjs src/presentation/components/ms-field/test/snapshot.test.mjs src/presentation/components/ms-field/test/store-bridge.test.mjs src/presentation/components/ms-field/test/performance-baseline.test.mjs src/presentation/components/ms-field/test/carrier-lifecycle.test.mjs
node --test src/presentation/components/ms-field/test/chromium.test.mjs src/presentation/components/ms-field/test/map-222-chromium-canonical.test.mjs
node --test projects/world-travel/test/adventure-map-field-bridge.test.mjs
```

## M8.3 数字 Paint Unit

场景直属子节点新增`ms-damage-number`，每事件一个、无children，最多8个。Field整树检查唯一key/rank、0…999ms和闭集位图计划；组件由ms-skill-visual classic包注册。详见[数字实施与ABI](../../design/architecture/M8.3-DAMAGE-NUMBER-IMPLEMENTATION.md)。
