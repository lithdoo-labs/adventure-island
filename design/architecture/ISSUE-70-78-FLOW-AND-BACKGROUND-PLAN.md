# #70 / #78：Obj flow 与背景对齐的联合分析

日期：2026-12-11。分析基线：`04ad6223d159a50f8faf08a3802feb4fbdb0b181`。本文保留修复前的调查与建议；其中“当前实现”“尚未实施”“未修改代码”均指初次只读分析阶段。用户随后批准固定 GMS062 Obj / OpenMS Back 参考采用；实际修复、内容发布与联合验证以 [实施结果](ISSUE-70-78-REFERENCE-ADOPTION-VERIFICATION.md)为准，CMS079 实机像素等价仍未验证。

## 结论

可以在同一轮推进并联合验证，但分开验收：[#70](https://github.com/lithdoo-labs/adventure-island/issues/70) 是明确缺失的 Obj 能力；[#78](https://github.com/lithdoo-labs/adventure-island/issues/78) 是尚未完成的背景参考对齐，可能只需补证据和采用说明，不一定需要运行代码修改。

两者共用参考版本、世界/屏幕坐标约定、重复几何、预算及浏览器夹具；不共用全部位置语义。不能把 Back 的中心视差、零步长和滚动公式直接套给 Obj，也不需要等待整个#78原版研究完成才开始#70的有界实施。

在完整实现前，应收敛两个 Obj 证据点：零间距矩形的实际来源，以及 rx/ry 的动态消费。仅有方向位和负 ry 值，不能唯一确定鱼群应如何移动。

## 本轮核对的事实

全量 `group.map.Obj` 的非零 flow：flow=1有100条、分布12图；flow=2有5条、分布2图；未发现flow=3。旧M7.5文档的13图/55条是历史范围，不能当作当前清单。

flow=2的五处为：

- 230010001，JSONL第22行 / sourceOrder21：fish/0，(-563,475)，ry=-15，cy=5000。
- 230010001，第23行 / sourceOrder22：fish/1，(747,-55)，ry=-20，cy=4500。
- 230010200，第1行 / sourceOrder0：fish/3，(-129,349)，ry=-6，未给cy。
- 230010200，第207行 / sourceOrder206：fish/2，(-643,269)，ry=-10，未给cy。
- 230010200，第214行 / sourceOrder213：fish/0，(-1675,395)，ry=-11，未给cy。

上述五处均未给rx/cx。Adapter目前为它们生成UNSUPPORTED并从可绘制顺序中排除，`flowPlacement=null`，不是已经显示但运动方向不正确。

五处使用四类fish，每类当前FSDB有6帧。fish/1帧号为0、1、2、3、5、6，不应补造不存在的4；每帧尺寸/原点也并非始终相同。fish/0与fish/3的12张PNG在FSDB中存在，却未进入当前完整发布包，合计38397原始PNG字节；fish/1与fish/2帧图已经在包中。

## 显示规则：已证明与尚未证明

### 方向位与间距

[C-049/C-052](../../research/source-of-truth/claims.csv) 和 [G36/G37](../../research/result/stage-readiness/forensics/G36-G37-TILING-0x66A8D5.md) 的静态指令证据表明：

- flow=0：不重复，单次实例。
- flow=1：bit0，水平方向重复。
- flow=2：bit1，垂直方向重复；非重复轴保留自己的锚点。
- flow=3：两个方向重复，形成二维网格，不意味着两个方向都有时间滚动。
- cx/cy分别是水平/垂直间距；正的显式值保持。cy=4500/5000是间距，不是毫秒，也不是必须分配这么高的Canvas。
- Obj调用同一辅助函数时flag=1；Back为flag=0。因此共用方向位，不等于共用所有回退和位置公式。

### 零间距的关键边界

Obj的cx/cy为零时，已证明使用`[this+0x38]`矩形式字段的`right-left` / `bottom-top`。Back则使用首项资源槽位尺寸与scale的公式；两条分支不同。

现有取证没有完整追出这组Obj矩形字段的写入者。不能仅凭“rect-like bag”就认定它是当前帧、首帧、动画union或地图/视口尺寸。尤其不能把“自动取当前鱼图宽高”写成原版规则；这正会把小鱼密集盖满整个视口。后续需要限定范围追踪该矩形来源，或将明确选择的回退标为PRODUCT-DECISION，再做画面对照。

动画union可用于本地画布包围和预算，但在来源未证实前，不能自动兼任原版重复周期。首帧和union不同的样本应成为回归用例。

### rx/ry与时间

Obj加载器读取rx/ry，但它们不是`0x66A8D5`重复辅助的参数。背景type4–7的`20000/abs(rate)`滚动分支不能因此当成Obj速度公式；负ry也不足以证明具体方向、周期或速度。

建议先保留rx、ry和缺省事实，分开定义“重复方向”和“时间运动”。查清Obj动态消费者或获得同源可复现画面对照后，再采用速度/相位规则。若先实现只重复、暂不滚动，应明确它是产品采用/阶段范围，不能静默宣称五处原版行为全部完成。

### 坐标、帧与合成

建议的几何合同：以authored世界锚点为基准，按已确定间距生成重复锚点，逐帧使用各自origin、尺寸、flip和delay；不拉伸到首帧，不因换帧改变网格周期，不制造缺失帧。关闭轴只有单个锚点。

普通Obj受场景`-camera`变换；Back还可能通过镜头挂接、中心项及视差计算定位。共享的是有界可见副本枚举、modulo/负坐标处理与裁剪，不是Back的绝对位置公式。

## 当前实现的缺口

1. `components/ms-map-adapter/src/obj-flow.mjs`：只允许1，且要求非零rx。当前1实际是authored锚点的单个动画sprite，`layout=null`，不重复也不按rx滚动。这是当前产品行为，并非C-049全部语义已经实现。
2. `resolve.mjs`：unsupported对象不进入绘制；已支持对象的`flowPlacement`只有flow/rx/cx/cy，丢掉了ry，无法表达当前五处纵轴源参数。
3. `project.mjs`：传入camera/viewport，但`layoutObjFlowView`不使用它们；第一帧bounds/anchor与完整动画包围要区分。
4. `components/ms-field/src/validate.mjs`：source严格四键、flow只允许1、rx必须非零。Back风格布局中有flow-horizontal/flow-vertical，但不能凭名称断言已有完整flow=3及双轴滚动ABI。
5. `elements.mjs`：`paintMapObjectFrame`已有X/Y双循环骨架；时间偏移只累计`_scrollOffsetX`并进入phaseX，phaseY没有相应时间项。能绘二维网格不等于纵轴或双轴动态规则已经实现。
6. `obj-flow-view-projection.mjs`：已有按pin轴发camera-only world attrs的路径；需验证新布局相位，不能把host抵消camera后又漏掉/重复扣除世界camera。
7. 当前M7.5证据文档仍描述早期水平平铺/滚动；当前代码和测试已经是单sprite采用。应更新现状及迁移范围，保留历史结果而非改写历史数字。
8. 发布门显式允许未支持flow降级。完成后需同步发布门、诊断与资源/预算断言，不能只删除UNSUPPORTED检查。

## 发布路径也是修复范围

`scripts/test-hub/build.mjs` 当前读取已验收M8.7包中的FieldPlan，只叠加Hub/Portal路由并刷新部分运行产物，不会因Adapter源码变化而重新生成这两图的root。`npm run pwa:staging`成功不意味着新flow已进包。

实施时必须通过受控内容生成/采用流程更新目标FieldPlan与需要的派生合同，保留NPC/Mob计划关联、world-depth与Portal内容，同时补齐上述12张真实PNG并重新计算引用/hash。可以用显式验证的目标图overlay，或升级到可重复的正式生成路径；不能手改已验收baseline JSON/绕过其SHA断言假装重生成。

仅按新PNG估算是增加12条Content；最终条目数、字节数及跨图组合峰值以完整闭包审计为准。图片本身很小，重复绘制与Canvas/GPU成本反而是主要预算点。

## 建议实施分块

### A：先冻结共享基线，不改全局视差

- 选择并记录#78参考：同源CMS079，或固定OpenMS作为明确参考采用，二者证据等级不同。当前本地OpenMS为`07994de02756356e3e025e3aca9e79433898d2c8`；它的Back实现不能作为Obj flow动态规则的自动证明。
- 固定800×600以及一个宽屏逻辑视口、camera原点/像素舍入、frame原点及时间相位。复用#66稳定镜头/正对照夹具。
- 为Obj零步长矩形与rx/ry消费者补有界证据，提出可审查的采用规则。五处中两处cy明确，另外三处零步长不可跳过。

### B：#70能力与兼容

- Adapter、source/layout校验、renderer、camera更新一起修改；补ry时明确严格键集/旧版source兼容，不改变LoomRealm消息协议。
- 先保护100条现有flow=1单sprite行为。若希望所有flow统一为原版重复语义，单列迁移与对照，不能在支持2/3时静默重排这100处视觉。
- 每个placement保留一个有界Paint Unit/局部Canvas，在其内画副本，不为每条鱼副本创建DOM/Canvas。显式大间距不扩大至4500/5000高的后备存储。
- 保持单Canvas2048边长/4194304像素及既有DPR、场景/跨图预算；额外限制可见副本/每帧draw数量，因为很小的正间距即使画布有界也可能制造海量draw调用。
- 不沿用tile分片的额外扩宽去拉伸重复鱼图；半透明重叠次数、flip、帧origin和边缘副本必须有独立像素检查。

### C：#78按对照决定是否需要修正

- 对222000000的湖、草地、近树记录相同viewport/camera下的屏幕锚点；比较绝对位置和镜头移动增量，分开归因。
- 当前中心项/截断与参考一致时，只补采用文档即可，不为“修复#78”强行改公式。
- 确认差异时只改有证据的Back项，保持#66湖先画/草树覆盖及obj66可见回归。不要将修正自动扩散到普通Obj坐标。

### D：联合验证，独立完成定义

- 纯几何：flow0/1/2/3、显式正间距、零间距、负camera、origin/flip、帧尺寸变化、半透明、resize相位、未知/非法输入fail-closed。
- #70：两张实图五处恢复，有flow=3合成夹具；source和帧序正确，12张缺图进入正式包，FieldPlan确实更新；100条旧flow1及普通Obj不回归。
- #78：800×600和宽屏固定参考对照、镜头静止与稳定移动位置；有证据区分CMS事实、参考实现与产品采用。没有同源参考时不能用“本地截图正常”关闭完整原版对齐目标。
- 共用PWA：相同构建一次重生成，检查资源闭包、camera-only不重读/解码、A-B-A/teardown释放、跨层遮挡、预算及#66正对照；DPR1/1.25/1.5和非整数缩放覆盖相位/接缝。
- #76的GPU背压仍独立跟踪；不为本功能改软件Canvas、业务时钟或场景超时。

两项可在同一轮和同一构建验收，建议按“合同/几何、Obj能力与内容、必要的Back修正、联合证据”分提交。#70满足能力合同后独立关闭；#78满足所选择且明确标注的对照/采用目标后独立关闭，不互相代替。

## 本轮实际检查

全量Obj清点、两张地图真实Adapter投影与正式包资源对照均为只读。以下现有基线测试21/21通过，0失败、0跳过；它们证明当前采用没有坏掉，不证明flow2/3已经实现：

```powershell
node --test components/ms-map-adapter/test/obj-flow.test.mjs components/ms-map-adapter/test/back-layout.test.mjs systems/adventure-map/test/map-m75-obj-flow.test.mjs
```

未修改运行代码、发布包、源图或issue状态，也未执行新的原版客户端画面对照。
