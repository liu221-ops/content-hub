# 设计说明（v0.3 现状）

> 这份是**描述现状**，不是愿望清单。改页面规格时同步改这里。
> 想继续让 AI 改代码，用 `PROMPT.md` 里的模板。

## 1. 视觉令牌

**不要往 `tailwind.config.js` 加没实现过的颜色。** 下面这些是当前真实在用的值，其余一律写任意值 `bg-[#xxxxxx]`。

### 深色区（仅「创作」页）

| 用途 | 值 |
| --- | --- |
| 页面底 | `#10141b` |
| 侧栏 / 卡片底 | `#15191f` / `#242c38` |
| 输入区 | `#202732`，边框 `#3b4552` |
| 正文主色 | `#ffffff` |
| 正文次色 | `#aeb9c7` |
| 辅助文字 | `#8998a9` / `#566576` |
| 主按钮 | `#6e8af5`（hover `#819bff`） |
| 高亮文字（链接） | `#a1b9ff` |

### 浅色区（作品卡 / 草稿 / 设置）

| 用途 | 值 |
| --- | --- |
| 页面底 | `#f7f8fa` |
| 面板底 | `#ffffff` |
| 次级面底 | `#fafafa` |
| 主色 | `#2563eb` |
| 文字 | `#111` / `#6b7280` |
| 分割线 | `#eeeeee` |

### 通用

- 字号：正文 14，标题 15–16，辅助 11–12；大标题只在创作页出现（31/40px）
- 圆角：面板 6–12px，输入框 6px，创作页大圆角 18px
- 数字：`.num` 类，等宽
- **禁用**：渐变、投影堆叠、图标库

## 2. 页面规格

### 2.1 创作（today，深色）

```
侧栏 218px（深）
├─ 品牌区：✦ + 内容中台 / 创作者工作台 · DEMO
├─ 导航：创作 / 作品卡 / 我的草稿（未采用时禁用）/ 账号设置
└─ 底部说明

主区
├─ Hero（居中，max 860）
│   ├─ 徽标「✦ 从想法到选题，再到初稿」
│   ├─ H1「今天，你想创作什么？」31/40px
│   ├─ 说明一行
│   ├─ 输入卡：textarea + 底部工具条（形态下拉 / Enter 提示 / 生成选题按钮）
│   └─ 「试试这样说」3 个示例 chip（点击填入）
├─ 结果区（提交后出现）
│   ├─ 标题「基于你的描述 · {形态} · 规则模拟」
│   ├─ 3 张深色选题卡
│   └─ 全部跳过时的空态
└─ 今日灵感
    ├─ 小标题 TODAY'S INSPIRATION + 「N 条演示候选」
    └─ 5 张深色选题卡
```

交互：`Enter` 提交、`Shift+Enter` 换行；提交后 650ms 模拟"整理中"；重新提交会清空跳过记录。

### 2.2 作品卡（works，浅色）

- 顶部统计：`11 条已拆 · 商单 4 条（36%）· 零拍摄可复用 3 条 · 可迁移 ≥4 的 5 条`
- 筛选 chips：全部 / 零拍摄可复用 / 商单 / 可迁移 ≥4
- 表格 8 列：账号 · 标题（带「零拍摄」绿标）· 时长 · 切镜/分 · 钩子 · 母题·层级 · 商单 · 可迁移
- 点行展开：结论 + 对应模板 + 节奏（中位镜头）+ 打开原片
- 底部三句口径说明（机器算的 / 人判的 / 商单怎么处理）

### 2.3 我的草稿（editor，浅色）

- 左 5 栏：按模板字段填空，每字段显示 `当前字数 / 上限`，超限红、必填提示、下限建议
- 右 4 栏（sticky）：3 版标题单选 + 公众号样式预览
- 底部固定条：`生成初稿` / `导出`（必填未填或超限时禁用）
- 导出：复制 Markdown；失败自动下载 `.md`

### 2.4 账号设置（settings，浅色）

三段：账号定位（领域/受众/语气 + 禁忌词增删）、模板库（5 张卡）、打分权重（8 个滑块 + 合计）。

## 3. 组件

| 组件 | 用在 | 主题 |
| --- | --- | --- |
| `TopicCard` | 仅创作页 | **深色写死** |
| `ScoreBar` | TopicCard 内 | 分数分段：≥80 绿 / ≥60 蓝 / 其余灰 |
| `TemplatePicker` | 创作页弹层 | 浅色（白卡浮在深色上） |

> ⚠️ `TopicCard` 是深色的，**不要拿到浅色页用**，会看不清。

## 4. 数据契约

```ts
Topic   { id, title, score, reason, motif, layer, sources[], estMinutes, suggestedTemplate, sponsoredRisk? }
Template{ id, name, desc, platforms[], fields[{ key,label,type,min?,max?,required?,hint? }] }
Draft   { topicId, templateId, titles[3], selectedTitle, blocks{ [fieldKey]: string } }
Work    { id, account, followers, title, url, durationS, cutsPerMin, medianShotS, pacing,
          hookType, motif, layer, sponsored, sponsor?, transferability, summary, templateId|null, zeroShot }
```

**五个模板 id 固定**：`single_feature_test` / `list_roundup` / `prompt_card` / `screenshot_opinion` / `effect_first`。

**`Work.sponsored`**：`no` / `yes` / `suspected`。存疑的一律不进模板命中率统计——这是产品原则，不是样式。

## 5. 状态

全部在 `App.tsx`，用 `useState`，**没有全局状态库**：
`page` · `selectedTopic` · `selectedTemplateId` · `skipped` · `profile` · `intent` · `submittedIntent` · `contentFormat`

刷新即还原，不落 localStorage。
