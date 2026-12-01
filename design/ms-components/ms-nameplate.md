# ms-nameplate — 主体名称与信息块（M8 候选）

> **状态：2026-12-01 名称与测试生命信息已有 M8.2 有界实现；组件 ABI 仍未批准或冻结。** 主体及测试生命状态见 [M8 总体设计](../architecture/M8-RENDER-AND-SKILL-RUNTIME-DESIGN.md)和 [M8.2 Evidence](../roadmap/M8.2-COMPLETE-RUNTIME-EVIDENCE.md)。

## 1. 职责与组合

一个 `ms-nameplate` 实例绘制一个可独立定位、显隐和排序的信息块，例如名称或测试血条。布局和排序一致时可以组合绘制；需要独立遮挡的名称与血条应拆成多个信息实例。

信息块由自己的 [ms-world-item](./ms-world-item.md) 提供世界锚点和 rank。主体关联是上游投影关系，不要求作为人物／怪物身体的 DOM 子节点。其内部可以使用私有文字节点或局部 Canvas，但不创建另一份业务 Actor registry。

屏幕固定的玩家面板或 Boss 血条属于独立 HUD 设计；本组件不把世界标签自动置顶到屏幕层。

## 2. 候选输入

| 输入 | 语义 |
| --- | --- |
| visualInstanceId、ownerRef | 信息实例与主体业务身份的关联；不把当前 Avatar／Morph 子 key 当稳定主体 ID |
| sceneEpoch／generation 关联 | 通过 key、ownerRef 或 retained data 隔离旧主体与旧场景 |
| text / 已解析内容 | 经内容适配层提供的名称与可见文字；不读取 String.wz 或怪物表 |
| 显隐与布局 | 投影给出的显示状态、局部偏移、对齐、尺寸及样式 |
| gauge | 可选的已确定比例／标签及其语义，例如 M8 测试剩余命中次数 |
| ResourceRef | 采用源字形／皮肤时提供已解析资源；程序化文字或条形样式须明确为产品样式 |

这些是候选逻辑字段，完整 wire 闭集未冻结。M8 不由本组件计算命中、HP、保护时间或名称显示期限。

## 3. M8 测试血条

怪物测试死亡按被目标接纳的正伤害应用计数；多段技能的各 damage line 可分别计入，同一次施放可到达第三次，MISS 不计。若启用血条，Projection 可将剩余次数映射为 `(3 - effectiveHitCount) / 3`，并标明这是测试生命显示。反应期限内或低于 pushed 时未播放新的受击动作，不代表计数不变。

随机 1..100 的数字不再次驱动另一套 HP 归零规则。组件只绘制已投影比例；不从前后比例差生成伤害数字，也不在比例为零时删除怪物。

名称源文本已包含在 M8.1 Mob 内容中，但名称样式、血条皮肤和显隐规则不因此自动闭合。OpenMS 的伤害入口在零伤害返回前也更新名称期限并经过仇恨处理；M8 的 MISS 不能据此被统一解释为完全不更新名称显隐。期限与显隐由 Runtime 按已采纳规则推进。程序化血条可作为明确产品选择；若采用目标版皮肤，需单独形成资源闭包。

## 4. 关联、坐标与更新

- 跟随位置由 Projection 根据主体状态和已解析视觉锚点更新；组件不测量其它组件的 DOM／Canvas。
- 名称默认保持正常阅读方向，不继承身体 flip。身体受击 tint、透明度和 Morph 切换不自动修改信息块样式。
- 普通形态和变身形态共用人物业务身份，信息块可以保留；身体尺寸／锚点变化通过新的投影位置或布局处理。
- 主体业务隐藏、死亡、移除时的信息块显隐由上游明确决定。
- 世界位置、rank、文本、比例和样式更新走 retained update；信息实例创建、删除和重排走 replace。
- Renderer 重建使用当前文本、比例和显隐，不重新执行显示期限或测试计数。

名称与血条并非恒定在地图最前方。信息宿主与其它 Paint Unit 进入统一排序，具体相对主体和地图物件的关系由产品排序策略定义并验证。共享宿主只在确实需要整体遮挡和整体样式时采用。

## 5. 资源、失败与生命周期

M8.1 的怪物名称来自同版 String 内容。组件消费适配后的字符串和样式；使用源图片时遵循 [共享资源定义](./FIELD-PAINT-UNIT-ABI-DRAFT.md)，包括 contentVersion、取消、旧输入结果隔离和有界解码。

文字长度、信息块数量、布局尺寸和局部画布像素必须有限。缺皮肤资源不能静默冒充原版样式；非法比例、无效归属或过期 sceneEpoch 应明确诊断。

信息块呈现或资源释放不销毁主体。主体退出当前场景后，其信息实例应由 Projection 移除；旧 generation 的晚到结果不能附着到复用模板 ID 的新怪物。

## 6. 验收

1. 怪物名称来自当前模板内容，跟随同一业务实例。
2. 身体朝向、受击颜色和闪烁变化时，名称方向和独立样式保持正确。
3. 人物 Avatar／Morph 切换不丢失或重复信息实例。
4. MISS 不改变测试血条，但名称期限可更新；同一施放内三次被接纳的正伤害依次减少剩余次数，受击动画是否重播不参与计数。
5. 数字反馈与血条更新都消费上游结果，不互相推导。
6. 主体移除、跨图及 Renderer 重建时，归属、显隐和比例正确恢复或清理。
7. 名称／血条与地图物件真实遮挡正确，不依赖图片加载顺序。

## 7. 来源与产品选择

- [M8.1 Mob 内容](../roadmap/M8.1-MOB-CONTENT-IMPORT-EVIDENCE.md)
- [受击、技能与变身源码证据](../references/M8-COMBAT-AND-FORM-SOURCE-EVIDENCE.md)
- [OpenMS 伤害入口中的名称与仇恨](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/combat/offline-mobs.js)
- [OpenMS 怪物名称同步](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/combat/offline-mob-renderer.js)
- [OpenMS PlayerName](https://github.com/tensorfish/openms/blob/07994de02756356e3e025e3aca9e79433898d2c8/client/src/character/player-name.js)

OpenMS 的名称方向与身体分离可作为工程参考；本轮未从该普通 Mob 路径得到可直接采用的通用血条方案。名称期限采用的来源与数值、血条样式和世界排序均需明确记录；不能把本项目选择冒称目标版已验证结果。
