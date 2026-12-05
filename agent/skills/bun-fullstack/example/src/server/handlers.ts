import { z } from "zod"
import { AboutData, GreetBody, GreetData, HelloData, HelloQuery, TimeData } from "../const.ts"

// handler 纯函数：输入是 parse 后的 z.output，输出满足响应 schema
// 与 api.ts 同目录互引自由(目录边界规则的最小形态);业务多起来后按域拆目录,
// 有状态的域改成 init(deps) 工厂(见 code-philosophy),api.ts 保持纯组装

export function hello({ name }: z.output<typeof HelloQuery>): HelloData {
  return { message: `Hello, ${name}!` }
}

export function greet({ name }: z.output<typeof GreetBody>): GreetData {
  return { message: `Greetings, ${name}. Welcome to bun-fullsack.` }
}

export function about(): AboutData {
  return {
    name: "bun-fullsack",
    description: "Bun 单进程全栈 hello world：React + wouter + gpress + tailwind",
    stack: ["Bun", "React 19", "wouter 3", "gpress", "Tailwind 4", "zod 4"],
  }
}

export function time(): TimeData {
  return { now: new Date().toISOString(), timezone: Intl.DateTimeFormat().resolvedOptions().timeZone }
}
