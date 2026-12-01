# ms-effect — 独立效果呈现（M8 候选）

> **状态：2026-12-01 技能与受击的程序化产品效果已有 M8.2 有界实现；组件 ABI 仍未批准或冻结。** 当前效果不冒充 CMS079 Skill 素材；见 [M8 总体设计](../architecture/M8-RENDER-AND-SKILL-RUNTIME-DESIGN.md)和 [M8.2 Evidence](../roadmap/M8.2-COMPLETE-RUNTIME-EVIDENCE.md)。

## 1. 职责与实例边界

`ms-effect` 播放一个已解析的效果 Clip。技能释放、命中、转换和持续附着效果可以复用播放器，每个需要独立锚点、排序或寿命的效果建立独立实例。

它由自己的 [ms-world-item](./ms-world-item.md) 承载，内部不创建受管 Light DOM 子节点。一项技能可能同时更新人物身体，并创建多个效果和数字；技能实例不是一个必须新增的 Custom Element。

组件不决定技能准入、命中目标、伤害、变身期限或目标死亡。效果播放完成只结束本地可见阶段，不能作为命中／变身完成／击杀事件回写业务。

## 2. 候选输入

| 字段组 | 逻辑内容 |
| --- | --- |
| 实例身份 | visualInstanceId、interactionId、可选 castId／impactId／outcomeId、轨道序号；关联 ownerRef、目标 generation 与 sceneEpoch；伤害行关联仅用于追踪 |
| 效果定义 | render-ready Clip、Sprite 资源、源 origin 与局部帧变换 |
| 播放 | 播放实例身份、当前 elapsed、明确的 loop／once／hold 等取样语义 |
| 时间边界 | 开始、视觉终点或显式撤销；Runtime 负责持续实例的有效期 |
| 局部样式 | facing、opacity 0..255、RGB tint，使用效果自身的输入 |
| 锚定与排序 | 投影已解析的世界锚点与宿主 rank；组件不查找目标 DOM |

完整 wire attrs/data 闭集尚未冻结。一个效果不得凭 raw skillId 自行查询 FSDB 或推导技能路径。效果资源目录与动作映射由内容适配层准备。

## 3. 锚定方式

| 模式 | 使用场景 | 投影责任 |
| --- | --- | --- |
| 固定世界锚点 | 命中点、落点和短时世界效果 | 创建或激活时确定坐标 |
| 跟随主体 | 施放光效、光环、主体附着效果 | 持续投影当前锚点，明确是否随朝向变化 |
| 独立运动 | 将来需要的投射物外观 | 提供已经确定的运动状态或明确纯视觉轨迹 |
| 屏幕锚定 | 将来需要的屏幕效果 | 归属屏幕层，不能借世界坐标重复扣 Camera |

前三种可使用共同世界宿主；屏幕层不是当前世界 Paint Unit 的隐式置顶模式。场景变换只应用一次。身体、名称和数字不自动继承效果的透明度或 flip。

## 4. 三个技能的来源边界

- 超级变身 `5121003` 主要产生持续 FormState 和 [ms-morph](./ms-morph.md) 身体。存在经核对的转换素材时，再创建独立效果；不能预设 Skill 节点一定有 `effect` 分支。
- 金手指 `5121004` 的身体动作、逐行伤害应用、数字反馈和命中特效分别定义。OpenMS 在目标 shot 的结算／状态回调中处理命中特效关联，不要求每条数字都重复播放完整 Hit Clip；反过来，一个效果实例也不把多条合法伤害合成一次。
- 潜龙出渊 `5121001` 的参考资源包含 `tile` 分支，金手指有 `mob` 分支。它们需要进入 CMS079 定向资源清单，但节点名称不能直接决定平铺、目标附着或变身语义。
- 固定 OpenMS 能通用编译更多视觉分支，默认运行时主要消费 effect／hit。本轮没有以其完整消费为前提。
- 若目标资料确认一项效果需要重复放置，投影给出明确的有限放置集合或经审查的布局输入，并重新验证排序与预算；不新增一个仅由 `tile` 字符串驱动的猜测式播放器。

## 5. 时间线、更新与取消

技能呈现定义为每条效果轨道给出启动时点、锚点、排序与结束行为。伤害触发与批次来自上游按来源建立的技能执行时间线；随机 MISS／1..100 只替换数值提供器，不用视觉帧或数值测试策略重定义触发时点。不能由“这一帧已经绘制”触发伤害。

短命效果首版保留当前有效实例描述，使用 retained state 恢复：

- 创建／删除／重排：RenderDomain.replace。
- 已有相位、位置或样式：update 对应节点；局部取样不重建业务实例。
- Renderer 恢复：seek 当前相位；不从连接时刻重放技能。
- 形态退出：结束形态自身持续轨道并投影当前身体；不等于取消所有已接纳攻击。技能明确取消时才按其轨道规则处理；已排队 shot 与由其产生的反馈按各自身份和时间继续或失效，不能从旧 Morph 节点被删除反推全部取消。
- 跨图：清理旧场景实例，迟到资源和旧 cast 不能重新创建效果。
- 持续效果撤销：由 Runtime 更新或移除；组件不能以一轮 Clip 结束解除业务状态。

局部 RAF 可以平滑无业务含义的效果相位，不引入隐含 RenderClockProvider 或 ProjectionBatch。公开平台 Event 不保证重放；若用于可丢失的纯视觉脉冲，必须与 retained 入口互斥并写明策略。

## 6. 资源与失败

来源必须有明确帧顺序、时间和图片身份。保留 link、origin、alpha、缺 delay 等源语义；不默默套用参考项目的默认 delay。

效果画布按实际局部视觉 bounds 分配，不能沿用人物身体 bounds 裁掉龙形等大效果，也不能创建世界尺寸画布。限制同时存续实例数、Clip／图片数、局部像素、解码并发和拓扑更新成本。

复用 [共享定义](./FIELD-PAINT-UNIT-ABI-DRAFT.md) 的 ResourceRef、取消与诊断。资源准备失败、运行读取失败、解码错误和预算不足分开处理。视觉失败不让命中重复执行；是否允许降级须由总体设计声明。

## 7. 验收

1. 同一技能可驱动身体动作、施放效果和命中特效，各自独立定位与结束。
2. 固定锚点、主体跟随和左右朝向均正确，Camera 只应用一次。
3. 效果与身体、地图物件、Front Back 的遮挡按投影 rank 生效。
4. 多段数字不自动复制同样数量的命中特效。
5. 资源慢到后 seek 当前相位；已明确退役或过期的 cast、旧 sceneEpoch 效果不补播，不因身体换形误判仍有效的施放。
6. 变身到期、技能显式取消和目标死亡是不同条件；验证仍有效的排队攻击和同批反馈不被形态退出一概清除。
7. 大效果不被身体 bounds 裁剪；容量超限可观测且不会伪装技能成功。
8. 未核对的 tile／mob 分支不被误报为已完整复现。

## 8. 固定参考

- [受击、技能与变身源码证据](../references/M8-COMBAT-AND-FORM-SOURCE-EVIDENCE.md)
- [OpenMS 技能逐行结算与目标回调](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/skills/skill-attack.js)
- [OpenMS 技能视觉编译](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/tools/skill-data.js)
- [OpenMS 技能资源与阶段选择](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/skills/skill-resources.js)
- [OpenMS 技能战斗呈现控制](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/skills/skill-combat-controller.js)

以上仅支持分离效果实例和资源／时间轨道的工程方向，不能证明 CMS079 的全部布局和时序。
