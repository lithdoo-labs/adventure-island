# ADR-001：Actor 共同基础模型

状态：PROPOSED — 可冻结为首批架构基线  
适用范围：lrss-msc 首批运行模型  
依据：DESIGN.md 第 16、17、27–30 节；Adventure Island 当前 Avatar/Mob 实现；CMS079、GMS062、OpenMS 参考

## 决策

**Actor 是共同能力契约，不是要求 Avatar 与 Mob 继承同一个实现父类。**

首批共同语义限定为：

1. **Identity**：当前运行生命的稳定身份。
2. **WorldPose**：世界位置、朝向及其坐标语义。
3. **Movement Observation**：当前运动事实，包括速度、运动模式和必要的环境接触。
4. **Body / Collision**：当前身体定义及其用途几何的观察与受控切换。
5. **Action State**：当前逻辑动作、动作阶段/帧进度及动作占用。
6. **Lifecycle**：当前实例是否有效、正在退场或已退役。

这些是共同语义，不要求两种 Actor 使用相同字段、状态枚举、运动算法或动作集合。首批不建立通用 Attributes、HP、Team、Skill、Inventory、AI 或 Renderer 字段。

## 所有权

- Handler 持有 Avatar 的身份和生命周期。
- Map 管理本图 Mob 及其他地图对象；Map 可以把 Handler 持有的 Avatar 纳入本图 Actor 查询和模拟协调，但不因此拥有 Avatar。
- MobTemplate 是定义，不是 Actor 实例；MobSlot 是生成位置/占用关系，不是 Actor。
- 每次 Mob 出生必须获得新的生命身份。SlotId、TemplateId 和位置都不能代替 Actor Identity。
- SummonedActor 若具有独立运动、身体/碰撞和动作能力，使用 Actor 共同语义；其生命周期由 Map 管理。固定陷阱和区域不因能产生攻击而成为 Actor。
- M8.7 的 NPC display 明确不是 Actor：它有地图放置身份、位置、身体帧、名称/标记相位和视觉 key，但没有碰撞、选敌、仇恨、受击、死亡、召唤或交互。它属于 MapPresentation，不因 ms-npc 使用 world item body 就进入 Actor Registry。

## 运动与动作不合并

Movement State 描述实际运动事实；Action State 描述当前逻辑动作及其播放进度。两者正交：

- grounded 不等于 stand 动画已经播放；
- jump/fall 不由 Renderer 的图片帧决定；
- 同一运动模式可以映射到不同动作；
- 同一动作名称不能反向证明真实运动模式。

Movement Runtime 负责计算运动转换；Actor 保存唯一的实际运动状态。Presentation 根据已提交的 Movement/Action 状态选择并绘制资源，不成为运动或碰撞权威。

## 实现依据与限制

- Adventure Island 的 Avatar 运动事实目前分散在 FieldState.player 与 movement state；Mob 则由 map-runtime-state 保存独立 motion、combat、action 及 AI 状态。这支持共同语义、不同内部表示，而不是共享一个状态对象。
- `movement-sim.mjs`、`movement-rope.mjs`、`movement-step.mjs` 以纯状态转换方式推进运动，适合作为 Movement Runtime 的抽取基础。
- `avatar-model.mjs` 负责 AvatarPlan 的动作、帧、层、锚点与资源校验；`ms-mob/validate.mjs` 负责 Mob 外观动作和帧校验。它们是表现/内容计划，不是 Actor 的完整业务状态。
- CMS079 对运动与碰撞的证据并非全部闭合；GMS062 反编译项目仍有 RAW-draft 函数；OpenMS 版本不是 CMS079。不得把参考实现的状态名、常数或算法未经采用记录直接升格为 079 事实。

## 明确不做

- 不要求 `class Actor` 作为 Avatar/Mob 的共同继承父类。
- 不把 Mob 的 AI 状态、MobSkill 和 AvatarSkill 放进 Actor 公共契约。
- 不复制 Avatar 状态到 Map。
- 不把渲染节点、DOM、图集或图片尺寸作为 Actor 身份/碰撞权威。
- 不将 Projectile、固定 Area、Trap 自动纳入 Actor；按其独立能力分类。

## 首批验收条件

1. Avatar 与 Mob 可通过共同语义被空间查询、定位和取得朝向，但各自状态结构仍可独立。
2. Map 能访问当前 Avatar 并通过受控运动/身体能力参与模拟，不拥有其生命周期。
3. Mob 退役后 Slot 可释放；同 Slot 再出生的 Mob 拥有新生命身份。
4. Presentation 延迟、重建或失败不会改变 Actor 的位置、运动、碰撞或生命周期。
5. Actor 身份、运动状态、动作状态和身体定义可分别观察，且不会出现两份权威副本。

## 后续待定

- M8.7 纯显示 NPC 不实现 Actor；若未来增加自主运动、碰撞、受击或交互，必须作为新能力重新审查，不能把现有 NPC display plan 直接升级为 Actor。
- Projectile 是否需要 Actor 能力，按首批实际投射物需求另行判断。
- Actor 共同能力的最终最小集合，应在首批 Map/Avatar/Mob 运行样例通过后复核。
