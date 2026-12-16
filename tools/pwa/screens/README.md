# 启动页场景

[共用启动页](../startup-status.mjs)按产品把一张 750 × 270 WebP 内嵌到 HTML。图片可在下载游戏资源之前显示，不需要另发请求，也无需读取本地游戏存档。

| 图片 | 取景与来源 |
|---|---|
| [orbis.webp](orbis.webp) | World Travel 天空之城 `200000000`。从自由市场 1 号门进入，截取角色和身后的传送门。 |
| [hard-cave.webp](hard-cave.webp) | CMS079 艰苦洞穴Ⅰ `211042000`。在浏览器按原地图图层渲染 `Map.wz/Map/Map2/211042000.img` 的背景、物件、地砖与前景，截取熔岩和石台。此处仅用于 Boss Battle 启动页，游戏地图清单保持不变。 |
