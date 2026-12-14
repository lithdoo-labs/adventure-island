# BB2.6 技能验收

2026-12-14 在 `c78aa1131` 执行以下检查。所有命令均从仓库根目录运行，构建前提见 [Boss Battle 运行与验证](../../README.md#运行与验证)。

| 命令 | 结果 | 覆盖内容 |
|---|---|---|
| `npm run build --workspace boss-battle` | 成功 | 五张地图、13 个 NPC、609 项内容、2 个可执行文件，保守安装估算 23,120,758 字节 |
| `npm test --workspace boss-battle` | 13 通过 | 角色与地图、连续施放、攻击时刻、目标筛选、突进地形及发布失败回滚 |
| `npm run test:browser --workspace boss-battle` | 1 通过 | Chromium 153 冷安装、按键、竖屏、刷新、四组往返，无页面错误 |
| `npm run test:skills --workspace boss-battle` | 3 通过 | 079 技能等级数据、动作与装备图层、独立包像素及音频引用 |
| `npm run test:skills:browser --workspace boss-battle` | 1 通过 | 六个角色动作和十五条特效轨道的逐帧双向绘制 |
| `npm run test:migration` | 91 通过 | 共享运行时迁移回归 |
| `node --test tests/delivery/pages-coexistence.test.mjs` | 1 通过 | 同源产品的刷新、升级、中断安装与重试 |

## 正式地图

自由市场检查跳跃和四个技能。飞船甲板检查突进受限和枪连击，扎昆祭台检查龙咆哮，时间塔检查突进，鱼王洞穴检查无双枪。每次回到自由市场后检查落点及资源。截图和运行记录在项目的 `.work/browser/` 下，重新运行浏览器测试即可生成。

## 测试目标和未验证项

正式五图尚无战斗怪物。测试接收者提供确定的伤害响应，用于验证枪连击对三个目标各请求三段、突进在正伤害后移动一次、零伤害与无目标不移动、Boss 不产生推动量。真实伤害公式、Boss 受击、普通怪物移动及伤害数字均未验收。

HP、MP 门槛及消耗按本项目要求关闭。突进的触发条件采用 OpenMS 参考，062 与 079 的证据差异见[突进研究](SKILL-RUSH-MOVEMENT.md)。音效播放及特效缩放的边界见[运行规则](BB2.3-REFERENCE-RUNTIME.md)。
