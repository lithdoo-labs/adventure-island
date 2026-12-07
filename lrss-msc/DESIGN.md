# lrss-msc 接口设计草案

状态：DRAFT v0.1，供讨论；本文没有冻结 API，也不表示接口已实现。

日期：2026-12-07（Asia/Shanghai）。

目标：将 Adventure Island 的横版地图运行能力整理为可独立消费的模块，以 PokeMan 的 Builder / Handler 与产品 Subsystem 分工为参照。Adventure Island 是首个消费者，另一个小型内容集用于验证独立性。

## 1. 分析基线与设计结论

| 对象 | 本次核对基线 |
| --- | --- |
| Adventure 设计分支 | `design/lrss-msc`，本文写入前 HEAD 为 `9f0cb37696d21da3980dca29fb8bfdd9ae9d02a3` |
| Adventure 运行代码 | `9841bfea1598db0d93dbadaf43e3fff6c1981246`；上述设计分支仅额外增加空文档 |
| Adventure 的 LoomRealm gitlink | `2967d43476e98286efcf17498e721f12c1f4cdb1` |
| PokeMan | `ee7c60ef1fd715e73b2125e425091b9374a195b4` |

本文的“现状”来自上述源码；“建议”“拟议接口”是本次设计。这里只完成接口分析和文档编写，没有执行运行时改造、构建、测试或包发布。

### 1.1 首版建议

1. 一个包统一发布运行时、共同契约、配套 browser 产物和构建工具；内部继续分层。
2. 产品调用 `MSCBuilder(scope, frame).build(options)` 获得一次性 `MSCHandler`。
3. 产品负责 `defineSubsystem`、common-controls 映射、内容选择、子 Frame 与业务流程。
4. 模块持有移动、地图、角色、怪物、战斗、随机数、转场及资源生命周期状态。
5. 持续输入、即时技能准入、异步转场分别定义时序，保留当前行为。
6. 内容通过单内容域的 manifest 与 prepared plans 输入；规则只有一个权威来源。
7. 20ms 业务步长和当前已支持的动作/结算模型属于首版能力边界。
8. 使用显式 pause lease 协调子 Frame；它是新增能力，需要单独实现和验证。
9. 公开只读事件和观察快照，内部 candidate、commit ticket、RNG 与状态对象不外泄。
10. 以真实打包产物和仓外第二消费者验证发布与内容边界。

`lrss-msc` 暂作工作代号，不展开其缩写含义。下文暂用 `MSCBuilder` / `MSCHandler`；示例包名 `@adventure-island/lrss-msc` 也只是工作名，npm scope 与最终名称待定。

### 1.2 PokeMan 的实际参照

当前 PokeMan 对应包位于 `game-libs/map`，包名 `@pokeman/game-map`。根入口公开 `RPGMapBuilder`、`RPGMapError` 及类型；产品 `subsystems/map.mjs` 自己定义 Subsystem、映射输入、解析 Story，并调用 Dialogue/Battle。库只接收语义 controls，内部持有地图运行状态。[S1][s1] [S2][s2] [S3][s3]

继承其 Builder/Handler、只读快照、准备与通知分离、产品编排边界。横版模拟另外需要持续时间、战斗准入、资源就绪和显式暂停契约。

PokeMan 的包声明仍有仓库相对 `file:` 依赖。本次以它的 API/职责边界为参考，不把它当成已经验证了 registry 独立安装的证据。[S1][s1]

## 2. 模块与产品的职责

```mermaid
flowchart TD
  P["产品 Subsystem"] --> H["MSCBuilder / MSCHandler"]
  P --> A["产品内容适配器"]
  A --> C["Manifest 与 prepared plans"]
  H --> C
  H --> R["统一运行时"]
  R --> V["配套表现组件"]
  R --> L["LoomRealm"]
  V --> L
```

| 能力 | 所有者 | 边界 |
| --- | --- | --- |
| Frame、Content、RenderDomain、平台与事件能力 | LoomRealm | 使用当前公开 API，不访问框架内部运行时 |
| Subsystem key、启动参数、按键布局、剧情/菜单 | 产品 | 通过公开 Handler 组合 |
| CMS/WZ 输入解释、素材选择、产品审计清单 | 产品适配器 | 生成规范化输入与产品 qualification |
| 地图、运动、相机、Portal、地图缓存 | lrss-msc | 单一生命周期与状态所有权 |
| 技能、普通攻击、接触、受击、死亡与 RNG | lrss-msc | 执行受支持的规则模型并提交状态 |
| 具体技能、角色、地图集和规则参数 | 产品内容 | 不可变配置，由模块校验、执行 |
| 场景投影、ms-* browser 组件、资源准备和释放 | lrss-msc | 首版与运行时统一版本 |
| 通用编译、计划验证、资源闭包验证 | lrss-msc/tools | 接收规范化数据，不依赖 Adventure 源码目录 |
| 最终 installation-bundle、平台启动与部署 | 产品 | 消费包公开入口及产物 |

首版继续采用现有帧图像、碰撞与动作模型、内置 renderer 和单玩家实例。HP/MP、新伤害模型、任意 renderer、NPC 交互、多人和通用持久化存档不在本次接口提取的既有能力承诺中。

## 3. 建议公开接口总览

以下均为拟议类型，不是当前已有导出。代码块共同描述接口形状，完整 `.d.ts` 应在实施阶段按真实框架类型进一步冻结。

