---
name: seed-audio-1-5
description: 写 Seed-Audio-1.5（火山方舟音频生成模型）的声音提示词并直接生成音频。用户要配音、旁白、广告音频、广播剧、有声书、播客、纯音乐或环境音、给视频配音配乐、音频分轨、视频翻配时使用；也用于把简略声音需求、已有台词或画面脚本改写成可执行的提示词。生成走 scripts/gen.ts，需要环境变量 HALF_PENCIL_PI_ARK_API_KEY。
metadata:
  source: seed-audio-1-5-pe 0.0.2 (vendored) + 官方 API 文档
---

# Seed-Audio-1.5：写提示词 + 生成音频

两种用法：

1. **只写提示词**：把用户的原始需求改写成一条可直接提交的提示词正文，不调用接口。
2. **写完就生成**：提示词定稿后运行 `scripts/gen.ts`，把产物下载到本地。

## 官方索引

随 skill 分发的参考文件都是官方原文，按需读取，不要凭记忆写。

| 文件 | 内容 | 何时读 |
|---|---|---|
| `references/prompt-engineering.md` | 官方 `seed-audio-1-5-pe` v0.0.2 的提示词优化规则：目的与边界、9 条不可违反原则、工作流程、输出合同 | 写或改提示词前必读，逐条遵守 |
| `references/prompt-guide.md` | 官方提示词指南：三种描写粒度、角色声音设定、台词与非语言人声、环境与音效、BGM、分轨提示词 | 需要具体写法、模板或示例时 |
| `references/sound-writing-guide.md` | 官方声音写作指南（13 节，含画面脚本转声音脚本、分轨写法） | 复杂场景、画面脚本转换、分轨 |
| `references/acoustic-lexicon.md` | 声学词库与四要素篇幅软预算 | 把抽象词换成可执行描述时 |
| `references/api-rules.md` | 提示词侧的能力边界（1.5） | 判断某写法是否越界时 |
| `references/troubleshooting.md` | 抽象词、冲突、时间容量、参考关系等问题的处理规则 | 遇到上述问题时 |
| `references/api.md` | Content Generation API 字段参考：请求参数、响应结构、输入限制 | 需要精确字段或报错排查时 |
| `references/tutorial.md` | 官方教程：四类任务示例、音色注册（Files API）、输出配置、多语种、限流 | 需要 curl 对照或音色 ID 时 |

官方在线文档：

- 提示词指南：https://ark.volcengine.com/region:cn-beijing/docs/seed-audio-1-5-prompt-guide
- API 参考：https://ark.volcengine.com/region:cn-beijing/docs/generate-audio-api
- 使用教程：https://ark.volcengine.com/region:cn-beijing/docs/seed-audio-1-5
- 开通模型：https://ark.volcengine.com/region:cn-beijing/openManagement?LLM=%7B%7D&advancedActiveKey=model&projectName=default&tab=ComputerVision
- 官方只写提示词的 skill：`seed-audio-1-5-pe`（本 skill 的提示词部分即它的 vendored 副本）

## 更新

本 skill 的提示词部分和参考文件都是官方内容的 vendored 副本，需要更新时去这两个地址看：

- **官方 skill 发布索引**（含名称、版本、zip 地址、sha256）：https://asset.ark-doc-resources.cn/skills/.well-known/agent-skills/index.json
  找 `seed-audio-1-5-pe` 一项。当前 vendored 版本 0.0.2，digest `sha256:e9efd35aaa11228b989b7f6d2c2194f19155cfa5255215617faaecee2777ba8c`。
- **官方文档 markdown 镜像**：`https://docs.volcengine.com/docs/zh/ark/<文档名>.md`，文档名取 `generate-audio-api`、`seed-audio-1-5`、`seed-audio-1-5-prompt-guide`。

更新做法：下载 zip 并校验 digest，解压后用官方 `SKILL.md` 正文覆盖 `references/prompt-engineering.md`（去掉 frontmatter 和「触发前的自升级」一节），官方 `references/*.md` 覆盖同名文件，三份文档重新拉取覆盖对应文件。改完跑一次 `--dry-run` 确认脚本仍可用。

## 写提示词

读 `references/prompt-engineering.md`，按它的工作流程和输出合同产出**一条提示词正文**：不加开场白、诊断说明、标题或代码围栏。

