---
title: Bun.WebView 浏览器自动化与已有 Chrome 标签页
keywords: [WebKit, Chrome, CDP, 浏览器调试, 截图, DOM, MCP]
version: macOS / Bun 1.5.0
verified: 2026-12-30
---

## 结论

独立页面测试可直接用 Bun.WebView，无需常驻 MCP 服务。连接已有 Chrome 不等于接管已有标签页，不能据此认定可完全替代 Chrome DevTools MCP。

## 实测

本机 WebKit，临时本地页面，按钮点击后文字变为 42。用 navigate → click → evaluate 读取按钮文字 → screenshot 获取 PNG，最后 close。首次从构造到截图约 488 ms；两个并行进程各约 600 ms。仅代表该极简页面，未测浏览器进程总内存。

### Chrome CDP 点击对照（非 WebView 实测）

在独立无头 Chrome 的同一按钮上监听 `click` 并记录 `event.isTrusted`：页面脚本 `element.click()` 为 `false`，通过 CDP `Input.dispatchMouseEvent` 发送鼠标按下和释放为 `true`。可信点击并非 WebView 独有，也不证明操作者是真人。此测试未测 WebKit 的 `isTrusted`。

## 限制

官方文档：API 实验性；macOS 默认 WebKit，默认临时存储。Chrome 后端创建新标签页。只做独立测试时显式选择 WebKit，避免 Chrome 后端自动连接已有浏览器。未实测 Chrome、已有标签页或登录状态。

## 来源

[Bun WebView](https://bun.com/docs/runtime/webview) 的后端、存储和已有 Chrome 连接说明。
