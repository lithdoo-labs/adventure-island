# BB3.0 飞船蝙蝠魔

## 资源与场景

CMS079 的 String.wz 对应 [Mob 8150000](../../../world-travel/research/result/task057-string-data.csv)，Mob.wz 和 Sound.wz 的完整核对结果见 [8150000.json](8150000.json)。角色资料按 BB2，四个技能均为 30 级。Boss Battle 已指定玩家每段命中独立取 2000 至 4000 的整数，段数按技能读取。怪物按模板初始 HP 100000 和 MP 500，恢复量 200 和 5 的触发间隔尚待核对。

Map.wz 的 Map/Map2/200090010.img 没有 life 条目。shipObj 指向 Map/Obj/vehicle/ship/ossyria/97，坐标 (485, -221)，该对象属于船景，不能据此推断怪物出生点。in00 在 (-2,164)，fieldLimit 为 401530，保留 BB2 禁止突进的规则。玩家从市场进出与原服航程属于两个不同流程。

| 原始动作 | 帧数 | 时长 ms | 资料 |
|---|---:|---:|---|
| fly | 4 | 420 | 90、100、110、120 ms |
| stand | 4 | 420 | 循环 |
| attack1 | 8 | 800 | type 2，attackAfter 400，conMP 2，r 300，sp (-52,-113) |
| attack2 | 5 | 1275 | type 0，attackAfter 720，conMP 2，矩形 (-300,-192) 到 (300,0) |
| hit1 | 1 | 600 | 单次 |
| die1 | 10 | 1440 | 单次 |

身体主框 lt/rb、额外 rect、head、origin 分开保留。attack1 的 ball 与 hit 各三帧，均无 delay。attack2 的 effect 十帧，hit 九帧，其中六帧链接先前资源。保留每一帧的引用和时间。六段原音频仅用于离线核对。

## 版本依据与实现边界

- 在固定 [OpenMS](https://github.com/tensorfish/openms/tree/07994de02756356e3e025e3aca9e79433898d2c8/client/src/combat) 检查 offline-mob-flight.js 的 flightGeometry、flightTarget 和目标租约，offline-mobs.js 的受击、仇恨及死亡路径，offline-field.js 的 attackAfter 检查。飞行目标及地形分组需要运动控制器，flySpeed 10 不能直接理解成每帧像素数。
- [项目的三源研究](../../../world-travel/design/references/M8.5-MOB-COMBAT-RESEARCH.md) 说明 OpenMS 仅执行 type 0。不能把 400 ms 当作魔法弹抵达时刻，或直接引入该实现的 2400 ms 间隔。身体接触、弹道、MP 消耗时机、攻击中断、是否主动索敌各需单独验证。
- 检索固定 [062](https://github.com/colemancda/MapleStory-v62-Decomp/tree/e7e4ca75337fbb9581127614f7de8b6bfa83e4be/src/lifted/msmain) 的十进制与十六进制模板和地图编号，以及 OpenMS 客户端 JS 中的模板和地图编号，未定位到这张图的服务器事件脚本。不能推出原服刷新数量、时机或复活策略。
- 本批先验证资源、实例与场景生命周期。施法结算、飞行追击、投射物、击杀和战利品均不属于实体展示验收。
