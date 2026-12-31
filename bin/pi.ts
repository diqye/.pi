import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const file = join(homedir(), ".pi/agent/env.yaml");
// Resolved before env.yaml is merged: launcher config must not come from the file it launches.
const entry = process.env.PI_ENTRY ?? join(homedir(), ".bun/bin/pi");

function main() {
  if (!existsSync(entry)) throw Error(`pi entry not found: ${entry}. Set PI_ENTRY to the real pi executable.`);
  // env.yaml wins over shell environment. An empty document parses as null.
  const data = existsSync(file) ? Bun.YAML.parse(readFileSync(file, "utf8")) : null;
  if (data !== null && typeof data !== "object") throw Error("env.yaml must be a mapping");
  const vars = (data ?? {}) as Record<string, unknown>;
  const env: Record<string, string> = {};
  for (const [key, v] of Object.entries(process.env)) if (v !== undefined) env[key] = v;
  for (const [key, v] of Object.entries(vars)) env[key] = v === null ? "" : String(v);
  // 第二跳不加 --no-env-file：cwd 的 .env 是给 pi 临时改变量的入口（shell/env.yaml 同名时优先级更高）。仅启动器自己跳过 .env，免得项目变量影响启动器配置。
  process.execve!(process.execPath, [process.execPath, entry, ...process.argv.slice(2)], env);
}

try { main(); }
catch (error) { console.error(`pi: ${error instanceof Error ? error.message : String(error)}`); process.exit(1); }
