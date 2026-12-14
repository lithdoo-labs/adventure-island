# 安装图标

两张小图来自仓库的 CMS079 物品栏资源，按原始尺寸保存。使用 `canvas_scale.decode_scaled_canvas` 和 `cms.REGION` 解码 `info/icon`，再用 [encodePng](../product-icon.mjs) 封装 RGBA，便于无需 WZ 解析器的 Android 构建使用。

| 产品 | WZ 路径 | 像素 | 原始 RGBA SHA-256 |
|---|---|---|---|
| Boss Battle | Character.wz/Cap/01002357.img/info/icon | 36×34 | `518388c35ca8050258250d62b411a9a7384c24fcc2fa9f0781577b417daa900f` |
| World Travel | Item.wz/Consume/0203.img/02030000/info/icon | 32×30 | `80296ac2f9a8bb6377643c3ba9d0cfc0a6a1bee717145e1b566f45f9b842e4d3` |

PWA 安装清单使用 192 和 512 像素图标。Android 构建前从仓库根目录运行 `node tools/pwa/write-twa-icons.mjs`，Gradle 按 `-Pproduct` 选择对应资源目录。
