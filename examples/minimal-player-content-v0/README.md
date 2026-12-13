# 普通 Avatar 与玩家技能内容切片

2026-12-12。用于 [地面最小运行样例](../../lrss-msc/RUNTIME-PILOT.md)，是实验性内容输入，不是冻结的通用 schema。

`source-lock.json` 固定 80 个输入的 Git blob 与 SHA-256：普通 Avatar 的 11 套 Part/PartFrame/Resource、DrawOrder/LayerSlot、11 张图集；两技能记录与等级表、5121005 VisualNode/VisualFrame、basic.Transform 及其 23 张 PNG；现有纸娃娃构建适配器的相关代码。源文本允许 checkout 的 LF/CRLF 差异，二进制图片必须完全匹配。

`adoption.json` 明确普通 Avatar 的站立/趴下几何是产品采用；5121003 选择等级 20 的 Morph1001 关联，5121005 选择等级 30，六目标、270ms 单节点与特殊移动关闭。业务期限、伤害、MP、冷却和装备资格不进入运行定义。

```powershell
npm run content:export:player -- --output .work/lrss-player-export
```

导出器调用已有 Avatar 适配器，保留部件重定向、锚点、遮挡和图集语义，选择 stand/walk/jump/prone/rope/ladder 所对应的 13 个身体帧及默认表情。逐帧验证锚点可组合、图集裁剪落在实际解码 PNG 内；prone 未声明帧时长时保留“静态保持”，不伪造源 delay。rope/ladder 各两帧，攀爬不展示正脸，资源总数仍为 34 张。运行采用见 [绳梯验收](../../lrss-msc/ROPE-PILOT.md)。

5121005 的 effect 10 帧、hit/0 3 帧、mob 3 帧全部保留，effect/0 的 1×1 图片与 270ms 时长也保留。5121003 本身没有 effect 节点，公共 basic.Transform 七帧是单列选择。图标、其它等级行为和其它技能没有因此启用。

输出包含原始审计来源、Avatar 外观、技能定义、视觉帧、采用清单和资源 manifest。源审计文件中的业务字段或未启用视觉引用不代表核心消费这些字段。根运行核心读取适配后的定义，直接绑定物理 FSDB 路径仅发生在构建阶段。

当前绳梯版本 manifest SHA-256：`b76a1096957cfdc44e179a69e4269ac11a3fd7f9fed3e796bb6530561607f2b3`。此前四动作版本的摘要保留在历史证据中。
