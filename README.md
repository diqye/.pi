# pi-config

`~/.pi` 配置仓库。下面是这个配置解决的问题。

## 上下文不被工具定义吃掉

工具默认只留 builtin（read / bash / edit / write / grep + codemode + tool_search），其余全关，`/tools` 手动开。
联网搜索、生图、定时任务、跨会话消息走 codemode 或 deferred：模型平时看不到定义，用到才加载。
`PI_TOOLS_ON=a:b` 让指定工具启动即激活。

## 长会话不爆上下文，又不丢历史

- `/trim [n]` 只保留最近 n 轮提问，直接落 compaction 检查点，不走 LLM 摘要；会话文件保留全史，`/tree` 可回看
- `/trim tool <n>` 把倒数第 n 条 tool result 之前的原文换成占位标记，只改发给模型的内容，不动会话文件
- `/trim show` 看 tokens 分布和裁剪省了多少

## 知道模型实际收到了什么

`/system-prompt` 把当前生效的完整 system prompt 写到 `/tmp/pi-system-prompt.md`。

## 凭据不进仓库

`agent/auth.json`、`agent/models.json` 里全是 `$VAR` 引用，没有明文 key。换机器只在 shell 里导出对应环境变量，变量名从这两个文件的引用里读。

## 防止误改系统配置

privacy-guard 拦截对 `~/.zshrc`、`~/.bashrc`、`~/.ssh`、`~/.gnupg`、`~/.aws`、`~/.config` 的写入和命令，逐次弹框授权。

## 同机多个 pi 实例互相看不见

session-chat 走 UDP 多播：`/peers` 上下线，`/msg <pid|目录名> <text>` 直发；模型也能用 `session_msg` 主动跨会话发消息。

## 会话状态外显

- piko：把 thinking / working / idle、模型、当前输出片段推给本机 piko
- model-alias：状态栏显示模型的真实名称

## 重复的规范固化成技能

- 提交与分支：conventional-commits、git-branch-workflow
- 写代码：code-philosophy（写 / 改 / 审查前必读）
- Bun：bun-fullstack（可跑的全栈模板）、bun-issue（踩坑记录）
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

扩展依赖统一装在仓库根，类型检查 `bunx tsc`。
