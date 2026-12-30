---
title: 自定义 Tailwind v4 插件与 Bun 全栈模板
keywords: [Tailwind, HMR, Scanner, CSS, @theme, TSX, bunfig]
version: macOS arm64 / Bun 1.5.0
verified: 2026-12-30
---

### Tailwind v4
- 复制 example/src/common/tailwind-plugin.ts。直接依赖同版本系列的 tailwindcss、@tailwindcss/node、@tailwindcss/oxide，无需 CLI。onLoad 读取 CSS → compile 识别特性 → Scanner 合并 root 与显式 sources → build → 生产 optimize。
- dev：bunfig.toml 的 [serve.static] plugins = ["./src/common/tailwind-plugin.ts"] 使用默认导出；preload 不能替代。生产：Bun.build 的 plugins: [tailwindPlugin({ minify: true })]。两处独立注册，产物仍含未展开的 @theme 时先检查注册。
- 扫描范围由 CSS 声明。src/web/index.css 用 @import "tailwindcss" source("./"); 只扫当前目录树，目录外的组件用 @source 补充。多项目隔离可用 source(none) + 显式 @source。省略 source 时默认从 cwd 自动扫描。

## 实测

Tailwind 4.3.5：开发与生产的 main 顶部内边距均为 56px。开发时仅把 App.tsx 的 py-14 改为 pt-[73px]，已打开页面变为 73px。未验证外部 CSS 依赖变更。

若版本与预期不符，比较终端 bun --version 和 build.ts 打印的 Bun.version、process.execPath，检查本地 node_modules/.bin/bun 与 bun why bun。@types/bun 不是运行时。

来源：全局 bun-fullstack/example 模板的临时副本，冻结锁文件安装，使用 Bun.WebView（WebKit）检查渲染。
