/**
 * Tailwind v4 编译插件：dev server（bunfig.toml）和 Bun.build（build.ts）共用
 *
 * 不用 bun-plugin-tailwind 的原因：它把 bun 声明为 peer 依赖，装依赖时往 node_modules/.bin
 * 塞一个低版本 bun；它还内置 Tailwind 4.1.14 编译器，与项目装的 tailwindcss 脱节。
 * 这里直接调官方 @tailwindcss/node + @tailwindcss/oxide，用项目自己的 tailwindcss 版本。
 *
 * 已知限制：Tailwind 解析出的依赖（@import 的 CSS、@plugin / @config 的 JS）不在 Bun 的
 * 模块图里，改它们不会触发 dev 重编——Bun 的 onLoad 结果没有注册额外监听文件的字段。
 * 模块图内的文件（tsx、入口 CSS）改动会重编并重新扫描。
 */
import type { BunPlugin } from "bun"
import path from "node:path"
import { compile, optimize } from "@tailwindcss/node"
import { Scanner } from "@tailwindcss/oxide"

export function tailwindPlugin(options: { minify?: boolean } = {}): BunPlugin {
  return {
    name: "tailwind",
    setup(build) {
      build.onLoad({ filter: /\.css$/ }, async ({ path: file }) => {
        const source = await Bun.file(file).text()
        if (!source.includes("@")) return
        const compiler = await compile(source, {
          base: path.dirname(file),
          from: file,
          shouldRewriteUrls: true,
          // 依赖无处可注册（见文件头「已知限制」）
          onDependency: () => {},
        })
        if (!compiler.features) return
        // root：自动检测到的扫描根；null = 未限制（退回 cwd），"none" = 仅扫描显式 @source
        const roots = compiler.root === "none"
          ? []
          : compiler.root === null
            ? [{ base: process.cwd(), pattern: "**/*", negated: false }]
            : [{ ...compiler.root, negated: false }]
        const candidates = new Scanner({ sources: [...roots, ...compiler.sources] }).scan()
        const css = compiler.build(candidates)
        return {
          contents: options.minify ? optimize(css, { minify: true }).code : css,
          loader: "css",
        }
      })
    },
  }
}

/** dev server（bunfig.toml 的 [serve.static] plugins）用：不压缩 */
export default tailwindPlugin()
