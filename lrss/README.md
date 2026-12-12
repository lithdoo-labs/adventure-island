# LRSS 原实现接入

`index.mjs` 是根包导出。`Handler` 持有 Avatar 的权威移动状态、原 MapSession 驱动和战斗驱动；候选只在原宿主提交成功的边界安装。`movement/` 从原游戏搬迁地面、水域、绳梯、输入与固定步调度算法，没有新写移动规则。

`projects/world-travel/systems/adventure-map/subsystem.mjs` 使用本 Handler。原地图内容准入、候选生成与发布、随机伤害、CR-01、技能、NPC、地图缓存继续由游戏适配代码执行；不在 LRSS 内定义 HP、固定伤害、三秒复活或替代怪物。

这是原宿主接入和运动内核提取阶段，不是所有业务驱动已经彻底泛化。MapSession/MapCombatRuntime 的产品策略仍位于游戏适配层；设计文档中的完整独立 Handler/Map/Slot API 仍需后续分离与验收。

执行 `npm run test:migration` 比较冻结的原运动实现与新实现的逐步状态；执行 `npm run test:runtime` 运行原游戏回归。被否决的替代实现只保留在 `archive/rejected-lrss-pilot/`。
