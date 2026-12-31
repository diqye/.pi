import { Agent, type AgentTool } from "@earendil-works/pi-agent-core";
import { getSupportedThinkingLevels, StringEnum } from "@earendil-works/pi-ai";
import { getAgentDir, type ExtensionAPI, type ExtensionToolContext } from "@earendil-works/pi-coding-agent";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Static } from "@earendil-works/pi-schema";
import { Type } from "typebox";
import { parse } from "yaml";
import { z } from "zod";

const levels = ["off", "minimal", "low", "medium", "high", "xhigh", "max"] as const;
const Config = z.strictObject({
  models: z.record(z.string().regex(/^[^/\s]+\/\S+$/), z.strictObject({
    thinking: z.enum(levels),
    description: z.string().trim().min(1),
  })),
});

function childTool(ctx: ExtensionToolContext, name: string): AgentTool {
  const tool = ctx.tools.find(t => t.name === name);
  if (!tool || name === "delegate") throw new Error(`Unavailable delegate tool: ${name}`);
  return {
    name, label: tool.label, description: tool.description, parameters: tool.parameters,
    async execute(_id, args, signal) {
      const { result, isError } = await ctx.executeTool(name, args, { signal });
      if (isError) throw new Error(result.content.map(c => c.type === "text" ? c.text : "").join("\n") || `${name} failed`);
      return result;
    },
  };
}

export default function (pi: ExtensionAPI) {
  const path = join(getAgentDir(), "delegate.yaml");
  const { models } = Config.parse(parse(readFileSync(path, "utf8")));
  const entries = Object.entries(models);
  if (!entries.length) return;
  const description = "Delegate independent work to a fresh context. Only final text returns.";
  // pi 1.12 StringEnum is a pi-schema Schema, which typebox's Static cannot read; annotate args explicitly.
  const parameters = Type.Object({
    task: Type.String({ minLength: 1, description: "Self-contained task; no parent history or project instructions." }),
    model: StringEnum(Object.keys(models)),
    thinking: Type.Optional(StringEnum(levels)),
    tools: Type.Optional(Type.Array(Type.String(), { uniqueItems: true, description: "Callable tool names; omitted means no tools." })),
  });
  pi.registerTool({
    name: "delegate",
    label: "Delegate",
    namespace: { name: "delegate", description },
    exposure: "codemode",
    description: [description, ...entries.map(([id, m]) => `${id} (${m.thinking}): ${m.description}`)].join("\n"),
    parameters,
    async execute(_id, args: Static<typeof parameters>, signal, _update, ctx) {
      signal?.throwIfAborted();
      const id = args.model;
      const config = Object.hasOwn(models, id) ? models[id] : undefined;
      if (!config) throw new Error(`Model not allowed: ${id}`);
      const slash = id.indexOf("/");
      const model = ctx.modelRegistry.find(id.slice(0, slash), id.slice(slash + 1));
      if (!model) throw new Error(`Model not found: ${id}`);
      const thinkingLevel = args.thinking ?? config.thinking;
      const supported = getSupportedThinkingLevels(model);
      if (!supported.includes(thinkingLevel)) throw new Error(`${id} supports thinking: ${supported.join(", ")}`);
      const tools = (args.tools ?? []).map(name => childTool(ctx, name));
      const agent = new Agent({
        initialState: { model, thinkingLevel, tools, systemPrompt: "", messages: [] },
        streamFn: (m, context, options) => ctx.modelRegistry.streamSimple(m, context, options),
      });
      const abort = () => agent.abort();
      signal?.addEventListener("abort", abort, { once: true });
      try {
        await agent.prompt(args.task);
        signal?.throwIfAborted();
        const last = agent.state.messages.at(-1);
        if (last?.role !== "assistant") throw new Error("No delegate response");
        if (last.stopReason !== "stop") throw new Error(last.errorMessage || `Delegate stopped: ${last.stopReason}`);
        const text = last.content.flatMap(c => c.type === "text" ? [c.text] : []).join("\n");
        return { content: [{ type: "text", text }], details: undefined };
      } finally {
        signal?.removeEventListener("abort", abort);
      }
    },
  });
}
