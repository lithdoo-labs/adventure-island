# LRSS-MSC 目录迁移兼容合同（M1）

**状态：** M1 迁移约束基线。  
**基线提交：** `c7efe956ce2ce79f679a2162754052126eebd600`。  
**规范合同：** [LRSS v1 PUBLIC-CONTRACT](../../lrss/PUBLIC-CONTRACT.md)。

本文件约束目录迁移，不替代 LRSS v1 合同、内容准入规范、Android 签名规范或 Pages 发布合同。任何与本文件冲突的批次方案必须先更新并审查本合同。

## 1. 不变项

### 1.1 Simulation 行为

- Handler 继续持有唯一 Avatar movement、Actor Body carrier、Map driver 和 Combat driver。
- 不创建第二份权威 Avatar、Map、Combat 或 Skill 时钟/状态。
- Tick 步长、阶段顺序、输入一致性、RNG 消费顺序、技能节点时间和原数值策略不变。
- 地面、水域、绳梯、碰撞和 scheduler 算法只搬迁，不重写。
- Map lifecycle 的候选准备、修订检查、失效、关闭和安装顺序不变。
- Actor query/write grants 的调用范围、同步消费、residency 绑定和离图失效语义不变。
- Portal 同图/跨图准备、取消、源状态采样、发布与 handoff 安装顺序不变。
- 发布失败时保留已提交状态；不擅自引入跨系统事务或补偿回滚。

### 1.2 Presentation 行为与身份

- Custom Element 标签保持不变：`ms-avatar`、`ms-field`、`ms-mob`、`ms-npc`、`ms-skill-visual`、`ms-viewport` 及兼容的 `cms-actor`。
- `presentation.json` 使用的 databasePath、namespace、key 保持不变，除非单独批准合同迁移。
- 浏览器 classic scripts 的有序拼接语义、生成入口和加载顺序保持。
- 资源读取、解码、缓存、释放、绘制准备和失败清理顺序保持。
- 表现层不得新增权威世界状态或第二份技能/战斗时钟。

### 1.3 内容与来源身份

- CMS079 WZ 原始输入、Git LFS 对象、manifest 和来源摘要不改写。
- 已审核 FSDB、正式内容快照、reviewed pins、内容准入记录及冻结差分夹具不因搬迁而重新生成或刷新。
- 内容 key、namespace、数据库路径和发布内容身份保持。
- 只允许把 Node 专用文件读取与浏览器可用数据模型分开；不能让浏览器依赖 Node fs。
- 内容 bytes 变化必须与路径变化区分；路径导致的 source-view/tree digest 变化需单独解释，不得伪称内容不变。

## 2. 产品与发布身份

### World Travel
- workspace/package 名 `adventure-island` 暂时保留。
- Game Entry、Subsystem key、PWA base path、manifest scope/start_url、Service Worker scope 保持。
- 原 Adventure Island 兼容 URL 保持。
- 原 APK 文件名、Android applicationId、签名证书、versionCode 规则保持。

### Boss Battle
- 独立 workspace、Game Entry、Subsystem key、PWA appId、base path、Service Worker scope 和 Android applicationId 保持。
- 不得引入 World Travel 的 runtime、战斗、技能准入或 MapSession 运行时依赖。
- 仅消费显式审核过的共享内容构建输入。

### Delivery
- Pages origin、产品路径、APK 路径、release artifact 名称、文件 allowlist、SHA-256 manifest、回滚与 Android Digital Asset Links 保持。
- 构建产物可因路径/构建工具改变而需要重新构建；任何内容或 APK 字节差异必须有明确解释和对应验收。
- 不在目录迁移 PR 中发布未经完整验证的新产品版本。

## 3. LoomRealm Submodule

- 当前 Submodule URL 和 gitlink commit SHA 保持不变。
- 只允许在专门批次修改 gitlink path。
- 原始 Submodule 与 LRSS-MSC adapter 是不同实体：前者是 `frameworks/loom-realm/` 下的 Git Submodule，后者是 `src/adapters/loom-realm/` 下的本仓库代码。
- 不复制子模块文件到本仓库，不修改 LoomRealm 源码，不升级框架版本。
- 迁移前记录 `git ls-tree HEAD projects/world-travel/loom-realm`；迁移后记录新路径 gitlink 并比较 SHA 完全一致。
- 干净 clone 必须能递归初始化子模块并按 CI 步骤构建。

## 4. 公开 API 与内部接口

- 根包当前 `lrss-msc` 的 `.` import/types 入口保持现有 v1 语义。
- 目录搬迁不自动扩大 API surface。
- 应用 API 与可信产品 adapter API 必须分层；内部 runtime、executionOwner、prepare、provider 和写授权不能仅因路径变化就变成公共应用接口。
- 新增 `./simulation`、`./presentation`、`./content`、`./content/node`、`./loom-realm` 等 exports 前，必须为每个子路径明确消费者、运行环境、类型入口、依赖闭包和稳定性等级。
- 根入口不得加载 DOM 注册或 Node fs 模块。
- Browser entry 不得传递引入 Node-only dependencies。
- Node-only entry 应明确标记，不得被产品浏览器 bundle 使用。
- 旧路径兼容 re-export 必须导出同一实现，不得维护双份代码；每个兼容入口须登记移除条件和消费者清单。

## 5. 每个迁移批次的强制证据

每个 PR 至少提供：
1. 旧路径 → 新路径清单；
2. 移动前直接消费者与传递消费者；
3. 静态/动态导入和路径字符串复核；
4. 新旧入口对象/类型一致性测试（适用时）；
5. 两个产品受影响的隔离构建结果；
6. 受影响测试集合对比：新增、删除、跳过和 glob 发现结果；
7. classic browser artifacts 和 presentation logical keys 核对（适用时）；
8. source-view、reviewed pins、payload/content SHA 与预算结果（适用时）；
9. 产品/Android/PWA 安装身份核对（适用时）；
10. 回滚步骤和回滚验证。

不得以“全套测试通过”替代列明实际执行的命令、提交 SHA、运行链接和测试摘要。

## 6. 分批提交和回滚

- 一批只处理一个主要责任域；目录移动、行为改动、API 语义改动分开 PR。
- 先移动、再调整命名、最后清理旧兼容路径。
- 每个批次保持可构建、可测试、可回滚；旧路径可作为过渡 re-export。
- 回滚时同步恢复文件路径、导出映射、生成器清单、构建脚本、测试发现规则和 CI 工作目录。
- 不使用 force push；不删除原始证据、冻结 fixture、历史提交或产品存储。
- M8 清理旧路径前，必须通过完整消费者搜索与双产品干净检出 CI。

## 7. 不属于目录迁移的工作

以下事项发现后单独登记，不与纯目录移动混做：
- 改变战斗/伤害/技能/NPC/Portal 规则；
- 改变 Actor、Map、Tick、候选和交接语义；
- 改变 FSDB 内容或审核范围；
- 改变公开 v1 合同；
- 引入新框架或升级 LoomRealm；
- 改变 PWA/TWA/Android 安装身份或发布域名；
- 新增 Boss Battle 战斗玩法。

任何例外必须先有独立 ADR/批准记录。