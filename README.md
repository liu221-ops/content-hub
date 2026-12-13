# 内容中台

> 给 AI / 科技内容创作者的工作台：**把别人的视频拆成可复用的方法，再用方法生成自己的脚本。**

现在这条链是通的、跑在真实数据上：

```
抓取账号作品 → 三层拆解 + 逐层校验 → 方法库（23 张卡） → 内容设定 → 匹配 2–3 张卡 → 逐项约束写脚本 → 独立核查
```

---

## 现在能做什么

### 一、采集

抖音账号 → 作品列表 → 详情指标 → 视频下载 → 封面与切片。
当前库里有 3 个账号、67 条作品，65 条已下载。

### 二、拆解（每条视频产出一份拆解单）

| 产物 | 说明 |
|---|---|
| 转写文稿 | 云 ASR，**真实分段时间码**（`timing: exact`），可人工校订 |
| 结构分段 | Hook / 痛点 / 论证 / 演示 / 反转 / CTA，每段带**字数、占比、原话** |
| 时间轴对齐 | 每段的切点数、屏上文字、音频能量，与文稿放在同一时间轴 |
| 段落画面 | 每段写「这段该配什么画面」，依据文稿与画面实测，不凭空编 |
| 画面类型 | 真人出镜 / 录屏界面 / 实拍场景 / 动画特效 / 纯文字图表 |
| 商单判定 | 无 / 疑似 / 待确认，带证据；加了词法规则层压制过度判疑似 |
| 可迁移性 | A/B/C/D 四档相对排序，分数 35–88 |
| **校验记录** | 素材完整性、字数口径、归位、合并、删改、换题、原文对应、改写比较、执行自检 |

### 三、方法库

42 份报告按结构签名归并成 **23 张方法卡**，每张卡带：

```
整篇框架 · 各板块写法 · 篇幅参考 · 适用标签与条件 · 画面配合 · 样本差异 · 来源与检验状态
```

可关键词搜索、按标签筛选。

### 四、生成

```
内容设定 → 匹配 2–3 张卡（按标签 → 表达任务 → 素材条件 → 样本数）
        → 逐项约束写作（框架顺序 + 字数额度 + 各块写法）
        → 独立核查（结构与任务 / 前后对应 / 篇幅与衔接 / 事实与画面）
```

实测约 60 秒出 2 版，各 5 段 400–700 字，核查各出 9 个问题。

**附加能力**：生成结果存档可回看；脚本块与报告分段都能写标注，负向标注会反哺下次生成；
同条件重复生成可对比，找出「反复出现的问题」——那才是该改方法卡的地方。

---

## 快速开始

```bash
cd web
npm install
npm run start:all      # 同时起前端服务(8787)与采集服务(4780)
```

打开 **http://127.0.0.1:8787**。

改完代码：

```bash
npm run build          # 构建前端产物（改前端必须跑，否则页面还是旧的）
npx tsc --noEmit       # 类型检查，必须 0 错误
```

### 数据与配置

默认数据目录 `D:\social-hub-data`（可用环境变量 `SOCIAL_HUB_DATA_DIR` 覆盖）。里面是：

```
data/social-hub.db      采集与拆解数据库
config/llm.json         对话模型（生成、拆解、核查都靠它）
config/asr.json         语音识别（含视觉模型用的 key）
cache/media/            视频缓存
artifacts/              封面、切片、特征
```

模型与语音配置可以在界面的「创作配置」里改，也可以直接改上面两个 json。

**关于自动刷新详情**：采集服务默认**不会**定时抓详情。之前它每 10 分钟拉起一个有头
Chrome 打开抖音，只要服务在跑就不停弹窗。现在需要显式打开：

```powershell
$env:SOCIAL_HUB_AUTO_DETAIL="1"    # Windows PowerShell
```

不设就只在手动点「刷新详情 / 下载」时才动浏览器。

---

## 目录

