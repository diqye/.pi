#!/usr/bin/env bun
// Seed-Audio-1.5 生成脚本：把提示词交给方舟 Content Generation API，并把音频/字幕/视频产物下载到本地。
// 用法见上一级目录的 SKILL.md，或运行 `bun gen.ts --help`。
// 依赖只有 zod，Bun 运行时会从本地缓存自动解析，不需要在 skill 目录里安装依赖。

import { parseArgs } from "node:util";
import { extname, join } from "node:path";
import { z } from "zod";

const ENDPOINT = "https://ark.cn-beijing.volces.com/api/v3/contents/generations";
const DEFAULT_MODEL = "doubao-seed-audio-1-5-261128";
const MAX_TEXT_CHARS = 10_000;
const MAX_BODY_BYTES = 128 * 1024 * 1024;
const DEFAULT_TIMEOUT_SEC = 900;

const OutputFormatSchema = z.enum(["wav", "mp3", "pcm", "ogg_opus"]);
type OutputFormat = z.infer<typeof OutputFormatSchema>;
const SAMPLE_RATES = [8000, 16000, 24000, 32000, 44100, 48000];
const AUDIO_EXT_BY_FORMAT: Record<OutputFormat, string> = {
  wav: ".wav",
  mp3: ".mp3",
  pcm: ".pcm",
  ogg_opus: ".opus",
};
const REFERENCE_AUDIO_EXTS = [".wav", ".mp3"];
const IMAGE_MIME_BY_EXT: Record<string, string> = {
  ".jpeg": "jpeg",
  ".jpg": "jpeg",
  ".png": "png",
  ".webp": "webp",
  ".bmp": "bmp",
  ".tiff": "tiff",
  ".gif": "gif",
  ".heic": "heic",
  ".heif": "heif",
};
const DubbingLanguageSchema = z.enum([
  "zh", "en", "ja", "ko", "de", "fr", "pt-BR", "th", "id", "vi", "ms", "fil",
  "it", "ru", "nl", "pl", "tr", "sv", "es-ES", "es-MX", "ar", "pt-PT", "fi",
  "da", "no", "cs", "hu", "el", "ro", "hi",
]);
const EnhancementSchema = z.enum(["off", "low", "medium", "high"]);
const IncludeSchema = z.enum([
  "video_url",
  "subtitles.srt",
  "subtitles.jsonl",
  "subtitles_source.srt",
  "subtitles_source.jsonl",
]);
const INCLUDES_BY_TASK = {
  generate: ["video_url", "subtitles.srt", "subtitles.jsonl"],
  separate: [],
  dubbing: ["video_url", "subtitles.srt", "subtitles.jsonl", "subtitles_source.srt", "subtitles_source.jsonl"],
} as const;

// 响应是外部数据，在边界一次性解析；内部不再做防御性判空。
const SubtitleSchema = z.object({ format: z.string().optional(), url: z.string() });
const ResponseSchema = z.object({
  id: z.string().optional(),
  model: z.string().optional(),
  content: z.object({
    audios: z
      .array(z.object({ url: z.string(), type: z.string().optional(), description: z.string().optional() }))
      .min(1),
    subtitles: z.array(SubtitleSchema).optional(),
    subtitles_source: z.array(SubtitleSchema).optional(),
    video_url: z.string().optional(),
  }),
  usage: z
    .object({ duration_ms: z.number().optional(), final_duration_ms: z.number().optional() })
    .optional(),
});
type GenResponse = z.infer<typeof ResponseSchema>;
const ErrorBodySchema = z.object({
  error: z.object({ code: z.string().optional(), message: z.string().optional() }),
});

type TaskKind = keyof typeof INCLUDES_BY_TASK;

type ContentItem =
  | { type: "text"; text: string }
  | { type: "audio_url"; audio_url: { url: string }; role: "reference_audio" | "separate_audio" }
  | { type: "image_url"; image_url: { url: string }; role: "reference_image" }
  | { type: "video_url"; video_url: { url: string }; role: "reference_video" | "dubbing_video" };

type Glossary = { source: string; target?: string };