最容易违反的几条：

- 台词逐字保真，只允许少量表演标点调整；不纠错、不翻译、不补句。
- 用户没给时间点或明确授权设计时间轴时，不新增任何 `[起:止]` 时间标签，只用"开头、随后、说完后"这类自然关系。
- 不写"好听""高级"这类抽象词；写年龄段、声线厚薄、情绪、语速。
- 全片有人声时，配乐必须写"无歌词、无演唱的纯器乐配乐"，不能写"无人声"。
- 提示词正文里不出现接口字段、模型版本号、密钥或调用步骤。

需要具体写法时再读 `prompt-guide.md` 与 `sound-writing-guide.md`；涉及分轨读指南第 13 节。

## 生成

提示词定稿后运行脚本。**生成要花钱**：先把提示词给用户确认，用户同意后再调用。

```bash
# 文生音频
bun <skill>/scripts/gen.ts --prompt-file prompt.txt --include subtitles.srt --out out --name demo

# 参考音色（TA2A）：@音频1 对应第一段参考音频
bun <skill>/scripts/gen.ts --prompt-file prompt.txt --ref-audio ./voice.wav --out out

# 平台预置音色 / 自有音色
bun <skill>/scripts/gen.ts --prompt-file prompt.txt --ref-audio speaker://zh_female_tianmeitaozi_uranus_bigtts --out out

# 给视频配音配乐（TV2A / TAV2A），同时输出成品视频
bun <skill>/scripts/gen.ts --prompt-file prompt.txt --ref-video https://example.com/a.mp4 --include video_url --out out

# 音频分轨
bun <skill>/scripts/gen.ts --prompt "请把这段音频分成三轨：所有人声一轨；所有背景音乐一轨；所有非音乐类音效一轨。" --separate ./mix.wav --out out

# 视频翻配
bun <skill>/scripts/gen.ts --dub-video https://example.com/a.mp4 --target-lang fr --include video_url --out out

# 只看请求体，不调用
bun <skill>/scripts/gen.ts --prompt-file prompt.txt --dry-run
```

`<skill>` 换成本 skill 所在目录。完整参数见 `bun gen.ts --help`。

### 任务判定

四类任务互斥，由参数决定，脚本会提前拦下冲突组合。

| 任务 | 参数 | 输入 |
|---|---|---|
| 文生音频 | 只有提示词 | 文本 |
| 多模态参考生音频 | `--ref-audio`（≤6）/ `--ref-image`（≤1）/ `--ref-video`（≤1） | 文本 + 素材 |
| 音频分轨 | `--separate` | 文本 + 1 段音频 |
| 视频翻配 | `--dub-video` + `--target-lang` | 1 段视频，不接受提示词 |

参考音频只用于克隆说话人音色；参考图片只用于匹配说话人音色，且不能与音频或视频同传；参考视频是画面参考。

### 输出

- 产物下载到 `--out`（默认 `./out`）：音频、分轨按 `type` 命名（`speaker` / `sfx` / `bgm` / `composite`）、字幕、成品视频。
- 同时写出 `<name>.request.json`，便于复现和迭代提示词。
- 结尾打印计费时长、请求 ID、实际模型版本。

### 限制

- 同步非流式接口，生成耗时数分钟；视频翻配是 10 分钟级，必要时调大 `--timeout`（默认 900 秒）。
- 产物 URL 只保留 24 小时、最多下载 100 次，脚本会立即落盘。
- 提示词上限 10000 字符；单次音频上限 6 分钟。
- 视频素材只接受公网 HTTP(S) 或 `tos://` 地址，不支持本地文件；音频和图片可以用本地文件（自动转 Base64，参考音频 ≤15 MB，分轨音频 ≤90 MB，图片 ≤10 MB，请求体 ≤128 MB）。
- 账号需在方舟开通 `doubao-seed-audio-1-5-261128`，否则返回 `ModelNotOpen`。
- 限流：RPM 120，并发 5。
- 密钥取自 `HALF_PENCIL_PI_ARK_API_KEY`（回退 `ARK_API_KEY`），脚本不会打印它。
- 脚本只依赖 zod，Bun 运行时会从本地缓存自动解析，skill 目录里不需要 `node_modules`。
