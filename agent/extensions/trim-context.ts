import {
  estimateTokens, SessionManager,
  type ExtensionAPI, type ProjectedSessionEntry, type ContextEditEntryDraft, type CompactionEntryDraft,
} from "@earendil-works/pi-coding-agent";

const usage = "用法：/trim 10k（保留约 1 万 tokens） | /trim tool 10 | /trim image 2 | /trim show | /trim tool show。工具和图片数量可以为 0。";
type Trim = { name: "trim"; keepTokens: number } | { name: "trim_tool"; keepCount: number } | { name: "trim_image"; keepCount: number };

function parseTrim(input: string): Trim | undefined {
  const tokens = /^(\d+)(k?)$/i.exec(input);
  if (tokens) {
    const keepTokens = Number(tokens[1]) * (tokens[2] ? 1000 : 1);
    if (Number.isSafeInteger(keepTokens) && keepTokens > 0) return { name: "trim", keepTokens };
  }
  const count = /^(tool|image)\s+(\d+)$/.exec(input);
  if (!count) return;
  const keepCount = Number(count[2]);
  if (Number.isSafeInteger(keepCount)) return { name: count[1] === "tool" ? "trim_tool" : "trim_image", keepCount };
}

type Checkpoint = CompactionEntryDraft & { tokensBefore: number };
type Plan = { entries: (ContextEditEntryDraft | Checkpoint)[]; description: string };
const TOOL_OMITTED = "[工具返回内容已裁剪]";
const HISTORY_OMITTED = "[Trim] Earlier history was removed without a summary.";

// 只在新输入开始处切分。Pi 的 compact 允许切进一轮并总结前半段，trim 没有摘要，不能这么做。
function trimHistory(entries: ProjectedSessionEntry[], budget: number): Plan {
  const turns: { id: string; tokens: number }[] = [];
  let historyTokens = 0;
  let systemTokens = 0;
  let prefixTokens = 0;
  const pendingCalls = new Set<string>();
  for (const { sourceEntry, messages } of entries) {
    for (const message of messages) {
      const tokens = estimateTokens(message);
      if (message.role === "system") {
        systemTokens += tokens;
        continue;
      }
      if (message.role === "assistant") {
        pendingCalls.clear();
        for (const block of message.content) if (block.type === "toolCall") pendingCalls.add(block.id);
      }
      if (message.role === "toolResult") pendingCalls.delete(message.toolCallId);
      if ((message.role === "user" || message.role === "custom") && !pendingCalls.size) {
        turns.push({ id: sourceEntry.id, tokens: 0 });
      }
      const turn = turns.at(-1);
      if (turn) turn.tokens += tokens;
      else if (message.role !== "compactionSummary" || message.summary !== HISTORY_OMITTED) prefixTokens += tokens;
      historyTokens += tokens;
    }
  }
  let index = turns.length;
  let kept = 0;
  while (index > 0) {
    const turn = turns[index - 1]!;
    if (index < turns.length && kept + turn.tokens > budget) break;
    kept += turn.tokens;
    index--;
  }
  if (!turns.length || historyTokens <= budget || (index === 0 && prefixTokens === 0)) {
    return { entries: [], description: "没有可裁剪的历史，最新一轮会完整保留。" };
  }
  return {
    entries: [{
      type: "compaction",
      summary: HISTORY_OMITTED,
      firstKeptEntryId: turns[index]!.id,
      tokensBefore: historyTokens + systemTokens,
    }],
    description: `保留最近 ${turns.length - index} 轮对话，约 ${kept} tokens`,
  };
}

