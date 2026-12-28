`POST https://ark.cn-beijing.volces.com/api/v3/contents/generations`

本接口用于同步生成音频，支持文生音频、多模态参考生音频、音频分轨和视频翻配。请求成功后，接口直接返回生成的音频、视频或字幕产物。

**使用 Skill 快速上手**

|Skill |功能 |适用任务 |
|---|---|---|
|`seed-audio-1-5-pe` |根据提示词规范优化提示词，不调用 API。适用于不会写声音提示词、已有台词但缺少表演说明或结构混乱的场景：您只需提供原始文字，Skill 会在保留台词与明确要求的前提下，补充可执行的表演、音乐、环境声、音效和时间组织描述。 |文生音频、多模态参考生音频、音频分轨 |

1. 运行以下命令安装 Skill。

   ```bash
   npx --yes skills@latest add "https://asset.ark-doc-resources.cn/skills/" \
     --skill seed-audio-1-5-pe \
     --yes
   ```

2. 在 Agent 对话框中输入以下内容，开始调试提示词。

   ```text
   请使用 seed-audio-1-5-pe Skill 优化以下提示词，只优化文字，不生成音频：
   <你的提示词内容>
   ```

**模型能力**

**Doubao SeedAudio 1.5**

* **文生音频**：输入文本提示词生成 1 段音频。

* **多模态参考生音频**：输入音频（0\-6 段） + 视频（0\-1 段） + 图片（0\-1 张） + 文本提示词（必填）生成 1 段音频。参考音频用于克隆说话人音色，参考图片用于匹配说话人音色，参考视频用于给视频配音。图片不能与音频或视频同时传入。

* **音频分轨**：输入 1 段音频 + 文本提示词（必填），将音频拆分成最多 6 条音轨。支持通过文本提示词描述（如人声+BGM、人声+音效）将多个音频类别合并为一条复合轨。

* **视频翻配**：输入 1 段视频，返回翻配后的音频、视频和字幕。支持以下两种翻配方式：

   * 自动翻译配音：模型先翻译源视频中的语音，再按译文配音。

   * 按目标语言字幕配音：模型跳过翻译，直接按传入的字幕文本和时间轴配音。

## 鉴权

