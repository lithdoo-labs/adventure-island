# 内容基线与可重复导出

> 2026-12-12 修复更新：原默认 PWA 已恢复，组件位于根级 MSC，原运动内核接入 LRSS。自编玩法试验已封存，不参与产品或验收。最新状态见 [修复记录](REPAIR-20261212.md)；下方旧试验描述和命令不代表当前实现。

> 2026-12-12 核查纠正：撤回此前“三批完成 / 约 80%”结论。MSC 组件抽取与原游戏行为迁移未完成，并发现已复现缺陷；当前状态以 [完整核查](AUDIT-20261212.md) 为准。下文仅保留历史阶段记录，不作为迁移验收。

以下保留 2026-12-11 的阶段记录；2026-12-12 跨图修复、内容/Runtime 与客户端验收进展见文末。

2026-12-11。当时范围：修复游戏内容的可复现字节输入，并导出 LRSS Map/Mob 静态内容切片。

## 游戏输入修复

原有摘要失败来自已审核输入的混合换行格式：6 份 Mob ActionFrame、Free Market back-layout、两张 Obj flow 地图的 Map 记录及 physics.default 共 10 个文件需要 CRLF。逐项仅恢复 CRLF 即与原审核摘要一致；未修改字段、未放宽准入，也未重写游戏采用摘要。

`.gitattributes` 明确这 10 个文件的 checkout 格式；`projects/world-travel/content/reviewed-text-bytes.json` 记录预期字节摘要；测试同时核对文件摘要和 Git 属性。derive-back.py 显式指定各输出的换行格式，避免 Python 随平台改变字节。

PWA staging 已成功构建：123 图，6,257 条 Content，2 个 executable。bundleId 为 `loomrealm-pwa-sha256-038997fb6e6c622d1d2e87db2e30190bdeb53981d099cc185b5eb03f9d055157`；安装文件 SHA-256 为 `79c52443094d513bb0bc43e833c0615631ad80db99e3948c098f1391f9e8ea23`。pwa:verify 已通过，覆盖全部 7,626 个地图组合；安装计量 201,439,009 bytes。40 帧 NPC 像素校验及 2493×340 背景无损重建通过。

M8.7 安装归档与 costs.json、M8.6 预算报告从原工作区只读复制，均由既有审核摘要验证后使用。它们仍是需单独准备的本地构建输入，未加入 Git。

## LRSS 导出

保留原有 12 个 Git blob 身份，以 Git 原始字节重新计算 SHA-256，修正原 lock 的 12 条错误摘要；map 222000000 的 Portal 行数由 23 修正为 22。原值及修正依据保存在 examples/minimal-map-content-v0/source-digest-corrections.json。

`npm run content:export -- --output .work/<新目录>` 校验并导出：
- 12 份固定源记录/表；
- 两图 376/18 条 Foothold、Portal/EntryPoint 源身份与目标引用；
- fixture (45,333) 位于 Foothold 312 中点的静态事实；
- 2230108 的动作、普通攻击、攻击表现与 22 个资源依赖；
- 每张 PNG 的实际解码、尺寸、字节摘要；
- 定义、来源、资源及逐文件 SHA-256 清单。

定义输出使用固定 UTF-8/LF JSON，源文件保持锁定 Git 字节；文件清单按 POSIX 路径排序。两次独立导出清单 SHA-256 均为 `21edbad271939755c42466de53ddb477544bfe3774d511980a72b7f04ebfb70b`。8 项测试覆盖重复导出、候选 LF/CRLF 等价、摘要篡改、空间篡改、缺失依赖、错误 Portal、非空输出保护及历史字节约束。

新增 LRSS content export CI，安装固定 Pillow 依赖并运行上述测试、导出和上传内容切片；本机未执行远程 CI。

## 尚未验收的范围

这是 Map/Mob 静态内容切片。Avatar/Morph/玩家技能资源、完整 ground profile、Spawn 身体净空、运行碰撞、Portal 到达采用、自然 Rope 往返、Handler/Actor 运行模型仍需后续完成。候选 JSON 继续保留 runtime-pending 状态。

## 游戏回归记录

