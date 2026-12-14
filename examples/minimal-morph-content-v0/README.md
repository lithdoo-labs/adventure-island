# Morph1001 地面动作内容切片

2026-12-12。状态：源绑定、静态校验完成；实验性无绘制身体安装与竞争已验证，实际 Renderer 集成待验证。

`profile.json` 选择 stand/walk/jump/prone/snatch 五个动作，共 58 个逻辑帧、52 个实际资源 key。播放采用沿用 [最小内容契约 §5.2](../../lrss-msc/MINIMAL-FSDB.md)：stand/walk/prone 为 loop，jump/snatch 为 hold。

`source-lock.json` 固定两份源表及全部 PNG 的 Git blob 与 SHA-256。文本摘要对应 Git 原始字节，允许 checkout 的 LF/CRLF 差异；PNG 必须字节完全相同。来源位于游戏的 `[FSDB]adventure`，没有重新解释或改写 WZ。

在仓库根目录执行：

```powershell
python -m pip install -r tools/content/requirements-content.txt
npm run test:content
npm run content:export:morph -- --output .work/lrss-morph-export
```

输出包含原始源表、动作候选、52 张实际解码的 PNG、profile/lock 和逐文件摘要。动作候选保留原始行顺序、字符串帧名、origin、lt/rb、head、delay、UOL 与 resolvedSource。prone 的链接图片仍取自 proneStab 目录，不因此开放 proneStab 动作；jump 末帧的 600000ms 仍是源动作时长，不能作为跳跃物理时长。

缺失几何、重复帧、遗漏链接图片、尺寸不符或摘要不符均拒绝导出，不从画布推导碰撞框。所有校验通过后才写出内容；输出目录必须位于仓库 `.work/` 下且为空。

候选结构是导出器的试验产物，没有冻结通用 BodyDefinition ABI。本切片自身不包含普通 Avatar/装备组合、玩家技能、运行安装器或 Rope/Ladder；独立 ground builder 与 runtime 已另行组合并验证其中的地面能力。它与 Map/Mob 切片分别验收，不是完整可运行 ground profile。

本轮可重复导出的 manifest SHA-256：`2d18ec38721cf7affe0ce6aa21ba726b1448a06973e57dad883f28337fb0ff47`。

后续进展（2026-12-12）：本切片已被 [实验性无绘制运行样例](../../lrss-msc/RUNTIME-PILOT.md) 采用，验证范围与尚未接入的 Renderer/Rope 见该记录。上文和候选 JSON 中的早期 pending 标记不自动冻结发布 ABI。