```ts
import type { Frame, FrameOutcome, SubsystemScope } from "@loomrealm/subsystem";

type MSCCommandId = string;
type MSCUnsubscribe = () => void;
type MSCContentVersion = `sha256:${string}`;

interface MSCRecordRef {
  readonly namespace: string;
  readonly key: string;
  readonly contentVersion: MSCContentVersion;
}

interface MSCContentBinding {
  readonly databasePath: string;
  readonly manifestRef: MSCRecordRef;
}

interface MSCRulesIdentity {
  readonly id: string;
  readonly revision: number;
  readonly hash: MSCContentVersion;
}

interface MSCOptions {
  readonly ownerSubsystemKey: string;
  readonly content: MSCContentBinding;
  readonly expectedRules?: MSCRulesIdentity;
  readonly mapCache?: {
    readonly maxInactiveMaps?: number;
    readonly inactiveTtlMs?: number;
  };
}

declare class MSCBuilder {
  constructor(scope: SubsystemScope, frame: Frame);
  build(options: MSCOptions): MSCHandler;
}

declare class MSCError extends Error {
  readonly code: string;
  readonly commandId?: MSCCommandId;
}

type MSCExit = { readonly reason: "stopped" };

interface MSCPauseLease {
  release(): Promise<void>;
}

interface MSCHandler {
  readonly controls: MSCControls;
  run(initial: MSCMapEntry): Promise<FrameOutcome<MSCExit>>;
  stop(): Promise<void>;
  acquirePause(reason: string): Promise<MSCPauseLease>;
  enterMap(entry: MSCMapEntry, options?: {
    readonly signal?: AbortSignal;
  }): Promise<MSCMapCommit>;
  onEvent(listener: (event: MSCEvent) => void): MSCUnsubscribe;
  getStatus(): MSCStatus;
  getSnapshot(): MSCViewSnapshot | null;
}
```

### 3.1 创建、运行和结束

- `build()` 同步检查配置结构，创建未运行实例；不启动计时器、读内容或发布 RenderDomain。
- 模块取得配置、命令数据和 prepared content 的已验证自有副本，不保留调用方可变对象作为运行 authority，也不通过冻结调用方对象制造副作用。框架 scope/frame、AbortSignal 等 capability 按其协议持有，不做 JSON 拷贝。TypeScript readonly 不代替运行时所有权隔离。
- 一个 Builder 只 build 一次；一个 Handler 只 run 一次。重复调用属于接口使用错误。
- `run()` 读取内容、验证兼容性、准备初始地图并启动运行。它的 Promise 表示整个运行生命周期，不表示第一帧加载完成。
- `stop()` 停止模块实例，幂等并等待本实例可控的清理完成；不调用不存在的 `frame.cancel()`。
- 对不合作的底层异步任务，通过取消信号、代次和身份校验使结果失效，不无限等待旧 I/O 返回。
- 产品 stop 使 `run()` 返回 `completed({reason:"stopped"})`；Frame/scope 取消返回 `cancelled`；不可恢复失败返回 `failed`。
- 终止原因由同一仲裁入口记录，已经锁定的 fatal 不被之后的 stop 覆盖。
- `stop()` 在 created 状态也可结束该实例；之后不能再 run。
- 可恢复的转场失败只终结该操作，不默认终结整个 `run()`。

当前 Adventure 仅等待取消或 fatal，没有成功 stop 与可恢复 pause。这两项属于新增接口行为。[S4][s4]

### 3.2 ownerSubsystemKey 的准确来源

当前公开 `SubsystemScope` 没有 subsystemKey/ownerKey，`Frame` 只公开 id、params、signal、call。因此配置中显式传入产品 composition 所使用的 key，例如 `adventure-map`。[S5][s5]

它是期望的 owner 身份，不是替代认证的凭据。场景 gate 仍验证框架提供的 `event.source.subsystemKey`、domain 与 scene binding；不信任 renderer payload 自报 owner。当前 `sceneEventFromOwnerPublication()` 已支持期望 owner 参数，可沿用。[S6][s6]

## 4. 输入、技能和 Up 边沿

```ts
interface MSCMovementIntent {
  readonly left: boolean;
  readonly right: boolean;
  readonly up: boolean;
  readonly down: boolean;
  readonly jump: boolean;
}

type MSCRejectionReason =
  | "NOT_RUNNING" | "TERMINAL" | "PAUSED" | "REENTRANT_CALL"
  | "BUSY" | "NOT_READY" | "TRANSITION_PENDING"
  | "ACTION_UNAVAILABLE" | "COOLDOWN"
  | "MOVEMENT_STATE" | "FIELD_RESTRICTION";

type MSCSkillReceipt =
  | { readonly status: "accepted"; readonly commandId: MSCCommandId }
  | { readonly status: "rejected"; readonly reason: MSCRejectionReason };

type MSCUpReceipt =
  | { readonly status: "portal-requested"; readonly commandId: MSCCommandId }
  | { readonly status: "movement-only" }
  | { readonly status: "ignored"; readonly reason: MSCRejectionReason };

interface MSCControls {
  setMovementIntent(intent: MSCMovementIntent): void;
  clear(): void;
  requestSkill(skillId: string): MSCSkillReceipt;
  pressUp(): MSCUpReceipt;
}
```

### 4.1 完整持续意图

一次提交五个布尔值，避免多个 setter 使内部短暂看到半更新状态。库从相反方向组合决定 facing，内部处理 jump 上升沿、jumpHeld、下跳、攀爬和施法期间的运动限制；宿主不写 worldX、worldY、velocity、foothold 或 rope contact。

`setMovementIntent()` 更新意图，不排空墙钟、不直接推进物理。运行中只在 jump false→true 时锁存一次跳跃。`clear()` 清空连续意图和未消耗 jump latch。当前 state 回调就是这种时序。[S4][s4] [S7][s7]

创建/启动阶段可以保留最新完整输入状态，不保留历史按键序列；开始模拟时依据当时最新状态建立初始意图与必要边沿。这对应原产品在初始化后订阅 controls 时接收当前 state 的行为。暂停期间输入不缓存为恢复后的动作；终止后的合法 state/clear 无副作用。

非法参数抛 `MSCError`。事件分发中的写入按第 7 节拒绝重入。

### 4.2 技能请求必须保留即时准入

当前非 repeat 技能 down 的实际顺序是：先 `onWallClock()`，按已有 scheduler 处理到期 tick；再检查准入，应用动作/变身，更新 combat owner，并立即发布表现。普通持续输入更新没有这个 drain。[S4][s4]

