# LRSS 战斗源切片

`source.json` 包含两条源 MobSkill、模板动作／绑定和已核对资源摘要；21 张 PNG 是实际源 effect/affected 像素。

来源：已验收 M8.7 归档 SHA-256 `0e01d7899b1f0e016ae00c40e509090b25803a241fc35a152f5561d933ede8b3`；定义与 RGBA 对照 M8.6 内容审计。身体动作与图像仍读取正式 FSDB，编译时验证摘要。源角色 HP、MP、属性不进入 LRSS；游戏 HP、固定伤害及村庄放置是独立产品采用。

从历史归档复现：在仓库根执行 `python -X utf8 scripts/extract-combat-source.py`。日常 `npm run build` 只需要本目录与正式 FSDB，不需要大归档。

详见 [战斗采用与边界](../../../../lrss-msc/COMBAT-AND-ENTRY.md)。
