# 开发计划 · 抖音大 V 采集与解析优先

> 版本：v0.1（2026-12-09，方案确认）。上游：[00 总览](./00-overview.md)、[01 采集与热点发现](./01-collection-and-trends.md)、[04 数据获取可行性](./04-data-acquisition-feasibility.md)、[05 拆解分析方法](./05-analysis-methods.md)、[08 产品设计稿](./08-product-design.md)（含 `wireframes/*.wmd`）。
> 本轮目标：优先打通「抓取抖音大 V 视频数据 → 解析出拆解报告」主链路，并保证后端服务在 **Windows 11 与 macOS** 均可启动、前端在**电脑与手机浏览器**均可访问。
> 本文档只定开发计划，不含实现代码。§1–§10 为首轮计划（P0–P4 已实现，见 §12 进度记录）；§11 为 2026-12-09 确认的视频数据监控库新增工作，由编码会话按该清单实施。

## 1. 本轮范围

### 1.1 做

- 抖音账号库：粘贴主页链接 / 分享口令 → 解析账号 → 入库跟踪。
- 登录态采集：专用 Chrome（独立 profile + CDP）只读渲染抓取，两段式（主页列表卡片级 → 详情页精确指标）。
- 指标时间序列（`ItemMetricsSnapshot`）、采集执行记录（`CollectRun`）与原始结果落盘。
- 爆款识别：账号基线 + 相对倍数判定。
- 视频下载与媒体缓存（配额 + LRU + 一键清空），封面与前 10s 片段归档为参考素材。
- 解析管线：L0（ASR + LLM 分段与解读）先跑通；L1（本地特征）紧随，Python 不可用时降级。
- 三张页面：抓取管理、视频拆解、设置（模型配置 / 访问与配对），响应式适配电脑与手机。
- 双平台启动与局域网配对访问。

### 1.2 本轮不做（后置）

热榜聚合与话题聚类、仪表盘、构件库、创作链路（选题/方向卡/内容包）、发布与数据回收（M6）、Pro 的 L2/L3、托盘壳与安装包（dmg/NSIS）、开机自启、飞书提醒、他人作品评论采集。

### 1.3 相对文档的偏离

- **本轮不嵌入 dsh**：dsh 为 0.1.x 预览版且官方警告破坏性变更（[02 §3](./02-reference-projects.md)），会拖住主线。解析先用薄 OpenAI 兼容客户端，Harness 留到创作/讨论阶段接入，接口预留。
- **调度器降级**：本轮先做「手动立即采集 + 串行队列 + 随机抖动」，cron 定时与重启补跑放 P5。

## 2. 已确认决策（2026-12-09）

| 决策点 | 结论 | 理由 |
|---|---|---|
| 托盘壳与安装包 | 本轮不做；先 `npm start` + 双击脚本（`start.bat` / `start.command`） | 优先打通主链路；打包涉及未签名放行引导，后置更稳 |
| 解析深度 | 先 L0 跑通，L1 紧随 | L0 只需 LLM + ASR 即可出报告；L1 依赖 Python，需检测/引导/降级链路 |
| ASR 通道优先级 | ① whisper.cpp 预编译二进制（双平台零 Python）→ ② Python 加速（mlx-whisper / faster-whisper，venv 检测与引导）→ ③ 云 ASR 可配置兜底 | 零 Python 即可用，跨平台一致；本机 Python 3.15 过新，wheel 可能缺失 |
| 前端 | React + MUI（Material 蓝 `#1976D2`）+ Redux Toolkit | 与设计稿 Material 规范一致；RTK Query 管服务端数据与缓存，slice 管 UI / 会话 / 断线重连状态 |
| LLM 接入 | 薄 OpenAI 兼容客户端（Base URL + Key + 模型名），先接「轻量结构化 / 深度分析 / 默认兜底」三个用途角色 | 不被预览版 Harness 阻塞；Key 仅存宿主机、不下发前端 |

## 3. 技术选型

| 层 | 选择 | 双平台 / 手机理由 |
|---|---|---|
| 后端 | Node ≥22.5 + TypeScript，Fastify + ws | 单一入口启动，不依赖平台 shell 脚本 |
| 存储 | `node:sqlite`（内置） | 零原生编译，Win/mac 行为一致（better-sqlite3 需按平台编译） |
| 前端 | React + Vite + TypeScript + MUI + RTK；产物由后端**同源托管** | 手机只访问一个地址，无 CORS / 混合内容问题 |
| 浏览器驱动 | puppeteer-core + 本机 Chrome / Edge（CDP 9333，按站点独立 profile） | 不下载 Chromium；路径按平台枚举，缺失时环境健康页引导 |
| 媒体 | `ffmpeg-static`（npm 内置双平台二进制） | 开发机当前未装 ffmpeg，不要求用户手动安装 |
| 路径与进程 | 统一 `paths.ts`（数据 / 缓存 / profile / 日志目录）；子进程清理分 Windows `taskkill /T` 与 POSIX 进程组 | 避免平台分支散落各处 |
| 访问 | 默认仅 `127.0.0.1:4780`；设置内显式开启局域网 + 访问令牌 + 一次性配对码二维码 | 与 [settings.wmd](./wireframes/settings.wmd) 的配对设计一致 |

### 3.1 目录结构

```
server/   Fastify 服务：数据服务、采集器、媒体缓存、解析管线、调度队列
web/      React + MUI + RTK 前端（build 产物由 server 托管）
shared/   前后端共享类型（采集协议 v1、API DTO）
```

### 3.2 前端状态

- RTK Query：账号库、作品列表、执行记录、报告、环境健康等服务端数据与缓存失效。
- slice：导航与面板开合、筛选条件、宿主机引导状态、WebSocket 连接状态与「数据截至」时间。

### 3.3 开发机现状（2026-12-09 实测）

Node v26.13.0、npm 12.2.3、Python 3.15.2、**未安装 ffmpeg**、已安装 Google Chrome。结论：ffmpeg 走 `ffmpeg-static`；Python 相关能力（L1、ASR 加速）必须可检测、可引导、可降级。