拟议 `requestSkill()` 保持这一顺序：

1. 检查参数及实例生命周期。
2. 按现有 scheduler 处理已到期业务 tick。
3. 重新检查 terminal/fatal，并重读当前地图、动作、ready、转场和规则。drain 可能触发自动 Portal 或失败，禁止继续使用调用前捕获的地图状态；若已终止则不再准入。
4. 接受时分配 commandId，执行现有的动作/body/attack 准入路径。
5. 返回 accepted；后续业务效果通过已提交事件报告。

调用者不传 repeat、物理按钮名、castSerial 或 RNG。产品只在明确的非重复按下边沿调用。

accepted 表示命令已获业务准入，不表示命中、造成伤害、动作结束或画面 ready。变身和解除变身可能立即改变 body，且不创建 attack cast，所以 commandId 不能等同于 castSerial。

攻击 body 结束、最后业务命中结算和残留效果结束不同步，首版不提供含糊的 `await castSkill()`。准入后的不可恢复表现发布失败，应报告 fatal 并使 run 失败，不能把已接受业务改写为普通 rejected 或承诺完整回滚。

准确的 RNG 保证是：被拒绝的这条请求不额外创建 cast、安装候选或消费该请求的随机结果。调用前合法 drain 的旧业务仍可推进状态和 RNG，不保证整个调用前后状态完全相同。

### 4.3 为什么暂用 pressUp，而不是只有 requestPortal

当前 Up 非重复边沿除了尝试 Portal，还负责绳梯运动协调：在 climb 时清掉 jump latch，避免把 Up 解释成脱离绳梯的跳跃。单用名为 requestPortal 的方法容易遗漏这一语义。[S4][s4]

建议 `pressUp()` 表达一次逻辑 Up 边沿：先按既有规则尝试 Portal，再保留既有攀爬/运动协调。没有发起转场时返回 movement-only；它不声称完全没有状态协调。

它不自行设置 up=true，持续 held state 仍由 setMovementIntent 提供。activeCast 时沿用当前 early guard，返回 ignored/BUSY，不继续 Portal 或攀爬协调；其余情况才进入 Portal 优先路径。

产品适配顺序应与 common-controls 一致：先更新完整 held state，再发送非 repeat Up 边沿。自动 Portal 仍由库在业务 tick 后检查。

`portal-requested` 仅表示库接管该请求；同图可能同步提交，跨图可能异步准备，最终提交/失败另有事件。

### 4.4 按键适配属于产品

| 产品输入 | 模块调用 |
| --- | --- |
| common-controls state | `setMovementIntent()` |
| 非 repeat Up down | `pressUp()` |
| west/east/north 等产品技能按钮 | 映射到产品 skillId 后 `requestSkill()` |
| 输入丢失、失焦、解绑 | `clear()` |

模块不创建第二个 controls producer，不订阅物理键盘/手柄协议，不内置 C/X/V 或 west/east/north→固定技能编号。现有固定映射位于 skill-presentation，迁移时由产品接管。[S8][s8]

## 5. 地图进入、转场和就绪

```ts
interface MSCMapEntry {
  readonly mapId: string;
  readonly spawn?:
    | { readonly kind: "default" }
    | { readonly kind: "portal"; readonly name: string };
}

interface MSCMapCommit {
  readonly commandId: MSCCommandId;
  readonly kind: "teleport" | "map-change";
  readonly mapId: string;
  readonly sceneEpoch: number;
}

interface MSCStatus {
  readonly lifecycle: "created" | "starting" | "running" | "stopping" | "stopped";
  readonly presentation: "unbound" | "loading" | "ready" | "error";
  readonly transition: "idle" | "preparing";
  readonly paused: boolean;
}
```

默认出生位置来自编译计划；指定 portal 时使用已发布目标图的命名 Portal 和现有出生解析/碰撞规则。找不到或无法确定合法出生点时拒绝，首版不公开绕过物理校验的 setPosition。

mapId 在 TypeScript 中是 string；v1 明确要求九位十进制字符串（`^\d{9}$`），且存在于当前 manifest.maps。入口、编译器和计划校验使用同一规则；旧层中6–12位或仅非空的不同校验属于迁移清理项。换一套九位 ID 可证明解除产品固定清单；任意 slug ID 需要额外迁移与验证。[S9][s9] [S10][s10]

### 5.1 程序化 enterMap

- 用于产品脚本直接指定目标，不要求玩家站在触发 Portal 区域。
- 仅在 running、未人工暂停时接受；首版 activeCast 或已有转场时以 BUSY 拒绝。
- 不覆盖旧请求、不隐式排队；不提供隐含的强制打断选项。
- 走同一套内容准备、来源取消、目标发布和权威状态安装机制。
- Promise 在目标地图权威/场景发布已提交后 resolve，不等待 renderer-ready。
- 提交前的读取失败、取消或可恢复发布失败只拒绝此操作，保留来源地图当时的已提交状态。
- 来源地图在准备期间可能正常推进；保留来源不等于恢复到调用时刻。
- AbortSignal 只取消尚未提交的请求。提交先完成则后到 abort 无效，不做反向转场。
- 已接管后失败/取消的 MSCError 携带 commandId，以便和转场事件关联；未接管的参数错误、BUSY 等不分配 ID。
- 同图 teleport 保留地图人口，并沿用当前专用语义；它可能不增加 sceneEpoch，所以不能仅凭 epoch 是否变化判断转场成功。[S4][s4]

### 5.2 必须区分三个时刻

| 时刻 | 可依赖的事实 | 对外表达 |
| --- | --- | --- |
| 请求被接管 | 已分配命令身份、进入相应处理 | 同步 receipt 或进行中的 enterMap Promise |
| 地图提交 | 目标已经成为当前权威地图 | `MSCMapCommit` / map-entered |
| 表现就绪 | 当前匹配 binding 的资源准备已 ready | presentation-changed / status |