// 三类任务互斥，字段各自完备，不靠可选字段组合区分任务。
type Task =
  | {
      kind: "generate";
      prompt: string;
      referenceAudios: string[];
      referenceImage: string | null;
      referenceVideo: string | null;
    }
  | { kind: "separate"; prompt: string; audio: string }
  | {
      kind: "dubbing";
      video: string;
      targetLanguage: z.infer<typeof DubbingLanguageSchema>;
      customSubtitle: string | null;
      glossaries: Glossary[];
      enhancement: z.infer<typeof EnhancementSchema> | null;
    };

type Request = {
  model: string;
  content: ContentItem[];
  output_format: OutputFormat;
  audio_config: Record<string, number>;
  include?: string[];
  dubbing_config?: Record<string, unknown>;
  watermark?: boolean;
};

class UsageError extends Error {}

function fail(message: string): never {
  throw new UsageError(message);
}

function enumFlag<S extends z.ZodType<string>>(
  name: string,
  raw: string,
  schema: S,
  allowed: readonly string[],
): z.infer<S> {
  const parsed = schema.safeParse(raw);
  if (!parsed.success) fail(`--${name} 取值必须是 ${allowed.join(" / ")}，收到 "${raw}"`);
  return parsed.data;
}

function intFlag(name: string, raw: string | undefined, min: number, max: number): number | undefined {
  if (raw === undefined) return undefined;
  const parsed = z.coerce.number().int().min(min).max(max).safeParse(raw);
  if (!parsed.success) fail(`--${name} 必须是 ${min} 到 ${max} 之间的整数，收到 "${raw}"`);
  return parsed.data;
}

const isRemote = (src: string) => /^(https?:\/\/|tos:\/\/|speaker:\/\/|file:\/\/)/.test(src);

async function toDataUri(path: string, mime: string, maxBytes: number, label: string): Promise<string> {
  const file = Bun.file(path);
  if (!(await file.exists())) fail(`${label} 文件不存在：${path}`);
  if (file.size > maxBytes) {
    fail(`${label} 超过大小上限：${path} 为 ${(file.size / 1024 / 1024).toFixed(1)} MB，上限 ${maxBytes / 1024 / 1024} MB`);
  }
  const base64 = Buffer.from(await file.arrayBuffer()).toString("base64");
  return `data:${mime};base64,${base64}`;
}

async function resolveAudio(src: string, maxBytes: number, label: string): Promise<string> {
  if (isRemote(src)) return src;
  const ext = extname(src).toLowerCase();
  if (!REFERENCE_AUDIO_EXTS.includes(ext)) fail(`${label} 只支持 wav / mp3 或远程地址，收到 "${src}"`);
  return toDataUri(src, `audio/${ext.slice(1)}`, maxBytes, label);
}

async function resolveImage(src: string): Promise<string> {
  if (isRemote(src)) return src;
  const mime = IMAGE_MIME_BY_EXT[extname(src).toLowerCase()];
  if (!mime) fail(`--ref-image 只支持 jpeg/png/webp/bmp/tiff/gif/heic/heif 或远程地址，收到 "${src}"`);
  return toDataUri(src, `image/${mime}`, 10 * 1024 * 1024, "参考图片");
}

function resolveVideo(src: string, flag: string): string {
  // 视频只接受 HTTP(S) 或 TOS URI，没有 Base64 通道。
  if (!/^(https?:\/\/|tos:\/\/)/.test(src)) {
    fail(`--${flag} 只接受公网 HTTP(S) URL 或 tos:// URI，本地视频请先上传到可访问地址：${src}`);
  }
  return src;
}

function parseGlossary(raw: string): Glossary {
  const index = raw.indexOf("=");
  const source = index === -1 ? raw : raw.slice(0, index);
  const target = index === -1 ? "" : raw.slice(index + 1);
  if (!source) fail(`--glossary 格式为 源词 或 源词=目标词，收到 "${raw}"`);
  if ([...source].length > 50 || [...target].length > 50) fail(`--glossary 单个词不超过 50 个字符，收到 "${raw}"`);
  return target === "" ? { source } : { source, target };
}

