# WZ → 两个 PWA / TWA → GitHub Pages

发布配置以 `products.json` 为准。源码仓库是 `lithdoo-labs/lrss-msc`，站点仓库是 `lithdoo-labs/lithdoo-labs.github.io`，使用 GitHub 默认 HTTPS 域名。

- World Travel：`https://lithdoo-labs.github.io/pwa/world-travel/`
- Boss Battle：`https://lithdoo-labs.github.io/pwa/boss-battle/`
- Android：`https://lithdoo-labs.github.io/twa/world-travel.apk` 与 `/twa/boss-battle.apk`
- TWA 关联：`https://lithdoo-labs.github.io/.well-known/assetlinks.json`

## 源构建与准入

LoomRealm beta.4 的[安装与启动适配评估](pwa-installation-beta4.md)记录两款产品的启动实测、离线封版接入步骤和回滚约束。当前生产构建仍采用普通交付。

`source-assets/cms079/manifest.json` 固定 WZ 大小与 SHA-256，`.gitattributes` 将原始 WZ 存入 Git LFS。CI 拉取当前生成器使用的 11 个归档，锁定 wz-python 提交、Python 依赖与 PNG 压缩器，从空生成缓存构建。WZ 不进入 Pages 目录。

World Travel 在独立源目录生成内容并逐项比对已审核内容；人工维护项与已审核保留项有明确清单。源构建继续执行原快照、技能时序、提交/回滚与体积预算检查。Boss Battle 消费同一次已准入的源内容，只采用自由市场、基础 Avatar 和 NPC；不采用人物技能及地图怪物，也不导入 World Travel 的运行时产品子系统。

构建前需要根目录和固定 LoomRealm 的 npm 依赖、框架/MSC 构建，以及锁定的 Python/解析器环境。完整环境安装顺序见 `.github/workflows/pwa-ci.yml`，不要以平台默认 Pillow/zlib 代替其字节一致性配置。

```sh
npm run build:components
node projects/world-travel/scripts/source-build/build.mjs --no-cache --parser-checkout /absolute/path/to/wz-python
node projects/boss-battle/scripts/build.mjs
npm run pwa:verify
npm run test:source
node tools/testing/test-source.mjs --milestones
node tools/verification/compare-original-game.mjs
npm run test:products
node tools/testing/test-pwa.mjs
```

来源与验收记录输出到 World Travel 的 `.work/source-build/out/source-build.json`、Boss Battle 的 `dist/build-report.json` 和根目录 `.work/pages/`。真实 Avatar 测试夹具从 WZ 生成，不进入发布包。冻结原实现仅用于差分测试。

## CI 与发布

两个产品共用 [Android 工程](android/twa/app/build.gradle)。从仓库根目录执行 `node tools/pwa/write-twa-icons.mjs` 按产品生成五档密度的桌面图标和自适应图层。World Travel 使用回城卷轴（2030000），Boss Battle 使用扎昆头盔（1002357），各自与 PWA 共享[原始素材](../tools/pwa/icons/README.md)。随后在 `delivery/android/twa/` 下运行 `gradle :app:assembleDebug -Pproduct=world-travel` 或 `gradle :app:assembleDebug -Pproduct=boss-battle`。包名和启动路径来自 [产品清单](products.json)。

PR 执行无签名密钥的源码/浏览器回归与两个 Android debug 壳构建。受信集成分支和 main 额外使用现有签名身份构建两个 release APK；World Travel 保持原包名，Boss Battle 使用独立包名。versionCode 为 `1000000000 + github.run_number`。

`tools/pages/assemble.mjs` 在 Android SDK 36 工具下检查实际 APK 签名、包名、版本及启动 URL，再按白名单装配完整站点。`release.json` 记录 source SHA、WZ 清单摘要、框架 SHA、两产品 bundleId、APK 身份及每个发布文件的大小和 SHA-256。站点不得超过原定 1 GB 限制。

main 成功后生成 `pages-<完整 main SHA>` prerelease，包含 `pages-site.tgz` 与校验文件。站点仓库的发布器只接受 main 历史中具有成功发布 CI 的对应 SHA，验证整个产物后原子部署两应用。它使用本站点的 GitHub token，不持有源仓库写令牌或 APK 签名密钥。站点工作流每 15 分钟检查一次；手动立即发布：

合并后可复用候选的完整源测试结果，但仅接受受信集成分支上成功的 push CI，且合并父提交、Git 树、Node/runner 镜像、全部源夹具的逐字节摘要和零跳过 TAP 摘要均一致。证据缺失、变化或下载失败时执行完整测试；main 的 WZ 无缓存构建、预算、MSC、原实现断言、历史夹具和浏览器验证始终重新执行。证据保存在 `source-tests.proof.json`，复用时明确记录原 run，不将其伪报为本轮执行。

发布器直接归档已验证目录，并在上传前确认 `.well-known/assetlinks.json`、`.deployment.json` 和 `.nojekyll` 在 tar 内。固定的 `upload-pages-artifact@v4` 会排除隐藏文件，不能向它传入不支持的 `include-hidden-files` 参数。

```sh
gh workflow run pages.yml --repo lithdoo-labs/lithdoo-labs.github.io
```

部署后，`android.yml` 可对实际 HTTPS 站点执行 Google Play Android 模拟器验收。它从指定的受信源 CI 下载较早版本的签名 APK，验证两个包安装共存、真实 Chrome 启动以及保留安装身份的版本升级。不会禁用 Digital Asset Links 验证。

```sh
gh workflow run android.yml --repo lithdoo-labs/lithdoo-labs.github.io -f previous_run=<含较早 signed-apks 的成功 Android 构建 run ID>
```

`web.yml` 的 `source_sha` 输入对应已发布版本；它在具有原 CI 中文字体环境的真实 Chromium 中验证 HTTPS、两应用冷启动/操作/刷新和 APK 摘要。Android 临时模拟器关闭 Play Store 后台自动更新以固定 Chrome，仍启用 Chrome、Google Play Services 和 Digital Asset Links 验证。

构建成功、桌面浏览器通过、Android 安装和真实 TWA 关联是独立验收项，查看实际证据后分别报告。

## 迁移与回滚

新站点保留 `/pwa/adventure-island/` 跳转到 World Travel。相同源内，启动引导选择产品自己的 Service Worker，不注销其他注册或清空存储。两产品的安装与 GC 通过原点级 Web Lock 协调，GC 等待安装提交或回滚完成。

旧 Docker/Caddy 服务没有随新 Pages 发布下线。迁移到不同域名后，浏览器安装数据不会自动跨域迁移。原 Android 包升级保留原签名和包名，但新 HTTPS 源需要首次下载资源。

源码仓库已由 `lithdoo-labs/adventure-island` 更名为 `lithdoo-labs/lrss-msc`。更名前发布的 Release 在 `release.json` 中仍记录原名称；发布器只对这一个原名称保持兼容，因此按完整 SHA 回滚到这些历史版本不受影响，其他仓库的产物一律拒绝。

站点回滚必须选取已通过 main CI 的完整 SHA：

```sh
gh workflow run pages.yml --repo lithdoo-labs/lithdoo-labs.github.io -f source_sha=<完整历史 main SHA>
```

发布器保留手动回滚，直到出现新的源发布。已打开的页面仍需验证刷新及更新交接；不以清空用户存储处理回滚。Android 拒绝低 versionCode 的覆盖安装，回退壳行为必须保留签名并生成更高版本。代码回退采用明确的 revert 提交，不强推 main。