## 4. 阶段与出口标准

### P0 骨架

monorepo 搭建；`npm start` 在 macOS 与 Windows 11 均可启动；前端同源托管；响应式 App Shell（桌面三区 / 手机底部导航）；设置·访问与配对（局域网开关 + 令牌 + 二维码）；环境健康页骨架。

**出口**：两平台启动成功；手机扫码配对后可打开空壳；服务默认只监听回环地址。

### P1 抖音账号采集

账号链接 / 口令解析；专用 Chrome 启动与复用、登录态探测；主页列表卡片级抓取（最新 20 条 + 置顶 `is_top`，忽略直播入口）；详情页精确指标；`ItemMetricsSnapshot` 与 `CollectRun` 记录、原始结果按日期落盘；串行队列 + 随机抖动；验证码 / 风控页立即退避并告警；「空数据 vs 软封锁」判定（不得把封锁记为「无新作品」）。

**出口**：≥5 个大 V 账号可手动采集，指标入库可查；登录在宿主机 Chrome 完成时，手机端显示宿主机引导并自动刷新。

### P2 爆款识别与媒体

账号基线（近 20 条互动中位数 + 7 日发布频率）；新作品相对倍数 ≥3× 且发布 ≤72h 标记「异常爆款」；视频下载（页面可得最高清晰度，接受水印）入缓存，配额 + LRU + 一键清空；封面与前 10s 片段归档为参考素材构件。

**出口**：新爆款自动标记并完成下载；缓存占用与清空在页面可见可控。

### P3 解析管线

L0：ASR（带时间戳）→ 轻量模型功能分段（Hook / 痛点 / 论证 / 演示 / 反转 / CTA）→ 深度模型技巧解读与改编建议 → 版本化 `AnalysisReport`；`AnalysisRun` 记录层级进度、耗时、token、错误。
L1：场景切点、烧录字幕 OCR、能量 / 情绪曲线（Python）；不可用时报告标「部分降级」，缺失层明示原因。
队列：本地 ASR / 特征串行，LLM 可并发；优先级「爆款自动 > 手动点选」。

**出口**：任一爆款可手动触发并产出报告；Python 不可用时 L0 仍完整可用。

### P4 三页落地

抓取管理（采集源 / 账号库 / 执行记录 / 环境健康）、视频拆解（作品库三视图 + 报告页）、设置（模型配置 + 访问与配对）；手机端表格降级为卡片列表；WebSocket 断线重连与「数据截至」对齐。

**出口**：电脑与手机都能走完「加账号 → 采集 → 看爆款 → 看报告」。

### P5 后置

托盘壳与打包（dmg / NSIS）、开机自启、cron 调度与重启补跑、自适应频率、飞书提醒。

## 5. Windows 11 / macOS 启动专项

- 单一入口 `npm start`（Node），不依赖 bash / PowerShell 特有语法；另附 `start.bat` 与 `start.command` 供双击。
- 端口 4780 固定并做占用探测；数据目录必须在本地盘（SQLite WAL 不适合网络盘）。
- 路径统一走 `path` 与平台目录约定（Windows `%LOCALAPPDATA%`，macOS `~/Library/Application Support`）；日志与子进程输出统一 UTF-8（规避 Windows 中文控制台 GBK 问题）。
- Chrome / Edge 可执行文件按平台枚举：macOS `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`；Windows `%ProgramFiles%` 与 `%LOCALAPPDATA%` 下的 Chrome，Edge 兜底；均缺失时环境健康页给出引导。
- 子进程资源限制与清理双实现：Windows `taskkill /T`（后续可换 Job Object），POSIX 进程组。
- Windows 11 首次绑定局域网地址会弹安全中心警报，引导文案需覆盖「允许专用网络」。

## 6. 电脑与手机访问专项

- 服务默认仅监听 `127.0.0.1`；局域网访问需在设置内显式开启，强制访问令牌 + 一次性配对码二维码；重新生成令牌即断开全部已配对设备。
- 前端与 API / WebSocket 同源同端口，避免 CORS 与混合内容；不引入自签 HTTPS（iOS 侧成本高）。
- 手机端：底部标签导航、表格降级卡片列表、Agent 面板转全屏抽屉；需宿主机 GUI 的操作显示宿主机引导卡并自动刷新，不阻塞其他浏览。
- 媒体统一 mp4 / H.264，保证 iOS Safari 可播；报告与指标为主，视频仅作预览。
- DHCP 导致局域网 IP 变化时，从设置重新生成配对二维码。

## 7. 本期落地的数据模型

实现：`Platform`、`Account`、`Source`、`CollectRun`、`ContentItem`、`ItemMetricsSnapshot`、`AnalysisReport`、`AnalysisRun`、参考素材构件（封面 / 前 10s 片段）。

预留不实现：`Trend`、`TrendSnapshot`、`Comment`、`Entitlement`、`Publication` / `MetricsSnapshot`。

## 8. 风险与对策

| 风险 | 对策 |
|---|---|
| 抖音页面结构易变 | 选择器集中在适配层；每次采集落盘原始 HTML / 截图便于排错；空数据与软封锁分开判定 |
| 风控与封号 | 只读渲染、不逆向私有接口；低频串行 + 随机抖动；验证码即退避并告警；采集账号与发布账号分离 |
| 播放量 web 端不可得 | 热度口径用互动数 + 榜单排名，播放量字段允许为空（缺失显示「—」，≠0） |
| 本机缺 ffmpeg / Python 过新 | ffmpeg 走 `ffmpeg-static`；Python 能力可检测、可引导、可降级，不阻塞主链路 |
| ASR 首次模型下载与磁盘占用 | 环境健康页显示模型状态与缓存占用；云 ASR 作为可配置兜底 |
| LLM Key 安全 | Key 仅存宿主机、不下发前端；采集脚本不接触 Key |

## 9. 验证方式

- 每个阶段在 macOS 开发机与一台 Windows 11 实机（或 VM）各启动一次服务并走通出口标准。
- 手机侧用 iOS Safari 与 Android Chrome 各验证一次配对与页面降级。
- 采集侧验证：真实账号采集成功、验证码退避、登录失效后暂停并在重登后恢复。