async function readPrompt(values: Record<string, unknown>): Promise<string> {
  const inline = values.prompt as string | undefined;
  const file = values["prompt-file"] as string | undefined;
  if (inline && file) fail("--prompt 与 --prompt-file 只能给一个");
  if (inline) return inline;
  if (file) {
    const bunFile = Bun.file(file);
    if (!(await bunFile.exists())) fail(`--prompt-file 文件不存在：${file}`);
    return bunFile.text();
  }
  if (process.stdin.isTTY) fail("需要提示词：--prompt、--prompt-file 或管道输入");
  return Bun.stdin.text();
}

async function buildTask(values: Record<string, unknown>): Promise<Task> {
  const refAudios = (values["ref-audio"] as string[] | undefined) ?? [];
  const refImage = (values["ref-image"] as string | undefined) ?? null;
  const refVideo = (values["ref-video"] as string | undefined) ?? null;
  const separate = values.separate as string | undefined;
  const dubVideo = values["dub-video"] as string | undefined;

  const chosen = [
    refAudios.length > 0,
    refImage !== null,
    refVideo !== null,
    separate !== undefined,
    dubVideo !== undefined,
  ];
  if (chosen.filter(Boolean).length > 1) {
    fail("四类任务互斥：--ref-audio/--ref-image/--ref-video、--separate、--dub-video 只能选一类");
  }

  if (dubVideo !== undefined) {
    if (values.prompt || values["prompt-file"]) fail("视频翻配不支持提示词");
    const targetLanguageRaw = values["target-lang"] as string | undefined;
    if (!targetLanguageRaw) fail("视频翻配必须给 --target-lang");
    const customSubtitle = (values["custom-subtitle"] as string | undefined) ?? null;
    const glossaries = ((values.glossary as string[] | undefined) ?? []).map(parseGlossary);
    if (customSubtitle && glossaries.length > 0) fail("--custom-subtitle 与 --glossary 互斥");
    if (glossaries.length > 20) fail("--glossary 最多 20 组");
    if (customSubtitle && !/^(https?:\/\/|tos:\/\/)/.test(customSubtitle)) {
      fail("--custom-subtitle 只接受 HTTP(S) URL 或 tos:// URI，不支持 Base64");
    }
    const enhancementRaw = values.enhance as string | undefined;
    return {
      kind: "dubbing",
      video: resolveVideo(dubVideo, "dub-video"),
      targetLanguage: enumFlag("target-lang", targetLanguageRaw, DubbingLanguageSchema, DubbingLanguageSchema.options),
      customSubtitle,
      glossaries,
      enhancement: enhancementRaw ? enumFlag("enhance", enhancementRaw, EnhancementSchema, EnhancementSchema.options) : null,
    };
  }

  const prompt = await readPrompt(values);
  if (prompt.trim() === "") fail("提示词为空");
  if ([...prompt].length > MAX_TEXT_CHARS) {
    fail(`提示词 ${[...prompt].length} 字符，超过上限 ${MAX_TEXT_CHARS}，请拆分`);
  }

  if (separate !== undefined) {
    return { kind: "separate", prompt, audio: await resolveAudio(separate, 90 * 1024 * 1024, "待分轨音频") };
  }

  if (refAudios.length > 6) fail(`参考音频最多 6 段（含音色 ID），收到 ${refAudios.length} 段`);
  if (refImage && (refAudios.length > 0 || refVideo)) fail("参考图片不能与参考音频或参考视频同时传入");
  if (refVideo) resolveVideo(refVideo, "ref-video");

  return {
    kind: "generate",
    prompt,
    referenceAudios: await Promise.all(refAudios.map((src) => resolveAudio(src, 15 * 1024 * 1024, "参考音频"))),
    referenceImage: refImage ? await resolveImage(refImage) : null,
    referenceVideo: refVideo,
  };
}