完整 Node 回归：635 项，578 通过、2 失败、55 跳过。两处失败均为 PWA 测试模块初始化时 `struct.physics.Default/physics.default` 内容身份冲突；该次执行期间仍在恢复输入字节，因此不能作为最终稳定输入的验收。输入固定后的针对性复验已通过内容初始化及首个测试，随后停止整组重复打包测试，未获得整组通过结果。实际 staging 构建与 pwa:verify 的通过结果见上文，不等价于完整测试集通过。

首次浏览器验收在首次安装的 60 秒等待内未进入 ready。浏览器脚本现记录 console error、requestfailed、document 状态，并将约 269 MB 安装包的首次安装等待设为 180 秒；游戏自身 30 秒场景准备上限未修改。第二次验收通过首次安装、11 个 NPC 与 TV 准备，但天空之城往返出现 Scene preparation timed out；当时 PWA 单测复验仍在运行，因此另行执行无单测并发的浏览器复验。最终复验仍在 map 200000000 超时：准入 746 张图片/80,881,204 bytes，超时后诊断 pending=206，console/request/page errors 为空；首次安装和自由市场 11 个 NPC/TV 仍通过。该跨图问题尚未修复，完整浏览器验收未通过，需在后续运行时工作中定位。

本地证据：仓库根目录 `.work/content-staging.log`、`.work/content-verify.log`、`.work/content-pixels.log`、`.work/lrss-export-tests-final.log`、`.work/content-tests.log`、`.work/content-pwa-tests-final.log`、`.work/content-browser-final.log`；浏览器步骤报告在游戏目录 `.work/test-hub/pwa/run.json`。

可版本化摘要见 [阶段验证证据](evidence/content-baseline-20261211.json)。

## 2026-12-12：跨图修复与 Morph 切片

天空之城超时已修复。NPC 动画反复写入相同 `data-render-state=ready`，MutationObserver 每次都触发完整场景准入；失败运行的 CPU 采样中 npcUnion 自身耗时约 20.8 秒。ScenePreparation 现读取 attributeOldValue，忽略无变化的状态写入；真实状态变化、节点替换、旧请求隔离及 Retry 仍正常处理。没有提高游戏 30 秒准备上限或资源预算。

场景专项 5/5、渲染资源专项 25/25 通过。修复后的正式 staging 包在全新 Chromium 安装中完成全部 6 步：自由市场 11 个 NPC/TV、天空之城/雪域集市/水下世界三组真实键盘往返、Retry 恢复和已移除出口检查；console/request/page errors 为空。新包核验覆盖 123 图、7,626 对组合，6,257 Content、2 executable。安装 SHA-256 为 `eff668779f56fda4cfa51594add69e82cf396b0504bff2a94657b830bfccd6f5`。

新增 [Morph1001 五动作切片](../examples/minimal-morph-content-v0/README.md)：两份源表与 52 张 PNG 固定 Git blob/SHA-256，58 帧保留源顺序、字符串帧名、几何、delay 与 UOL。导出器实际解码、核对图片尺寸，拒绝缺框、重复帧、漏包或摘要变化。两次输出的全部 58 个文件字节一致，manifest SHA-256 为 `2d18ec38721cf7affe0ce6aa21ba726b1448a06973e57dad883f28337fb0ff47`。内容测试现为 14/14；CI 同时导出 Map/Mob 与 Morph，远程 CI 尚未运行。

Morph 仍未安装到 Avatar，也未验证运动、技能或身体替换。接下来补齐普通 Avatar 外观组合及玩家技能采用，再将各静态切片合并为最小运行输入，完成 Spawn 净空与 Handler/Avatar/Map/Slot/Mob 运行链。游戏浏览器验收通过不能代替 LRSS 核心运行验收。

本轮证据见 [验证摘要](evidence/preparation-and-morph-20261212.json)。本地日志为 `.work/preparation-{regression,resources,staging,verify,browser,pwa-initialization}.log` 和 `.work/morph-content-tests.log`；性能采样位于游戏目录 `.work/test-hub/probe/`。

此前失败的两个 PWA 测试模块现已在固定输入下完成初始化，筛选出的 handoff / staging preflight 两项通过（约 258 秒）。这确认初始化冲突不再出现；本轮没有重跑两文件的全部重复打包用例，也未将历史全量回归改记为全绿。

