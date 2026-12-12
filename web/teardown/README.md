# 拆解 Agent（teardown-agent v1.0）

把一个视频文件变成 `breakdown.json` + **方法卡**，白天就能接上「抓取」和「生成」两头。

**不依赖 LLM、不依赖 ASR、不需要任何 API Key。** 只要装了 ffmpeg，一条命令出结果。

---

## 一、为什么这么设计

今天必须跑通，所以把依赖压到最少：

| 能力 | 谁做 | 说明 |
| --- | --- | --- |
| 时长、分辨率、切镜、节奏、人声占比 | **机器算准** | ffmpeg / ffprobe，确定性结果 |
| 字幕解析（srt / vtt / 纯文本） | **机器算准** | 三种格式都吃，纯文本按字数比例分配时间码 |
| 结构分段（钩子/起/承/转/合） | **规则判定** | 转折词 + 位置 + 收尾句，可解释 |
| 每块字数与占比 | **机器算准** | 这是「篇幅轻重」的唯一客观依据 |
| 钩子类型 | **规则判定** | 6 类：数字/提问/反常识/身份点名/结果前置/陈述 |
| 内容梗概、逐块写法 | **待补（标注 pending）** | 需要人判断或接 LLM，**不编造** |

**核心原则：机器算得准的全部算准，算不准的留空并标注，绝不编。**

---

## 二、配置 LLM（可选，但不配就只能出结构和篇幅）

代码里**没有任何密钥**，配置从本地文件或环境变量读。

```bash
cp config.example.json config.json
# 编辑 config.json，填三行：baseUrl / apiKey / model
node agent.mjs --check-llm        # 自检，只打印掩码，不打印完整 key
```

或者用环境变量（优先级更高，适合服务器/CI）：

```bash
TEARDOWN_LLM_BASE_URL=https://api.deepseek.com/v1
TEARDOWN_LLM_API_KEY=sk-xxxx
TEARDOWN_LLM_MODEL=deepseek-chat
```

**接口只要求 OpenAI 兼容**（`POST {baseUrl}/chat/completions`），所以豆包、DeepSeek、通义、Kimi、OpenAI 都能直接填。

**安全约定：**

| 项 | 做法 |
| --- | --- |
| 密钥存哪 | `config.json`（在 `.gitignore` 里）或环境变量，**不进代码、不进 git** |
| 会不会被打印 | 只打印掩码 `tes****0000` |
| 会不会写进结果 | **不会**。`breakdown.json` 里没有 baseUrl / apiKey / model（已实测校验） |
| 没配置会怎样 | 自动跳过 L1/L3，照常出结构，只是这三个字段标 `pending` |

**花钱的地方**：每条视频 1 次调用（约 1–2k token 输入，300 token 输出）。一万条约几十块钱量级，具体看你选的模型。想省钱就只跑 L1（改 `llm.mjs` 里的 prompt 删掉 `blockCraft`）。

**不给 key 也能测**：仓库里带了一个 `mock-llm.mjs` 假接口，用于验证链路通不通：

```bash
node mock-llm.mjs &                     # 起在 8788
# config.json 里 baseUrl 填 http://127.0.0.1:8788/v1，apiKey 随便填
node agent.mjs --check-llm              # 应该回「可用」
```

---

## 三、怎么跑

```bash
# 1. 有字幕（推荐，效果最好）
node tools/teardown/agent.mjs 视频.mp4 --out 输出目录 --transcript 字幕.srt

# 2. 没字幕（出草案，结构按时间切）
node tools/teardown/agent.mjs 视频.mp4 --out 输出目录

# 3. 吃爬虫的交付物
node tools/teardown/agent.mjs --from-scraper scrape.json --out 输出目录
```

**字幕从哪来**（按快慢排序）：
1. 剪映「识别字幕」→ 导出 SRT（最快，30 秒）
2. 飞书妙记转录 → 复制文字（无时间码也能用，程序按字数分配）
3. 原视频自带的 CC 字幕

---

## 四、上游契约：爬虫交给它什么

`scrape.json`（字段名兼容 social-hub 的 `ContentItem`）：

```json
{
  "id": "7711590518265842994",
  "url": "https://www.douyin.com/video/7711590518265842994",
  "title": "这条视频标题",
  "author": "老麦的工具库",
  "publishedAt": "2026-12-01T10:00:00Z",
  "mediaPath": "D:/data/media/7711590518265842994.mp4",
  "metrics": { "like": 9037, "comment": 100, "collect": 554, "share": 221 }
}
```

