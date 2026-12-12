# web 目录结构

三个部分最终要合成一个产品。当前是**分仓存放、逐步合并**的阶段。

```
web/
├── src/         内容中台 · 前端（React）
├── server/      内容中台 · 后端（Node）
├── crawler/     抓取 · 来自 social-hub-demo（已含修复）
└── teardown/    拆解 · 自建 agent
```

## 各部分是什么

### `crawler/` —— 抓取

来源：`stonyw/social-hub-demo`，本地副本，**已打两个修复**：

| 文件 | 修的问题 |
| --- | --- |
| `server/src/collectors/douyin/adapter.ts` | 改为监听网络响应挖 `play_addr`。原实现只读 SSR，实测 46 条里只有 2 条能拿到视频地址 |
| `server/src/asr/index.ts` | 云 ASR 只返纯文本时，按标点切句 + 按字数分配时间码。原实现塞成一个 0-0 的段，导致结构分段塌成一块 |

**保留**：`server/`（抓取后端）、`shared/`（类型）、`scripts/`（视觉特征提取）、`docs/`（需求文档与开发计划）
**移除**：`web/`（它的前端，36 个文件）—— 前端统一用 `src/`，避免两套 UI 并存

> ⚠️ `crawler/package.json` 里 `workspaces` 仍写着 `["server","web"]`，但 `web/` 已移除。
> 直接 `npm install` 会报 workspace 找不到。**这是刻意的**：保留原样便于和上游 diff，
> 真正跑起来要等合并阶段重排目录。

### `teardown/` —— 拆解

自建，零外部依赖（只要 ffmpeg）。一条命令把视频变成结构化拆解。

| 文件 | 作用 |
| --- | --- |
| `agent.mjs` | 主程序：读视频 → ASR → 分段 → LLM 增强 → 校验 → 输出 |
| `asr.mjs` | 云 ASR（OpenAI 兼容 `/audio/transcriptions`） |
| `llm.mjs` | 对话模型增强（L1 梗概 / L3 逐块写法） |
| `merge.mjs` | 多份拆解汇总成结构银行 |
| `batch.mjs` | 批量跑目录下所有视频 |
| `config.example.json` | 配置模板（key 填在本地 `config.json`，已 gitignore） |

**输出契约**见 `teardown/README.md`。生成端只需要读 `methodCards[0]`。

### `src/` + `server/` —— 内容中台

原来的产品：选题 → 模板 → 生成 → 草稿 → 日历。

## 合并时的依据

**不要自己发明集成方式**，按 `crawler/docs/` 里的文档来：

| 文档 | 里面写了什么 |
| --- | --- |
| `09-dev-plan.md` | 开发计划、已确认决策、P0–P5 阶段划分 |
| `08-product-design.md` | 信息架构、7 个模块、线框图 |
| `00-overview.md` | 四层架构、六个对象模型、构件库 |
| `05-analysis-methods.md` | L0–L3 分析分层 |
| `07-douyin-closed-loop.md` | 抖音发布与数据回收 |

## 合并后的目标形态

```
采集（crawler）
   ↓  视频文件 + 元数据
拆解（teardown）
   ↓  breakdown.json + 方法卡
归类（按博主风格 × 内容方向 13 个字段）
   ↓  结构银行：同格子内的有效结构
生成（src/server）
   ↓  模板 + 方法卡 → 2–3 版脚本
```

## 开发约定

- `crawler/` 是**上游代码的镜像**，改它要留补丁说明（见上表），方便和 stonyw 的仓库对账
- `teardown/` 是自研，接口以 `README.md` 为准
- 不要在 `crawler/` 里放密钥；它读自己的 `config/` 目录（在用户数据目录下）
