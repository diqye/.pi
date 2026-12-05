import { G } from "@diqye/gpress"
import { zodParse, zodQuery } from "../lib/zodParse.ts"
import { HelloQuery, GreetBody } from "../const.ts"
import { about, greet, hello, time } from "./handlers.ts"

// 组装层:handler 实现在同目录 handlers.ts(互引自由),这里只有组合树(路由映射)
export const apiTree = G.path("/api").semiBind(G.alts(
  G.ePath("/hello").get().requestUrl().bind(zodQuery(HelloQuery)).map(hello).map(Response.json),
  G.ePath("/greet").post().requestJson().bind(zodParse(GreetBody)).map(greet).map(Response.json),
  G.ePath("/about").get().map(about).map(Response.json),
  G.ePath("/time").get().map(time).map(Response.json),
))
