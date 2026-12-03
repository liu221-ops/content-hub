# 内容中台 · 前端原型

> 给 AI / 科技内容创作者做的工作台原型：**输入一句话 → 给你 3 个可做的切口 → 选一个 → 按模板填空 → 出初稿。**
>
> 状态：可点击的原型 + Node 本地服务（链接抓取、状态落盘）。无登录、无真实 AI 调用，生成内容为本地模拟。

---

## 快速开始

```bash
npm install
npm run dev          # → http://localhost:5173
npx tsc --noEmit     # 改完先跑这个，必须 0 错误
```

Node 18+。除 `react` / `react-dom` 外**没有任何运行时依赖**，这是刻意保持的。

---

## 在线 demo

**https://content-hub-liu221.onrender.com/**（前端 + Node 服务同一个 Docker 服务，以 Render 控制台实际地址为准）

- 仓库根目录的 `render.yaml` 是 Render Blueprint，在 Render 新建 Blueprint 并选中本仓库即可部署。
- 免费实例闲置 15 分钟会休眠，首次打开需要等 30–60 秒；抖音抓取依赖镜像内的 Chromium，单次约 10 秒。
- 线上状态写在容器临时磁盘，重新部署会重置；本地开发仍用 `npm run dev`（Vite 5173 + API 8787）。
- GitHub Pages（https://liu221-ops.github.io/content-hub/）仍会部署，但纯静态，不能调用 `/api`，链接抓取请用上面的 Render 地址。

---

## 四个页面

| 侧栏 | 内部 key | 主题 | 干什么 |
| --- | --- | --- | --- |
| ✧ 创作 | `today` | **深色** | 一句话生成 3 个切口 + 下方「今日灵感」列表 |
| ▦ 作品卡 | `works` | 浅色 | 11 条爆款样本的结构拆解，可筛选、可展开 |
| ▤ 我的草稿 | `editor` | 浅色 | 左填空、右预览，导出 Markdown（需先采用一条选题） |
| ⚙ 账号设置 | `settings` | 浅色 | 账号定位 / 模板库 / 打分权重 |

**主题分工是有意的**：只有创作页是深色（沉浸），其余保持浅色（阅读和编辑）。

---

## 主链路

```
一句话输入 → 生成 3 个切口 → 采用 → 选模板 → 编辑器（1.5s 模拟生成）→ 改字 → 导出 Markdown → 复制成功
```

第二条链路：

```
作品卡 → 筛选「零拍摄可复用」→ 点开看结论与对应模板 → 反推当天该写什么
```

---

## 目录

```
src/
├── App.tsx                 # 页面切换 + 全局状态（skipped / intent / profile）
├── types.ts                # ★ 数据契约
├── data/
│   ├── mock.ts             # ★ 5 条演示选题 + 5 个模板 + 2 份预置稿
│   └── works.ts            # ★ 11 条作品卡数据
├── lib/
│   ├── intent.ts           # 一句话 → 3 个切口（规则，不调 AI）
│   ├── generate.ts         # 模板 + 选题 → Draft（按字段填文案）
│   └── export.ts           # Draft → Markdown
├── pages/                  # Today / Works / Editor / Settings
├── components/             # TopicCard / ScoreBar / TemplatePicker
└── index.css               # @layer components：side-nav / btn-* / section-*
```

★ = **公共契约，改之前先看下面「不允许做的事」**。

设计细节（色值表、页面规格、组件归属）见 **`DESIGN.md`**。
让 AI 继续改这个项目，见 **`PROMPT.md`**。

---

## 哪些是真的，哪些是假的

| 内容 | 真假 | 说明 |
| --- | --- | --- |
| 作品卡的 11 条（时长、切镜数、钩子、可迁移度） | **真的观测数据** | 视频抽帧人工判定 + ffmpeg 计算 |
| 选题分数（86/78/73…） | 假 | 手工填的演示值 |
| 「为什么可能爆」那段理由 | 半真 | 句式真实（引用因子和数字），但数字是编的 |
| 一句话生成的 3 个切口 | 假 | 规则拼装，不调任何模型 |
| 初稿正文 | 假 | `generate.ts` 里的 filler 模板 |
| 来源链接 | 假 | `example.com` 占位，不可点 |

**演示时必须说清楚这一点**，否则等于骗人。

---

## 不允许做的事（踩过的坑）

0. **不要加登录 / 权限 / 数据库 / 多租户。** 这是原型，不是系统。
1. **不要装 UI 组件库 / 路由库 / 图表库。** 现在 0 依赖，装了就变成半成品系统。
2. **不要改 `types.ts` 的字段名。** 改一个字段要同步改 `mock.ts`、`works.ts`、`generate.ts`、`export.ts` 四处。
3. **不要往 `tailwind.config.js` 里加你没定义的 token。** 之前有人用了 `bg-card`，config 里没这个颜色，结果 5 个卡片全变透明、和背景糊在一起。新颜色直接写任意值：`bg-[#fafafa]`。
4. **不要给「创作」页加浅色组件**，也不要给其他页加深色组件——主题靠 `App.tsx` 里 `page === 'today'` 判断。
5. **不要接真 API。** 生成一律 `setTimeout 1.5s` + 本地文案。
6. **不要删 `works.ts`。** 原型说服力全靠那 11 条。

---

## 协作方式

```bash
git checkout -b feat/你的功能
# 改代码
npx tsc --noEmit
git add -A && git commit -m "feat(editor): 导出加富文本选项"
git push -u origin feat/你的功能
# 然后开 Pull Request
```

- 分支：`feat/xxx` / `fix/xxx`，**不要直接推 main**
- 提交信息：`feat(scope): ...` / `fix(scope): ...` / `docs: ...`
- 合并前：`npx tsc --noEmit` 0 错误 + 四个页面都能点通

---

## 下一轮可以做的（按优先级）

| # | 事项 | 工作量 |
| --- | --- | --- |
| 1 | 采用后把卡片标成「已采用」，而不是留在列表 | 小 |
| 2 | 作品卡 → 编辑器联动：写稿时能看参考结构 | 中 |
| 3 | 图文 / 视频切换影响模板推荐（现在只影响切口生成） | 小 |
| 4 | 导出加「公众号富文本」选项 | 中 |
| 5 | `works.ts` 换成接口数据（结构已定，直接换数据源） | 中 |
| 6 | 移动端细调（现在 <768px 侧栏变顶部，未细看） | 小 |
