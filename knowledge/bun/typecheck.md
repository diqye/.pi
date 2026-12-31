---
title: Bun 类型检查 bun check
keywords: [bun check, bunx tsc, tsc, 类型检查, TypeScript, noEmit]
version: macOS arm64 / Bun 1.5.0 / TypeScript 5.9
verified: 2026-12-31
---

## 结论

- `bun check`（Bun ≥ 1.4.3）替代 `bunx tsc --noEmit`：读同一份 tsconfig.json，错误码、位置、消息与 tsc 一致，19 个文件的项目 0.22s vs 2.33s。
- 全局 AGENTS、code-philosophy/ts.md、bun-fullstack 模板已统一为 `bun check`；Bun < 1.4.3 时回退 `bunx tsc --noEmit`。
- `typescript` 依赖仍保留：编辑器 IntelliSense 走 tsserver，bun check 不提供语言服务。

## 实测

2026-12-31，~/.pi（19 个项目文件，tsconfig `types: ["node","bun-types"]`）：

- 干净项目：`bun check` 0.22s，`bunx tsc --noEmit` 2.33s。
- 注入 3 处错误（TS2322 ×2、TS2304）：两者输出逐行一致。退出码 tsc 2 / bun check 1，脚本只判非零即可。
- tsconfig 的 `types` 与 `include` 均生效，`Bun.YAML` 正常解析，检查文件数与 `tsc --listFilesOnly` 一致。
- 有错误时末尾打印 `Found N errors in M files, checked K files`；干净时打印 `✓ No type errors in N files [耗时]`。
- 默认不生成缓存文件；`--incremental` 才保存状态。

## 限制

- 仅类型检查，无 emit、d.ts 生成或语言服务。
- 官方称通过 TypeScript 7.0.2 全部 51,210 项一致性测试，但少量其他用例与 tsc 结果不同。
- package.json 存在 `check` 脚本时，`bun check` 转去执行该脚本，需加 `--no-script`。
- 传文件或目录参数仍用项目 tsconfig，只查该范围及其导入；tsc 传文件会忽略 tsconfig，回退到 ES5 默认值。

## 来源

- `bun check --help`（Bun 1.5.0）
- Bun 1.4.3 发布说明，iThome 报道：https://www.ithome.com.tw/news/179589