**只要 `mediaPath` 存在，其余字段缺了也能跑。**

---

## 五、下游契约：它交给生成端什么

`breakdown.json` 的顶层结构：

```
schemaVersion   "1.0"
video           id/url/title/author/durationSec/width/height/fps/metrics
media           file/frames[]/contactSheet
rhythm          cuts[]/cutsPerMin/medianShotSec/pacing/silenceSec/speechRatio
transcript      source/totalChars/charsPerSec/segments[]
layers
  L1_summary    gist(待补)/confidence
  L2_structure  arc/method/blocks[]/confidence
  L3_craft      items[](待补)/confidence
hook            type/line/withinSec/frame/confidence
methodCards[]   ← 生成端主要读这个
quality         level/degraded/validated/validation
```

### 生成端只需要读 `methodCards[0]`

```json
{
  "cardId": "7711590518265842994-M1",
  "title": "反常识断言开场 · 钩子→起→转→合",
  "applicableTags": ["教程步骤", "效果对比"],
  "framework": [
    { "role": "钩子", "desc": "前 3 秒抓停留", "ratio": 5.5 },
    { "role": "起",   "desc": "交代场景/愿望/问题", "ratio": 72.9 },
    { "role": "转",   "desc": "转折/边界/反例", "ratio": 12.2 },
    { "role": "合",   "desc": "结论与行动号召", "ratio": 9.4 }
  ],
  "blockWritings": [
    { "role": "钩子", "chars": 14, "ratio": 5.5, "excerpt": "这可不是哪家AI产品的发布会",
      "shotNote": null, "writingAction": null }
  ],
  "lengthReference": { "totalChars": 255, "perBlock": [...], "charsPerSec": 1.47 },
  "rhythmReference": { "cutsPerMin": 9.7, "medianShotSec": 2.5, "pacing": "中" },
  "validationStatus": "heuristic（单样本、未经换题试写）"
}
```

**生成端怎么用**：给定新选题 + 目标字数 → 按 `framework` 排板块 → 按 `lengthReference.perBlock` 比例分字数 → 按 `blockWritings.excerpt` 感受每块的语气。

---

## 六、置信度怎么说

| 字段 | 取值 | 含义 |
| --- | --- | --- |
| `L2_structure.confidence` | `heuristic` | 有字幕，规则判定，可复核 |
| | `time-split-only` | 无字幕，按时间切，**不可直接用于生成** |
| `L3_craft.confidence` | `pending` | 尚未提炼，**下游要自己补或接 LLM** |
| `quality.degraded` | `no_transcript` | 没给字幕 |
| `methodCards[].validationStatus` | `heuristic（单样本）` | 按「单样本观察→跨样本归纳→换题试写」三档标注 |

**这三处 pending 是诚实的边界**：今天的版本能给你结构和篇幅，给不了「这一块具体怎么写」的精炼——那需要 L3。

---

## 七、校验规则（每次自动跑）

- `schemaVersion` 必须 `1.0`
- 结构块 ≥ 3，时间码递增且不重叠
- 字数占比合计 = 100%（容差 1%）
- 无字幕时抛 `no_transcript` 降级标记

失败会写进 `quality.validation.errors`，**不会静默通过**。

---

## 八、跑一遍看结果

```bash
node tools/teardown/agent.mjs 视频.mp4 --out out --transcript 字幕.srt
```

输出目录：

```
out/
├── breakdown.json   ← 给下游程序读
├── report.md        ← 给人看
├── contact.jpg      ← 12 格联系表
└── frames/          ← 9 张关键帧
```

---

## 九、已知边界（不藏着）

| 边界 | 影响 | 补法 |
| --- | --- | --- |
| 没有 ASR | 没字幕时结构是时间切分 | 用剪映/妙记导一份 SRT，30 秒 |
| 不做画面语义（L2/L3 视觉） | 说不出"这一块配什么镜头" | 接多模态模型，或人工看联系表补 |
| 规则分段不保证全对 | 无转折词的视频会少一个 `转` 块 | 允许人工改 `blocks` 后重跑校验 |
| 方法卡未做跨样本归纳 | 单条视频 = 一张卡，不能自动合并 | 后续做 `merge.mjs`，按标签聚类 |
| 纯文本无时间码 | 时间轴按字数比例估算 | 只影响时间，不影响字数占比 |
