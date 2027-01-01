import type { ExtensionAPI, SessionEntry } from "@earendil-works/pi-coding-agent";
import type { Usage } from "@earendil-works/pi-ai";
import { z } from "zod";

const timingKey = "tokens.request.v1";
const timing = z.object({ timestamp: z.number(), wait: z.number(), generation: z.number() });
const labels = { input: "Input", output: "Output", cacheRead: "Cache read", cacheWrite: "Cache write", total: "Total" };

function line(items: Usage[], key: keyof typeof labels) {
  let tokens = 0, cost = 0, missing = false;
  for (const item of items) {
    const count = key === "total" ? item.totalTokens : item[key];
    tokens += count;
    cost += item.cost[key];
    if (count && !item.cost[key]) missing = true;
  }
  const price = cost ? `$${cost.toFixed(4)}${missing ? "（部分未配置）" : ""}` : "未配置";
  return `${labels[key].padEnd(12)} ${tokens.toLocaleString("en-US").padStart(12)} tokens    ${price}`;
}

function usage(entry: SessionEntry) {
  if (entry.type === "message") {
    const m = entry.message;
    if (m.role === "assistant" || m.role === "toolResult") return m.usage;
  } else if (entry.type === "usage" || entry.type === "compaction" || entry.type === "branch_summary") return entry.usage;
}

function task(branch: SessionEntry[]) {
  const start = branch.findLastIndex(e => e.type === "message" && e.message.role === "user");
  if (start < 0) return "不可用";
  const records = new Map<number, z.infer<typeof timing>>();
  const messages = [];
  let end = 0;
  for (const entry of branch.slice(start)) {
    if (entry.type === "custom" && entry.customType === timingKey) {
      const record = timing.parse(entry.data);
      records.set(record.timestamp, record);
    }
    if (entry.type === "message" && entry.message.role === "assistant") {
      messages.push(entry.message);
      end = Date.parse(entry.timestamp);
    }
  }
  if (!messages.length) return "不可用";
  let output = 0, generation = 0, wait = 0, complete = true;
  for (const m of messages) {
    output += m.usage.output;
    const record = records.get(m.timestamp);
    if (!record) { complete = false; continue; }
    generation += record.generation;
    wait += record.wait;
  }
  const seconds = (ms: number) => `${(ms / 1000).toFixed(2)} s`;
  return [line(messages.map(m => m.usage), "output"),
    `生成速度        ${complete && generation > 0 ? `${(output * 1000 / generation).toFixed(1)} tokens/s` : "不可用"}`,
    `生成耗时        ${complete ? seconds(generation) : "不可用"}`,
    `首 token 等待   ${complete ? seconds(wait) : "不可用"}`,
    `任务总耗时      ${seconds(end - Date.parse(branch[start]!.timestamp))}`,
  ].join("\n");
}

export default function tokens(pi: ExtensionAPI) {
  let first: number | undefined;
  pi.on("message_start", ({ message }) => {
    if (message.role === "assistant") first = undefined;
  });
  pi.on("message_update", ({ assistantMessageEvent: e }) => {
    if (first !== undefined || !e) return;
    if ((e.type === "thinking_delta" || e.type === "text_delta" || e.type === "toolcall_delta") && e.delta) first = performance.now();
  });
  pi.on("message_end", ({ message }) => {
    if (message.role !== "assistant" || first === undefined || message.durationMs === undefined) return;
    const generation = Math.min(message.durationMs, performance.now() - first);
    pi.appendEntry(timingKey, { timestamp: message.timestamp, generation, wait: message.durationMs - generation });
    first = undefined;
  });
  pi.registerCommand("tokens", {
    description: "查看会话累计用量、费用和最近任务的生成速度",
    handler: async (_, ctx) => {
      const items = ctx.sessionManager.getEntries().flatMap(entry => usage(entry) ?? []);
      const rows = (Object.keys(labels) as (keyof typeof labels)[]).map(key => line(items, key));
      ctx.ui.notify(["会话累计", ...rows, "", "最近一次任务", task(ctx.sessionManager.getBranch())].join("\n"), "info");
    },
  });
}
