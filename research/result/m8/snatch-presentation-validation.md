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
