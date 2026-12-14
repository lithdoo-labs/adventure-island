# 内容切片

从仓库根目录执行命令。所需源数据、导出参数和验证范围见各切片的说明。将导出目标放在工作目录中，保留已提交的候选数据。

| 输入 | 导出命令 |
| --- | --- |
| [地图与怪物](minimal-map-content-v0/README.md) | `npm run content:export -- --output .work/lrss-map-export` |
| [变身动作](minimal-morph-content-v0/README.md) | `npm run content:export:morph -- --output .work/lrss-morph-export` |
| [玩家](minimal-player-content-v0/README.md) | `npm run content:export:player -- --output .work/lrss-player-export` |

[内容契约](../lrss-msc/MINIMAL-FSDB.md) · [决策记录](../docs/decisions/) · [验收证据](../docs/acceptance/evidence/)
