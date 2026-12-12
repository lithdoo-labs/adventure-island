# ms-map-back — 背景与前景 Back Paint Unit（首阶段设计草案）
> **契约维护：不做组件 ABI / Schema 版本管理。** 字段和行为变化直接更新本文件与实现，不设置 `formatVersion` / `schemaVersion`，不做版本协商、兼容分支或迁移。ResourceRef 的 `contentVersion` 是 LoomRealm Content 资源身份，不是组件版本。


> 状态：PROPOSED / NON-NORMATIVE / IMPLEMENTED SLICE / ABI NOT APPROVED。首阶段必需；当前实现覆盖 Back type 0–7 和有界动态布局，CMS079 `+0x98` 方法体与像素等价性仍未取证。
> 2026-12-11：按固定 OpenMS `07994de` 完成参考采用。自动轴从 signed ±100 相位做世界运动并减实际 camera，普通轴保留中心视差；非整数 camera 余数也参与最终屏幕位置。普通 Obj 不使用 Back 中心公式。144 组原参考数字样本及 222000000 的 native/宽屏稳定 camera 对照见 [#70/#78 验证](../architecture/ISSUE-70-78-REFERENCE-ADOPTION-VERIFICATION.md)。这不等于 CMS079 原版像素 parity 或 ABI 批准。
> 参见 [组件树](./FIELD-COMPONENT-TREE-DRAFT.md) 与 [World Rendering Architecture](./WORLD-RENDERING-ARCHITECTURE-DRAFT.md)。
> 内容字段见 [FSDB 内容模型](../content/FSDB-CONTENT-MODEL.md)，OpenMS 动画/背景行为见 [开发参考](../references/OPENMS-DEVELOPMENT-REFERENCE.md)。FSDB 的 `type/rx/ry/cx/cy/front` 是内容事实；最终视差、时间和 rank 由投影及产品决策给出。

## 1. 组件职责

ms-map-back 表示一个**可参与世界排序的 Back 绘制单元**，既可能是普通背景（front=0），也可能是 Front Back（front 非 0）。内部根据已解析的 Back 呈现数据绘制图片、重复图像或局部 Canvas。

同类 Back 不强制共享一张最终 Canvas；若内部元素的深度或视差规则不同，不得无条件合成一组。此标签并不意味着所有 Back 都在 Avatar 下方。

## 2. OpenMS 依据与遮挡边界

[OpenMS Map draw ordering](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/docs/client-evidence.md) 的 GMS083 参考深度：

- 普通 Back：`B - 128000 + index*1000`（`front=0`）。
- Front Back：`B + 272000 + index*1000`（`front!=0`）。
- 增大 depth 对应更靠前的原版层级顺序，但同深度还要比较 renderer serial。
- `index` 是 WZ 子节点的十进制名字，不是属性列表中的存放位置。CMS079 按这个名字取出 `back/<i>`。`Map/Map2/222020100.img` 的 `back/2` 在文件里排在第 25 个；按存放顺序当作 index，浮云就会画到砖墙前面。行序约定见 [FSDB 内容模型](../content/FSDB-CONTENT-MODEL.md)。

因此 Front Back 可以遮挡 Avatar，普通 Back 通常在 Avatar 后面；**这是 GMS083 行为参考，不是 CMS079 已验收的通用公式**。不能只按组件标签/资源名称为 Back 固定 CSS z-index。Back 仍由同一 World Depth Projection 给出 stack-rank。

## 3. 输入语义和布局（非 ABI）

| 候选输入 | 用途 |
| --- | --- |
| authored placement id / index / front | 静态身份、深度和稳定次序 |
| resource reference / animation frames | 获取已解析的图片资源；不得在 Renderer 再解析 WZ |
| origin、位置、flip、alpha | 像素对齐和画面合成 |
| type、rx、ry、cx、cy、repeat | 视差、平铺、滚动与间距规则（按来源验证后启用） |
| stack-rank | 外层 DOM 排序；异步回调由当前 RenderNode key、ResourceRef 和取消信号管理 |
| Camera 视觉状态 | 根据 Back 类型求可见重复区域 |

业务字段的具体 attrs/data 形状未冻结。Back 可以是 Canvas，也可以是独立图片宿主；不得使 Shadow DOM 内部元素突破宿主的外部 stack-rank。

## 4. 本阶段实现范围

- R1 参考目标：在三图上正确读取/显示已支持的普通 Back 和 Front Back，保持静态原点、前后遮挡、资源缺失诊断和 Camera 变化下的合理布局。
- 复杂重复/视差/auto-scroll 与有帧时序的背景，只有在覆盖目标内容并通过证据验证后才纳入；不能以不正确的简化默认值悄悄替代原数据。
- R2 参考目标：13 图的每张 Back presence、资源 closure 和可见画面都需独立验证；不意味着 R1 自动实现所有 type。

## 5. 更新、资源和性能

- 静态 Back 完成资源准备后优先保留位图/局部 Canvas；Camera 变更一般更新变换/重复区间，不重复解码。
- 需要滚动帧的 Back 由 Renderer-local visual clock 推进，不向 Field Subsystem 写回游戏时间。
- 对超大平铺背景按当前 viewport 限制重复份数，不申请地图总尺寸的无限 Canvas。
- 图像晚到、当前节点输入变化、DOM 断连时拒绝过期绘制并释放租约；不改变游戏业务状态。

## 6. 禁止越界

不修改地图 Camera Intent、不决定 World depth、不决定 Map loading 成功、Portal 传送、不创建别的场景节点或控制 Avatar；本节点只绘制收到的背景。

## 7. 必需验证

1. 同图普通 Back / Front Back 和 Avatar 前后关系；Front Back 的不透明像素正确遮挡。
2. 源 Back 为空/缺失/图片错误时有稳定错误语义，不用透明像素伪装资源完备。
3. viewport resize、Camera、repeat type 的代表性截图与资源预算。
4. 与 ms-map-batch 同 depth 时的稳定 tie-order；异步加载不能影响结果。

来源：[OpenMS Background/Camera evidence](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/docs/client-evidence.md)、[旧 Map 背景研究](../../components/cms-map-layer/DESIGN.md)。

## 8. RenderNode ABI — Back / Front Back

> 本节为可审查的 当前候选形状。共享坐标、资源、rank 和错误语义见 [Field Paint Unit ABI](./FIELD-PAINT-UNIT-ABI-DRAFT.md)。GMS083 深度公式只是来源证据，Renderer 消费已经算出的 rank。

### 8.1 attrs 完整闭集

`stack-rank`（必需，1..2147483646）、`visible`（必需）、`view-x` 和 `view-y`（必需，有限十进制字符串）。Back 的外部位置是**Viewport 内的呈现坐标**，不是普通 Obj 的 world-x/world-y；归属 World Depth Plane 仅为与 Actor 同域排序。

- 真实 DOM 中，world-plane 施加负 Camera 平移。ms-map-back 的私有 CSS 宿主位置应将 `view-x` 与根继承的 `--ms-scene-camera-x` 相加，将 `view-y` 与 `--ms-scene-camera-y` 相加，确保屏幕最终位置是 view-x/view-y。
- 初版由 Subsystem 侧的 Render Projection/背景布局适配产出这些 view 坐标，不要求 Back Custom Element 自己寻址其他组件的 Camera 或重跑 Subsystem 逻辑；未来可评估纯本地 viewport background layout，但必须另行明确输入和性能成本。
- 无 `world-x` 等普通世界坐标属性，以免 Camera 平移在两个地方计算。

### 8.2 data 完整闭集

~~~ts
interface MapBackCommon {
  placementId: string;
  front: boolean;           // authored front，决定投影侧 depth 规则；不由组件设 rank
  source: {
    type: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;
    rx: number; ry: number;
    cx: number; cy: number;
  };
  presentation: string;
  layout: BackLayout | null;
  provenance: { mapId: string; group: string; sourceOrder: number;
    sortKey: number; sortKeySource: string };
}
type MapBackData = MapBackCommon & (
  { image: ImageRegion; draw: StaticDraw } |
  { mode: "local-animation"; frames: Array<{
    frame: number; delay: number | null; image: ImageRegion;
    offset: [number, number]; draw: StaticDraw;
  }> }
);
~~~

`source.rx/ry/cx/cy` 保留原始事实；当前投影实现 type0..7 的静态、重复与滚动布局。Source Canvas 页的真实解码尺寸必须等于声明宽高；图像尺寸与裁剪区域按共享 ABI 校验。`front` 与实际 stack-rank 在投影侧必须一致，Renderer 不借前景布尔值擅自提升到顶层。

`BackLayout` 字段闭集为 `kind, worldLeft, worldTop, canvasWidth, canvasHeight, frameWidth, frameHeight, tileStepX, tileStepY, tileHorizontal, tileVertical, pinToViewportX, pinToViewportY, parallaxRx, parallaxRy, viewportWidth, viewportHeight, tileOriginX, tileOriginY, scroll`。尺寸、预算、类型和标志一致性按 [validateBackLayout](../../components/ms-field/src/validate.mjs) 校验。`frameWidth/frameHeight` 表示静态帧尺寸或动画稳定包围盒；`tileStepX/tileStepY` 表示已解析间距，二者可以不同。

2026-12-05 补齐 scale 平铺语义：适配层读取 FSDB `canvasScale`，用静态帧/动画首帧的原始尺寸计算 `尺寸+1−2^scale`；正 `cx/cy` 保留原值。Render ABI **不增加 WZ scale 字段**，仍只传已解析步长。每份图片保持原尺寸和 alpha/flip/offset，禁止固定向两侧扩宽 1 像素；非零 scale 所确定的真实重叠照常合成。可见范围必须包括左/上边界外仍有像素覆盖到 Canvas 内的副本。先在单层 Canvas 内完成平铺，再统一呈现缩放；与 ms-map-batch 分片画布边缘处理分开。

~~~json
{
  "key": "back:map222000000:0",
  "tag": "ms-map-back",
  "attrs": { "stack-rank": "10", "visible": "true", "view-x": "0", "view-y": "0" },
  "data": {
    "placementId": "back:0", "front": false,
    "presentation": "static-type0", "layout": null,
    "provenance": { "mapId": "222000000", "group": "back", "sourceOrder": 0, "sortKey": -1073869824, "sortKeySource": "OPENMS-REFERENCE" },
    "source": { "type": 0, "rx": 0, "ry": 0, "cx": 0, "cy": 0 },
    "image": {
      "resource": { "namespace": "map", "key": "examples/back/0.png", "contentVersion": "sha256:0000000000000000000000000000000000000000000000000000000000000000" },
      "pageWidth": 32, "pageHeight": 32, "source": { "x": 0, "y": 0, "w": 32, "h": 32 }
    },
    "draw": { "origin": [0, 0], "flip": false, "opacity": 255 }
  },
  "children": []
}
~~~

示例图片资源身份为**占位结构演示**，不宣称该 Content key 实际存在，也不说明 OpenMS 图片存储格式。

### 8.3 RenderEvent、更新、状态与错误

- children 必须为空；incoming RenderEvent：无；outgoing `emitCustomEvent()`：无。背景位置、显隐和排序均由 retained attrs/data 表达。
- view-x/view-y/visible/stack-rank 走已有节点 attrs Update，不重复下载、解码静态图片。
- source/image/draw 改变时使用 top-level data.set 更换完整成员；`receiveRenderData` 收到完整 data，先验证、再用缓存或异步重画。
- 新 Content 解码未完成时保持 hidden/pending，过期资源回调取消或忽略；必须有 SOURCE-EMPTY / SOURCE-ABSENT / RESOURCE-MISSING 外层业务分类，Element 不应凭缺文件猜测“透明背景”。
- 不支持的类型或未闭合的原版 Back 属性不能默默降级为 type0；未知内容须诊断并补齐契约后验收。

### 8.4 专项测试

普通 Back / Front Back 深度、同深度序号、alpha/flip/origin、Camera 与 viewport 修正、不同 DPR、未知 type、contentVersion mismatch、资源取消、跨图后新节点 key 与旧节点断连。

平铺回归另覆盖半透明天空/海面接缝、scale 0/1/2/4、显式间距、动画首帧与包围盒分离、非正步长拒绝、左右翻转、滚动相位、边缘副本、非整数整体缩放。实现及三类证据见 [M8.3 背景平铺修复](../architecture/M8.3-BACKGROUND-TILING-REVIEW.md)。

