# ~/.pi 扩展开发

- 本仓库直接在 `master` 分支提交并推送，不创建需求分支。

- 在仓库根目录用 `bun add <pkg>` 管理依赖，用 `bun check` 检查类型。扩展目录只放源码，不单独配置依赖或 TypeScript。
- 定时器、文件监听和连接在 `session_start` 或首次使用时创建，在 `session_shutdown` 释放，不在扩展工厂中启动。
