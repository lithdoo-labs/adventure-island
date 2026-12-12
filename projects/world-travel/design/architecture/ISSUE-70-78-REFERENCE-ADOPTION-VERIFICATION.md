# #70 / #78：固定参考采用、实施与联合验证

日期：2026-12-11。工作基线 `04ad6223d159a50f8faf08a3802feb4fbdb0b181`。本轮完成 Obj flow=2/3 和必要的 Back 修正；不包含 NPC 交互。用户已明确选择“按固定参考完成修复与验证”，保留 **CMS079 实机像素等价未验证** 的边界。本文记录产品采用，不批准组件 ABI。

## 参考与证据等级

- **CMS079 静态证据**：C-049/C-052、`G36-G37-TILING-0x66A8D5.md` 证明 flow 位方向及 Obj 零间距读取共享容器矩形：`[this+0x38]` 的宽 `+0x2C − +0x24`、高 `+0x30 − +0x28`。它不是 Back 的首画布尺寸/scale 规则，也不是某条鱼的单帧宽高。rx/ry 不进入重复 helper，不能由此推出没有时间运动。
- **固定 GMS062 交叉参考**：[MapleStory-v62-Decomp](https://github.com/colemancda/MapleStory-v62-Decomp/tree/e7e4ca75337fbb9581127614f7de8b6bfa83e4be)，commit `e7e4ca75337fbb9581127614f7de8b6bfa83e4be`。`FUN_005a3a5d.c` 的共享容器矩形、`FUN_005a4e8c.c` 的场景区域用途作交叉印证；`FUN_005a08cb.c` → `FUN_005a1a4d.c` 提供 Obj 放置/时间规则。它是另一版本的反编译参考，不替代 CMS079 动态证明。
- **固定 OpenMS Back 参考**：[OpenMS](https://github.com/tensorfish/openms/tree/07994de02756356e3e025e3aca9e79433898d2c8)，commit `07994de02756356e3e025e3aca9e79433898d2c8`。本地执行原 `configureBackground`、`positionBackground`、`layoutBackground`，保存 144 组数字结果与方法 hash。复现脚本不把参考实现复制进产品。OpenMS 的 Obj loader 忽略 flow/rx/ry，不能作为 Obj flow 行为参考。
- 本机现有 CMS079 EXE 是打包映像；历史解包内存映像缺失。共享矩形的 CMS079 实际写入者、全部动态绑定和同源客户端画面未重新核实。**采用原始 foothold 坐标包围矩形**作为具体共享场景矩形是此次产品选择，不声称已恢复原版写入逻辑。

参考身份、文件 hash、发布内容身份和实际结果见 [机器记录](evidence/issue70-78/verification.json)；修复前调查保留于 [联合分析](ISSUE-70-78-FLOW-AND-BACKGROUND-PLAN.md)。

## Obj 采用规则

当前 FSDB：100 处 flow=1，5 处 flow=2，无 flow=3。保留 100 处 flow=1 的单锚点本地帧动画；不借本轮迁移它们为重复/滚动行为。新增 flow=2/3 的 `source.policy=OBJ_FLOW_POLICY` 是参考采用标识，不是 ABI 协商字段。

1. flow=2 只重复 Y；flow=3 同时重复 X/Y。普通 flow=0 按原 Obj 路径处理；其他模式拒绝。每个 placement 仍是一个有深度的 Paint Unit、一个局部 Canvas，副本不增加 DOM 或独立排序节点。
2. 正 cx/cy 原样保留；缺省/零在该重复轴上使用 foothold 矩形的宽/高。原始坐标向外取整；矩形必须有限且有正面积。无矩形、非法参数、缺失帧/资源或超预算拒绝，不补造鱼帧或以 sprite 尺寸兜底。
3. flow=2 选择 ry；flow=3 按固定 GMS062 参考选择 rx 同步驱动双轴，ry 保留但不是第二个独立速度。所选 rate 为零时静止，是显式产品采用；非零时 `duration=trunc(20000/abs(rate))`，起始相位 `−sign(rate)*100`，位移 `trunc(elapsedMs*sign(rate)*100/duration)`。rate 限整数 −200…200，保留缺省/null 事实并按零运动处理。
4. 使用 authored 世界锚点，重复轴只扣一次实际 camera。逐帧使用真实宽高、origin、flip、delay；动画完整包围只限定绘制 Canvas，不用作零间距周期。fish1 保留 `[0,1,2,3,5,6]`，不制造 frame4。不拉伸源像素，不额外扩宽副本或重复叠加透明边缘。
5. 重复轴 Canvas 跟随当前逻辑 viewport，关闭轴使用完整动画包围。显式 cy=4500/5000 不分配相应高度的 Canvas。维持既有单 Canvas 2048 边长、4194304 像素、DPR/场景/跨图门；额外限制每宿主保守可见副本预算为 4096。
6. Camera-only 仅更新 host 并局部重绘必要相位，不重新读取/解码。viewport relayout 保留同一帧闭包和 presentation 起点。离图取消 RAF、释放租约并清空 Canvas；返图创建新的局部呈现起点，MapStateCache 不保存 Obj 呈现钟，不改变 Mob/Player 业务时钟。

`230010001` 的 sourceOrder 21/22 分别保持 cy=5000/4500、ry=−15/−20。`230010200` 的 sourceOrder 0/206/213 保持 ry=−6/−10/−11，零 cy 采用共享场景高度 **1290**。布局/源参数互相校验，禁止通过修改布局绕过运动、间距或预算合同。

## Back 的差异和修正

参考 camera 是世界左上角，`center=trunc(camera)+trunc(viewport/2)`。普通轴的世界放置为 `base+center+trunc(center*rate/100)`；非自动轴遇另一轴自动滚动时，使用 `base+trunc(center*(rate+100)/100)`。屏幕位置最终减去实际 camera，包含非整数相机的余数。

自动轴使用 `base − sign(rate)*100 + trunc(elapsedMs*sign(rate)*100/duration)` 的世界位置，**然后减 camera**。原实现错误地加入 half viewport、缺失起始 ±100 相位；本轮修正这两个项，并以本地 presentation 起点计算绝对已用时间，避免首个 RAF 之前的时间丢失。保留既有 layout 中反号的 `scroll.pixelsPerMs` 编码，以渲染公式消去反号。

Obj 与 Back 都先恢复整数 100px 周期，再做时间乘除与 trunc；不直接乘预先舍入的浮点速度。补充 −200…200 所有非零整数 rate、各 1…9 周期的精确边界断言，避免例如 rate=19 在第 5 周期产生 499 而不是 500 像素的舍入误差。静态图片与多帧 Back 都在资源接纳时建立本地起始时刻。

222000000 湖面/草地/近树的普通整数 camera 公式已与参考一致，无需重排或整体挪动。非整数 camera 的 X 轴及组合截断项补齐实际 camera 余数。800×600 与 1078×720 使用同一中心规则，宽屏仅扩展逻辑 viewport；没有额外“还原 800 原点”的偏移。Back 零周期仍取首画布尺寸 `+1−2^scale`，与 Obj 明确分开。

保留 #66 的 WZ 深度索引和源码顺序：湖 no=2 先画，草地 no=4/5、近树 no=6 覆盖；前景 obj66、角色、NPC、房屋、书及地形保留。稀疏周期允许当前 viewport 没有某一层副本，透明 Canvas 本身不构成缺图。

## 内容发布与缓存边界

`scripts/test-hub/build.mjs` 在 SHA 固定的已验收 M8.7 baseline 上，只重生成上述两图的静态 FieldPlan，再复用既有 NPC/Mob 合同构建 world-depth。baseline 原字节不改；现有 Hub/Portal 叠加仍随后执行。新鱼的插入可使数值 stack-rank 平移，既有 source/order 键和相对深度不变。

只增加 fish0/fish3 的 12 张真实 PNG，共 38397 原始字节。其他 120 张旧地图的静态 root 完全相同，100 处 flow=1 的内容、锚点及顺序键相同；NPC/Mob 计划逐图完全相同。`pwa:verify` 现在还会重新推导并对比这两张已发布 FieldPlan，避免“源码已改、包内 root 仍旧”。资源身份继续按 Content hash，FieldPlan hash 改变促成正常准备失效。

最终包 123 图、6257 Content、2 executable；保守安装字节 **201443304**，JSON **269171260** 字节。123 图 / 7626 组合全部通过现有资源门；跨图峰值仍为 `200000000 + 230000000`，RGBA **134919500** 字节。完整 bundleId/hash 见机器记录。

## 验证结果与复现

- Adapter/固定参考/Canvas 及合成生命周期：61 项通过，其中 Back 144 组固定原参考样本覆盖 0–7、800×600/1078×720、负/正/非整数 camera、0/1000/5000 ms；Obj 2160 组逐字节 RGBA 对照覆盖 5 个真实 placement 的全部帧、flow=3 正/负/零运动、显式/零周期、flip、半透明、1/1.25/1.5 倍绘制比例。
- 合成 flow=3 经真实 WebProjector：双轴零周期、camera、viewport relayout、同一时钟/资源、排序 rank 和 teardown 通过。现有世界排序/多 Actor 测试继续覆盖遮挡插入合同。
- 正式完整 PWA：真实 Service Worker；两图 2→3→2 个 flow 宿主 A→B→A，resize 不重读资源、不换 bitmap、不重置时钟，离图释放 3 个宿主全部帧、Canvas 与 RAF。fixture 只改 bootstrap、初始 cache、两图入场坐标及逻辑 Portal 环；可执行代码、呈现包、地形、NPC/Mob 计划和图片均来自正式包。
- 童话村 PWA：4 个稳定 camera、每处 16 个 Back 的绝对锚点与固定参考一致。湖面旧排序正对照制造 **超过 4.8 万**个可见差异采样，当前全部与隐藏湖面结果一致，精确计数见机器记录。覆盖 native 原位、左移/右移稳定位置和宽屏；保留前景 obj66。
- Field/地图系统/Back 浏览器联合回归：**488 通过、16 按既有条件跳过、0 失败**；随后为静态 Back 修正本地起始时刻，受影响的真实 Field 浏览器及合成 flow=3 定向回归再次 **15/15** 通过。测试校正了既有稀疏背景可为空、batch 已有 1px bleed、8 普通读 + 2 已有优先读及不同动画帧尺寸的代理采样假设；未提高运行预算。Hub 的实际正式包读取回归另以 `TEST_HUB_BUNDLE` 启用，8/8 通过。
- `pwa:staging`、`pwa:verify`、classic freshness 和 `git diff --check` 通过。远端 CI、物理掌机和 CMS079 同源运行画面不在本轮结论内；#76、#77 仍按各自范围跟踪。

补充检查的六项 Portal 回归及 staging preflight 通过。额外启动的旧 CLI 重复全图构建和 stub staging 整套已停止，未计为通过；本轮构建验收使用当前 `test-hub` 实际 staging/verify 和同包真实 PWA 路径。

```powershell
node scripts/references/capture-openms-background.mjs .work/references/openms
node components/ms-field/scripts/build.mjs --check
node --test components/ms-map-adapter/test/*.test.mjs test/flow-reference-browser.e2e.test.mjs test/flow-component.e2e.test.mjs
npm run pwa:staging
npm run pwa:verify
node --test --test-concurrency=1 test/flow-pwa.e2e.test.mjs test/background-occlusion-pwa.e2e.test.mjs
node --test --test-concurrency=1 components/ms-field/test/*.test.mjs systems/adventure-map/test/*.test.mjs test/back-tiling-browser.e2e.test.mjs
```

#70 的产品能力缺口与 #78 的固定参考采用目标分别完成；CMS079 完整像素等价仍未证明。此次不新增 NPC 交互、Obj flow=1 行为迁移、物理掌机验收或 GPU 背压超时修复。
