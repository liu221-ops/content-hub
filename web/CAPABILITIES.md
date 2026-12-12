# 能力对照：讨论稿要求 → 实现 → 验证

这份表把 12/6 小组讨论稿里的每一项要求，对应到具体代码与可复现的验证结果。
**没有实现的不写进来**，没验证过的标「待验证」。

配套文档：

- [需求盘点-讨论稿与文档要求.md](./docs/需求盘点-讨论稿与文档要求.md)：要求本身长什么样，逐条列出
- [实现过程-拆解与生成.md](./docs/实现过程-拆解与生成.md)：实际怎么做、踩了哪些坑、边界在哪

## 第一块：拆解与归纳

| 要求 | 实现 | 验证 |
|---|---|---|
| 抓取（账号 → 作品 → 详情 → 媒体） | crawler 采集器，抖音 v2 网络响应拦截拿 play_addr | 3 个账号 67 条，65 条已下载 |
| 拆解成结构段（Hook/痛点/论证/演示/反转/CTA） | `analysis/pipeline.ts` L0：ASR + 轻模型分段 + 深模型解读 | 44 份报告，平均 17.8 段/条 |
| 每段字数与占比 | `analysis/timeline.ts` `attachSegmentStats`，按时间重叠分摊 | 报告 `segments[].chars / ratio` |
| 每段时间轴信号（切点/OCR/能量） | `buildTimeline`，与 L1 特征按区间归位 | `timeline.rows[]` |
| 逐层校验记录 | `analysis/validation.ts`：规则项（素材/归位/合并）+ 模型项（删改/换题/原文对应/改写比较）+ 执行自检 | 42 份全部有 `validation` |
| 执行自检 | 换题试写 80–140 字 → 独立复查规则是否指导关键选择 | 42 份，多数判「缺条件」，例：「试写把智能台球系统换成了智能临摹台」 |
| 段落级画面 | `analysis/shots.ts`，依据文稿与切点/OCR 写「这段该配什么画面」 | 42 份，每段都有 `shot` |
| 画面类型归类 | `analysis/screentypes.ts`，抽 3 帧交 Qwen3-VL 分类 | 41 份，主导类型 + 分布 + 逐帧依据 |
| 转写人工校订 | `PATCH /api/reports/:id/transcript`，只改文本不动时间码 | 改一处→读回→改回，均通过 |
| **真时间戳** | 换 `XingChenASR-V3.2-Ultra` + `verbose_json`，解析 `segments` | 实测 12 段全 `timing=exact`，0–19 / 19.08–39.44… |
| 时间码是真是估算要能看出来 | `TranscriptSegment.timing` + 报告 `speech.timing` | `{ timing: "exact", exactSegments: 12, estimatedSegments: 0 }` |
| 说话人区分 | 解析 `speaker`；`buildSpeechStats` 按说话人统计字数 | Diarize 模型可返回 speaker（当前配置未启用） |
| 商单判定 | 模型判断 + `commercial-rules.ts` 词法规则层 | 无 18 / 疑似 20 / 待确认 4 |
| 可迁移性 | 逐条打分 → 42 条相对排序分 A/B/C/D 四档 | 35–88，中位 72，四档均衡 |
| 结构银行 | `stats.mjs` `structureBank` | Hook 100%@0、论证 97.7%、演示 95.5%、CTA 81.8%@1 |
| 账号画像 | `profile.mjs` 13 字段 | 赛文乔伊 兴奋煽动/解读/热点/快/1-3min |
| 异常爆款识别 | 相对热度 = 点赞 / 账号基线 | item 52 = 14000/4201 = 3.33× |
| **方法库** | `method-cards.mjs` 按结构签名归并 | 42 份 → 23 张卡，最大一组 6 条 |

## 第二块：匹配与生成

| 要求 | 实现 | 验证 |
|---|---|---|
| 内容设定 | `generate.mjs` `buildSetting` | 类型/受众/核心问题/交付/所需素材 |
| 匹配 2–3 个方法 | `matchCards`，把卡摘要给模型挑并给理由 | 实测选出 2 张，理由具体到占比 |
| 按方法逐项约束生成 | `writeScript`：框架顺序 + 字数额度 + 各块写法 | 各出 5 段 426–691 字，带画面 |
| 2–3 个可比较方案 | `candidates` 循环 | 一次生成 2 版 |
| 独立核查 | `reviewScript` 四维度出问题清单，不改稿 | 各出 9 个问题，抓到「日更」vs「每周五条」矛盾 |
| 生成结果可回看 | `generations.mjs` + `/api/generations` | 8/8 生命周期验收通过 |
| **反馈标注** | 脚本块与报告段都可标「好/不好/待改」+ 原因 | 增删查与按目标过滤均通过 |
| 标注反哺生成 | `constraintsForCard` 把「不好/待改」拼进下次 prompt | 反哺约束只含负向标注 |
| 同条件重复生成对比 | `repeatGeneration`：同设定同卡重跑 N 次，归并反复出现的问题 | 3 轮 95.9 秒，22 条归并出 8 组，例：×3「没给完整可复制的提示词骨架」 |

## 验证脚本

```powershell
npm run verify:api           # 17 项后端接口（含错误路径）
npm run verify:generate      # 生成四步链（约 60 秒）
npm run verify:generations   # 存档与标注生命周期（约 80 秒）
npm run verify:repeat        # 同条件重复生成对比（约 90 秒）
npm run verify:pages         # 页面 SSR 冒烟
```

这些脚本都打真实接口、调真实模型，不 mock。

## 数据回填脚本（`web/crawler/tools/` 与 `scripts/`）

```powershell
node tools/backfill-segments.mjs --yes        # 结构分段与字数占比（42 份）
node tools/recalibrate-commercial.mjs --yes   # 商单词法规则重算（17 份改判）
node tools/calibrate-transferability.mjs --yes# 可迁移性相对排序（42 份）
# 以下三个需先用 esbuild 打包 scripts/*.ts 到 _bundle/ 再运行
#   backfill-validation  逐层校验（42 份）
#   backfill-selftest    执行自检（42 份）
#   backfill-shots       段落级画面（42 份）
#   backfill-screentypes 画面类型归类（41 份）
```

## 已知边界

- **ASR 分段粒度约 20 秒**：模型按块返回，不是逐句。"第 3 秒抛钩子"这种精度做不到。
- **说话人区分默认关闭**：`XingChenASR-Diarize-V3.0` 能返回 speaker，但文本质量略低于 Ultra；需要时改 `asr.json` 的 model 即可，代码已支持。**仍未做「人工指定谁是作者」。**
- **长视频（>10 分钟）跳过**：`maxDurationSec` 默认 600，标记 `video_too_long`。
- **商单判定依赖词法**：没有推广用语的商单会被判「无」，需要人工复核。
- **画面类型只看 3 帧**：20%/50%/80% 各一帧，长视频内部切换看不全，比例是近似值。
- **执行自检只检一块**：取篇幅最大的板块试写，不是每块都检。
- **L2/L3（视听语言、平台适配）未做**。
