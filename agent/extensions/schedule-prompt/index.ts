import { schedule, validate } from "node-cron";
import { formatToolPrompt } from "../../util/tool-prompt";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { StringEnum } from "@earendil-works/pi-ai";
import { Type } from "typebox";

const TOOL = "schedule_prompt";
const CUSTOM_TYPE = "schedule-prompt";

type Timing = { cron: string } | { interval: string; ms: number };
interface ScheduledJob {
  id: string;
  timing: Timing;
  prompt: string;
  task: { destroy(): void | Promise<void>; getNextRun(): Date | null };
}

function parseInterval(value: string) {
  const match = /^([1-9]\d*)([smh])$/.exec(value);
  if (!match) return;
  const ms = Number(match[1]) * (match[2] === "h" ? 3600000 : match[2] === "m" ? 60000 : 1000);
  // Larger delays overflow native timers and can become a 1ms loop.
  if (ms <= 2147483647) return ms;
}

function start(timing: Timing, fire: () => void): ScheduledJob["task"] {
  if ("cron" in timing) return schedule(timing.cron, fire, { unref: true });
  let next = Date.now() + timing.ms;
  const timer = setInterval(() => {
    next = Date.now() + timing.ms;
    fire();
  }, timing.ms);
  timer.unref();
  return { destroy: () => clearInterval(timer), getNextRun: () => new Date(next) };
}

function truncate(s: string, max: number): string {
  return s.length <= max ? s : s.slice(0, max - 1) + "…";
}

export default function schedulePromptExtension(pi: ExtensionAPI) {
  const jobs = new Map<string, ScheduledJob>();
  let seq = 0;
  const pending = new Map<string, number>();
  let uiCtx: ExtensionContext | undefined;

  function refreshStatus() {
    uiCtx?.ui.setStatus("schedule", jobs.size > 0 ? `⏰ schedule:${jobs.size}` : undefined);
  }

  function flush() {
    if (!pending.size || !uiCtx?.isIdle()) return;
    const content = Array.from(pending, ([id, count]) =>
      formatToolPrompt({ type: TOOL, id, count }, jobs.get(id)!.prompt)
    ).join("\n\n");
    pending.clear();
    pi.sendMessage({ customType: CUSTOM_TYPE, content, display: true },
      { triggerTurn: true, deliverAs: "followUp" });
  }

  function add(timing: Timing, prompt: string) {
    const id = `sp-${(++seq).toString(36)}`;
    const task = start(timing, () => {
      if (!jobs.has(id)) return;
      pending.set(id, (pending.get(id) ?? 0) + 1);
      flush();
    });
    jobs.set(id, { id, timing, prompt, task });
    refreshStatus();
    return "Added " + id + " · next: " + (task.getNextRun()?.toLocaleString() ?? "-");
  }

  function remove(id: string) {
    const job = jobs.get(id);
    if (!job) return false;
    jobs.delete(id);
    pending.delete(id);
    void job.task.destroy();
    refreshStatus();
    return true;
  }

  function listText(): string {
    if (jobs.size === 0) return "No scheduled jobs (in-memory only, lost when the process exits)";
    return [...jobs.values()]
      .map((j) => {
        const next = j.task.getNextRun();
        return `${j.id}  ${"cron" in j.timing ? j.timing.cron : j.timing.interval}  pending: ${pending.get(j.id) ?? 0}\n  next: ${next ? next.toLocaleString() : "-"}\n  prompt: ${truncate(j.prompt, 60)}`;
      })
      .join("\n");
  }

  function jobsSummary() {
    return [...jobs.values()].map(({ id, timing, prompt }) => ({
      id, prompt, pending: pending.get(id) ?? 0,
      ...("cron" in timing ? timing : { interval: timing.interval }),
    }));
  }

  function destroyAll() {
    for (const id of jobs.keys()) remove(id);
  }

  pi.registerTool({
    name: TOOL,
    label: "Schedule Prompt",
    exposure: "codemode",
    description:
      "Manage in-memory scheduled prompts. add requires prompt and exactly one of cron or interval (10s, 5m, 2h). " +
      "remove requires id; list/clear cover both kinds. Busy triggers merge by id with count.",
    promptSnippet: "Schedule recurring prompts by cron or interval",
    parameters: Type.Object({
      interval: Type.Optional(Type.String()),
      action: StringEnum(["add", "list", "remove", "clear"]),
      cron: Type.Optional(Type.String()),
      prompt: Type.Optional(Type.String({ description: "Prompt content to inject on schedule, required for add" })),
      id: Type.Optional(Type.String({ description: "Job id, required for remove" })),
    }),
    async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
      if (params.action === "add") {
        const { cron, interval, prompt } = params;
        const ms = interval && parseInterval(interval);
        let timing: Timing | undefined;
        if (cron && interval === undefined && validate(cron)) timing = { cron };
        if (interval && ms && cron === undefined) timing = { interval, ms };
        if (!timing || !prompt?.trim()) {
          return {
            content: [{ type: "text", text: "ERROR: provide prompt and either valid cron or interval (1s–2147483s, units s/m/h)" }],
            details: {}, isError: true,
          };
        }
        const text = add(timing, prompt);
        return { content: [{ type: "text", text }], details: { jobs: jobsSummary() } };
      }
      if (params.action === "list") {
        return {
          content: [{ type: "text", text: listText() }],
          details: { jobs: jobsSummary() },
        };
      }
      if (params.action === "remove") {
        if (!params.id || !jobs.has(params.id)) {
          return {
            content: [{ type: "text", text: `ERROR: job not found: ${params.id ?? "(no id provided)"}` }],
            details: { jobs: jobsSummary() },
            isError: true,
          };
        }
        remove(params.id);
        return {
          content: [{ type: "text", text: `Removed ${params.id}, jobs left: ${jobs.size}` }],
          details: { jobs: jobsSummary() },
        };
      }
      if (params.action === "clear") {
        destroyAll();
        refreshStatus();
        return {
          content: [{ type: "text", text: "Cleared all scheduled jobs" }],
          details: { jobs: [] },
        };
      }
      return {
        content: [{ type: "text", text: `ERROR: unknown action: ${params.action}` }],
        details: {},
        isError: true,
      };
    },
  });

  pi.registerCommand("loop", {
    description: "Schedule prompts: /loop 10s|5m|2h prompt · /loop [stop id|clear]",
    handler: async (args, ctx) => {
      const input = args.trim();
      if (!input) return ctx.ui.notify(listText(), "info");
      if (input === "clear") {
        destroyAll();
        return ctx.ui.notify("Cleared all scheduled jobs", "info");
      }
      const stop = /^stop\s+(\S+)$/.exec(input);
      if (stop) {
        const ok = remove(stop[1]!);
        return ctx.ui.notify((ok ? "Removed " : "Job not found: ") + stop[1]!, ok ? "info" : "warning");
      }
      const match = /^(\S+)\s+([\s\S]+)$/.exec(input);
      const ms = match && parseInterval(match[1]!);
      if (!match || !ms) return ctx.ui.notify("/loop <1s–2147483s, units s/m/h> <prompt> | stop <id> | clear", "warning");
      ctx.ui.notify(add({ interval: match[1]!, ms }, match[2]!), "info");
    },
  });

  pi.on("agent_settled", flush);

  pi.on("session_start", (_event, ctx) => {
    uiCtx = ctx;
    refreshStatus();
  });

  pi.on("session_shutdown", () => {
    destroyAll();
    uiCtx = undefined;
  });
}