当前同图 Portal 内部成功与捕获发布异常都可使外层返回“输入已消费”。提取时必须补明确的内部提交结果，不能把这个布尔值直接转换成 committed。[S4][s4]

### 5.3 ready 与暂停、转场保持独立

现有正式路径中，loading 不是整个模拟暂停；移动、表现和已经开始的业务仍可推进。攻击类技能有 ready/travel gate，变身不经过同一 gate；手动 Up Portal 与自动 Portal 的 ready 检查也不同。[S4][s4]

首版接口提取应保留这些准入差异。若以后统一“loading 时禁止一切业务”，应记录为独立的行为修改，并提供对应回归依据。

status 使用正交字段，避免把 loading、paused、casting、transitioning 压入互斥枚举。动作细节放在观察快照中。

## 6. 子 Frame 与显式暂停

### 6.1 为什么需要新增暂停协议

当前 Frame 公开面没有 pause/resume/activation 回调。`frame.call()` 成功后撤销父 activation 并等待恢复，但不因此 abort 父 Frame signal；库自己创建的 JS timer 不会被自动冻结。[S5][s5] [S11][s11]

PokeMan 产品在调用子 Frame 前清空移动意图、关闭 controls。横版地图还存在重力、怪物、投射物、技能和保护期，停输入不足以暂停这些业务。[S3][s3] [S4][s4]

### 6.2 acquirePause / lease.release

这是拟议的新能力。`acquirePause(reason)` 在当前同步 tick/提交批次结束后建立暂停屏障，再返回 lease；reason 仅用于诊断，不隐含不同的暂停政策。

只在 running 接受，包括已暂停实例上的嵌套 lease。created/starting 拒绝 NOT_RUNNING，stopping/stopped 拒绝 TERMINAL。等待暂停屏障期间若 stop/abort/fatal 先终止实例，请求必须拒绝，不能返回可用 lease；首版不提供初始化暂停协议。

第一份 lease 生效时：

1. 处理到暂停屏障前应完成的当前同步批次。
2. 中止尚未提交的 Portal/enterMap 准备，使其 generation/token 失效，恢复来源 travel idle。
3. 清空连续意图和 jump latch，不缓存技能/Up 重放。
4. 冻结业务时间、技能/保护期、怪物/投射物、业务 RNG。
5. 返回 lease，允许产品安全进入子 Frame。

已同步完成的转场保留；未完成 enterMap 以明确的 paused/cancelled 原因拒绝。暂停不等待任意内容 I/O，旧结果不得在后台提交新的 gameplay scene。

暂停期间允许当前场景的资源准备、ready/Retry 握手、资源 GC 和必要的 loading 表现继续；这些只能更新资源准备元状态，不能推进业务时间或结算。装饰性表现是否继续与业务暂停区分，角色/技能姿态应由冻结的业务时序决定并另行验证。

多个 lease 可以重叠，最后一个释放才恢复。release 幂等，重复调用返回同一完成结果。终止后的 release 无副作用，不重新启动实例。

恢复时重置 wallClockLast；暂停期间的墙钟时间不进入 accumulator，不补跑。保留暂停前不足一个 tick 的余量。恢复从 neutral 输入开始，仍遵守当前 ready 和转场准入规则。

产品在所有暂停来源解除且实例仍运行时重建 controls consumer，同步新 state。旧技能/Up 边沿与暂停前未消耗的 jump latch 不重放。

本草案选择最小恢复语义：新的 state 继续按 false→true 规则处理，所以恢复时仍按住 jump 可能触发一次新的跳跃。若产品要求“恢复后必须先松开再按才跳”，需另外设计真实输入基线/重新启用协议；不能把 consumer 创建时的合成 EMPTY state 当作物理松键证据，也不能仅忽略第一条 state 就声称解决。[S22][s22]

同步事件通知保持只读；在其调用栈内获取暂停等写操作按第 7 节拒绝重入。产品可先通过事件唤醒外层 async 流程，再在该流程中 await acquirePause。

### 6.3 产品组合示意

```ts
// 产品 async 流程中的示意；不是从同步事件监听器里直接执行。
stopControls();
const pause = await map.acquirePause("dialogue");
try {
  const result = await frame.call("dialogue", dialogueInput);
  // 产品解释业务结果；到这里父 Frame 已恢复。
  handleDialogueResult(result);
} finally {
  await pause.release();
  startControlsWhenAllowed();
}
```

若 map.run 在子 Frame 期间结束，产品仍应等 child call 恢复后再返回外层 Frame handler；不能用 Promise.race 在父 Frame 尚为 awaiting-resume 时提前返回。框架对此有控制流约束。[S11][s11]

## 7. 事件、观察快照与错误

### 7.1 小而明确的只读事件集合

建议通过一个类型化 `onEvent()` 订阅，避免首版公开大量内部事件通道。下面是公共事件骨架；combat notices 的稳定字段需在实现接口审查时逐项冻结。

```ts
interface MSCEventContext {
  readonly sequence: number;
  readonly mapId: string | null;
  readonly sceneEpoch: number | null;
}

type MSCCombatNotice =
  | {
      readonly kind: "hit-result";
      readonly source: "player-skill" | "mob-ordinary" | "contact";
      readonly targetId: string;
      readonly commandId: MSCCommandId | null;
      readonly result: "hit" | "miss";
      readonly displayValue: number | null;
    }
  | {
      readonly kind: "entity-defeated";
      readonly targetId: string;
      readonly commandId: MSCCommandId | null;
    };

type MSCEvent = MSCEventContext & (
  | {
      readonly type: "map-entered";
      readonly commandId: MSCCommandId | null;
      readonly kind: "initial" | "teleport" | "map-change";
    }
  | {
      readonly type: "transition-failed";
      readonly commandId: MSCCommandId;
      readonly code: string;
    }
  | {
      readonly type: "transition-cancelled";
      readonly commandId: MSCCommandId;
      readonly reason: "request-aborted" | "paused" | "frame-ended" | "stopped";
    }
  | {
      readonly type: "presentation-changed";
      readonly state: "loading" | "ready" | "error";
    }
  | {
      readonly type: "combat-committed";
      readonly notices: readonly MSCCombatNotice[];
    }
  | { readonly type: "status-changed"; readonly status: MSCStatus }
);
```

