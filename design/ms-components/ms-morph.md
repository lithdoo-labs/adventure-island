# ms-morph — 人物替代形态身体（M8 候选）

> **状态：2026-12-01 M8.2 程序化产品身体已有有界实现；组件 ABI 仍未批准或冻结。** 当前视觉是来源素材缺失时的明确 `PRODUCT-DECISION`，不宣称 CMS079 Morph 原件闭包；见 [M8.2 Evidence](../roadmap/M8.2-COMPLETE-RUNTIME-EVIDENCE.md)。

## 1. 职责与身体类型

`ms-morph` 绘制同一人物在替代形态下的局部身体。普通身体使用 [ms-avatar](./ms-avatar.md)，两者共享稳定的 [ms-world-item](./ms-world-item.md) 世界宿主。

超级变身参考入口为 `5121003`。OpenMS 将它归入独立 Morph 系统，其素材来自 Morph.wz，而非 Character 装备部件。M8 因而增加一个身体子类型；变身持续状态由上游拥有，转换时的独立效果由 [ms-effect](./ms-effect.md) 呈现。

一个玩家世界宿主同一时刻只有一个活动身体子节点：

| 身体类型 | 局部呈现 |
| --- | --- |
| `avatar` | ms-avatar 与其 ms-action 纸娃娃动作子树 |
| `morph` | ms-morph，消费独立形态 Sprite Clip 目录 |

组件不决定变身准入、持续时间、金手指是否可用或变身退出。它也不改写装备、人物身份和移动状态。

## 2. 候选输入

逻辑合同与实际 attrs/data 编排分开；当前 Validator 尚未支持本组件。

| 字段组 | 内容与语义 |
| --- | --- |
| 视觉归属 | visualInstanceId、人物 ownerRef、当前身体实例身份；sceneEpoch 可由 key／ownerRef／retained data 关联 |
| 形态选择 | 已解析的 formId、formInstanceId、内容身份与外观 revision；不是 Renderer 的 Morph 表查询键 |
| 身体播放 | action、actionInstanceId、elapsedMs，以及可选的一致 frameIndex |
| 身体修饰 | facing、opacity 0..255、RGB tint；只影响形态本体 |
| Sprite Clip 目录 | 当前能力所需的已解析动作、源帧、时间、origin 和 ResourceRef |
| 动作支持结果 | 上游已经完成普通语义到形态动作的映射，或给出明确不支持诊断 |

普通外观引用、形态起止时间、来源技能、形态能力和技能准入属于上游 FormState／技能状态。组件收到的播放数据足以独立恢复画面，无需查询其它 DOM、当前装备或普通 Avatar 的缓存。

## 3. 动作与受击呈现

- 移动和技能使用当前形态真实支持的动作；受击保护、颜色、冲量与身体动作分开，不能把所有正伤害统一映射到一个 Morph `hit` 动作。
- OpenMS 的 `stand1/stand2 → stand`、`walk1/walk2 → walk` 可作为核对入口；目标版映射要以审计结果或明确产品决定落表。
- 金手指 `5121004` 的 062 入口同时检查 Morph 能力与技能状态 `5121003`；不能只判断画面中存在任意 Morph。能力、来源技能和其它角色／武器／动作准备条件由上游验证，拒绝时不产生伤害结果或命中反馈。
- 潜龙出渊 `5121001` 在普通／变身状态的动作支持分别核对，不能静默替换为普通攻击。
- 062 表情函数在存在 Morph ID 时抑制普通表情路径；不能把正伤害请求等同于一定切换人体脸部素材。当前身体只接收适用的颜色／动作呈现；保护、alert 和物理处理不因没有普通脸层被合并或省略。
- 动作、身体闪烁和转换特效各自有播放身份与时间，结束一项不自动结束另一项。

本体可以与 ms-mob 共享帧播放器、资源和局部绘制工具。纸娃娃装备合成保持在 ms-avatar；没有必要为三个技能增加专用 Custom Element。

## 4. 进入、持续和退出

| 阶段 | 上游职责 | 组件职责 |
| --- | --- | --- |
| 准备 | 验证目标形态内容闭包、动作支持、资源身份和准入；失败保持当前形态 | 不因未准备数据显示任意占位身体 |
| 提交进入 | 更新 FormState，结构提交活动身体；人物世界身份和位置保持 | 根据新输入加载／取样形态身体 |
| 持续 | 推进形态与动作权威时间；选择当前动作 | 呈现当前相位、朝向和身体修饰 |
| 退出 | 选择当前普通外观和当前姿态，结构提交普通身体 | 取消形态异步工作并释放自身资源租用 |
| 跨图 | 按总体设计保留人物形态及剩余时间，清理旧场景技能／数字 | 在新场景由当前状态恢复；旧 sceneEpoch 结果无效 |

