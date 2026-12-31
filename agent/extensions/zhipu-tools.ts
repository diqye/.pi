/**
 * Zhipu API Tools（REST 直调，无 MCP / SDK 依赖）
 *
 * 替代原 zhipu-web-search-sse MCP（web_search）：
 * - web_search：智谱 Web Search API（search_pro），补实时信息
 *
 * - 凭证：环境变量 HALF_PENCIL_PI_ZHIPU_API_KEY（auth.json 的 zai-coding-cn 条目引用同一变量）
 * - codemode exposure：注册即始终可调（codemode 脚本），不进活跃集，无需 /tools 开启
 * - 所有失败（缺凭证 / 网络 / 超时）返回结构化错误文本
 *   而非抛异常，LLM 理解原因后自行决定：换参数重试 / 转告用户 / 放弃
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { z } from "zod";

const API_BASE = "https://open.bigmodel.cn/api/paas/v4";
const REQUEST_TIMEOUT_MS = 30_000;

const WEB_SEARCH = "web_search";

// ---------- 凭证 ----------

const NO_KEY_HINT =
	"ERROR: HALF_PENCIL_PI_ZHIPU_API_KEY not set. Export it in your shell profile, then restart pi and retry.";

// ---------- HTTP ----------

// 只取需要的字段，其余丢弃；字段全部可选（实测 link/media/icon 常为空串）
const SearchResponseSchema = z.object({
	search_result: z
		.array(
			z.object({
				title: z.string().default(""),
				link: z.string().default(""),
				media: z.string().default(""),
				publish_date: z.string().default(""),
				content: z.string().default(""),
			}),
		)
		.default([]),
});

type Result<TDetails extends Record<string, unknown>> =
	| { content: Array<{ type: "text"; text: string }>; details: TDetails; isError: true }
	| { content: Array<{ type: "text"; text: string }>; details: TDetails };

function ok(text: string): Result<Record<string, never>> {
	return { content: [{ type: "text", text }], details: {} };
}

function fail(text: string): Result<Record<string, never>> {
	return { content: [{ type: "text", text }], details: {}, isError: true };
}

async function zhipuPost<T>(
	path: string,
	key: string,
	body: unknown,
	schema: z.ZodType<T>,
): Promise<{ ok: true; data: T } | { ok: false; error: string }> {
	try {
		const res = await fetch(`${API_BASE}${path}`, {
			method: "POST",
			headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
			body: JSON.stringify(body),
			signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
		});
		const text = await res.text();
		if (!res.ok) return { ok: false, error: `HTTP ${res.status}: ${text.slice(0, 300)}` };
		const parsed = schema.safeParse(JSON.parse(text));
		if (!parsed.success) return { ok: false, error: `unexpected response shape: ${text.slice(0, 300)}` };
		return { ok: true, data: parsed.data };
	} catch (error) {
		return { ok: false, error: error instanceof Error ? error.message : String(error) };
	}
}

// ---------- 工具 ----------

export default function zhipuToolsExtension(pi: ExtensionAPI) {
	pi.registerTool({
		name: WEB_SEARCH,
		label: "Web Search",
		exposure: "codemode",
		description:
			"Search the web via the Zhipu Web Search API (search_pro) for up-to-date information beyond " +
			"training data (news, prices, release versions, docs). Keep query short (<70 chars); " +
			"count is 1-50 and defaults to 10. Returns structured results (title/link/media/date/content). " +
			"Empty results or errors come back as text — refine the query and retry, or report to the user.",
		promptSnippet: "Search the web for up-to-date information beyond training data",
		promptGuidelines: [
			"Use web_search when the user asks about current events, prices, release versions, or anything likely beyond training data.",
		],
		parameters: Type.Object({
			query: Type.String({ description: "Search query, keep it short (<70 chars)" }),
			count: Type.Optional(
				Type.Integer({ minimum: 1, maximum: 50, description: "Number of results (1-50, default 10)" }),
			),
		}),
		async execute(_toolCallId, params) {
			const key = process.env.HALF_PENCIL_PI_ZHIPU_API_KEY;
			if (!key) return fail(NO_KEY_HINT);

			const r = await zhipuPost(
				"/web_search",
				key,
				{ search_engine: "search_pro", search_query: params.query, count: params.count ?? 10 },
				SearchResponseSchema,
			);
			if (!r.ok) return fail(`ERROR: web search failed (${r.error}). Check the query and retry.`);

			const items = r.data.search_result;
			if (items.length === 0)
				return ok(`No results for "${params.query}". Try a shorter, more specific query.`);
			return ok(
				items
					.map((it, i) =>
						[
							`${i + 1}. ${it.title || "(untitled)"}`,
							[it.link, it.media, it.publish_date].filter(Boolean).join(" · "),
							it.content,
						]
							.filter(Boolean)
							.join("\n"),
					)
					.join("\n\n"),
			);
		},
	});
}