事件在内部提交完成后收集，在微任务中按顺序派发，保证同步 receipt 先返回。sequence 是本 Handler 的通知序号，不复用内部战斗 RNG/伤害事件序号作为所有通知的总序号。订阅不回放历史事件，当前状态通过 getStatus/getSnapshot 读取；建议在 run 前订阅，stopping/stopped 不再接受新订阅。

事件携带产生时的 mapId/sceneEpoch；派发时当前快照可能已更新，二者不能假定相同。初始进入的 commandId 可以为空，自动 Portal 则分配内部生成的命令关联 ID。同图 teleport 保留当前 sceneEpoch，依靠 commandId 与 kind 区分。

技能准入回执只报告接受；combat-committed 报告实际业务结果，displayValue 表示当前模型的显示数值，不声称扣除了真实 HP。实体 defeated 的具体业务定义应对齐当前进入死亡流程的提交点，不等待死亡动画移除。

事件不构成跨进程/重启的持久化消息协议。实例终止以 run 的最终 FrameOutcome 为准；需要持久化业务的产品另行定义自己的提交机制。

### 7.2 只读通知与重入

- 监听器允许读取 getStatus/getSnapshot。
- 监听器分发期间的状态修改明确以 `MSC_REENTRANT_CALL` 拒绝，不偷偷推迟为下一 tick。
- 同步准入方法返回 rejected/ignored；void setter 抛类型化错误；异步操作返回 rejected Promise。
- receipt.reason 使用 REENTRANT_CALL 等短名；MSCError.code 使用 MSC_REENTRANT_CALL 等带前缀名称。其他正常准入 reason 与错误 code 也按这个约定对应。
- 产品要响应通知，可在回调中唤醒 waiter，由外层 async 流程执行后续命令，或显式安排回调返回后的操作。
- 监听器抛错或意外返回 rejected Promise 只形成诊断，不逆转已提交状态、不默认终止运行。
- 取消订阅幂等。终止时先封闭新命令、终结 pending 操作，再按序派发已经收集的已提交通知和最终状态；只等待同步分发，不等待监听器 Promise。之后清监听器，再完成 run/stop，完成后不再产生事件。未提交候选不产生业务结果通知。

首版不公开可修改 candidate 的 beforeTick/onDamage 回调，也不直接复制 PokeMan 的可写 onMapEntering context。当前 NPC 能力尚不能支持一套完整的通用准备 hook；如有实际业务需求，再为经过验证的内容槽增加可取消 prepare 接口。[S2][s2]

### 7.3 观察快照

```ts
interface MSCViewSnapshot {
  readonly mapId: string;
  readonly sceneEpoch: number;
  readonly simulationTimeMs: number;
  readonly status: MSCStatus;
  readonly player: {
    readonly worldX: number;
    readonly worldY: number;
    readonly facing: "left" | "right";
    readonly locomotion: string;
    readonly bodyKind: "avatar" | "morph";
    readonly activeSkillId: string | null;
  };
  readonly mobs: readonly {
    readonly instanceId: string;
    readonly templateId: string;
    readonly worldX: number;
    readonly worldY: number;
    readonly life: "alive" | "dying" | "retired";
  }[];
}
```

返回脱离内部对象的不可变投影；首次地图提交前和停止清理后返回 null。simulationTimeMs 沿用当前地图业务时间，可随切换到不同地图而变化，不是全局墙钟。

首版不提供 restore(viewSnapshot)。观察快照、内部 inactive-map cache snapshot 和未来持久化存档是不同契约。内部 contextRevision、候选票据、RNG state、可变运行对象不通过这个接口公开。

### 7.4 错误分层

| 情况 | 表达方式 | 是否终止实例 |
| --- | --- | --- |
| 参数形状错误、重复 run、非法重入 | 类型化 MSCError / 相应 rejection | 通常否 |
| 技能冷却、姿态限制、当前 busy | 正常准入 receipt | 否 |
| enterMap 内容失败、准备取消、可恢复发布失败 | Promise reject + 转场事件 | 否，保留来源 |
| 不兼容初始内容、不可恢复状态/表现故障 | run 的 failed outcome | 是 |
| Frame/scope 取消 | run 的 cancelled outcome | 是 |
| 产品 stop | run 的 completed outcome | 是 |

稳定 code 与可读 message 分离；错误不泄露本机路径、Content capability 或可变内部对象。错误码清单在接口冻结时与实际失败路径逐一映射，避免把所有异常都包装为 CONTENT_FAILED。

## 8. 内容、规则和编译接口

### 8.1 一个内容域与显式 manifest

新 manifest 是提案，当前代码没有这个统一入口。建议首版一个 Handler 绑定一个 databasePath，目录显式映射 mapId 到 FieldPlan ref。通过已有 scope.content 读取，不再公开一套任意 reader 回调。[S12][s12]

```ts
interface MSCContentManifestV1 {
  readonly formatVersion: 1;
  readonly contract: "lrss-msc-v1";
  readonly tickMs: 20;
  readonly presentationAbi: 1;
  readonly rules: MSCRulesIdentity & {
    readonly definitionRef: MSCRecordRef;
  };
  readonly player: {
    readonly avatarPlanRef: MSCRecordRef;
    readonly skillPresentationRef: MSCRecordRef;
    readonly playerAttackPlanRef: MSCRecordRef;
    readonly feedbackPlanRef: MSCRecordRef;
  };
  readonly ordinaryAttackPlanRef: MSCRecordRef;
  readonly maps: readonly {
    readonly mapId: string;
    readonly fieldPlanRef: MSCRecordRef;
  }[];
}

interface MSCResourceRef {
  readonly databasePath: string;
  readonly namespace: string;
  readonly key: string;
  readonly contentVersion: MSCContentVersion;
}
```