本接口支持鉴权方式如下，详情请参见 [Base URL 及鉴权](https://ark.volcengine.com/region:cn-beijing/docs/base-url-and-authentication)。

* API Key 鉴权，请在 [API Key 管理](https://ark.volcengine.com/region:cn-beijing/apiKey) 页面，获取长效 API Key。

---

## 请求参数

### Body 参数

**content** `object[]` `必选`  |  输入内容

输入给模型的内容列表。支持以下任务和输入组合：

**文生音频**

* 文本

**多模态参考生音频**

* 文本 + 音频（克隆说话人音色）

* 文本 + 图片（匹配说话人音色）

* 文本 + 视频（给视频配音）

* 文本 + 音频 + 视频（按参考音频的说话人音色给视频配音）

**音频分轨**

* 文本 + 音频

**视频翻配**

* 视频

> **说明**

* > **文生音频、多模态参考生音频、音频分轨、视频翻配为四类互斥任务，不支持混用**。

* > **文本提示词**：最多可传入 1 条。

* > **多模态参考生音频**：最多可传入 6 段参考音频（含音色 ID）、1 张参考图片、 1 段参考视频；图片不能与音频或视频同时传入。

* > **音频分轨**：最多可传入 1 段待分轨音频，不能传入音色 ID、图片、视频。

* > **视频翻配**：最多可传入 1 段待翻配视频，不能传入文本、图片、音频。

文本输入 `object`

文本输入，用于指定生成内容或音频分轨要求。

**text** `string` `必选`  |  文本内容

`content.text`

文本提示词，每次请求最多传入 1 条。最长支持 10000 字符，每个汉字、字母、数字或符号计为一个字符，超过部分会自动截断。

* 文生音频、多模态参考生音频、音频分轨任务，**为必填参数**

* 视频翻配任务，**不支持输入提示词**

**type** `string` `必选`  |  内容类型

`content.type`

内容类型，此处固定为 `text`。

音频输入 `object`

音频输入，用于提供参考音频、参考音色或待分轨音频。

**audio_url** `object` `必选`  |  音频地址

`content.audio_url`

音频地址信息。

**url** `string` `必选`  |  音频地址

`content.audio_url.url`

支持输入参考音频地址或音色 ID，具体格式如下：

* **HTTP(S) URL**：公网可直接访问的文件 URL。

* **Base64 编码**：将本地文件转换为 Base64 编码字符串后提交给大模型，需遵循格式 `data:audio/<音频格式>;base64,<Base64 编码>`，如 `data:audio/wav;base64,{base64_audio}`。

* **speaker ID**：平台预置的精品音色，详情参考 [豆包语音合成模型 2.0 音色列表](https://docs.volcengine.com/docs/doubao-voice/tone-list-3?lang=zh)。需遵循格式 `speaker://<SPEAKER_ID>`，如 `speaker://zh_female_tianmeitaozi_uranus_bigtts`。

* **file ID**：通过 Files API 注册的自有音色。需遵循格式 `file://<FILE_ID>`，如 `file://file-v-20260825114827-6zgrb`。

   注册方式请参考 [Seed-Audio-1.5 教程](https://ark.volcengine.com/region:cn-beijing/docs/seed-audio-1-5)。

> **传入单个音频要求**

* > **格式**：`wav`、`mp3`

* > **用途**：作为参考音频时仅用于克隆说话人音色，建议使用清晰人声。

* > **时长**：

   * > **多模态参考生音频**：单个音频时长 `[2, 30]` s，最多传入 6 段参考音频（含音色 ID），所有音频总时长不超过 180 s。

   * > **音频分轨**：单个音频时长 `[2, 360]` s，最多传入 1 段参考音频。

* > **大小**：

   * > **多模态参考生音频**：单个音频文件不超过 15 MB。

   * > **音频分轨**：单个音频文件不超过 90 MB。

   * > 接口整体请求体上限为 128 MB。Base64 编码方式受请求体限制，仅适合小文件，大体积音频推荐使用 URL 传入。

**role** `string` `必选`  |  音频用途

`content.role`

指定音频的用途。

* **多模态参考生音频**：设置为 `reference_audio`。

* **音频分轨**：设置为 `separate_audio`。

**type** `string` `必选`  |  内容类型

`content.type`

内容类型，此处固定为 `audio_url`。

图片输入 `object`

图片输入，用于提供参考图片。

**image_url** `object` `必选`  |  图片地址

`content.image_url`

图片地址信息。

**url** `string` `必选`  |  图片地址

`content.image_url.url`

输入图片地址支持以下格式：

* **HTTP(S) URL**：公网可直接访问的文件 URL。

* **Base64 编码**：将本地文件转换为 Base64 编码字符串后提交给大模型，遵循格式 `data:image/<图片格式>;base64,<Base64 编码>`，注意 `<图片格式>` 需小写，如 `data:image/png;base64,{base64_image}`。

> **传入单张图片要求**

* > **格式**：`jpeg`、`png`、`webp`、`bmp`、`tiff`、`gif`、`heic`、`heif`。

* > **用途**：仅用于提取人物特征匹配说话人音色，不支持根据图片内容生成音乐或配乐；须为人物图片。

* > **宽高比（宽/高）**：`[0.4, 2.5]`。

* > **宽高长度（px）**：`[300, 6000]`。

* > **大小**：单张图片不超过 10 MB。请求体大小不超过 128 MB。大文件请勿使用 Base64 编码。

* > **数量**：1 张。

**role** `string` `必选`  |  图片用途

`content.role`

指定图片的用途。

* **多模态参考生音频**：设置为 `reference_image`。

**type** `string` `必选`  |  内容类型

`content.type`

内容类型，此处固定为 `image_url`。

视频输入 `object`

视频输入，用于提供参考视频或待翻配视频。

**role** `string` `必选`  |  视频用途

`content.role`

指定视频的用途。

* **多模态参考生音频**：设置为 `reference_video`。

* **视频翻配**：设置为 `dubbing_video`。

**type** `string` `必选`  |  内容类型

`content.type`

内容类型，此处固定为 `video_url`。

**video_url** `object` `必选`  |  视频地址

`content.video_url`

视频地址信息。

**url** `string` `必选`  |  视频地址

`content.video_url.url`

指定输入视频的地址，支持以下格式：

* **HTTP(S) URL**：公网可直接访问的文件 URL。

* **TOS URI**：对象存储 TOS 专属的资源定位标识。格式为 `tos://<bucket>/<prefix>/<file_name>`。文件需提前存储到同账号、同 project 下完成授权的 TOS Bucket 内。

   授权操作具体参考 [TOS 授权说明](https://ark.volcengine.com/region:cn-beijing/docs/file-api#tos-authorization)。

> **传入单个视频要求**

* > **格式**：`mp4`、`mov`。

* > **用途**：参考视频仅作为画面参考，用于给视频配音；待翻配视频用于视频翻配。

* > **分辨率**：`360p`、`480p`、`720p`、`1080p`。

* > **时长**：`[4, 360]` 秒。

* > **宽高比（宽/高）**：`[0.4, 2.5]`。

* > **宽高长度（px）**：`[300, 6000]`。

* > **总像素数**：`[480×360=172800, 2206×946=2086876]`，即宽和高的乘积需符合 `[172800, 2086876]` 的区间要求。

* > **帧率（FPS）**：`[12, 60]`。

* > **大小**：

   * > 公网 HTTP(S) URL 对应的文件不能超过 200 MB。

   * > TOS 对象不能超过 1 GB。

**model** `string` `必选`  |  模型 ID

调用的模型的 ID（Model ID）。[开通模型服务](https://ark.volcengine.com/region:cn-beijing/openManagement?LLM=%7B%7D&OpenTokenDrawer=false) 后可 [查询 Model ID](https://ark.volcengine.com/region:cn-beijing/docs/model-list)。

可通过 Endpoint ID 来调用模型，获得限流、计费类型（前付费 / 后付费）、运行状态查询、监控、安全等高级能力，可参考 [获取 Endpoint ID](https://ark.volcengine.com/region:cn-beijing/docs/online-inference-standard)。

**audio_config** `object`  |  音频参数配置

输出音频参数配置。

**loudness_rate** `integer` `默认值 0`  |  音量

`audio_config.loudness_rate`

调整参考生成音频的音量。

**取值范围**：`[-50, 100]`。默认值 `0` 表示不调整音量，`-50` 约为 0.5 倍音量，`100` 约为 2 倍音量。

> **说明**

> 视频翻配、音频分轨任务不支持该参数，传入报错。

**pitch_rate** `integer` `默认值 0`  |  音调

`audio_config.pitch_rate`

调整参考生成音频的音调。

**取值范围**：`[-12, 12]`。默认值 `0` 表示不调整音调，取值越大，音调越高。

> **说明**

> 视频翻配、音频分轨任务不支持该参数，传入报错。

**sample_rate** `integer`  |  采样率

`audio_config.sample_rate`

指定输出音频的采样率。不同输出音频格式，采样率的默认值和可选值有区别：

* 输出音频格式为 `mp3`、`wav`、`pcm`：默认值`44100`，可选值`8000`、`16000`、`24000`、`32000`、`44100`、`48000`。

* 输出音频格式为 `ogg_opus`：默认且仅支持`48000`。

**speech_rate** `integer` `默认值 0`  |  语速

`audio_config.speech_rate`

调整参考生成音频的语速。

**取值范围**：`[-50, 100]`。默认值 `0` 表示不调整语速，`-50` 约为 0.5 倍速，`100` 约为 2 倍速。

> **说明**

> 视频翻配、音频分轨任务不支持该参数，传入报错。

**dubbing_config** `object`  |  视频翻配配置

视频翻配配置。

> **说明**

> 仅当 `content` 中包含 `role` 为 `dubbing_video` 的视频素材时（即视频翻配任务）生效，否则配置该参数报错。

**target_language** `string` `必选`  |  目标语言

`dubbing_config.target_language`

视频翻配的目标语言，支持 30 种语言。可选值：

|参数值 |语言 |参数值 |语言 |
|---|---|---|---|
|`zh` |中文 |`en` |英语 |
|`ja` |日语 |`ko` |韩语 |
|`de` |德语 |`fr` |法语 |
|`pt-BR` |葡萄牙语（巴西） |`th` |泰语 |
|`id` |印度尼西亚语 |`vi` |越南语 |
|`ms` |马来语 |`fil` |菲律宾语 |
|`it` |意大利语 |`ru` |俄语 |
|`nl` |荷兰语 |`pl` |波兰语 |
|`tr` |土耳其语 |`sv` |瑞典语 |
|`es-ES` |西班牙语（西班牙） |`es-MX` |西班牙语（墨西哥） |
|`ar` |阿拉伯语 |`pt-PT` |葡萄牙语（葡萄牙） |
|`fi` |芬兰语 |`da` |丹麦语 |
|`no` |挪威语 |`cs` |捷克语 |
|`hu` |匈牙利语 |`el` |希腊语 |
|`ro` |罗马尼亚语 |`hi` |印地语 |

**custom_subtitle** `object`  |  外部字幕

`dubbing_config.custom_subtitle`

视频翻配使用的外部目标语言字幕。传入后，模型跳过自动翻译，严格按照字幕文本和时间轴生成配音。不传入该参数时，模型自动翻译输入视频中的语音。

> **说明**

* > 该参数与 `glossaries` 互斥，不能同时传入。

* > 字幕文本的实际语言必须与 `target_language` 指定的一致。

* > 字幕必须使用 UTF\-8 编码，序号和时间轴格式需符合 SRT 规范。

* > 字幕时间轴必须按顺序排列，不得出现负值、开始时间大于或等于结束时间、相邻分句重叠或时间戳超出输入视频时长的情况。

* > 单个分句的时间窗，即结束时间与开始时间之差，不能超过 15 秒。

* > 模型不会改写字幕文本、重排时间轴，也不会自动压缩或调整配音语速。

**format** `string` `必选`  |  字幕格式

`dubbing_config.custom_subtitle.format`

字幕格式，此处固定为 `srt`。

**url** `string` `必选`  |  字幕地址

`dubbing_config.custom_subtitle.url`

指定 SRT 字幕文件的地址，支持以下格式：

* **HTTP(S) URL**：公网可直接访问的文件 URL。

* **TOS URI**：对象存储 TOS 专属的资源定位标识。格式为 `tos://<bucket>/<prefix>/<file_name>`。文件需提前存储到同账号、同 project 下完成授权的 TOS Bucket 内。

   授权操作具体参考 [TOS 授权说明](https://ark.volcengine.com/region:cn-beijing/docs/file-api#tos-authorization)。

**dialogue_enhancement** `string` `默认值 off`  |  人声增强

`dubbing_config.dialogue_enhancement`

指定人声增强档位。人声增强会在保留背景音乐和环境氛围的前提下压低背景音，使配音人声相对背景更清晰、更突出。

可选值：

* `off`：不进行人声增强，与未配置该参数时的输出一致。适用于口播、棚拍等人声清晰的素材。

* `low`：轻度压低背景，人声更稳，背景听感基本不变。适用于背景音乐略大、环境安静的素材。

* `medium`：有人声时背景自动减弱、停顿时恢复；人声明显更清晰，背景音乐和环境氛围仍完整保留。适用于人声与背景音乐或环境声明显竞争的素材。

* `high`：大幅压低背景，使人声最突出，但不完全移除背景。适用于街头、展会、活动现场等人声被噪声严重掩盖的素材。

> **说明**

> 人声增强功能无额外计费。

**glossaries** `object[]`  |  术语词或热词列表

`dubbing_config.glossaries`

视频翻配使用的术语词或热词列表，最多传入 20 个词对。

> **说明**

* > 该参数与 `custom_subtitle` 互斥，不能同时传入。

* > **术语词**：用于引导模型采用指定译法，`source`≠`target`。必须同时传入 `source` 和 `target`，例如将 `source` 设置为“火山方舟”，将 `target` 设置为“ModelArk”。

* > **热词**：用于提高模型对指定词语的识别准确率，`source`＝`target`。必须传入 `source`，`target` 可省略，例如将 `source` 设置为“火山方舟”，将 `target` 设置为“火山方舟”或省略。

**source** `string` `必选`  |  源词

`dubbing_config.glossaries.source`

源语言术语词或热词。单个词长度不超过 50 个字符或 5 个单词。

**target** `string`  |  目标词

`dubbing_config.glossaries.target`

目标语言译法。配置术语词时必填；配置热词时可省略。单个词长度不超过 50 个字符或 5 个单词。

**include** `string[]`  |  附加产物

指定除音频外需要额外返回的产物。

* `video_url`：返回包含生成音频的视频。**视频格式与输入视频相同；仅参考视频生音频，视频翻配任务支持**。

* `subtitles.srt`：返回生成音频对应的 SRT 字幕。**仅文生音频、多模态参考生音频、视频翻配任务支持**。

* `subtitles.jsonl`：返回生成音频对应的 JSONL 字幕。**仅文生音频、多模态参考生音频、视频翻配任务支持**。

* `subtitles_source.srt`：返回输入视频中原始语音对应的 SRT 字幕。**仅视频翻配任务支持**。

* `subtitles_source.jsonl`：返回输入视频中原始语音对应的 JSONL 字幕。**仅视频翻配任务支持**。

> **说明**

* > SRT 字幕为句级时间戳。

* > JSONL 字幕在多模态参考生音频任务中为字级时间戳，在视频翻配任务中为句级时间戳。

* > 视频翻配任务使用外部字幕时（即配置 `dubbing_config.custom_subtitle`），不返回字幕文件。即使 `include` 设置了 `subtitles.srt`、`subtitles.jsonl`、`subtitles_source.srt` 或 `subtitles_source.jsonl`，请求也不报错，但不会返回对应的字幕文件。

**output_format** `string` `默认值 wav`  |  输出音频格式

指定输出音频的格式。可选值：

* `wav`

* `mp3`

* `pcm`

* `ogg_opus`

**watermark** `boolean` `默认值 false`  |  音频水印

控制是否在生成音频末尾添加音频节奏标识。

* `true`：添加音频节奏标识。

* `false`：不添加音频节奏标识。

## 响应参数

**created** `integer`  |  创建时间

本次请求创建时的 Unix 时间戳，单位为秒。

**id** `string`  |  请求 ID

本次音频生成请求的唯一 Request ID。

**model** `string`  |  模型版本

本次请求实际使用的模型版本。

**audio_config** `object`  |  生效的音频配置

实际生效的输出音频参数配置。

**loudness_rate** `integer`  |  生效的音量

`audio_config.loudness_rate`

实际生效的音量调整值（`[-50, 100]`）。

**pitch_rate** `integer`  |  生效的音调

`audio_config.pitch_rate`

实际生效的音调调整值（`[-12, 12]`）。

**sample_rate** `integer`  |  生效的采样率

`audio_config.sample_rate`

实际使用的输出音频采样率（`8000`、`16000`、`24000`、`32000`、`44100` 或 `48000`）。

**speech_rate** `integer`  |  生效的语速

`audio_config.speech_rate`

实际生效的语速调整值（`[-50, 100]`）。

**content** `object`  |  生成产物

本次请求生成的音频、视频和字幕产物。

**audios** `object[]`  |  音频列表

`content.audios`

生成的音频列表。多模态参考生音频和视频翻配任务最多返回 1 条音轨；音频分轨任务最多返回 6 条音轨。

**url** `string`  |  音频下载地址

`content.audios.url`

音频文件的下载地址。有效期 24 小时，且最多可下载 100 次，请及时下载并转存。

**description** `string`  |  音轨说明

`content.audios.description`

分离音轨的内容说明。仅适用于音频分轨任务，由模型根据音轨内容生成。

**type** `string`  |  音轨类型

`content.audios.type`

音频分轨任务的音轨类型：

* `speaker`：人声。

* `sfx`：音效。

* `bgm`：背景音。

* `composite`：复合轨，包含多个合并输出的音频类别。

> **说明**

* > 仅当文本提示词明确要求将多个音频类别合并为一条音轨时，返回 `composite`。

* > 合并的音频类别通过 `description` 字段说明。

* > 复合轨按输出音频时长计费，不按合并的音频类别数量叠加。

**subtitles** `object[]`  |  生成音频字幕

`content.subtitles`

根据 `include` 返回的生成音频对应的字幕列表。JSONL 字幕在多模态参考生音频任务中采用字级时间戳，在视频翻配任务中采用句级时间戳。视频翻配任务使用外部字幕时不返回该字段。

**format** `string`  |  字幕格式

`content.subtitles.format`

实际返回的字幕文件格式（`srt` 或 `jsonl`）。

**url** `string`  |  字幕下载地址

`content.subtitles.url`

字幕文件的下载地址。有效期 24 小时，且最多可下载 100 次，请及时下载并转存。

**subtitles_source** `object[]`  |  原始语音字幕

`content.subtitles_source`

根据 `include` 返回输入视频中原始语音对应的字幕列表，仅适用于视频翻配任务。视频翻配任务使用外部字幕时不返回该字段。

**format** `string`  |  字幕格式

`content.subtitles_source.format`

实际返回的字幕文件格式（`srt` 或 `jsonl`）。

**url** `string`  |  字幕下载地址

`content.subtitles_source.url`

字幕文件的下载地址。有效期 24 小时，且最多可下载 100 次，请及时下载并转存。

**video_url** `string`  |  视频下载地址

`content.video_url`

生成视频的下载地址，仅当输入中包含视频且 `include` 包含 `video_url` 时返回。生成视频的格式与输入视频一致；有效期 24 小时，且最多可下载 100 次。

**dubbing_config** `object`  |  生效的翻配配置

视频翻配配置。仅返回实际使用的目标语言。

**target_language** `string`  |  生效的目标语言

`dubbing_config.target_language`

实际使用的目标语言，取值范围与请求参数支持的 30 种语言一致。

**error** `object`  |  错误信息

请求内的错误信息。请求成功时不返回该字段；HTTP 请求失败时，错误信息通过独立的错误响应结构返回。

**code** `string`  |  错误码

`error.code`

错误码，请参见 [错误码](https://ark.volcengine.com/region:cn-beijing/docs/error-codes)。

**message** `string`  |  错误消息

`error.message`

错误提示信息，便于排查问题。

**output_format** `string`  |  输出音频格式

实际输出的音频格式（`wav`、`mp3`、`pcm` 或 `ogg_opus`）。

**usage** `object`  |  用量统计

本次请求的用量统计。

**duration_ms** `integer`  |  音频时长

`usage.duration_ms`

模型原始输出的音频时长，单位为毫秒。该时长是音频计费的用量依据。

> **说明**

* > **音频分轨任务** 最大值为 2160000 ms（2160 s = 360 s × 6）；**其他任务** 最大值为 360000 ms（360 s）。

* > **视频翻配任务** 的输出音频时长与输入视频时长一致。

**final_duration_ms** `integer`  |  最终音频时长

`usage.final_duration_ms`

后处理后的音频时长，单位为毫秒。可能和`duration_ms`的值不同。
