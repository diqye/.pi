import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { StringEnum } from "@earendil-works/pi-ai";
import { Type, type Static, type TObject } from "typebox";
import { z } from "zod";
import { keyNames } from "./page.js";
import { session } from "./session.js";

const namespace = {
  name: "browser",
  description: "Debug web pages in isolated headless Chrome; existing Chrome only on explicit request.",
  instructions: "Use open({url}) then wait({page:id,selector}) before interacting. For an explicitly requested existing Chrome tab, tabs({mode:'existing'}) then attach({page:id}). Never switch automatically. Use image(await tools.browser.screenshot({page:id})). Disconnect preserves existing tabs; close destroys a tab.",
};
const mode = Type.Optional(StringEnum(["headless", "existing"] as const));
const url = Type.String({ pattern: "^https?://", description: "HTTP(S) URL" });
const page = Type.String({ pattern: "^(headless|existing):[A-Za-z0-9-]+$", description: "Page id" });
const selector = Type.String({ minLength: 1, description: "CSS selector" });
const limit = Type.Optional(Type.Integer({ minimum: 1, maximum: 200 }));
const clip = Type.Optional(Type.Object({
  x: Type.Number(), y: Type.Number(), width: Type.Number({ minimum: 1 }), height: Type.Number({ minimum: 1 }),
}));

export default function extension(pi: ExtensionAPI) {
  let state: ReturnType<typeof session>;
  pi.on("session_start", () => { state = session(); });
  pi.on("session_shutdown", async () => { await state?.shutdown(); });

  function tool<T extends TObject>(name: string, description: string, parameters: T,
    run: (args: Static<T>, signal?: AbortSignal) => unknown) {
    pi.registerTool({
      name: `browser__${name}`, label: `Browser ${name}`, namespace, exposure: "codemode",
      description, parameters, outputSchema: Type.Unknown(),
      async execute(_id, args, signal) {
        signal?.throwIfAborted();
        const result = await run(args, signal);
        const value = z.json().parse(result === undefined ? true : result);
        return { content: [{ type: "text", text: name }], structuredContent: value, details: undefined };
      },
    });
  }
  const actions = async (id: string, signal?: AbortSignal) => (await state.existing(id)).actions(id, signal);
  tool("open", "Create a tab. Defaults to isolated headless. Returns {id}.", Type.Object({ url, mode }),
    async (a, s) => (await state.start(a.mode ?? "headless")).open(a.url, s));
  tool("tabs", "List web pages: id, url, title. Defaults to headless.", Type.Object({ mode }),
    async a => (await state.start(a.mode ?? "headless")).tabs());
  tool("attach", "Attach to the id returned by tabs.", Type.Object({ page }),
    async a => (await state.existing(a.page)).attach(a.page));
  tool("navigate", "Start navigation. Use wait for DOM readiness.", Type.Object({ page, url }),
    async (a, s) => (await actions(a.page, s)).navigate(a.url));
  tool("wait", "Wait for a selector (default 10s).", Type.Object({ page, selector, timeout: Type.Optional(Type.Integer({ minimum: 1, maximum: 60000 })) }),
    async (a, s) => (await actions(a.page, s)).wait(a.selector, a.timeout ?? 10000));
  tool("evaluate", "Evaluate a JS expression; await promises and return JSON data.", Type.Object({ page, expression: Type.String() }),
    async (a, s) => (await actions(a.page, s)).evaluate(a.expression));
  tool("upload", "Select local files only for a confirmed site and files; selection may immediately upload. Supply either selector (file input) or trigger (button to click instead of opening the native picker).", Type.Object({
    page, selector: Type.Optional(selector), trigger: Type.Optional(selector),
    files: Type.Array(Type.String({ pattern: "^/" }), { minItems: 1 }),
  }), async (a, s) => (await actions(a.page, s)).upload(a.files, a.selector, a.trigger));
  tool("click", "Click element center.", Type.Object({ page, selector }),
    async (a, s) => (await actions(a.page, s)).click(a.selector));
  tool("type", "Focus and insert text.", Type.Object({ page, selector, text: Type.String() }),
    async (a, s) => (await actions(a.page, s)).type(a.selector, a.text));
  tool("press", "Press a key.", Type.Object({ page, key: StringEnum(keyNames) }),
    async (a, s) => (await actions(a.page, s)).press(a.key));
  tool("screenshot", "PNG image block; optional clip in CSS pixels.", Type.Object({ page, clip }),
    async (a, s) => (await actions(a.page, s)).screenshot(a.clip));
  tool("console", "Recent console messages (default 20).", Type.Object({ page, limit }),
    async a => (await actions(a.page)).console(a.limit ?? 20));
  tool("network", "Recent request summaries (default 20).", Type.Object({ page, limit }),
    async a => (await actions(a.page)).network(a.limit ?? 20));
  tool("close", "Close the attached tab, including existing tabs. Not for detaching.", Type.Object({ page }),
    async (a, s) => (await actions(a.page, s)).close());
  tool("disconnect", "Stop headless or detach existing Chrome without closing its tabs.", Type.Object({ mode }),
    a => state.disconnect(a.mode ?? "headless"));
}