function buildRequest(task: Task, values: Record<string, unknown>): Request {
  const format = enumFlag(
    "format",
    (values.format as string | undefined) ?? "wav",
    OutputFormatSchema,
    OutputFormatSchema.options,
  );
  const sampleRate = intFlag("sample-rate", values["sample-rate"] as string | undefined, 8000, 48000);
  if (sampleRate !== undefined) {
    if (format === "ogg_opus" && sampleRate !== 48000) fail("ogg_opus 只支持 48000 采样率");
    if (format !== "ogg_opus" && !SAMPLE_RATES.includes(sampleRate)) {
      fail(`--sample-rate 可选值：${SAMPLE_RATES.join(" / ")}`);
    }
  }

  const audioConfig: Record<string, number> = {};
  if (sampleRate !== undefined) audioConfig.sample_rate = sampleRate;

  const allowedIncludes: readonly string[] = INCLUDES_BY_TASK[task.kind];
  const includes = ((values.include as string[] | undefined) ?? []).map((item) => {
    if (allowedIncludes.length === 0) fail(`当前任务不支持 --include，收到 "${item}"`);
    return enumFlag("include", item, IncludeSchema, allowedIncludes);
  });

  if (values.watermark && values["no-watermark"]) fail("--watermark 与 --no-watermark 只能给一个");

  const speechRate = intFlag("speech-rate", values["speech-rate"] as string | undefined, -50, 100);
  const loudnessRate = intFlag("loudness-rate", values["loudness-rate"] as string | undefined, -50, 100);
  const pitchRate = intFlag("pitch-rate", values["pitch-rate"] as string | undefined, -12, 12);

  let content: ContentItem[];
  let dubbingConfig: Record<string, unknown> | undefined;

  if (task.kind === "generate") {
    if (speechRate !== undefined) audioConfig.speech_rate = speechRate;
    if (loudnessRate !== undefined) audioConfig.loudness_rate = loudnessRate;
    if (pitchRate !== undefined) audioConfig.pitch_rate = pitchRate;
    if (includes.includes("video_url") && !task.referenceVideo) fail("include video_url 需要同时传 --ref-video");
    content = [{ type: "text", text: task.prompt }];
    if (task.referenceVideo) {
      content.push({ type: "video_url", video_url: { url: task.referenceVideo }, role: "reference_video" });
    }
    if (task.referenceImage) {
      content.push({ type: "image_url", image_url: { url: task.referenceImage }, role: "reference_image" });
    }
    for (const url of task.referenceAudios) {
      content.push({ type: "audio_url", audio_url: { url }, role: "reference_audio" });
    }
  } else if (task.kind === "separate") {
    if (speechRate !== undefined || loudnessRate !== undefined || pitchRate !== undefined) {
      fail("音频分轨不支持语速/音量/音调参数");
    }
    content = [
      { type: "text", text: task.prompt },
      { type: "audio_url", audio_url: { url: task.audio }, role: "separate_audio" },
    ];
  } else {
    if (speechRate !== undefined || loudnessRate !== undefined || pitchRate !== undefined) {
      fail("视频翻配不支持语速/音量/音调参数");
    }
    dubbingConfig = { target_language: task.targetLanguage };
    if (task.customSubtitle) dubbingConfig.custom_subtitle = { format: "srt", url: task.customSubtitle };
    if (task.glossaries.length > 0) dubbingConfig.glossaries = task.glossaries;
    if (task.enhancement) dubbingConfig.dialogue_enhancement = task.enhancement;
    content = [{ type: "video_url", video_url: { url: task.video }, role: "dubbing_video" }];
  }

  const request: Request = {
    model: (values.model as string | undefined) ?? DEFAULT_MODEL,
    content,
    output_format: format,
    audio_config: audioConfig,
  };
  if (includes.length > 0) request.include = includes;
  if (dubbingConfig) request.dubbing_config = dubbingConfig;
  if (values.watermark) request.watermark = true;
  if (values["no-watermark"]) request.watermark = false;
  return request;
}

type Artifact = { label: string; url: string; filename: string; note?: string };

function extensionFromUrl(url: string): string | null {
  try {
    const ext = extname(new URL(url).pathname).toLowerCase();
    return ext && ext.length <= 6 ? ext : null;
  } catch {
    return null;
  }
}

function uniqueName(stem: string, ext: string, taken: Set<string>): string {
  let filename = `${stem}${ext}`;
  let counter = 2;
  while (taken.has(filename)) {
    filename = `${stem}-${counter}${ext}`;
    counter += 1;
  }
  taken.add(filename);
  return filename;
}

