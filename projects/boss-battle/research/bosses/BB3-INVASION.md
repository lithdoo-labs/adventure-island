# BB3 飞船入侵

本页补充 [BB3.0 初查](BB3.0-SHIP.md)。当时只查了 OpenMS 客户端，后来在服务端找到了包含刷新位置及时间的事件。CMS079 未提供原服服务端代码。

## 采用范围

- [OpenMS 固定版 Boats.js](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/infra/gameplay-definitions/event/Boats.js#L84-L109) 在接近事件中发出敌船和 ArabPirate 音乐通知，5 秒后在 (339,148) 下方生成两只 8150000。按 [groundBelow](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/server/src/transport-schedule.js#L64-L105) 向下查找最近的落脚面，命中 079 甲板第 10 号落脚面，四舍五入得到 (339,155)。每次入场创建独立实例，出生前预加载图像，不接受攻击。船舱、购票、航程等待、42% 随机入侵和到站传送均省略。自由市场 in01 与甲板 in00 保持双向连接。击杀不会改变音乐或驱逐敌船，离开甲板时终止本次事件。
- 079 Map.wz 的 200090010.img 指向 Obj/vehicle.img/ship/ossyria/97，图片 839×585，原点 (419,292)，配置目标 (485,-221)。参考 [062 入场](https://github.com/colemancda/MapleStory-v62-Decomp/blob/e7e4ca75337fbb9581127614f7de8b6bfa83e4be/src/lifted/msmain/chunk_0013f.c#L2700-L3009) 与同文件 004FDFC8 的漂浮逻辑。使用 (585,-321) 到目标位置的 2 秒线性位移与透明度变化，随后按 20～49 像素、1000～1900ms 分段漂浮。线性插值是跨版本近似。079 的[船只事件记录](../../../world-travel/research/result/stage-readiness/forensics/T087-G17-BOAT-0x97-0x98.txt)支持状态与事件分开处理，未证明所有插值细节。
- 战斗使用 [079 图像与逐帧几何](8150000.json)。飞行目标偏移和加速参考 [OpenMS 飞行控制](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/combat/offline-mob-flight.js)。单人入侵场景直接追击玩家，没有完整的多目标仇恨或脱战算法。宿主保持 20ms 模拟步长。
- 按 [OpenMS 普通怪物策略](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/combat/offline-mobs.js) 使用 2400ms 攻击间隔，存活时每 5 秒恢复最多 200 HP、5 MP。按 WZ 每次消耗 2 MP。attack1 在 400ms 发射，attack2 在 720ms 检查范围。OpenMS 未执行 type 2。魔法弹直线瞄准发射时的玩家身体中心，速度 240px/s、缺失帧延迟 100ms、受击保护 1500ms 采用[项目已有策略参数](../../../world-travel/systems/adventure-map/combat/mob/mob-ordinary-attack-policy.mjs)。玩家 HP、MP 不限。
- 角色命中时每个目标、每段各取一次随机整数。技能倍率和原版防御不再影响数值。每段最高 4000，未达到 pushed 5000，正常命中不会触发强制击退。HP 归零停止碰撞、取消攻击并播放 1440ms 的 die1，最后一帧淡出。同一场内不复活。暂无掉落、经验、Boss 血条或独立技能音效。
- MSC 的 ms-field-music 只在产品挂载时加载指定的版本化音频。若浏览器拒绝自动播放，下一次按键或点击时重试。市场和甲板使用原始 MP3，其余三个场景未加入背景音乐。两首歌合计 4218515 字节，安装测试单独核对这两项，其余资源沿用 24 MiB 上限，完整包继续执行 LoomRealm 安装限制。

## 甲板移动与角色受击

Boss Battle 在 [deck.mjs](../../systems/boss-map/deck.mjs) 处理两处例外。保留 079 原始地图的 `fieldLimit=0x6207A`。只在甲板为 1321003 解除移动技能限制，继续检查地面、动作和重复保护，正伤害触发位移，Boss 不受推动。下跳复用正常下落判定，只有确认存在更低的落脚面且目标并非 19 号封闭船底时，才对当次下跳放开限制。16 号平台可以落到 18 号，出生点 18 号不能落到 19 号。

[角色受击](../../systems/boss-map/boss/incoming.mjs) 与 World Travel 共用 [MSC 受击结算](../../../../src/simulation/contact/incoming-hit-state.mjs) 和 [角色反馈](../../../../src/presentation/projection/contact/contact-feedback-projection.mjs)。飞弹按双方相对运动检测，普通攻击优先于身体碰撞。旧版预览伤害为 0～200，0 显示 MISS。玩家受到的伤害与玩家打出的 2000～4000 分开结算。命中和 MISS 共用 1500ms 保护，紫色数字在受击瞬间按角色图像顶端定位，保留 1000ms。

命中时触发受击表情、灰白闪烁和水平 ±270、垂直 −270 的速度冲量。5000ms 警戒期间，站立空闲时显示 alert，施放中的技能继续播放。魔法命中特效按 079 图层属性固定在命中时的身体中心。过图清除旧数字和场景特效，保留角色保护和警戒的剩余时间。提交失败时，随机序列、击退与数字和模拟状态一起回滚。

## 验证

先按 [README](../../README.md) 构建。下列命令在仓库根目录执行。完整对战测试从市场进入甲板、等待入侵、实际按键击杀两只怪物、回到市场再入场，并覆盖其他三组传送。截图位于项目 .work/browser 下。

```powershell
npm run test:boss --workspace boss-battle
npm test --workspace boss-battle
$env:BB_FULL_FIGHT='1'
try { npm run test:browser --workspace boss-battle } finally { Remove-Item Env:BB_FULL_FIGHT }
```