RecordRef 地址相对 binding.databasePath。框架 record() 返回 value 与 contentVersion；模块读取后核对 ref 中期望版本，不假设框架 record 方法接受 expectedVersion 参数。resource 的 renderer-side client 与 scope.content 的调用签名也应分别适配，不能混为一个未经验证的 API。[S12][s12]

skillPresentationRef 与 feedbackPlanRef 是建议新增的 prepared records，用于取代运行时固定 group 读取与临时组装。首版可沿用现有内部计划的语义，增加明确版本和交叉校验。

player 内容在 run 前确定，首版每个实例一套；另一套角色/技能可以选择另一份 manifest。动态换装、任意 setAvatar/setSkillDefinition/patchRules 后续再定义。

每图的实际 placements、模板和模拟定义继续随 FieldPlan.mobPlan 提供，ordinaryAttackPlanRef 是实例共享普通攻击定义集。每次准备目标地图时，都要验证 mobPlan.ordinaryContentStamp 与共享 ordinary plan 的 compatibilityStamp 相同，并核对地图、玩家攻击、技能表现和规则 identity，再允许提交。构建阶段验证完整地图目录的唯一性、Portal 目标引用闭合和玩家计划一致性；运行时按需准备地图，不要求初始化加载所有地图。[S4][s4]

FieldPlan 当前包含 ms-scene-view RenderNode、fieldState.player 和 avatar 投影，并非纯物理地图格式。首版保留运行时/renderer 联合契约；编译时必须使各 FieldPlan 的玩家表现与 manifest.player 一致，或通过明确的玩家插入点组装。只增加 avatarPlanRef 而仍使用地图里固化的玩家是不完整实现。[S13][s13]

当前 FieldPlan 自身没有统一的顶层 formatVersion；新增 manifest/plan envelope 的版本必须标为迁移，不能假定当前数据已包含这些字段。

### 8.2 规则只有一个来源

规则定义由 manifest.rules.definitionRef 指定，规则 identity/hash 贯穿编译、验证、运行时和内部缓存。Builder.expectedRules 只用于断言匹配，不提供第二份可覆盖内容的 inline policy。

rules.hash 是编译工具对规范化规则定义计算的业务兼容摘要，不包含其自身 hash 字段；definitionRef.contentVersion 是最终记录字节的版本。初始化准备阶段核对实际定义的 id、revision 和规范化摘要，与 manifest、expectedRules 和各 prepared plans 一致。仅比较两份声明不足以证明实际执行规则一致；摘要核验不进入20ms tick。

首版建议只支持一个明确命名的算法模型，例如拟议的 `cast-hit-count-v1`；当前 Adventure M8.5 参数整理为产品配置。可数据化字段包括技能 ID/动作绑定、有效命中节点、范围、目标数、冷却和已实现模型的阈值。允许的字段与范围按真实算法逐项审核。

20ms 步长、攻击/普通攻击/接触裁决顺序、目标重检、死亡取消、RNG 推进和转场快照语义仍由模块算法负责。规则数据不持有状态，也不执行任意异步宿主回调。

当前规则同时写在 policy、内容校验和状态机中，例如 countAfter===3、amount>100、固定技能等级/帧数量。编译器、validator、状态推进与兼容 stamp 必须一起迁移，不能仅在 Builder 增加一个参数。[S14][s14] [S15][s15]

### 8.3 产品审计总量必须从通用校验中分离

当前普通攻击 validator 强制 68 模板、35 攻击、40 缺省 delay 和类型分布 12/17/6；M8.5 构建又强制 122 地图和精确地图清单。这些约束会直接阻止只有两张图、一只怪的第二消费者。[S16][s16] [S17][s17]

| 校验 | 所有者 |
| --- | --- |
| 字段、数值范围、时间量化、唯一 ID、引用完整、支持的算法、容量上限 | 模块 |
| 具体 122 地图、68 模板、来源指纹、产品已审计清单和确切选中帧 | Adventure qualification |

同样审视固定 WZ 路径、技能 ID、level30 和精确帧数：属于产品选中内容的检查移到 adapter/qualification；属于算法实际支持范围的检查保留并明确声明。分离不等于删除校验。

### 8.4 资源身份和预算

进入 renderer 的资源采用完整 databasePath/namespace/key/contentVersion 身份。原始读取池、解码服务、资源集合、场景 preflight、双场景预算和借用/释放要同时使用一致身份。

当前读取池反向导入固定 adventure 数据库，解码服务主要以 namespace/key/version 索引。这是提取时必须消除的产品耦合。[S18][s18] [S19][s19]

Builder 首版只公开地图缓存配置。当前默认 3 张 inactive maps、TTL 300000ms，允许范围分别为 0–16 和 0–3600000；可继承并明确其仅控制保留策略。inactive 地图不因缓存保留而自行推进模拟。[S9][s9]

renderer 的 decoded/raw/concurrency/timeout 等是安装级配置，不能让每个 worker-side Builder 覆盖同一个 browser-side 共享 service。若以后开放，应通过 presentation bootstrap 传递一致的纯数据限制，冲突时明确拒绝。Content client、lease、ImageBitmap 等 capability 不进入 RenderNode data。

资源 cache 的预算不是总浏览器内存预算；多个实例共享资源时还必须验证一方关闭不会释放另一方仍持有的引用。

### 8.5 构建工具公开面

建议 `./tools` 提供下列有限能力，具体 input schema 在相应计划迁移阶段冻结：

