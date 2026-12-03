# 索命 / 金手指施放表现验证（2026-12-03）

本记录验收施放表现与内容闭包，不验收CMS079战斗parity。完整目标选择、伤害、金手指八段命中、索命特殊位移、眩晕和Hit/mob表现均未启用。采用的地面/地图限制、基准攻速6与临时再次施放门见[设计§9](../../../design/architecture/M8.1-SNATCH-DEMOLITION-ALIGNMENT.md#9-本次实施与显式产品规则)。

## 1. 源转换

- importer v3从固定Skill/Morph/String WZ重新读取，并从本机只读`D:/Coding/data-store/.mxd_resource/wz_files/Effect.wz`读取烟雾输入；四份SHA-256均与原固定值一致。
- 新staging：`.work/m81-snatch-import-20261203`。逐一比较所有既有文件，内容未变；仅新增23文件（19 PNG及四个Skill/Group文件）。
- 索命19个Canvas的RGBA摘要与独立[源审计](./snatch-source-audit-20261203.json)一致，30等级原字段逐行一致；11个snatch身体帧复用现有资源。
- [新manifest](./skill-import-manifest-snatch.json)：4技能、110等级、118文本叶子、162技能Canvas、15视觉节点、150视觉帧、239个Morph逻辑帧、392个Skill PNG、14个Effect PNG。
- 内容SHA-256：`bd5bd48a10ae58734a02b3f45dfa44225e532ddbe45809099aff146e1ed9c33a`。

## 2. 直接相关自动化

执行：

```powershell
node --test systems/adventure-map/test/skill-presentation.test.mjs systems/adventure-map/test/skill-source-closure.test.mjs test/skill-pwa-content.test.mjs
```

16项全部通过。覆盖真实FSDB读回和完整资源引用闭包、发布资源子集、Morph精确准入、地面/地图限制、重复键、身体与尾效独立、索命尾效叠加金手指、固定施放朝向、金手指长时间小图帧、资源就绪不阻塞攻击时钟、过期推进余量、形态到期清理、同图变身不能绕过再次施放门以及逐帧攻速截断。

## 3. PWA实际验证

- `npm run pwa:staging`通过，使用固定LoomRealm `ab47fcb0b6b5ac9e20bf455a7efb55e201f7263e`。
- `npm run pwa:verify`通过；安装包含2568个Content条目、2个executable。
- Bundle：`loomrealm-pwa-sha256-42a1b2f747814d6bad4651c00edcd6af565f12096a12cf807fa9924565d72b00`。
- Generation：`pwa-v1-a6552c0b664b8a4df2d8975da1062b1a`。
- `npm run test:skill-pwa`访问`http://127.0.0.1:4173/pwa/adventure-island/`，真实Chromium首按测试通过（约35秒）。
- 浏览器确认普通形态X/V不施放；C变身；V显示真实snatch和先小图后可见的Use；反向输入不翻转攻击；身体结束恢复按住方向的移动；X的第3帧实际画布为1×1；身体DOM实例保持；无伪造目标效果；攻击中C拒绝；再次施放门到期后可以重放；最终C返回Avatar；无pageerror或HTTP错误。

## 4. 扩展回归及限制

- 安装包CLI的三次重复构建逐字节一致性测试通过（约391秒）。
- 对最终staging产物独立检查：presentation与根清单一致、两份executable内容哈希正确、资源与group命名空间白名单通过；索命已发布、旧潜龙出渊技能组未发布、两技能目标hit/mob图片未发布。
- 更新了既有测试中过时的subsystem导入预期、技能渲染脚本及烟雾资源命名空间白名单。根入口导入断言定向复测通过。
- 框架空应用启动测试在沙箱内遇到进程权限错误，使用所需权限定向复测通过。
- 完整`npm test`未得到全绿结果：沙箱内多项构建因Git元数据/进程权限失败，已停止该轮并保留`.work/snatch-npm-test.log`。后续有权限的安装包定向运行通过一致性检查后停止；其进程在白名单修正前已加载测试，不将其余未完成用例报告为通过。最终产物白名单另按上面的独立检查验收。
- `git diff --check --ignore-submodules`通过。这里的16项技能专项测试、实际Chromium测试和PWA构建验收，不等于完整仓库回归全部通过。

源码修改未提交；验证使用工作区构建，manifest里的gameCommit仍是构建时HEAD，不能将其理解成已提交的新实现。

## 5. 技能资源预加载修复（2026-12-03）

新增游戏侧 `ms-skill-resources`：玩家 Frame 启动后提前准备已有 Morph、Use 和烟雾资源，与 `ms-morph/ms-effect` 共享解码缓存。当前仍使用原始散图，未修改 LoomRealm 核心，也未引入图集协议。后台预读并发为 2，活动资源并集限制为 256 项/32 MiB；Avatar 继续使用原来的 64 项默认缓存。

- 8 项缓存专项测试通过：112 项准备与复用、并发限制、活动绘制 pin、迟到解码取消、失败后重新读取、计划替换、并集数量/内存限制和客户端隔离。
- 渲染域生命周期测试通过：首次 C 前发布静态资源域，身体替换不更新该域，Frame 退出关闭该域。既有技能/资源闭包及 runtime 专项也通过。
- `npm run test:skill-pwa` 两项 Chromium 测试通过，包含独立组件及实际 PWA。真实准备结果为 112 张、4,641,148 字节、loading=0；C/X/V、取消和再次变身后仍为 112 次读取、112 次解码，无新增加载。独立组件测试确认资源准备不发送 body.ready，首次绘制才发送，最后一个资源持有者释放全部图片。
- 实际 PWA 两次 C 至 Morph 首帧约 139ms、357ms；动作、施放朝向、金手指 1×1 帧和移动恢复检查通过，无 pageerror/HTTP 错误。日志：`.work/skill-preload-browser.log`。
- **持续帧率问题尚未修复**：变身站立/行走 P95 约 133ms，索命约 150ms，金手指约 133ms。预加载完成后仍复现，不能将本轮改动报告为全部卡顿问题的根因修复。
- 最终 `pwa:staging`、`pwa:verify` 通过，2568 个 Content、2 个 executable；Bundle 为 `loomrealm-pwa-sha256-6425fcae3538ed6d26ae0136092318e89ee31ffb97538f786097178876605fa6`，Generation 保持 `pwa-v1-a6552c0b664b8a4df2d8975da1062b1a`。三个受影响浏览器脚本与部署包逐字节一致。
- 完整 `npm test` 未完成：并行全量构建期间旧地图投影耗时超出 2 秒门槛；为串行验证性能，停止本轮完整回归进程树。构建和浏览器测试结束后，该用例单独复测通过（投影 1858.7ms/2000ms）。不将完整仓库回归记为通过。
- 重建 Field 浏览器包时同步了其已存在的 Avatar/技能校验源码，并补齐该构建入口对 `body-presentation.mjs` 的依赖；没有修改地图投影、技能业务时间或框架文件。源码及生成包均未提交。
