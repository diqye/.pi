---
title: Pi Agent SDK 与 delegate 独立上下文
keywords: [子代理, 子Agent, subagent, streamSimple, executeTool, codemode, session, 工具委派]
version: Pi 1.12.0 / delegate 8a3c7e2
verified: 2026-12-30
---

## 结论

本仓库 agent/extensions/delegate.ts 每次创建独立 Agent，空历史、不创建 AgentSession。通过 ctx.modelRegistry.streamSimple 复用提供商与认证。agent/delegate.yaml 限定可选模型及默认 thinking。未指定工具时为单次问答；指定工具时通过 ctx.executeTool 走父环境的参数校验与钩子。

## 实测

用 codemode 的 Promise.allSettled 并行委派算术问答和只读源码调研。两者均成功，返回最终文本；测试前后 sessions 文件列表相同。thinking 覆盖、白名单拒绝和预先取消只做过模拟验证。

## 限制

没有子会话文件不代表父会话不留记录。按 Pi 文档，嵌套工具结果不单独进入对话，但父工具结果可保留有限调用元数据，包括参数。独立 Agent 不自动获得项目指令或会话压缩。

## 来源

仓库 agent/extensions/delegate.ts、agent/delegate.yaml；Pi 安装包 docs/extensions.md（Calling Other Tools、ctx.modelRegistry）、docs/sdk.md、docs/codemode.md。
