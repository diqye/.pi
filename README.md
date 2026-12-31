# Bun runtime 与环境变量

本项目扩展使用 Bun runtime。`bin/pi.ts` 是 pi 的启动入口：读取 `agent/env.yaml` 覆盖进环境变量（同名时 env.yaml 胜出，覆盖 shell 的值），再用 `execve` 把自身替换为 `bun ~/.bun/bin/pi`，PID、TTY、参数不变。`PI_ENTRY` 可指向其他真实入口。

## 给 pi 改变量的三层入口

优先级从高到低：`env.yaml` > shell > 当前目录 `.env`。

| 用法 | 生效方式 | 适合 |
|---|---|---|
| `agent/env.yaml` | 启动器覆盖进环境（同名胜出） | 常驻配置、凭据 |
| shell `VAR=val pi` / `export` | 启动器原样继承 | 临时调试 |
| 当前目录 `.env` | 第二跳 bun 自动读取（后者不覆盖已有同名变量） | 项目级临时改变量 |

启动器自己那一跳带 `--no-env-file`，只跳过 `.env` 以免项目变量影响启动器配置；`execve` 换上的第二跳 bun 不阻止 `.env`，这就是给 pi 传项目级变量的入口。

注意 `PI_CODING_AGENT_DIR`、`PI_CODING_AGENT_SESSION_DIR` 这类变量不该出现在项目 `.env` 里：一旦存在就会把 pi 的 agent 目录切走，全局扩展、技能、凭据全部消失。确需指定时在 shell 或 `env.yaml` 里设。

在 `.zshrc` 里让 `pi` 走这个入口：
```zsh
alias pi='bun --no-env-file ~/.pi/bin/pi.ts'
```

`agent/env.yaml` 不入库，本机放 `CHROME_PATH` 和凭据（见下文）。key 为环境变量名，值按 YAML 解析后转成字符串（空值转空串）：
```yaml
CHROME_PATH: /Applications/Google Chrome.app/Contents/MacOS/Google Chrome
SOME_API_KEY: "..."
```
修改后重启 pi 生效。`PI_ENTRY` 指向的文件不存在，或 env.yaml 根节点不是映射时，stderr 打印原因并以 1 退出，不启动 pi。
# pi-config

`~/.pi` 配置仓库。下面是这个配置解决的问题。

## 上下文不被工具定义吃掉

`/tools` 控制工具是否激活，`PI_TOOLS_ON=a:b` 让指定工具启动时保持激活。Pi 1.12 的 codemode 可以调用已激活的 `direct` 工具，以及所有已注册的 `codemode` 和 `deferred` 工具。后两类无需手动开启，按需查看接口。

## 网页调试

在 codemode 中用 `api("browser")` 查看接口。默认按需启动独立的无头 Chrome，跨调用复用页面，会话结束时清理临时目录。无需启用 Chrome DevTools MCP。Chrome 按 `CHROME_PATH` → 系统默认安装位置（macOS 应用目录、Linux PATH 与 Playwright 缓存）查找；找不到时不注册 browser 工具，启动时在 [Extension issues] 显示原因。

需要已有标签页或登录状态时，先在 Chrome 的 `chrome://inspect/#remote-debugging` 开启远程调试。用 `tools.browser.tabs({mode: "existing"})` 请求授权并列出网页，再用 `attach` 选定页面。`disconnect({mode: "existing"})` 只断开连接，`close` 会关闭标签页。当前使用 macOS 的 Chrome 默认安装位置和用户目录。

## 长会话不爆上下文，又不丢历史

- `/trim [n]` 只保留最近 n 轮提问，直接落 compaction 检查点，不走 LLM 摘要；会话文件保留全史，`/tree` 可回看
- `/trim tool <n>` 把倒数第 n 条 tool result 之前的原文换成占位标记，只改发给模型的内容，不动会话文件
- `/trim show` 看 tokens 分布和裁剪省了多少

## 知道模型实际收到了什么

`/system-prompt` 把当前生效的完整 system prompt 写到 `/tmp/pi-system-prompt.md`。

## 凭据不进仓库

`agent/auth.json`、`agent/models.json` 里全是 `$VAR` 引用，没有明文 key。真正的值在 `agent/env.yaml`（不入库），由 `bin/pi.ts` 启动时注入，变量名从这两个文件的引用里读。`env.yaml` 覆盖 shell 同名的 `export`，后者可以删掉，避免两处不一致。

## 防止误改系统配置

privacy-guard 拦截对 `~/.zshrc`、`~/.bashrc`、`~/.ssh`、`~/.gnupg`、`~/.aws`、`~/.config` 的写入和命令，逐次弹框授权。

## 同机多个 pi 实例互相看不见

session-chat 走 UDP 多播：`/peers` 上下线，`/msg <pid|目录名> <text>` 直发；模型也能用 `session_msg` 主动跨会话发消息。

## 会话状态外显

- piko：把 thinking / working / idle、模型、当前输出片段推给本机 piko
- model-alias：状态栏显示模型的真实名称

## 调研结论放知识库

调研前先查项目的 `.pi/knowledge/` 和全局的 `~/.pi/knowledge/`，核对版本和验证日期。本仓库的 [Pi SDK 笔记](.pi/knowledge/pi/agent-sdk.md) 属于项目知识；跨项目复用的结论按[知识库约定](knowledge/README.md)整理。

## 重复的规范固化成技能

- 提交与分支：conventional-commits、git-branch-workflow
- 写代码：code-philosophy（写 / 改 / 审查前必读）
- Bun：bun-fullstack 保留可运行的全栈模板，构建和插件调研见 [Bun 知识库](knowledge/bun/)
- 审美：aesthetics（写作、页面交互与代码创作的判断）
- skill-placement：新增 skill 前先决定落项目级 / 全局 / stash

## 定时任务

schedule-prompt：cron 或 interval（如 5m / 2h）定时注入 prompt。进程内存态，退出即消失；`/loop` 查看 / stop，忙碌期触发的按 id 合并计数。

## 拿已有会话当只读素材

`pi --no-session` 启动后 `/ro [file]`，把会话文件重放进内存会话。源文件只读，退出即丢。

## 换机器复现

```bash
git clone git@github.com:diqye/.pi.git ~/.pi && cd ~/.pi && bun install
```

再创建 `agent/env.yaml`（`CHROME_PATH` 与凭据，不入库），并在 `.zshrc` 加上 `alias pi='bun --no-env-file ~/.pi/bin/pi.ts'`。

扩展依赖统一装在仓库根，类型检查 `bun check`（需 Bun ≥ 1.4.3）。