| 拟议函数 | 输入/输出职责 |
| --- | --- |
| `compileMapPlan(normalizedInput, options)` | 从规范化地图、碰撞、实体和资源索引生成计划 |
| `compilePlayerPlans(normalizedInput, options)` | 从受支持的角色/技能模型生成 prepared records |
| `buildContentManifest(plans, options)` | 生成显式目录、版本和规则引用 |
| `collectResourceClosure(plans)` | 收集完整资源身份，检查重复与版本矛盾 |
| `validatePublishedContent(finalEntries, manifest)` | 从最终发布字节验证版本、引用、协议和预算 |

这些工具不接收 Adventure repoRoot、.work、WZ 安装路径作为隐含依赖。源格式解析和产品选择在 adapter。最终字节校验不回到源目录补齐缺失内容，沿用现有发布链对此的做法。[S17][s17] [S20][s20]

## 9. 表现与包发布接口

| 拟议 export | 内容 |
| --- | --- |
| `.` | Builder、Error、公开接口类型 |
| `./contracts` | 稳定 prepared-content 契约与验证 |
| `./tools` | 编译和发布验证工具 |
| `./browser/...` | classic browser JS/CSS 等配套产物 |
| `./presentation-manifest.json` | 配套产物列表、ABI 和版本标识；字段待发布阶段冻结 |

主入口不能因 tools 而带入 Node 文件系统能力。browser 产物继续遵守当前 PWA 所需的加载形式；PokeMan 将 browser JS/CSS 与根入口分别公开，可以沿用这种发布布局。[S1][s1]

产品继续定义 game.json、launch 与最终 presentation 资源。产品 builder 将薄 Subsystem 编译为自包含 executable，从公开 export 获取 browser 产物，不深导入模块私有路径。[S20][s20]

运行时、renderer 与内容 ABI 在首版统一版本。保留 ms-* 标签可以减少一次迁移的变化面，但安装层需要保证同一页面只有兼容主版本；存在标签时必须验证协议兼容，不能直接静默跳过注册。

发布包清单使用 files 白名单。去除依赖原仓库相对位置的 file: 路径；框架依赖采用可解析的声明版本或配套版本化制品。最终是否用 peerDependencies 按框架实例与包解析约束确认，不能只把原依赖改名。

## 10. 产品调用示意

以下 helper 属于拟议的 Adventure 产品适配代码，不是现有函数。adventureLaunch 提供构建产生的真实 manifest ref 与启动入口，避免在示例里伪造内容哈希。

```ts
import { defineSubsystem } from "@loomrealm/subsystem";
import { MSCBuilder } from "@adventure-island/lrss-msc";
import { adventureLaunch } from "./adventure-config.mjs";
import { bindAdventureControls } from "./adventure-controls.mjs";

export default defineSubsystem((scope) => ({
  async frame(frame) {
    const map = new MSCBuilder(scope, frame).build({
      ownerSubsystemKey: "adventure-map",
      content: adventureLaunch.content,
      expectedRules: adventureLaunch.rules,
      mapCache: { maxInactiveMaps: 3, inactiveTtlMs: 300_000 },
    });

    const off = map.onEvent((event) => {
      // 只读通知；需要切图/对话时唤醒产品自己的 async 流程。
      notifyProductWorkflow(event);
    });
    let input;
    try {
      input = bindAdventureControls(scope, frame, map.controls);
      return await map.run(adventureLaunch.entry);
    } finally {
      input?.close();
      off();
      await map.stop();
    }
  },
}));
```

`notifyProductWorkflow` 同样是产品 helper；本例只展示边界，不实现完整剧情循环。产品 base 继续拥有唯一 controls producer，map 产品适配只创建 consumer。

## 11. 原子性与迁移约束

现有 map-combat-runtime 的候选涵盖怪物、攻击、受击、RNG、事件序号和追击意图，提交后一起安装；Portal 有专用 transition ticket。[S21][s21]

但正式 runCombatTick 在外部先计算局部玩家 movement，再调用 combatOwner.step，未传可选 preflight；最终 publishPresentation 在 simulation loop 后。首版承诺统一业务所有权和既有转场语义，不宣称已经具有每 tick 的完整业务/最终画面原子事务。[S4][s4] [S21][s21]

| 现有位置 | 重构落点 |
| --- | --- |
| `subsystem.mjs` 的 frame 生命周期与主循环 | Handler 内部运行实现 |
| 同文件 controls consumer、SKILL_BY_BUTTON | 产品输入适配；模块保留语义准入 |
| 固定数据库与 bootstrap 加载 | ContentBinding + manifest |
| 固定技能 group 读取、临时组装 | prepared player records + 工具编译 |
| 组件与系统互相引用的纯模型 | 模块内部 contracts/model |
| `cms-actor` 被正式路径复用的纯 avatar model | 保留并移入共同下层，不能随旧 browser 组件一并删除 |
| 产品内容总量/清单校验 | Adventure qualification |
| PWA 的物理源码路径白名单 | 产品薄入口 + 模块公开产物 |

保持当前玩法的提取与新增 pause/stop、内容 envelope、明确 command receipts 分开标记，分别验收。第一轮不同时引入新的战斗系统、可变 tickMs 或多 renderer。

## 12. 接口验收建议

这些是后续实施的验收要求，不是本轮已执行的测试结果。

| 验收主题 | 必须证明的行为 |
| --- | --- |
| 生命周期 | build/run 单次，stop 幂等，取消/失败清理，无旧任务复活 |
| 输入时序 | state 不 drain；jump 仅正确上升沿；技能先 drain 再准入 |
| Up 与绳梯 | Up 不变成 jump；普通/变身角色攀爬暂停恢复保持当前行为 |
| 准入回执 | 拒绝不安装该请求的新业务，允许旧 tick 正常推进 |
| 转场提交 | 同图发布失败不误报 committed；跨图失败保留来源；迟到 abort 不回滚成功 |
| 表现就绪 | enterMap 提交与 ready 区分；旧 binding 不能改变当前准入 |
| 暂停 | 技能/保护期不补跑；准备中的转场取消；ready 不解除 pause |
| 多暂停来源 | 一个 lease 释放不恢复；重复/终止后 release 安全 |
| Frame 组合 | child call 期间不推进业务；父 handler 不提前返回；恢复 state 按已声明的跳跃语义处理 |
| 状态与事件 | 快照不能改内部状态；重入明确拒绝；监听器失败不回滚 |
| 规则兼容 | 编译/验证/runtime/cache 同一 identity；不兼容缓存明确失效 |
| 小内容集 | 两张图、一只怪可通过模块验证，产品审计清单仍独立成立 |
| 资源隔离 | 不同内容域同名资源不混用；多实例引用互不误释放 |
| 包安装 | 仓外安装真实 tarball 和声明依赖，只用 exports 即可构建 |
| PWA | 从最终字节检查 executable、browser ABI、资源引用与版本 |