function collectArtifacts(response: GenResponse, outputFormat: OutputFormat, base: string): Artifact[] {
  const artifacts: Artifact[] = [];
  const taken = new Set<string>();
  const audioExt = AUDIO_EXT_BY_FORMAT[outputFormat];

  const multi = response.content.audios.length > 1;
  response.content.audios.forEach((audio, index) => {
    const stem = multi ? `${base}-${audio.type ?? index + 1}` : base;
    artifacts.push({
      label: audio.type ? `音频(${audio.type})` : "音频",
      url: audio.url,
      filename: uniqueName(stem, audioExt, taken),
      note: audio.description,
    });
  });

  const subtitleGroups = [
    { list: response.content.subtitles, suffix: "", label: "字幕" },
    { list: response.content.subtitles_source, suffix: ".source", label: "源语言字幕" },
  ];
  for (const group of subtitleGroups) {
    for (const item of group.list ?? []) {
      const ext = item.format ? `.${item.format}` : extensionFromUrl(item.url) ?? ".txt";
      artifacts.push({
        label: group.label,
        url: item.url,
        filename: uniqueName(`${base}${group.suffix}`, ext, taken),
      });
    }
  }

  if (response.content.video_url) {
    artifacts.push({
      label: "视频",
      url: response.content.video_url,
      filename: uniqueName(base, extensionFromUrl(response.content.video_url) ?? ".mp4", taken),
    });
  }

  return artifacts;
}

