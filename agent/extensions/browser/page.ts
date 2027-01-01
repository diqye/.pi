import { stat } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";
import { z } from "zod";
import type { connect } from "./transport.js";

type Call = Awaited<ReturnType<typeof connect>>["call"];
const remote = z.object({ value: z.json().optional(), description: z.string().optional(), unserializableValue: z.string().optional() });
const evaluation = z.object({ result: remote, exceptionDetails: z.object({ text: z.string() }).optional() });
const consoleEvent = z.object({ type: z.string(), args: z.array(remote) });
const request = z.object({ requestId: z.string(), request: z.object({ method: z.string(), url: z.string() }) });
const response = z.object({ requestId: z.string(), response: z.object({ status: z.number() }) });
const failure = z.object({ requestId: z.string(), errorText: z.string() });
const point = z.object({ x: z.number(), y: z.number() });
const keys = {
  Enter: 13, Tab: 9, Escape: 27, Backspace: 8, Delete: 46,
  ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Space: 32,
};
export const keyNames = Object.keys(keys) as (keyof typeof keys)[];

const nativeDialog = z.object({ type: z.string(), message: z.string(), defaultPrompt: z.string().optional() });
export class DialogOpen extends Error {}

export function page(call: Call, sessionId: string, id: string) {
  let blocked = new AbortController();
  const logs: string[] = [];
  const network = new Map<string, { method: string; url: string; status?: number; error?: string }>();
  let chooser: ((params: unknown) => void) | undefined;
  function receive(method: string, params: unknown) {
    if (method === "Page.javascriptDialogOpening") {
      const info = nativeDialog.parse(params);
      blocked.abort(new DialogOpen(`Native dialog on ${id}: ${JSON.stringify(info)}. Use browser.dialog({page: '${id}', accept: boolean}). Check page state before retrying.`));
    }
    if (method === "Page.javascriptDialogClosed") blocked = new AbortController();
    if (method === "Page.fileChooserOpened") chooser?.(params);
    if (method === "Runtime.consoleAPICalled") {
      const event = consoleEvent.parse(params);
      const args = event.args.map(a => a.description ?? JSON.stringify(a.value));
      logs.push(`${event.type}: ${args.join(" ")}`.slice(0, 2000));
      if (logs.length > 200) logs.shift();
    }
    if (method === "Network.requestWillBeSent") {
      const item = request.parse(params);
      network.set(item.requestId, { method: item.request.method, url: item.request.url.slice(0, 2000) });
      if (network.size > 200) network.delete(network.keys().next().value!);
    }
    if (method === "Network.responseReceived") {
      const item = response.parse(params);
      const row = network.get(item.requestId);
      if (row) row.status = item.response.status;
    }
    if (method === "Network.loadingFailed") {
      const item = failure.parse(params);
      const row = network.get(item.requestId);
      if (row) row.error = item.errorText;
    }
  }
  function actions(cancel?: AbortSignal) {
    const signal = cancel ? AbortSignal.any([cancel, blocked.signal]) : blocked.signal;
    async function pause(ms: number) {
      try { await sleep(ms, undefined, { signal }); }
      catch (error) { signal.throwIfAborted(); throw error; }
    }
    const send = (method: string, params?: object) => call(method, params, sessionId, signal);
    async function evaluate(expression: string) {
      const { result, exceptionDetails } = evaluation.parse(await send("Runtime.evaluate", {
        expression, returnByValue: true, awaitPromise: true, timeout: 25000,
      }));
      if (exceptionDetails) throw Error(result.description ?? exceptionDetails.text);
      return result.value ?? result.unserializableValue ?? null;
    }
    const element = (selector: string) => `document.querySelector(${JSON.stringify(selector)})`;
    return {
      evaluate,
      async dialog(accept: boolean, promptText?: string) {
        await call("Page.handleJavaScriptDialog", { accept, promptText }, sessionId, cancel);
      },
      async navigate(url: string) {
        const result = z.object({ errorText: z.string().optional() }).parse(await send("Page.navigate", { url }));
        if (result.errorText) throw Error(result.errorText);
      },
      async wait(selector: string, timeout: number) {
        const end = Date.now() + timeout;
        do {
          if (await evaluate(`!!${element(selector)}`)) return;
          await pause(100);
        } while (Date.now() < end);
        throw Error(`Not found: ${selector}`);
      },
      async upload(files: string[], selector?: string, trigger?: string) {
        if (!!selector === !!trigger) throw Error("Specify exactly one of selector or trigger");
        for (const file of files) {
          if (!(await stat(file)).isFile()) throw Error(`Not a file: ${file}`);
        }
        if (selector) {
          const result = await send("Runtime.evaluate", { expression: element(selector) });
          const { result: { objectId } } = z.object({ result: z.object({ objectId: z.string().optional() }) }).parse(result);
          if (!objectId) throw Error("File input not found");
          try {
            await send("DOM.setFileInputFiles", { objectId, files });
          } finally {
            await call("Runtime.releaseObject", { objectId }, sessionId).catch(() => {});
          }
          return;
        }
        if (chooser) throw Error("File selection already in progress");
        const opened = new Promise<unknown>(resolve => { chooser = resolve; });
        const intercept = "Page.setInterceptFileChooserDialog";
        try {
          await send(intercept, { enabled: true });
          await this.click(trigger!);
          const event = await Promise.race([opened, pause(10000)]);
          if (!event) throw Error("Timed out waiting for file chooser");
          const { backendNodeId } = z.object({ backendNodeId: z.number() }).parse(event);
          await send("DOM.setFileInputFiles", { backendNodeId, files });
        } finally {
          try { await call(intercept, { enabled: false }, sessionId); }
          finally { chooser = undefined; }
        }
      },
      async click(selector: string) {
        const coords = point.parse(await evaluate(`(() => {
          const node = ${element(selector)};
          if (!node) throw Error('Element not found');
          node.scrollIntoView({block:'center', inline:'center', behavior:'instant'});
          const r = node.getBoundingClientRect();
          const x = r.left + r.width/2, y = r.top + r.height/2;
          if (!node.contains(document.elementFromPoint(x,y))) throw Error('Element obscured');
          return {x,y};
        })()`));
        for (const type of ["mousePressed", "mouseReleased"]) {
          await send("Input.dispatchMouseEvent", { type, ...coords, button: "left", clickCount: 1 });
        }
      },
      async type(selector: string, text: string) {
        await evaluate(`(() => {const e = ${element(selector)}; e.focus(); if (document.activeElement !== e) throw Error('Cannot focus')})()`);
        await send("Input.insertText", { text });
      },
      async press(code: keyof typeof keys) {
        for (const type of ["keyDown", "keyUp"]) {
          const key = code === "Space" ? " " : code;
          const text = type === "keyDown" && (code === "Enter" || code === "Space") ? (code === "Enter" ? "\r" : " ") : undefined;
          await send("Input.dispatchKeyEvent", { type, code, key, text, windowsVirtualKeyCode: keys[code] });
        }
      },
      async viewport(width: number, height: number, dpr: number) {
        await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: dpr, mobile: false });
        return { width, height, deviceScaleFactor: dpr };
      },
      async screenshot(clip?: { x: number; y: number; width: number; height: number }) {
        const result = await send("Page.captureScreenshot", { format: "png", clip: clip && { ...clip, scale: 1 } });
        return Buffer.from(z.object({ data: z.string() }).parse(result).data, "base64");
      },
      console: (limit: number) => logs.slice(-limit),
      network: (limit: number) => Array.from(network.values()).slice(-limit),
    };
  }
  return { sessionId, receive, actions };
}