第二消费者应使用不同数据库名、地图/角色/技能标识与少量自有或合成内容，遵循首版支持的模型。仅在原 workspace 用源码路径运行一个例子，不足以证明独立安装。

## 13. 待讨论与冻结顺序

### 建议优先确定的取舍

1. 接受 Builder/Handler 与产品 Subsystem 的边界。
2. 接受单实例单内容域、manifest 作为内容和规则入口。
3. 接受持续输入/技能准入/异步转场的不同调用语义。
4. 接受只读事件与明确的重入拒绝政策。
5. 决定 pause/stop 是否随首个公开版本提供；若延期，必须明确限制产品 child Frame 集成，不能假定自动暂停。

### 实施前仍需冻结的细节

- 最终包 scope、Builder/Handler 名称、pressUp 命名。
- 是否升级恢复后的输入为“真实基线不产生 jump 边沿”；当前草案采用普通 state 语义并已说明体验取舍。
- RulesProfile 的具体字段、参数范围和固定算法模型标识。
- prepared player records 与 FieldPlan 玩家插入/一致性契约。
- combat notices 的稳定字段、错误码全集与诊断接口。
- 地图缓存 TTL 在显式暂停中的时钟规则；需沿实际 map-session 时钟明确冻结。
- presentation manifest 的字段、注册版本检查和安装级资源限制传递。

NPC/怪物技能扩展、运行中换装、持久化存档和任意地图 ID 可以在后续版本提出，不应通过当前未实现的空接口提前承诺。

## 14. 源码依据

所有链接固定到本次核对提交，避免随开发分支移动而改变本文依据。

- [S1：PokeMan Map 包声明][s1]
- [S2：PokeMan Builder / Handler][s2]
- [S3：PokeMan 产品 Map Subsystem][s3]
- [S4：Adventure 正式 Subsystem][s4]
- [S5：LoomRealm 公开 Frame / Scope 模型][s5]
- [S6：Adventure scene presentation gate][s6]
- [S7：Adventure movement intent][s7]
- [S8：Adventure skill presentation][s8]
- [S9：Adventure 地图缓存][s9]
- [S10：Adventure Portal logical index][s10]
- [S11：LoomRealm 内部 Frame runtime，仅用于核对语义][s11]
- [S12：LoomRealm ContentClient][s12]
- [S13：Adventure FieldPlan 校验][s13]
- [S14：Adventure 玩家攻击状态][s14]
- [S15：Adventure 玩家攻击内容计划][s15]
- [S16：Adventure 普通攻击计划校验][s16]
- [S17：Adventure M8.5 prepared-content 构建/验证][s17]
- [S18：Adventure 共享资源读取池][s18]
- [S19：Adventure 解码资源服务][s19]
- [S20：Adventure PWA 安装包构建][s20]
- [S21：Adventure 统一 combat owner][s21]
- [S22：LoomRealm common-controls consumer][s22]

[s1]: https://github.com/lithdoo-labs/pokeman/blob/ee7c60ef1fd715e73b2125e425091b9374a195b4/game-libs/map/package.json
[s2]: https://github.com/lithdoo-labs/pokeman/blob/ee7c60ef1fd715e73b2125e425091b9374a195b4/game-libs/map/src/runtime.ts
[s3]: https://github.com/lithdoo-labs/pokeman/blob/ee7c60ef1fd715e73b2125e425091b9374a195b4/subsystems/map.mjs
[s4]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/systems/adventure-map/subsystem.mjs
[s5]: https://github.com/lithdoo/loom-realm/blob/2967d43476e98286efcf17498e721f12c1f4cdb1/packages/subsystem/src/model.ts
[s6]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/systems/adventure-map/scene-presentation-gate.mjs
[s7]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/systems/adventure-map/movement-intent.mjs
[s8]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/systems/adventure-map/skill-presentation.mjs
[s9]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/systems/adventure-map/map-state-cache.mjs
[s10]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/systems/adventure-map/portal-logical-index.mjs
[s11]: https://github.com/lithdoo/loom-realm/blob/2967d43476e98286efcf17498e721f12c1f4cdb1/packages/subsystem/src/internal/frame-runtime.ts
[s12]: https://github.com/lithdoo/loom-realm/blob/2967d43476e98286efcf17498e721f12c1f4cdb1/packages/subsystem/src/content.ts
[s13]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/systems/adventure-map/field-plan-model.mjs
[s14]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/systems/adventure-map/player-attack-state.mjs
[s15]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/systems/adventure-map/player-attack-content-plan.mjs
[s16]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/systems/adventure-map/mob-ordinary-attack-plan.mjs
[s17]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/scripts/pwa/build-m85-prepared-content.mjs
[s18]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/components/ms-field/src/resource-read-pool.mjs
[s19]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/components/ms-field/src/render-resource-service.mjs
[s20]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/scripts/pwa/build-installation-bundle.mjs
[s21]: https://github.com/lithdoo-labs/adventure-island/blob/9841bfea1598db0d93dbadaf43e3fff6c1981246/systems/adventure-map/map-combat-runtime.mjs
[s22]: https://github.com/lithdoo/loom-realm/blob/2967d43476e98286efcf17498e721f12c1f4cdb1/game-libs/game-common-controls/src/consumer.ts