## 10. 待定项（不阻塞开工）

- 抖音 web 端他人作品公开字幕可得性（P1 实测，决定 L0 走「平台字幕优先」还是全量下载 + ASR）。
- 单条视频大小 / 时长上限、下载重试参数、详情页请求数预算（P2 定）。
- 分析失败重试次数、夜间批量窗口是否本轮开启（P3 定）。
- 报表图表库选型（P4 定）。

## 11. 新增工作：视频数据监控库（2026-12-09 确认）

> 需求依据：[01 §3.6/§4.1/§4.3](./01-collection-and-trends.md)、[08 §4.2/§4.6](./08-product-design.md) 与 analysis-list / collection 线框。本节取代首轮「仅新作品/爆款进详情页（单轮上限 5 条）」策略；§12 进度记录中的旧实体名与旧策略为历史记录，不回改。

- **W1 实体更名与迁移**：`ItemMetricsSnapshot` → `ItemDetailSnapshot`（表 `item_metrics_snapshot` → `item_detail_snapshot`），补齐字段：标题、发布时间、四项互动（赞/评/藏/转，缺失可空，点赞重点）、封面、可播放地址、抓取时间；每次抓取一条、不覆盖历史。存量数据迁移，shared 类型 / API / 前端引用同步。
- **W2 监控库状态机**：ContentItem 增加监控状态（监控中 / 已移除 + 移除时间）。入库范围：新账号首抓「最新 20 条 + 置顶（is_top，忽略直播入口）」、已跟踪账号每日新增、手动单视频地址。连续抓取 7 天后默认移除（停止详情更新）；移除对热门同样生效；移除不删除数据（快照/缓存/报告保留）。
- **W3 详情全量覆盖**：监控库内所有视频首次下载同时抓一次详情，此后每日详情更新一次（取代仅新作品/爆款进详情）；快照保留 90 天全量、之后按周降采样；可播放地址仅作来源记录，播放以缓存文件为准。
- **W4 独立详情队列与提频**：详情更新走独立串行队列 + 随机抖动，预算与主页列表检查分列；提频默认分档（可配）：>1000 赞 2 次/日、≥1 万赞 4 次/日；全局限速参数待 M2 实测（03 §1）。
- **W5 手动单视频入口**：粘贴视频地址 → 解析 → 下载 + 首次详情 → 入监控库（复用现有链接解析与下载链路）。
- **W6 热门标记**：点赞 ≥1 万 = 热门（绝对档），与异常爆款（≥3× 基线且 ≤72h，相对档）并存、可同时命中；两者均自动入分析队列（优先级「爆款/热门自动 > 话题样本 > 手动点选」）；作品库增加热门徽标。
- **W7 前端对齐**：作品库增加监控状态筛选（监控中/已移除）与 7 天窗口剩余天数展示；热门徽标；collection / analysis-list 按已更新线框对齐。

**本轮不做**：内置第一批博主种子名单（后续确定，当前实现无视）；热门延长监控等其他移除策略；热点关键词等渠道自动发现热门（后续方向）。

**出口**：任一入库视频每日可查到带抓取时间的独立详情快照（不覆盖）；7 天到期自动移除且数据保留；>1000 赞按分档提频；热门/爆款标记并存且均触发自动分析；手动单视频地址可入库。

## 12. 进度

每完成一个切片追加一条记录，提交信息使用 `Px-nn` 编号。§11 新增工作（视频数据监控库）使用 `P6-nn` 编号。