function describeHttpError(status: number, body: string): string {
  const parsed = ErrorBodySchema.safeParse(safeJson(body));
  if (parsed.success) {
    const { code, message } = parsed.data.error;
    return `HTTP ${status} ${code ?? "未知错误码"}: ${message ?? body.slice(0, 500)}`;
  }
  return `HTTP ${status}: ${body.slice(0, 2000)}`;
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

async function download(artifact: Artifact, outDir: string): Promise<string> {
  const response = await fetch(artifact.url);
  if (!response.ok) throw new Error(`下载失败 ${artifact.label}：HTTP ${response.status}`);
  const path = join(outDir, artifact.filename);
  await Bun.write(path, await response.arrayBuffer());
  return path;
}

function formatBytes(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(2)} MB` : `${(bytes / 1024).toFixed(1)} KB`;
}

const HELP = `Seed-Audio-1.5 生成脚本（同步接口，最长可生成 6 分钟音频，耗时数分钟）

用法：
  bun gen.ts --prompt "提示词" [选项]
  bun gen.ts --prompt-file prompt.txt [选项]
  cat prompt.txt | bun gen.ts [选项]

任务（互斥，只能选一类）：
  （默认）文生音频                只给提示词
  --ref-audio <src>   可重复≤6    参考音频：URL / speaker://ID / file://ID / 本地 wav·mp3
  --ref-image <src>               参考图片：URL / 本地图片（不能与音频、视频同传）
  --ref-video <src>               参考视频：HTTP(S) 或 tos:// URL
  --separate <src>                音频分轨：1 段待分轨音频 + 提示词
  --dub-video <src>               视频翻配：需配合 --target-lang

视频翻配：
  --target-lang <code>            目标语种，如 fr / en / ja（共 30 种）
  --custom-subtitle <url>         目标语言 SRT（与 --glossary 互斥）
  --glossary <源词[=目标词]>      可重复≤20
  --enhance off|low|medium|high   人声增强

输出：
  --format wav|mp3|pcm|ogg_opus   默认 wav
  --sample-rate <hz>              8000/16000/24000/32000/44100/48000；ogg_opus 仅 48000
  --speech-rate <-50..100>        语速（仅生成任务）
  --loudness-rate <-50..100>      音量（仅生成任务）
  --pitch-rate <-12..12>          音调（仅生成任务）
  --include <item>                可重复：subtitles.srt / subtitles.jsonl / video_url /
                                  subtitles_source.srt / subtitles_source.jsonl
  --watermark | --no-watermark    默认不加水印
  --out <dir>                     默认 ./out
  --name <base>                   文件名前缀，默认时间戳

其他：
  --model <id>                    默认 ${DEFAULT_MODEL}
  --timeout <秒>                  默认 ${DEFAULT_TIMEOUT_SEC}
  --dry-run                       只打印请求体，不调用接口
  -h, --help

密钥取自环境变量 HALF_PENCIL_PI_ARK_API_KEY（回退 ARK_API_KEY），脚本不会打印它。`;

async function main(): Promise<void> {
  let values: Record<string, unknown>;
  try {
    const parsed = parseArgs({
      args: Bun.argv.slice(2),
      options: {
        prompt: { type: "string" },
        "prompt-file": { type: "string" },
        "ref-audio": { type: "string", multiple: true },
        "ref-image": { type: "string" },
        "ref-video": { type: "string" },
        separate: { type: "string" },
        "dub-video": { type: "string" },
        "target-lang": { type: "string" },
        "custom-subtitle": { type: "string" },
        glossary: { type: "string", multiple: true },
        enhance: { type: "string" },
        format: { type: "string" },
        "sample-rate": { type: "string" },
        "speech-rate": { type: "string" },
        "loudness-rate": { type: "string" },
        "pitch-rate": { type: "string" },
        include: { type: "string", multiple: true },
        watermark: { type: "boolean" },
        "no-watermark": { type: "boolean" },
        out: { type: "string" },
        name: { type: "string" },
        model: { type: "string" },
        timeout: { type: "string" },
        "dry-run": { type: "boolean" },
        help: { type: "boolean", short: "h" },
      },
      strict: true,
    });
    values = parsed.values as Record<string, unknown>;
  } catch (error) {
    console.error(`${error instanceof Error ? error.message : String(error)}\n\n${HELP}`);
    process.exit(2);
  }

  if (values.help) {
    console.log(HELP);
    return;
  }

  const outDir = (values.out as string | undefined) ?? "out";
  const base = (values.name as string | undefined) ?? new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const timeoutSec = intFlag("timeout", values.timeout as string | undefined, 1, 3600) ?? DEFAULT_TIMEOUT_SEC;

  try {
    const task = await buildTask(values);
    const request = buildRequest(task, values);
    const body = JSON.stringify(request);
    if (Buffer.byteLength(body) > MAX_BODY_BYTES) {
      fail(`请求体 ${formatBytes(Buffer.byteLength(body))} 超过 128 MB 上限，大文件请改用 URL 传入`);
    }

    if (values["dry-run"]) {
      console.log(JSON.stringify(request, null, 2));
      return;
    }

    const apiKey = process.env.HALF_PENCIL_PI_ARK_API_KEY ?? process.env.ARK_API_KEY;
    if (!apiKey) fail("未设置环境变量 HALF_PENCIL_PI_ARK_API_KEY");

    console.error(`请求中：${task.kind} 任务，同步接口最长 ${timeoutSec}s …`);
    const response = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body,
      signal: AbortSignal.timeout(timeoutSec * 1000),
    });

    const text = await response.text();
    if (!response.ok) throw new Error(describeHttpError(response.status, text));

    const parsed = ResponseSchema.safeParse(safeJson(text));
    if (!parsed.success) {
      throw new Error(`响应结构不符合预期：${parsed.error.issues.map((issue) => `${issue.path.join(".")} ${issue.message}`).join("; ")}`);
    }
    const result = parsed.data;

    await Bun.write(join(outDir, `${base}.request.json`), `${JSON.stringify(request, null, 2)}\n`);
    for (const artifact of collectArtifacts(result, request.output_format, base)) {
      const path = await download(artifact, outDir);
      const note = artifact.note ? `  ${artifact.note}` : "";
      console.log(`${artifact.label}  ${path}  ${formatBytes(Bun.file(path).size)}${note}`);
    }

    const seconds = result.usage?.duration_ms !== undefined ? (result.usage.duration_ms / 1000).toFixed(2) : "?";
    console.log(`用量  计费时长 ${seconds}s  id=${result.id ?? "?"}  model=${result.model ?? "?"}`);
    console.log(`请求体  ${join(outDir, `${base}.request.json`)}`);
  } catch (error) {
    if (error instanceof UsageError) {
      console.error(`参数错误：${error.message}`);
      process.exit(2);
    }
    console.error(`失败：${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
}

await main();