采用单个活动身体子类型时，`ms-avatar → ms-morph → ms-avatar` 是结构变化，必须走 `replace()`。live key 不能改 tag，已删除子 key 不能重新引入；每次新身体有新的 RenderNode key。普通外观状态和不可变资源身份由上游保存，不能依赖已销毁 Avatar 元素保管。

OpenMS `SkillForms.cancel()` 恢复普通身体、移除形态效果并清除移动系统的 form，但不直接清空 `SkillAttack.shots`；已接纳攻击与当前形态拥有不同生命周期。新施放准入必须读取最新形态状态；不能仅由形态到期推导已接纳攻击作废，或把它作为清除所有未提交攻击的通用规则。显式技能取消、目标死亡／代际变化和场景退役各按自己的已采纳规则处理。

形态不预先限定为“只换外观”：OpenMS 将 descriptor 接入 `simulation.worldMovement.form`，移动参数及其它能力须追到真实消费者后记录采用结论。不能仅凭 `speed/jump/superman` 字段名启用速度或无敌，也不能为缩小 M8 范围默默省略已验证的作用。

retained 提交不等于新画布已完成像素绘制。形态数据准备、资源准备和局部画面就绪分别验收；不能假定已有跨组件 ProjectionBatch 或像素原子切换。

## 5. 资源与失败

目标形态动作目录和必要资源应在允许释放前纳入准备流程。M8.1 只完成 Mob 内容，不能把历史 Morph 元数据目录当成已发布的形态资源。

- 只消费 render-ready Clip 与 ResourceRef，不查询原始 Morph.wz／FSDB。
- 源 delay、origin、link 和缺失语义保留；不自动采用参考项目的数值默认值。
- 加载取消和迟到结果按身体实例、输入 revision 及场景隔离身份处理。
- 同一个普通／变身内容资源可复用读取缓存；业务人物、身体节点和资源缓存的 identity 不混用。
- 缺动作、资源闭包不完整或资源身份冲突给出明确诊断。不能在已选择 Morph 时无声展示旧普通人物。
- decoded 图像共享是可单独实现的优化，当前平台不提供这一承诺。

## 6. 更新与验收

已有身体的相位、朝向和色调使用 retained update；动作目录按顶层 data 成员更新。形态类型或身体节点变化使用结构 replace。组件不发“变身完成／技能命中／解除”业务回执。

必须覆盖：

1. 进入／解除后人物位置、实体身份、普通装备外观保持正确。
2. 同名形态技能重新施放按新的 formInstanceId 处理，不叠出两个活动身体。
3. 普通身体及不满足来源技能／能力的其它 Morph 均不能仅凭图像切换放行金手指；准入成功使用已准备的动作。
4. 施法中正伤害与 MISS 分别保留正确保护、身体修饰和物理反应；技能专属规则决定是否打断，不由组件使用统一动作优先级。
5. Morph 受击不错误附加普通脸部层；数字和名称不受本体 tint／flip 影响。
6. 形态到期不自动取消仍有效的 queued shot；旧身体资源结果不得复活身体。已明确取消的 cast、旧目标 generation 和旧 sceneEpoch 按各自生命周期失效。
7. Renderer 重建后从当前形态及动作时间恢复，不重新执行变身或测试随机。

## 7. 来源

- [受击、技能与变身源码证据](../references/M8-COMBAT-AND-FORM-SOURCE-EVIDENCE.md)
- [062 金手指形态资格原指令](https://github.com/colemancda/MapleStory-v62-Decomp/blob/e7e4ca75337fbb9581127614f7de8b6bfa83e4be/src/lifted/msmain/chunk_001ee.c#L2349-L2450)
- [062 Morph 下普通表情抑制](https://github.com/colemancda/MapleStory-v62-Decomp/blob/e7e4ca75337fbb9581127614f7de8b6bfa83e4be/src/c/gmsv62/FUN_0043f7b6.c)
- [OpenMS SkillForms](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/skills/skill-forms.js)
- [OpenMS Morph 提取](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/tools/skill-world-data.js)
- [OpenMS 形态技能分类](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/skills/skill-world-rules.js)
- [OpenMS 攻击技能准入](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/skills/skill-attack.js)

以上提供已核对的 OpenMS 实现及有限 062 静态证据。062 Morph metadata 的能力属性原名、三技能全部打断路径仍有缺口；具体 Morph ID、性别映射、时限、移动参数和准入不能由本草案自动升级为 CMS079 运行一致性结论。