```
web/
├── server/                 我们自己的本地服务（Node，无框架，端口 8787）
│   ├── index.mjs           路由 + 采集服务代理 + 媒体透传
│   ├── method-cards.mjs    从拆解报告归并方法卡
│   ├── method-card-enrich.mjs  补适用标签、画面配合、样本差异
│   ├── generate.mjs        生成四步链 + 重复生成对比
│   ├── generations.mjs     生成结果存档
│   ├── feedback.mjs        标注与反哺
│   ├── stats.mjs           结构银行、打分
│   ├── profile.mjs         账号画像
│   └── datadir.mjs         数据目录解析
├── src/                    前端（React + Vite + Tailwind）
│   ├── pages/              创作首页 / 内容资产 / 视频拆解 / 方法库 / 按方法生成 / 抓取管理 / 创作配置
│   └── lib/hub.ts          接口封装
├── crawler/                采集与拆解服务（Fastify + node:sqlite，端口 4780）
│   ├── server/src/analysis/  pipeline / validation / timeline / shots / screentypes
│   ├── server/src/asr/       语音识别
│   ├── tools/                数据回填脚本
│   └── docs/                 组内参考文档 00–09
├── tools/                  验收脚本（verify:*）
└── docs/                   要求盘点与实现过程
```

---

## 文档

| 文档 | 讲什么 |
|---|---|
| [web/CAPABILITIES.md](./web/CAPABILITIES.md) | 讨论稿要求 → 实现 → 验证，一张表对完 |
| [web/docs/需求盘点-讨论稿与文档要求.md](./web/docs/需求盘点-讨论稿与文档要求.md) | 要求本身逐条列出，含明确不做的范围 |
| [web/docs/实现过程-拆解与生成.md](./web/docs/实现过程-拆解与生成.md) | 十个阶段的做法规格、关键决策理由、7 条踩坑记录 |
| [web/ARCHITECTURE.md](./web/ARCHITECTURE.md) | 代码结构 |
| [web/DESIGN.md](./web/DESIGN.md) | 色值与页面规格 |
| [web/crawler/docs/](./web/crawler/docs/) | 组内参考文档（采集、拆解方法、产品设计、开发计划） |

---

## 验收脚本

先起服务，再跑：

```bash
cd web
npm run verify:api           # 17 项接口，含 6 条错误路径
npm run verify:generate      # 生成四步链（约 60 秒）
npm run verify:generations   # 存档与标注生命周期（约 80 秒）
npm run verify:repeat        # 同条件重复生成对比（约 90 秒）
npm run verify:pages         # 页面 SSR 冒烟
```

全部打真实接口、调真实模型，不 mock。

---

## 现在的边界（写清楚，不藏）

- **ASR 分段粒度约 20 秒**：模型按块返回，不是逐句，"第 3 秒抛钩子"做不到
- **画面类型只看 3 帧**（20%/50%/80%），长视频内部切换看不全，比例是近似值
- **执行自检只检篇幅最大的一块**，不是每块都检
- **说话人区分**代码支持但默认关闭，且没有"人工指定谁是作者"
- **商单判定依赖词法**：全文没有推广用语的商单会判「无」，需人工复核
- **长视频（>10 分钟）跳过**，标记 `video_too_long`
- **L2 视听语言 / L3 平台适配 / Pro 分层未做**，属下一阶段

---

## 协作

`main` 有分支保护，**不能直接推**（会报 `GH013: Changes must be made through a pull request`）：

```bash
git checkout -b feat/你的功能
git add -A && git commit -m "feat(拆解): 加 xx"
git push origin feat/你的功能        # 或 git push origin main:feat/你的功能
# 打开 GitHub 打印的链接 → Create pull request → Merge
```

提交信息：`feat(scope): ...` / `fix(scope): ...` / `docs: ...`
合并前：`npx tsc --noEmit` 0 错误 + 相关 `verify:*` 通过。

---

## 旧的原型说明

仓库早期是纯前端原型（mock 数据、四个页面、无真实 AI）。
那部分已被现在的实现替换：页面变成七个，生成全部走真实模型，数据落在本地 SQLite。

`render.yaml` 与 `.github/workflows` 里的部署配置是最早的静态/N Render 部署，
现在的应用需要本地服务与数据库，**那两个部署方式不能完整运行**，仅作留存。
