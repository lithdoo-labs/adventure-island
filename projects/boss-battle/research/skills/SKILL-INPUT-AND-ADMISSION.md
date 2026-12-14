# R01 至 R06 输入与施放

固定源与证据分级见[总表](BB2.0-SKILL-RESEARCH.md)。下表的行为均为跨版本线索，四个技能的 079 结论仍为 UNRESOLVED。

| 编号 | 核对到的控制流 | 必须区分的验证用例 |
|---|---|---|
| R01 重复输入 | OpenMS `input/key-bindings.js` 的 activateCode 在成功后保存 heldSkills，releaseCode 清除。按下失败不记为成功。不能推导 079 对普通攻击技能的键盘重复策略。 | 单击、成功后按住、失败后仍按住、释放再按。区分按键重复与技能内部多段。 |
| R02 地面与空中 | 062 `chunk_001e9.c` 007A733B、007A735E 将龙咆哮和突进引到 007A7396 的同一非零字段检查。该处未证字段语义。OpenMS `skills/skill-world-controller.js` 的 attackAdmission 要求突进处于 ground。 | 四技能分别测站立、行走、上升、下落、趴下。两种枪技未进入此特判也不能推出空中可用。 |
| R03 绳梯 | OpenMS `combat/offline-field.js` 的 skillCastError 和 `skills/skill-attack.js` 的 actorError 拒绝 ladder。 | 梯、绳、抓住首帧、脱离首帧各自核对。 |
| R04 朝向 | OpenMS `skills/skill-attack.js` 按 origin.facing 放置判定、记录朝向。未证角色转向输入的屏蔽区间。 | 按下与命中间反向，分别比较身体、残影、目标框、位移。 |
| R05 移动 | OpenMS `combat/offline-field.js` 将 blocksMovement 写入模拟层。 | 对地面滑行、空中惯性、落地、主动变向分别记录坐标与动作。 |
| R06 中断 | 同文件 skillCastError 检查 idle，advancePlayerPhase 单独推进释放和结束。 | 攻击中跳跃、切换技能、受击、动作结束同帧重新输入，核对是否接受、排队或丢弃。 |

079 资源中两项枪技的 `weapon=43` 与装备 1432010 匹配。062 `chunk_001ee.c` 007B91DC 至 007B91EE 将 1311001 至 1311004 分流到 007B9341。007B9278、007B9300 将龙咆哮和突进引至 007B9331 的 44、43 比较。这是武器类别线索，未升级为 079 准入结论。