function planTrim(entries: ProjectedSessionEntry[], trim: Trim): Plan {
  if (trim.name === "trim") return trimHistory(entries, trim.keepTokens);
  const edits: ContextEditEntryDraft[] = [];
  let remaining = trim.keepCount;
  let removed = 0;
  for (let i = entries.length - 1; i >= 0; i--) {
    const { sourceEntry, messages } = entries[i]!;
    const message = messages[0];
    if (!message) continue;
    if (trim.name === "trim_tool") {
      if (message.role !== "toolResult" || remaining-- > 0) continue;
      const [only] = message.content;
      if (message.content.length === 1 && only?.type === "text" && only.text === TOOL_OMITTED) continue;
      edits.push({ type: "context_edit", targetId: sourceEntry.id, replacement: { content: TOOL_OMITTED } });
      removed++;
      continue;
    }
    if (message.role !== "user" && message.role !== "custom" && message.role !== "toolResult") continue;
    if (typeof message.content === "string") continue;
    const content = message.content.slice();
    const before = removed;
    for (let j = content.length - 1; j >= 0; j--) {
      if (content[j]!.type !== "image" || remaining-- > 0) continue;
      content[j] = { type: "text", text: "[图片已裁剪]" };
      removed++;
    }
    if (removed > before) edits.push({ type: "context_edit", targetId: sourceEntry.id, replacement: { content } });
  }
  const unit = trim.name === "trim_tool" ? "条工具返回" : "张图片";
  const description = removed ? `裁剪了 ${removed} ${unit}，保留最近 ${trim.keepCount} ${unit}` : "没有需要裁剪的内容。";
  return { entries: edits, description };
}

function fmtTokens(n: number): string {
	if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
	if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
	return String(n);
}

function stats(entries: ProjectedSessionEntry[], toolsOnly: boolean) {
  let rounds = 0, total = 0, tools = 0, tokens = 0, omitted = 0, saved = 0;
  for (const { messages, sourceEntry } of entries) {
    for (const message of messages) {
      const size = estimateTokens(message);
      total += size;
      if (message.role === "user") rounds++;
      if (message.role !== "toolResult") continue;
      tools++;
      tokens += size;
      const [block] = message.content;
      if (message.content.length === 1 && block?.type === "text" && block.text === TOOL_OMITTED && sourceEntry.type === "message") {
        omitted++;
        saved += estimateTokens(sourceEntry.message) - size;
      }
    }
  }
  const share = total ? Math.round(tokens / total * 100) : 0;
  const summary = `工具返回 ${tools} 条，约 ${fmtTokens(tokens)} tokens（占 ${share}%）`;
  return toolsOnly
    ? `${summary}\n已裁剪 ${omitted} 条，未裁剪 ${tools - omitted} 条，净减少约 ${fmtTokens(saved)} tokens`
    : `共 ${rounds} 轮提问，约 ${fmtTokens(total)} tokens\n${summary}`;
}

export default function (pi: ExtensionAPI) {
  pi.registerCommand("trim", {
    description: usage,
    async handler(args, ctx) {
      const arg = args.trim();
      const sm = ctx.sessionManager;
      if (arg === "show" || arg === "tool show") {
        ctx.ui.notify(stats(sm.buildSessionProjection().entries, arg === "tool show"), "info");
        return;
      }
      const trim = parseTrim(arg);
      if (!trim) return ctx.ui.notify(usage, arg ? "error" : "info");
      if (!ctx.isIdle()) return ctx.ui.notify("会话正在运行，请等本轮结束后再裁剪。", "warning");
      // Pi 1.12 的命令接口只声明只读视图，但运行时传入完整管理器。下次请求会从会话重新投影。
      if (!(sm instanceof SessionManager)) return ctx.ui.notify("当前 Pi 未提供可写会话管理器。", "error");
      const plan = planTrim(sm.buildSessionProjection().entries, trim);
      for (const edit of plan.entries) {
        if (edit.type === "context_edit") sm.appendContextEdit(edit.targetId, edit.replacement);
        else sm.appendCompaction(edit.summary, edit.firstKeptEntryId, edit.tokensBefore);
      }
      ctx.ui.notify(plan.description, "info");
    },
  });
}