<!-- progress-log -->
- **P6-07**（已完成）§11 W7 前端对齐：设置页新增「监控策略」页签（`web/src/pages/settings/MonitoringPanel.tsx` + `web/src/api/monitoring.ts`：窗口天数与三档频次读写、`POST /api/monitoring/detail/due` 手动触发、详情队列待执行 / 执行中 / 风控冷却状态）；作品库新增监控状态筛选（全部 / 监控中 / 已移除）、排序（发布时间 / 相对热度）、标题与账号搜索（300ms 防抖）以及「监控」列（监控中 · 剩余 N 天 / 已移除），视图标签顺序按线框改为爆款作品 / 全部作品 / 已分析（默认仍停在「全部作品」，避免空库时默认落到空态），底部说明改为监控规则（7 天窗口、>1000 赞 2 次/日、≥1 万赞 4 次/日、移除后快照 / 缓存 / 报告保留、热门与爆款并存）；抓取管理账号库补入库范围说明（首抓最新 20 条 + 置顶、每日新增、手动单视频）。服务端配套：`GET /api/items` 新增 `q`（标题或账号名 LIKE）与 `sort=heat`（按最新点赞 / 基线倍数倒序，无基线时回落发布时间）。验证：typecheck、25 项单测、build；临时数据目录实跑服务并灌入 3 条样本（1.2 万赞热门、300 赞普通、已移除）——`/api/items` 的 `monitor` / `q` / `sort` 过滤与 `total` 全部符合预期，无令牌 401；内置浏览器实跑——作品库筛「监控中」由 3 条变 2 条、搜索「热门」收窄到 1 条、监控列与热门徽标渲染正常，设置页「监控策略」页签可切换且四项策略值与队列状态显示正确，控制台无 error / warn。备注：线框里的领域 / 时间范围 / 分析状态 / 商单筛选、批量夜间分析、忽略选中、可迁移性列、互动总量排序与 sparkline 仍未实现；内置第一批博主种子名单、热门延长监控等其他移除策略、热点关键词等自动发现渠道按 §11 不在本轮范围；「立即更新到期详情」按钮未在浏览器里点击（会拉起专用 Chrome 抓真实详情页），该链路已在 P6-04 实跑验证。
- **P6-06**（已完成）§11 W6 热门标记与爆款并存：热门为绝对档（最新点赞 ≥1 万，`monitoring/rules.ts` 的 `isHot`），按最新快照实时派生、不落库，因此不会与 `lifecycle` 的相对档爆款（≥3× 基线且 ≤72h）互相覆盖，两者可同时命中。`ContentItem` 新增 `isHot`，`GET /api/items` 新增 `hot=1` 过滤（子查询取最新点赞，避免与计数查询的 join 冲突）。缓存与构件完成后自动入分析队列的条件由「仅爆款」改为「爆款或热门」，队列新增 `hot` 来源且优先级与爆款同为最高（爆款 / 热门自动 > 手动点选；话题样本本轮未实现）。作品库表格、卡片与报告页头部新增「热门」徽标。验证：typecheck、25 项单测、build；临时库实跑——9999 赞不热门、1 万赞热门、2.5 万赞同时命中热门与爆款，`hot=1` 过滤返回 2 条且 `total` 一致。备注：热门只影响徽标、过滤与自动分析，监控窗口到期同样移除（不做延长监控）；自动分析链路未用真实热门样本端到端跑过（依赖下载与 ASR / LLM 配置）。
- **P6-05**（已完成）§11 W5 手动单视频入口：链接解析新增 `parseVideoInput` / `resolveVideoShortLink`（支持 `/video/<id>`、分享口令里的链接、`?modal_id=<id>`、`iesdouyin.com/share/video/<id>`，短链 `v.douyin.com` 走重定向解析；5 项单测）；`server/src/monitoring/manual.ts` 的 `addManualVideo()` 复用现有链路——专用 Chrome 打开详情页 → `upsertItem` → `enterMonitoring`（已移除的作品重新入库会重置窗口）→ `applyDetail` 落首次详情快照 → 未缓存则入下载队列（已缓存不重复下载）。API：`POST /api/items/manual`（202 返回 `itemId` / `isNew` / `queued`；无法识别返回 400，详情页命中验证码返回 503）。作品库工具栏新增「添加视频」对话框。验证：typecheck、25 项单测、build；实跑服务（临时数据目录）——无效输入 400；粘贴带口令的视频链接返回 `{"itemId":1,"isNew":true,"queued":true}`，作品为监控中（剩余 7 天）、标题 / 发布时间 / 赞 162 / 评 31 / 藏 11 / 转 38 / 封面 / 可播放地址入库，下载完成并抽出封面与前 10 秒构件；换 `modal_id` 形式再次添加返回 `isNew:false` 且不重复下载。备注：手动视频无法解析出作者主页（详情页只给昵称），`account_id` 为空、账号列显示「—」；手动入库与下载链路各抓一次详情，因此首次入库会有两条相邻的详情快照。
- **P6-04**（已完成）§11 W4 独立详情队列与分档提频：新增 `server/src/monitoring/detailQueue.ts`——独立串行队列（4–9s 随机抖动、验证码 / 风控立即暂停 15 分钟并推宿主机引导）、独立预算与状态，10 分钟一轮的调度器在服务启动时立即补跑一次（重启后不漏过期任务）并在退出时停止；每轮先 `expireDueMonitoring()`（7 天窗口到期移除，热门同样移除）再 `pruneOldSnapshots()`（90 天外按周降采样），然后按分档挑到期作品入队。分档规则放在纯函数模块 `monitoring/rules.ts`（>1000 赞 rising、≥1 万赞 hot，默认 1 次/日、rising 2 次/日、hot 4 次/日，间隔 = 24h ÷ 次数；从未抓过详情的作品立即到期），5 项单测覆盖分档与到期判定。`withPage` 加全局串行锁，首页采集、详情队列、下载三条链路不会同时开页面。API：`GET/PUT /api/monitoring/policy`（窗口天数与三档频次可配）、`POST /api/monitoring/detail/due`（手动触发一轮）；新增 `detail.run` 事件驱动前端刷新作品数据。验证：typecheck、20 项单测；临时库实跑分档选择——新作品（无详情）到期、5000 赞 8 小时前未到期、2 万赞 8 小时前到期、已移除作品不入队；实跑服务（临时数据目录 + 真实抖音详情页）——启动即自动入队并拉起专用 Chrome，匿名抓到详情并落一条带标题 / 发布时间 / 赞 162 / 评 31 / 藏 11 / 转 38 / 封面 / 可播放地址的快照，再次触发返回 `queued: 0`（未到间隔）、无令牌 401、`PUT` 改窗口为 14 天后 `monitorDaysLeft` 同步为 14、非法值被 zod 拒绝；SIGTERM 后调度器停止且专用 Chrome 进程归零。备注：分档间隔按「上次详情抓取时间」计算，卡片级快照不参与计时；详情队列未做每日总量上限（全局限速参数按 03 §1 待实测）；`PUT /api/monitoring/policy` 的校验失败沿用现有 zod 行为返回 500 而非 400。
- **P6-03**（已完成）§11 W3 详情全量覆盖：取消首轮「新作品单轮最多 5 条进详情页」的内联抓取（`DETAIL_LIMIT` 删除），详情改由下载链路统一承担——`downloadItemVideo` 打开详情页后先 `applyDetail()` 落一条详情快照（标题 / 发布时间 / 四项互动 / 封面 / 可播放地址 + 抓取时间）并回写作品字段，再下载视频，因此监控库内每条视频「首次下载同时抓一次详情」；主页列表只保留卡片级快照（来源 `card`）。新增 `server/src/monitoring/detail.ts`（`applyDetail` / `pruneOldSnapshots`）与仓储 `pruneDetailSnapshots`：90 天内全量保留，超过 90 天的按「作品 + ISO 周」只留最新一条。验证：typecheck、15 项单测；临时库实跑——两次 `applyDetail` 追加两条独立快照（赞 1200 → 1500，历史不覆盖）、作品标题 / 文案 / 封面 / 发布时间被详情回写、`detailFetchedAt` 取最新；插入 8 条跨 120 天的快照后 `pruneOldSnapshots()` 删 3 条、90 天内 5 条原样保留、90 天外每周留 1 条。备注：下载失败时详情快照仍会落库（先记详情再下载）；每日详情更新的调度在 W4 接入，W3 只保证首次详情与保留策略。
- **P6-02**（已完成）§11 W2 监控库状态机与入库范围：`content_item` 新增 `monitor_state`（`monitoring` / `removed`）、`monitor_since`、`monitor_removed_at`（`ensureColumn` 轻量迁移，存量行 `monitor_since` 回填为 `first_seen_at`）；入库即监控中，移除只改状态、不动快照 / 缓存 / 报告。新增 `server/src/monitoring/policy.ts`：监控窗口天数与详情分档（默认 7 天 / 1 次 / 2 次 / 4 次）存 setting，可读可改；`expireDueMonitoring()` 按窗口把到期作品置为已移除。入库范围按 §3.6 收敛：账号首抓（该账号尚无作品）只入「置顶 + 最新 20 条非置顶」，已跟踪账号只入本次新出现的作品（`upsertItem` 的 `isNew`），直播入口本就不在 `/video/` 链接选择器内；入库后统一走 `enqueueMonitoringDownloads()`（监控中且未缓存）而非仅爆款下载。`GET /api/items` 新增 `monitor` 过滤（监控中 / 已移除）并返回 `monitorState` / `monitorSince` / `monitorRemovedAt` / `monitorDaysLeft`（按当前窗口天数算剩余天数）。验证：typecheck、15 项单测；临时库实跑——新建作品默认监控中且剩余 7 天，手动移除后 `removed` 且剩余天数为空，重新入库重置 `monitor_since` 与移除时间，把 `monitor_since` 改到 8 天前后 `expireDueMonitoring()` 返回 1 且状态变 `removed`，窗口改成 14 天后同一条不再到期；真实库副本迁移后存量作品为监控中且 `monitor_since = first_seen_at`。备注：到期判定按「入库时刻 + 窗口天数」的时间口径，未按「实际抓到详情的连续天数」计数；到期触发目前只在手动调用 `expireDueMonitoring()` 时发生，W4 的详情调度接入定时触发。
- **P6-01**（已完成）§11 W1 详情快照实体更名与字段补齐：`ItemMetricsSnapshot` → `ItemDetailSnapshot`（表 `item_metrics_snapshot` → `item_detail_snapshot`），字段补为抓取时间 / 来源 / 标题 / 发布时间 / 四项互动（赞、评、藏、转，缺失可空）/ 封面 / 可播放地址，每次抓取追加一条、不覆盖历史；恒为 null 的 `play_count`（播放量不在四项互动内）随迁移删除。迁移为幂等轻量迁移：旧表存在且新表不存在时 `ALTER TABLE ... RENAME TO`，随后 `RENAME COLUMN sampled_at TO fetched_at`、`DROP COLUMN play_count`（先删旧索引避免依赖报错）、`ensureColumn` 补四列，旧索引 `idx_metrics_item` 换成 `idx_detail_snapshot_item(item_id, fetched_at)`。仓储新增 `insertDetailSnapshot` / `listDetailSnapshots`，`listItems` / `listAccountItemLikes` / `latestItemMetrics` 同步到新表；`ContentItem.metricsSampledAt` 更名 `detailFetchedAt`；新增 `GET /api/items/:id/snapshots`（带抓取时间的独立快照列表），报告页新增「指标快照」页签。验证：typecheck、15 项单测；用真实库副本实跑迁移——表改名、列改名、`play_count` 消失、新列补齐、2 条存量快照原样保留（`sampled_at` 值迁到 `fetched_at`），追加一条后列表 3 条且 `latestItemMetrics` 取到最新；空目录新建库同样得到新结构。备注：存量快照的标题 / 发布时间 / 封面 / 可播放地址为空（历史只存了互动数），不做回填。
- **P4-04**（已完成）专用 Chrome 生命周期与双平台子进程清理：服务退出时关闭本次启动的专用 Chrome，避免调试端口 9333 在后台常驻（该端口等同于本机浏览器控制权）；只清理自己 spawn 的实例，外部已启动的 Chrome 不动；POSIX 用进程组 `kill(-pid, SIGTERM)`，Windows 用 `taskkill /PID /T /F`，对应计划 §3 的双实现要求；`activeSite` 同步复位。验证：typecheck；实跑——清掉遗留 Chrome 后重启服务并 `POST /api/chrome/open-login` 拉起 6 个 Chrome 进程，向服务发 SIGTERM 后进程数归零，日志记录 `dedicated chrome stopped`。备注：Windows `taskkill` 分支未在实机验证；服务异常崩溃（非 SIGINT/SIGTERM）时仍会残留 Chrome。
- **P4-03**（已完成）手机可播预览与 Range 播放：原片可能是 HEVC（实测缓存为 720p HEVC），Android Chrome 无法播放，因此新增 `GET /api/media/preview?itemId=`——探测视频编码，h264 直接回原片，否则用 ffmpeg 转出 854 宽 H.264 / yuv420p / AAC + `+faststart` 的 `preview.mp4` 并登记为 `preview` 构件（按原片 mtime 判旧，命中则直接复用）；作品库「播放」与报告页「播放（手机可播）」改指该接口，原片另留「原片文件」入口。媒体文件响应统一走 `sendMediaFile`：支持 `Range`（206 + `Content-Range` + `Accept-Ranges`，单次最多 8MB）、按扩展名给 Content-Type，`/api/media/file` 与 `/api/media/artifact` 同步受益（iOS Safari 播放需要 Range）。验证：typecheck、build；实跑 HEVC 原片（22.8MB）首次请求 4.9s 转出 12.7MB 的 `h264 (High) / yuv420p / 854x480 / aac` 预览，二次请求 0.03s 复用构件；`Range: bytes=0-1023` 返回 206 且 `content-range: bytes 0-1023/12709089`，原片与封面接口同样带 `accept-ranges`，无令牌 401。备注：h264 短路分支未用真实 H.264 样本验证；真机 iOS Safari / Android Chrome 播放未验证。
- **P4-01**（已完成）抓取管理页补全与连接对齐：新增「采集源」卡片（抖音已接入、其余后置，并写明只读公开内容 / 只解析渲染结构 / 串行抖动 / 风控退避 / 素材不可发布）；执行记录在窄屏降级为卡片列表；App Shell 顶部新增宿主机引导条（消费此前未被使用的 `host.guidance` 事件，登录与验证码场景在手机端可见）；WebSocket 连接建立即推 `status` 且携带 `dataAsOf`，心跳同样带时间戳，前端重连成功后统一 invalidate 全部标签以对齐断线期间的状态，断线条幅显示「页面数据截至 …」。验证：typecheck、15 项单测、build；用内置浏览器实跑——窄屏下抓取页与执行记录均为卡片且无表格，页脚「数据截至」随心跳刷新；桌面断点下侧边抽屉与表格正常渲染。备注：浏览器自动化环境无可见视口，指针操作与截图不可用，交互按 DOM 脚本触发；宿主机引导条未做真实登录场景验证。
- **P4-02**（已完成）视频拆解三视图与移动端适配：作品库新增「已分析」视图（服务端 `GET /api/items?analyzed=1` 过滤 `analysis_state IN ('done','partial')`），作品列表在窄屏降级为卡片（状态标签、指标、相对热度、播放 / 封面 / 前10秒 / 分析 / 看报告）；报告页四张表格统一加横向滚动容器，避免手机端撑破布局。验证：typecheck、build；内置浏览器实跑——窄屏作品库 0 个表格、1 张卡片、三视图标签齐全，「已分析」视图返回 1 行；报告页四个页签可切换，「时间轴信号」渲染 216 根能量柱与对齐表格并展示 OCR 降级原因，分析记录显示耗时 4.6s。备注：手机真机未验证（仅按窄屏断点验证）。
- **P3-04**（已完成）L1 本地特征与降级披露：新增 `scripts/features_video.py`（仅标准库 + ffmpeg，零虚拟环境依赖）——场景切点（`select=gt(scene,0.35)` + `metadata=print` 解析 `pts_time` 与 `lavfi.scene_score`）、逐秒声学能量（s16le PCM 分窗 RMS）、能量分位标签（平稳 / 上升 / 峰值，明确标注为声学代理而非情绪识别）、烧录花字 OCR（每 2 秒抽帧，优先 rapidocr-onnxruntime，缺失时写入 `degraded` 原因），并输出切镜频率与中位镜头时长；服务端 `analysis/features.ts` 在 Python / ffmpeg / 缓存缺失时返回 `degraded: [{layer:'L1', reason}]` 而不抛错。管线把本地特征放在 ASR 互斥锁内串行执行，报告新增 `features_json` / `degraded_json`（`applySchema` 附带 `PRAGMA table_info` 补列的轻量迁移），`layers` 记 `L0` 或 `L0+L1`，只要存在降级项 `status` 即为 `partial`（作品状态同步为「部分降级」）。前端报告页新增「时间轴信号」页签（切镜频率、中位镜头、能量条、按转写分段对齐的「转写 / 切点 / OCR 花字 / 能量」表、降级原因提示），报告头部标注版本与降级标签。验证：typecheck、15 项单测、build；实跑 215s 视频得到 216 个能量窗口与 1 个切点（4.5s 完成），因未安装 rapidocr 落 `ocr_dep_missing` 且报告为 `L0+L1 / partial`；在屏蔽 python3 的 PATH 下实跑 `runLocalFeatures` 返回 `features: null` + `python_not_found`，L0 报告仍完整。备注：真实情绪曲线与 OCR 精度未验证；场景阈值 0.35 对长镜头实拍偏低，后续可按账号类型校准。
- **P3-03**（已完成）L0 解析管线与版本化报告：`analysis/pipeline.ts` 串起「抽音频 → ASR（带时间戳）→ 轻量模型功能分段（Hook / 痛点 / 论证 / 演示 / 反转 / CTA）→ 深度模型技巧解读与改编建议」，提示词明确「只依据给定材料、不得编造数字、不确定点写进 risks」；模型输出经 `analysis/normalize.ts` 归一（丢弃坏条目、时间码夹到片长、字段类型兜底），结果写入新表 `analysis_report`（`item_id + version` 唯一，保留转写 / 分段 / 报告三段 JSON）与 `analysis_run`（来源、状态、耗时、错误）。队列 `analysis/queue.ts`：ASR 串行（互斥锁），LLM 阶段最多 2 路并发，优先级「爆款自动 > 手动点选」，同一作品排队或运行中不重复入队；爆款缓存与构件完成后自动入队；`analysis.run` 事件（queued / running / progress / success / failed）驱动前端刷新。API：`POST /api/items/:id/analyze`（202）、`GET /api/items/:id/reports`（版本列表 + 最新报告）、`GET /api/reports/:id`、`GET /api/analysis/runs`、`GET /api/items/:id`。前端新增拆解报告页 `/analysis/:itemId`（结论、结构分段时间轴与表格、钩子 / 反转 / CTA、可复用套路、改编建议、待复核风险提示、转写原文、原始物料、版本切换、分析记录），作品库行内新增「分析 / 看报告」。验证：typecheck、15 项单测、build；用本地 mock LLM + mock 云 ASR 实跑得到 v1 报告（5 段分段 + 完整解读），再次分析生成 v2，排队中重复触发返回 `already_queued`，关闭全部 ASR 通道后失败并落 `asr_failed: ...` 错误、状态置 failed，llm_usage 按 light / deep 各记 2 次，无令牌访问报告接口 401。备注：真实模型的分段质量与长视频 token 成本未验证；L1 本地特征与 L2/L3 画面结论尚未接入。
- **P3-02**（已完成）ASR 通道链与音频抽取：`extractAudio` 用 ffmpeg 抽 16k 单声道 wav 落 artifacts；`transcribe()` 按 whisper.cpp（配置二进制 + ggml 模型，解析 `-oj` 的 offsets）→ Python（`scripts/asr_whisper.py`，faster-whisper 优先、mlx-whisper 次之，缺依赖以退出码 2 跳过）→ 云 ASR（OpenAI 兼容 `/audio/transcriptions`，`verbose_json` 分段，缺分段时退化为整段文本）依次尝试，失败自动降级并记日志；`GET/PUT /api/asr/config`（Key 掩码）与三通道可用性状态；设置页新增「语音识别」页签。验证：typecheck、build；实跑抽音频（6.9MB wav），Python 通道因缺依赖被跳过，自动降级到本地 mock 云端并解析出带时间戳的分段。备注：whisper.cpp 二进制与模型未实装（需用户自行放置并配置路径）；云 ASR 真实厂商返回格式未验证。
- **P3-01**（已完成）LLM 配置与 OpenAI 兼容客户端：接口配置存 `config/llm.json`（0600），前端只拿到 Key 掩码；`PUT /api/llm/endpoints`（新增/编辑，留空 Key 表示不改）、`DELETE /api/llm/endpoints/:id`（同时清空引用它的角色）、`PUT /api/llm/roles`（轻量结构化 / 深度分析 / 默认兜底，解析顺序「角色指定 > 默认兜底」）、`POST /api/llm/endpoints/:id/test` 自检、`GET /api/llm/usage` 按角色汇总；客户端 `chat()` 走 `/chat/completions`（180s 超时、不发 `response_format`，改为提示词要求 JSON + `extractJson` 容忍代码块），每次调用写入新表 `llm_usage`（角色 / 接口 / 模型 / token / 作品）。设置页「模型配置」落地：接口表（自检 / 编辑 / 删除）、添加对话框、用途路由下拉、用量表。验证：typecheck、build；用本地 mock OpenAI 服务实跑 `chat` → 解析出 JSON、`testEndpoint` 通过；接口冒烟（新增 → 角色绑定 → 用量汇总 → 删除后角色自动置空）。备注：真实厂商的流式 / 限流 / 错误码未验证。
- **P2-03**（已完成）参考素材构件：视频下载完成后自动用 ffmpeg 抽首帧封面（`cover.jpg`）与前 10 秒片段（`first10s.mp4`，854 宽重编码），落 `artifacts/<平台>/<作品ID>/` 并登记到新表 `artifact`（item_id + kind 唯一）；`probeDuration` 解析时长供后续分析使用；`GET /api/items/:id/artifacts` 与 `GET /api/media/artifact?itemId=&kind=&token=`（路径校验限定在 artifacts 目录内）；作品库行内新增「播放 / 封面 / 前10秒」链接；素材提取失败只发 `media.run` 的 `artifacts_failed` 事件，不影响缓存状态。顺带把宿主机绝对路径 `mediaPath` 从 `/api/items` 响应里移除（仅服务端使用）。验证：typecheck、11 项单测、build；实跑得到封面 160KB、片段 853KB、时长 215.53s，封面即视频首帧；三个接口分别返回 200 `image/jpeg` / 200 `video/mp4` / 404（未知 kind）。备注：前 10 秒为重编码（crf 28），不是无损截取。
- **P2-02**（已完成）媒体缓存：爆款自动入队下载（串行），也可在作品库手动下载；下载前用专用 Chrome 重新打开详情页取当前可播放地址（签名地址会过期，不入库），带 Referer 直取 mp4，300MB 上限与最小体积校验，写临时文件后原子改名；`cache_state` 走 none → downloading → cached / failed / evicted；配额（默认 20GB，setting 可改）超出按文件 mtime 最近最少使用淘汰并把作品置为 evicted；一键清空删除全部文件并回置状态；`GET /api/media/file?itemId=&token=` 仅按库内 `media_path` 取文件并校验路径在缓存目录内。API：`GET /api/media/cache`、`PUT /api/media/quota`、`POST /api/media/cache/clear`、`POST /api/items/:id/download`；作品库新增「媒体缓存」卡片（占用/配额进度、配额修改、一键清空二次确认）与行内下载/播放；`media.run` 事件驱动前端刷新。验证：typecheck、build；实跑匿名下载成功（21.8MB，ffmpeg 探测为 3:35 / 720p HEVC + AAC）；清空 → 重新下载 → 文件接口 200 `video/mp4`、无令牌 401；把配额临时调到 1MB 触发淘汰 1 条并置 evicted。备注：未验证登录态下的最高清晰度选择（当前取页面播放器实际地址）。
- **P2-01**（已完成）账号基线与爆款识别：每轮采集成功后重算基线——近 20 条非置顶作品的点赞中位数（`baseline_likes`）与 7 日发布数（`posts_per_week`）；相对热度 = 最新点赞 / 基线；发布 ≤72h 且相对热度 ≥3× 标记 `lifecycle = breakout`，其余回落 `normal`；`GET /api/items` 支持 `lifecycle` 过滤并返回 `baselineLikes` / `relativeHeat`；作品库页新增「全部作品 / 爆款作品」标签与相对热度列。纯函数（中位数、爆款判定）有 4 项单测。验证：typecheck、11 项单测通过；用合成样本实跑（赞 90/100/110/120/170/400）得基线 115、7 日发布 1 条、仅 400 那条判为爆款，随后清理样本。备注：样本为合成数据，真实账号的基线分布待实测校准（是否需要对数中位数、是否剔除商单）。
- **P1-05**（已完成）作品查询与作品库页面：`GET /api/items`（按账号过滤、分页、按发布时间倒序，附带最新一条指标快照与采样时间）；共享类型 `ContentItem`；前端「视频拆解 · 作品库」页（账号筛选、作品链接、发布时间、赞/评/藏/转、指标采样时间、分析状态与缓存状态标签，缺失指标显示「—」）。验证：typecheck、build、`/api/items` 返回最新快照（连续两条快照取较新一条）、`accountId` 过滤生效、`/analysis` 路由 200。备注：分析状态与缓存状态当前恒为初始值，待 P2/P3 写入。
- **P1-04**（已完成）采集执行器与采集记录：串行队列（单账号串行、请求间 2.5–6s 随机抖动）、`CollectRun` 全生命周期（queued → running → success/failed/blocked）、`collect.run` 事件驱动前端缓存失效；每轮先查 CDP Cookie 判定登录态，缺失即失败并推宿主机引导；主页卡片入库 + 指标快照（card），新作品再取详情页精确指标（detail，单轮上限 5 条）；风控/验证码立即标记 blocked、暂停队列 15 分钟并推引导；`feedError` / `loginRequired` 记为失败而非「零作品」；原始快照按日期落盘并记入 `raw_path`。API：`POST /api/accounts/:id/collect`、`POST /api/collect/due`（按每账号每日频率上限筛选）、`GET /api/runs`、`GET /api/collect/queue`；抓取管理页新增「立即采集」「采集全部启用账号」与采集队列/记录表。验证：typecheck、build；实跑添加账号 → 入队 → 记录落库 `failed: 抖音登录态缺失`（匿名环境预期），队列状态归零。备注：登录态下的成功路径、风控退避与定时触发仍未实跑。
- **P1-03**（已完成）抖音页面解析与采集适配器：解析工具（`parseCount` 万/亿/千分位、缺失返回 null；`parsePublishTime` 相对/昨天/前天/绝对日期含时钟；卡片文本的时间与计数 token 提取，7 项单测）；原始快照落盘 `raw/<日期>/<kind>-<stamp>.json`；账号主页卡片提取（`user-post-list` 作用域、置顶识别）与视频详情提取（标题、作者、发布时间、赞/评/藏/转、封面、可播放地址）。页面内脚本一律以字符串传入 `page.evaluate`——tsx/esbuild 的 `keepNames` 会往序列化函数里注入页面上下文不存在的 `__name` 辅助函数。验证：匿名实跑详情页拿到标题「比亚迪仰望U8挑战湖南成活坡…」、作者「澳雷极光品牌越野车灯」、发布时间 2024-03-06 18:56、赞 162 / 评 31 / 藏 11 / 转 38、封面与 mp4 地址；账号主页未登录时作品列表返回「服务异常」，适配器以 `feedError` / `loginRequired` 与「真实零作品」区分。备注：登录态下的卡片结构仍未用真实账号验证。
- **P1-02**（已完成）专用 Chrome 与登录态：按平台定位 Chrome/Edge，以独立 profile + CDP 9333 启动或复用实例（puppeteer-core，不下载 Chromium）；`/api/chrome/status`（可带 `probe=1` 体检：读 CDP Cookie 判断 sessionid/sid_tt + 登录面板检测）、`/api/chrome/open-login`（宿主机置前窗口 + `host.guidance` 事件）；风控判定只认可见验证码容器、明确文案与 verify/captcha URL。验证：本机启动专用 Chrome 成功，匿名访问抖音首页返回 `loggedIn=false, blocked=false`；修复了两处误判（页面常驻的 `nocaptcha` 隐藏 iframe、泛化的「验证码」文案）。备注：登录态采集路径未用真实账号验证；单 CDP 端口同时只支持一个站点 profile（巨量算数待后续）。
- **P1-01**（已完成）数据层与账号库：`node:sqlite`（WAL）+ 幂等 schema（account / collect_run / content_item / item_metrics_snapshot / setting）；仓储层含账号 CRUD、采集记录、作品 upsert 与指标快照；抖音链接解析（主页 URL、分享口令、短链重定向）；账号 API 与账号库 UI（桌面表格 / 手机卡片、添加对话框、启停与移除）。验证：typecheck、build、带口令的链接创建成功、无法识别的输入返回 400、列表与删除正常。
- **P0-04**（已完成）双平台启动与环境探测：`scripts/setup.mjs`（安装依赖 → 补装 ffmpeg-static 二进制 → 构建前端）+ `start.bat`（Windows）/ `start.command`（macOS）双击入口；环境探测模块按平台枚举 Chrome/Edge、ffmpeg（ffmpeg-static 优先，回退系统 ffmpeg）、Python，并通过 `/api/env` 暴露；抓取管理页展示环境健康卡片。验证：typecheck、build、`/api/env` 返回本机 Chrome/ffmpeg/Python 路径，`node scripts/setup.mjs` 幂等通过。备注：Windows 11 实机仍未验证（脚本仅在 macOS 执行过）。
- **P0-03**（已完成）访问令牌与手机配对：访问状态持久化在 `config/access.json`（0600）；`/api/*` 与 `/ws` 强制令牌校验（timing-safe）；局域网开关通过重启监听器切换 127.0.0.1 / 0.0.0.0；一次性配对码（10 分钟 TTL）+ 二维码（`qrcode`）换取令牌；前端 `auth` slice + `TokenGate`（支持 `?token=` 与 `?pair=` 两种进入方式），设置页「访问与配对」可用。验证：无令牌 401、错误令牌 401、正确令牌 200；配对码交换成功且二次交换 403；开启局域网后 `http://192.168.31.31:4780` 可访问，二维码接口返回 data URL。备注：iOS Safari / Android Chrome 真机未验证；Windows 11 防火墙放行未验证。
- **P0-02**（已完成）响应式 App Shell 与实时通道：桌面左导航（220px / 可折叠 56px）+ 内容区、手机底部标签导航与连接状态条；`connection` slice 记录连接状态、事件时间、「数据截至」与宿主机引导状态；服务端 `/ws` 事件总线（hello / status 心跳 / 采集与分析事件）驱动 RTK Query 缓存失效；SPA 路由回退。验证：typecheck、build、`/analysis` 路由回退 200、WebSocket 握手收到 hello。
- **P0-01**（已完成）monorepo 骨架：`server`（Fastify + ws + 静态托管）、`web`（Vite + React 19 + MUI + RTK）、`shared`（前后端共享类型）；统一 `paths`/`config`/JSON 行日志；`/api/health` 与 SPA 同源托管。验证：macOS 上 `npm install && npm run typecheck && npm run build && npm start` 通过，`/api/health` 与 `/` 均返回正常。备注：npm 12 默认拦截依赖安装脚本，`ffmpeg-static` 需执行 `npm install-scripts approve ffmpeg-static && npm rebuild ffmpeg-static` 后才有二进制（启动脚本会覆盖）；Windows 11 待实机验证。
