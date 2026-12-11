# #66：童话村背景水带截断复验

日期：2026-12-11。被测运行版本：`28ebecd0714ed282496992d2798052bef15b24fc`，LoomRealm `069ae58ec8ce11bbbc15a10ad9919d8c0d395d59`。

## 结论与范围

当前版本中，222000000 的湖面水带不再截断草地和近树。[#66](https://github.com/lithdoo-labs/adventure-island/issues/66) 按这一具体现象收尾；尚未完成的原版绝对视差/画面对齐验收移交 [#78](https://github.com/lithdoo-labs/adventure-island/issues/78)，不把本次结果宣称为原版全场景像素等价。

本次没有修改运行代码、地图数据或排序规则，只增加回归测试与证据。

## 当前实现

`2ce3191b1` 已采用 WZ 子节点名对应的深度索引与导出顺序。当前不存在旧 `backDepthIndex` 特例；湖面 no=2 的实际 rank 为780，草地 no=4/5 为910/975，近树 no=6 为1040，湖面先画，草树覆盖其上。旧 issue 中“湖面是文件最后一项”的描述不能用于当前版本。

## 真实 PWA 复验

复用当前完整包与真实 Service Worker。测试 fixture 只切换 bootstrap 为222000000并设置初始mapStateCache；保留原有executable、Presentation、资源、地形、NPC、房屋、书与前景大树obj66。

- 正式包：`loomrealm-pwa-sha256-41648c7ca898897fd76480d80ac6c7dd5e0d9cf0b771c3f9ad74439f841cf045`。
- fixture：`loomrealm-pwa-sha256-fec41aa11ea14178326c706e78057026346b3ab23ac8e298eb541cf0ddfeff74`，与正式包区别如上，不冒充原始发布包。
- 桌面 Chromium，DPR1；800×600 的起点、左移、右移三个视角，以及1078×720宽屏。
- camera分别为(-492,-107)、(-745,-90)、(-258,-90)、(-397,-210)。方向键移动和resize后，等待相机稳定350ms再比较。
- 所有检查点product/preparation均ready，完整场景保留obj66。人工查看原尺寸与宽屏全景，未见旧水带截断。

### 对照方法

为排除“刚好看不到遮挡区域”的空验证，每个位置都进行三组背景像素对照：当前排序、临时隐藏湖面、临时把湖面放到其他背景之后绘制。旧排序正对照可清楚制造水带盖住草树的画面。

完整正常截图先保留全部场景。诊断比较时，用隔离页面head中的临时stylesheet隐藏非背景host，排除动画前景/NPC的跨帧差异；不向Render host增加属性，不改运行数据。比较结束后恢复stylesheet，再移动到下一个视角。

只采样湖面与草地/近树同时处于不透明内部的重叠区域，避开透明边缘；每个采样点需满足周围5×5源像素alpha均为255。旧排序确实改变颜色的点才算有效对照。当前与隐藏湖面的参考一致，证明湖面没有覆盖这些本应在前的草树像素。

- 起点：11258个有效点，11258一致。
- 左移：11331个有效点，11331一致。
- 右移：11329个有效点，11329一致。
- 宽屏：14272个有效点，14272一致。
- 合计48190个有效点，100%一致。未声称覆盖所有像素、所有镜头或原版位置等价。

## 证据与回归

- [完整机器记录](./evidence/issue-66-2026-12-11/verification.json)，含实际viewport、camera、rank、fixture身份与截图SHA-256。
- [800×600当前全景](./evidence/issue-66-2026-12-11/current-800x600.png)。
- [1078×720当前全景](./evidence/issue-66-2026-12-11/current-1078x720.png)。
- [旧排序正对照：仅背景层](./evidence/issue-66-2026-12-11/old-order-background-control.png)。这是隔离诊断画面，不是当前正常游戏截图。

`components/ms-map-adapter/test/map-222000000.test.mjs` 新增湖面必须先于草地/近树的回归：本文件3/3通过，无跳过。真实PWA四视角对照1/1通过，无跳过。

可复验命令（先按项目流程准备staging）：

```powershell
node --test components/ms-map-adapter/test/map-222000000.test.mjs
node --test test/background-occlusion-pwa.e2e.test.mjs
```

后者自行启动隔离服务器，输出到`.work/issue66`。不需要实机或修改当前自由市场默认初始地图。

## 后续边界

#78继续要求固定参考版本、同源资源、相同逻辑视口与相机位置，区分绝对原点、视差增量、舍入与宽屏采用规则。当前无水带截断不等于已经证明CMS079原生绝对位置公式；也没有因为尚未完成这项验收而宣称存在新的渲染缺陷。