## 2026-12-12：普通 Avatar、玩家技能与核心闭环

普通 Avatar/5121003/5121005 切片已补齐，源锁定 80 个输入，实际解码 34 张 PNG，纸娃娃四动作共 9 帧锚点组合通过。Player manifest SHA-256 为 `010fd6a4f5a2c42e5e228879d780ff145a61c244ac2e4374a9e96e1350401eba`。三切片共 108 个资源引用可由 ground builder 组装。

根项目已实现实验性 Handler/Avatar/MapInstance/Slot/Mob 运行链，独立宿主完成 Morph 安装、正向玩家命中触发普通攻击、死亡占位释放/新生、Portal 准备失败回滚及双图返回。Avatar 身份和最新运动配置保持；地图快照不含 Avatar。详见 [运行样例](RUNTIME-PILOT.md)。

这更新了前文“核心尚未实现”的历史状态，但不代表游戏已接入 LRSS。旧候选中的 pending 状态仍不自动晋升为发布 ABI；本轮验收范围是版本化适配器上的 headless profile，实际 Renderer 与自然 Rope 返回继续单列。

本阶段最终结果：19 项内容测试、21 项运行测试与独立宿主全部通过；[证据摘要](evidence/ground-runtime-20261212.json) 包含三切片摘要、108 个资源引用计数、实现摘要和 trace 摘要。

## 2026-12-12：资源与表现接入游戏客户端

游戏 `apps/lrss/` 已直接使用根 Handler，并复用地图 Custom Elements、资源缓存、Avatar 锚点/遮挡和世界排序。真实内容构建补齐双图表现后共 306 个资源身份、8,479,417 PNG 字节；源三切片摘要保持不变。浏览器核对内容/PNG 摘要和实际解码尺寸，身体/地图准备失败保留原场景，关闭取消迟到资源并释放所有租约。

Chromium 九项真实客户端验收通过，包含键盘运动、普通 Avatar/Morph/技能绘制、普通反击、死亡/再生、跨图失败重试和身份保持、缓存复用、启动失败恢复、关闭中取消。另复跑内容 19/19、核心 21/21、资源表现专项 25/25。截图已人工查看普通 Avatar、技能和井口到达画面。详见 [客户端验收与整体进度](CLIENT-PILOT.md)及[证据摘要](evidence/client-runtime-20261212.json)。

客户端是 World Travel 的实验入口，不替换旧 LoomRealm PWA worker；跨图接近使用显式定位，Rope 自然往返仍未验证。未宣称 123 图完整迁移、历史全量回归、远程 CI、移动触控、离线安装、长时间 soak 或部署通过。

## 2026-12-12：绳梯与自然移动往返

原 Map source-lock 中的两份 Rope 表现已派生为运行定义，新增严格几何/标志/身份校验。Map manifest SHA-256 为 `1892a61f4c0123f61679591abfc0ac3b1b4ef4fd1173ceb0edbee2289b2e9950`。普通 Avatar 增加 rope/ladder 各两帧，六动作共 13 帧，Player manifest 为 `b76a1096957cfdc44e179a69e4269ac11a3fd7f9fed3e796bb6530561607f2b3`；34 张玩家资源与客户端 306 个资源身份保持不变。

`lrss-ground-rope-experimental-v1` 贯通抓绳、悬停、上下攀爬、端点规则与方向跳离。客户端 ↑ 在附近传送门与持续攀爬之间仲裁；普通 Avatar 有真实背面攀爬帧，Morph1001 当前不支持攀爬。已删除客户端定位功能，独立示例也改为自然输入路线。

内容 20/20、核心 25/25、独立示例 13 条 trace、浏览器 10/10 通过。浏览器执行童话村—井口两次真实往返，验证下爬、方向跳离、重新抓绳与顶端悬停；没有定位调用、状态注入或替代时钟，只有四次成功 Portal 提交改变 continuity。详见 [绳梯验收](ROPE-PILOT.md)和[版本化证据](evidence/rope-runtime-20261212.json)。该结果替代上节自然 Rope 尚未验证的边界，其他完整产品迁移、Water、远程 CI 和部署边界保留。
