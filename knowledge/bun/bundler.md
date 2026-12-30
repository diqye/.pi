---
title: Bun 全栈构建与子路径部署
keywords: [publicPath, splitting, cwd, HTMLBundle, BASE_PATH, chunk, 生产白屏]
version: macOS arm64 / Bun 1.5.0
verified: 2026-12-30
---

## 实测

- 动态 import 最小案例默认一个输出，开启 splitting 后三个。target 为 bun 时，publicPath 也影响服务端共享 chunk 的 import。设为 /app/ 会产生文件系统绝对路径，不是相对模块路径。
- 模板保留 publicPath: "./"，仅将生成的 HTML 内的 ./chunk 引用加上 BASE_PATH。去掉改写后 /app/about/ 和 /app/a/b 未正常渲染。注意 /app/about 解析 ./chunk.js 得到 /app/chunk.js，而 /app/about/ 得到 /app/about/chunk.js。
- 从根目录执行 bun dist/index.js 报 Bundled file not found；切到 dist 后运行 bun index.js 成功。这里是 HTMLBundle 资产路径问题，不是 JS 模块解析规则。

## 模板约定

APP_BASE_PATH 在 src/const.ts 读取。bunfig.toml 与 build.ts 同步配置 APP_* 注入，避免在此前缀放私密配置。开发和生产都由 routes 处理 API、前缀剥离和 HTML 回退。代理已剥离前缀时直接使用裸路径。改动后检查页面、CSS、动态 chunk 和 /app/api/time。

来源：全局 bun-fullstack/example 模板的临时副本，冻结锁文件安装，使用 Bun.WebView（WebKit）检查渲染。
