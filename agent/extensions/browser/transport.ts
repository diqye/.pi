import { spawn } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { z } from "zod";

function chromePath() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  if (process.platform === "darwin") return "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  for (const name of ["google-chrome", "chromium", "chromium-browser"]) {
    const path = process.env.PATH?.split(":").map(dir => join(dir, name)).find(existsSync);
    if (path) return path;
  }
  const cache = join(homedir(), ".cache/ms-playwright");
  if (existsSync(cache)) {
    const builds = readdirSync(cache).filter(name => /^chromium-\d+$/.test(name));
    for (const build of builds.sort((a, b) => b.localeCompare(a, "en", { numeric: true }))) {
      for (const dir of ["chrome-linux64", "chrome-linux"]) {
        const path = join(cache, build, dir, "chrome");
        if (existsSync(path)) return path;
      }
    }
  }
  throw Error("Chrome not found. Set CHROME_PATH to the browser executable.");
}
const profile = join(homedir(), "Library/Application Support/Google/Chrome");
const endpoint = z.tuple([z.coerce.number().int().min(1).max(65535), z.string().regex(/^\/devtools\/browser(?:\/[\w-]+)?$/)]);
const packet = z.object({
  id: z.number().optional(), sessionId: z.string().optional(), method: z.string().optional(),
  result: z.unknown().optional(), params: z.unknown().optional(), error: z.object({ message: z.string() }).optional(),
});
type Packet = z.infer<typeof packet>;
export type Mode = "headless" | "existing";

async function launch() {
  const chrome = chromePath();
  const dir = await mkdtemp(join(tmpdir(), "pi-chrome-"));
  const sandboxFlags = process.env.CHROME_NO_SANDBOX === "1" ? ["--no-sandbox"] : [];
  const child = spawn(chrome, ["--headless", ...sandboxFlags, "--no-first-run", "--no-default-browser-check",
    `--user-data-dir=${dir}`, "--remote-debugging-port=0", "about:blank"], { stdio: "ignore" });
  let stopped = false;
  const exit = new Promise<void>(resolve => child.once("close", () => { stopped = true; resolve(); }));
  let failure: Error | undefined;
  child.on("error", error => { failure = error; });
  return {
    dir,
    check() {
      if (failure) throw failure;
      if (stopped) throw Error("Headless Chrome exited during startup");
    },
    async dispose() {
      if (!stopped) child.kill("SIGTERM");
      const timer = setTimeout(() => { if (!stopped) child.kill("SIGKILL"); }, 2000);
      await exit;
      clearTimeout(timer);
      await rm(dir, { recursive: true, force: true, maxRetries: 3 });
    },
  };
}

async function address(owned: Awaited<ReturnType<typeof launch>> | undefined, signal: AbortSignal) {
  const file = join(owned?.dir ?? profile, "DevToolsActivePort");
  for (;;) {
    signal.throwIfAborted();
    owned?.check();
    const raw = await readFile(file, "utf8").catch(e => {
      if (e.code !== "ENOENT") throw e;
      if (!owned) throw Error("Enable remote debugging in Chrome at chrome://inspect/#remote-debugging first");
      return "";
    });
    if (raw.trim()) {
      const [port, path] = endpoint.parse(raw.trim().split(/\r?\n/));
      return `ws://127.0.0.1:${port}${path}`;
    }
    await sleep(25, undefined, { signal });
  }
}

export async function connect(mode: Mode, lifetime: AbortSignal, event: (packet: Packet) => void) {
  if (mode === "existing" && process.platform === "linux" && !process.env.DISPLAY && !process.env.WAYLAND_DISPLAY) {
    throw Error("No Linux display available. Use headless mode.");
  }
  const owned = mode === "headless" ? await launch() : undefined;
  const signal = AbortSignal.any([lifetime, AbortSignal.timeout(60000)]);
  const pending = new Map<number, (response?: Packet) => void>();
  let id = 0;
  let socket: WebSocket;
  try {
    socket = new WebSocket(await address(owned, signal));
    await new Promise<void>((resolve, reject) => {
      const abort = () => reject(signal.reason);
      signal.addEventListener("abort", abort, { once: true });
      socket.onopen = () => { signal.removeEventListener("abort", abort); resolve(); };
      socket.onerror = socket.onclose = () => reject(Error(`Cannot connect to ${mode} Chrome`));
      if (signal.aborted) abort();
    }).catch(error => { socket.close(); throw error; });
  } catch (error) {
    await owned?.dispose();
    throw error;
  }

  let cleanup: Promise<void> | undefined;
  function dispose() {
    for (const finish of pending.values()) finish();
    socket.close();
    return cleanup ??= owned?.dispose() ?? Promise.resolve();
  }
  socket.onclose = () => { void dispose().catch(console.error); };
  socket.onmessage = ({ data }) => {
    const message = packet.parse(JSON.parse(data));
    if (message.id !== undefined) pending.get(message.id)?.(message);
    else event(message);
  };
  function call(method: string, params: object = {}, sessionId?: string, cancel?: AbortSignal) {
    cancel?.throwIfAborted();
    if (socket.readyState !== WebSocket.OPEN) throw Error("Chrome disconnected");
    const key = ++id;
    return new Promise<unknown>((resolve, reject) => {
      const abort = () => finish();
      const timer = setTimeout(abort, 30000);
      function finish(response?: Packet) {
        clearTimeout(timer);
        pending.delete(key);
        cancel?.removeEventListener("abort", abort);
        if (!response) reject(cancel?.reason ?? Error(`${method}: disconnected or timed out`));
        else if (response.error) reject(Error(`${method}: ${response.error.message}`));
        else resolve(response.result);
      }
      pending.set(key, finish);
      cancel?.addEventListener("abort", abort, { once: true });
      try { socket.send(JSON.stringify({ id: key, method, params, sessionId })); }
      catch { finish(); }
    });
  }
  return { call, dispose, connected: () => socket.readyState === WebSocket.OPEN };
}
