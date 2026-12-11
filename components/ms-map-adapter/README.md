# Map Adapter

纯 FSDB 解析、排序与有界 RenderNode 投影；不拥有业务时钟或浏览器资源。

2026-12-11 的 Obj 采用保留 100 处 flow=1 单锚点动画，支持 flow=2 垂直与 flow=3 双轴重复。正间距取源值，零间距取原始 foothold 场景矩形；完整帧包围仅用于局部 Canvas。flow=2 采用 ry；flow=3 按固定 GMS062 参考使用 rx 同步双轴。未知参数、缺失矩形/资源、Canvas 或副本超预算拒绝。

Back 独立采用固定 OpenMS 的中心/截断/自动轴起始相位规则，零周期按首画布与存储 scale 计算，不复用 Obj 零周期规则。具体来源与产品选择、旧 flow=1 兼容范围、发布内容刷新、实际五处恢复、像素与 PWA 证据见 [#70/#78 实施及验证](../../design/architecture/ISSUE-70-78-REFERENCE-ADOPTION-VERIFICATION.md)。这些是候选产品合同，不声明 CMS079 实机像素等价或正式 ABI 获批。
