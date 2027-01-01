import { z } from "zod";
import { DialogOpen, page } from "./page.js";
import { connect, type Mode } from "./transport.js";

const target = z.object({ type: z.string(), targetId: z.string(), url: z.string(), title: z.string() });
const detached = z.object({ sessionId: z.string() });
const created = z.object({ targetId: z.string() });
const attached = z.object({ sessionId: z.string() });
const web = /^https?:\/\//i;
const DEFAULT_VIEWPORT = { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false };

async function browser(mode: Mode, chrome: string, signal: AbortSignal) {
  const pages = new Map<string, ReturnType<typeof page>>();
  const pending = new Map<string, Promise<void>>();
  const cdp = await connect(mode, chrome, signal, ({ sessionId, method, params }) => {
    if (method === "Target.detachedFromTarget") {
      const id = detached.parse(params).sessionId;
      for (const [key, p] of pages) if (p.sessionId === id) pages.delete(key);
    }
    if (!sessionId || !method) return;
    for (const p of pages.values()) if (p.sessionId === sessionId) p.receive(method, params);
  });
  async function tabs() {
    const result = await cdp.call("Target.getTargets");
    return z.object({ targetInfos: z.array(target) }).parse(result).targetInfos
      .filter(t => t.type === "page" && web.test(t.url))
      .map(t => ({ id: `${mode}:${t.targetId}`, url: t.url, title: t.title }));
  }
  async function bind(id: string, targetId: string) {
    const { sessionId } = attached.parse(await cdp.call("Target.attachToTarget", { targetId, flatten: true }));
    const p = page(cdp.call, sessionId, id);
    pages.set(id, p);
    try {
      // Only the isolated browser gets a fixed size; a real tab keeps the size the user gave it.
      if (mode === "headless") await cdp.call("Emulation.setDeviceMetricsOverride", DEFAULT_VIEWPORT, sessionId);
      await Promise.all(["Page", "Runtime", "Network"].map(domain => cdp.call(`${domain}.enable`, {}, sessionId)));
    } catch (error) {
      pages.delete(id);
      await cdp.call("Target.detachFromTarget", { sessionId }).catch(() => {});
      throw error;
    }
  }
  async function attach(id: string) {
    if (!pending.has(id) && !pages.has(id)) {
      const targetId = id.slice(mode.length + 1);
      pending.set(id, bind(id, targetId).finally(() => pending.delete(id)));
    }
    await pending.get(id);
    const p = pages.get(id);
    if (!p) throw Error("Page closed");
    return p;
  }
  return {
    connected: cdp.connected, dispose: cdp.dispose, tabs,
    async open(url: string, cancel?: AbortSignal) {
      cancel?.throwIfAborted();
      const { targetId } = created.parse(await cdp.call("Target.createTarget", { url: "about:blank" }));
      const id = `${mode}:${targetId}`;
      try {
        const p = await attach(id);
        await p.actions(cancel).navigate(url);
        return { id };
      } catch (error) {
        if (error instanceof DialogOpen) throw error;
        await cdp.call("Target.closeTarget", { targetId }).catch(() => {});
        throw error;
      }
    },
    async attach(id: string) {
      if (!(await tabs()).some(t => t.id === id)) throw Error("Not a listed web page");
      await attach(id);
      return { id };
    },
    actions(id: string, cancel?: AbortSignal) {
      const p = pages.get(id);
      if (!p) throw Error("Page closed or not attached; use tabs and attach");
      return {
        ...p.actions(cancel),
        async close() {
          await cdp.call("Target.closeTarget", { targetId: id.slice(mode.length + 1) }, undefined, cancel);
          pages.delete(id);
        },
      };
    },
  };
}

export function session(chrome: string) {
  const slots = new Map<Mode, { stop: AbortController; ready: ReturnType<typeof browser> }>();
  async function get(mode: Mode, start: boolean) {
    const current = slots.get(mode);
    if (current) {
      const b = await current.ready;
      if (b.connected()) return b;
      if (slots.get(mode) === current) slots.delete(mode);
      throw Error("Chrome disconnected; explicitly open or list tabs again");
    }
    if (!start) throw Error("No connection; use open or tabs first");
    const stop = new AbortController();
    const ready = browser(mode, chrome, stop.signal);
    slots.set(mode, { stop, ready });
    try { return await ready; }
    catch (error) {
      if (slots.get(mode)?.ready === ready) slots.delete(mode);
      throw error;
    }
  }
  async function disconnect(mode: Mode) {
    const current = slots.get(mode);
    if (!current) return;
    slots.delete(mode);
    current.stop.abort();
    const b = await current.ready.catch(() => undefined);
    await b?.dispose();
  }
  return {
    start: (mode: Mode) => get(mode, true),
    existing: (id: string) => get(id.startsWith("existing:") ? "existing" : "headless", false),
    disconnect,
    shutdown: () => Promise.all([...slots.keys()].map(disconnect)),
  };
}
