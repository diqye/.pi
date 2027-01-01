---
name: bun-fullstack
description: 用 example/ 模板搭建 Bun 单进程全栈项目，组织 gpress API、React 路由、Zod 协议和自定义 Tailwind 插件。
---

# Bun 单进程全栈

先读 example/ 中的 package.json、src/index.ts 和 build.ts。复制模板到新项目后安装依赖，分别验证开发和生产。默认入口 http://localhost:3000/，不加项目前缀。仅在用户要求子路径部署时，在 `.env` 设置 `APP_BASE_PATH=/app`（替换为实际路径，不带尾斜杠），重启开发服务并重新构建。

## 架构一句话

单进程 `Bun.serve`，`import html from "./index.html"` 让 Bun 原生接管前端打包(dev 自动重写为 `/_bun/*`，无需 vite)；`/api/*` 走 gpress；其余路径返回 html 壳，页面路由交给浏览器端 wouter。

- 目录边界与依赖组装遵循 code-philosophy。server/api.ts 只组合路由，业务放 handlers.ts，随业务增长拆域。
- Tailwind 优先使用模板自定义插件。开发和生产分别注册，详见 ~/.pi/knowledge/bun/tailwind.md。
- 子路径部署、拆包和启动目录见 ~/.pi/knowledge/bun/bundler.md。验证时覆盖带尾斜杠的深层路由。

## gpress
- 组合子形态：`G.path("/api").semiBind(G.alts(G.ePath("/x").get().requestUrl().bind(fn).map(d => Response.json(d)), ...))`——`get()/post()` 无参，业务全在 bind
- `runWith404(req)` 恒返回 Response(HttpError→{code,message}+httpcode，其余 500，continue→404)，调用方不用判空
- 校验组合子自持：`zodParse`(body)/`zodQuery`(searchParams)在 `src/lib/zodParse.ts`，几行的事
- 注意包名：`@diqye/gpress`(npm 裸名 `gpress` 是占位包)

## zod schema 约定(前后端协议层)
- 单一定义点 `src/const.ts`，类型全部推导，**禁止手写平行 interface**
- 数据流向：请求 = 前端构造 `z.input` → 后端 parse 后拿 `z.output`；响应 = 服务端构造 → 前端边界 `safeParse` 后拿 `z.output`
- 响应 schema 必须无 transform/default(`z.input === z.output`)两端才能共用 `z.infer`；请求 schema 的 `.default()/.trim()` 正是 input/output 差异点(input 侧可缺省，output 侧必有且已 trim)
- 前端引 schema 值(响应要 parse)，zod 运行时进前端 chunk 是预期成本；请求类型用 `import type` 拿 `z.input` 不带运行时
- 请求 body schema 放共享层后记得两端同步，否则 zod 静默剥掉未知字段，下游 undefined 无报错

## fetch 封装
- 统一识别 `!res.ok || body.error != null || body.code != null`，gpress 错误体带 code/message，不能只看状态码
