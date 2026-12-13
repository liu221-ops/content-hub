// 从方法库展开脚本：内容设定 → 匹配 2–3 张方法卡 → 逐项约束写作 → 独立核查
//
// 全部真实模型调用，每一步的产物都保留下来，便于判断哪一步出的问题。
//
// 与讨论稿第二块的对应关系：
//   第一步 内容设定   → buildSetting()
//   第二步 匹配方法卡 → matchCards()
//   第三步 逐项约束   → writeScript()  （框架→顺序、篇幅→字数预算、写法→逐段口播）
//   第四步 独立核查   → reviewScript()  （结构任务/前后对应/篇幅衔接/事实画面）

import fs from 'node:fs';
import { llmPath } from './datadir.mjs';
import { readMethodCards } from './method-cards.mjs';
import { constraintsForCard } from './feedback.mjs';

export function loadLlm() {
  try {
    const j = JSON.parse(fs.readFileSync(llmPath(), 'utf8').replace(/^\uFEFF/, ''));
    const eps = Array.isArray(j.endpoints) ? j.endpoints : [];
    if (!eps.length) return null;
    const roles = j.roles || {};
    const pick = (id) => (id ? eps.find((e) => e.id === id) : null);
    const ep = pick(roles.deep) || pick(roles.light) || pick(roles.fallback) || eps[0];
    if (!ep?.baseUrl || !ep?.model) return null;
    return { baseUrl: ep.baseUrl, apiKey: ep.apiKey, model: ep.model, name: ep.name };
  } catch { return null; }
}

/** 健壮的 JSON 抽取：先整段直解，再带字符串状态扫描 */
export function extractJson(text) {
  if (!text) return null;
  const raw = String(text).trim().replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
  const tryParse = (s) => {
    try { return JSON.parse(s); } catch { /* next */ }
    try { return JSON.parse(s.replace(/,\s*([}\]])/g, '$1')); } catch { /* next */ }
    return null;
  };
  const direct = tryParse(raw);
  if (direct) return direct;
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] !== '{') continue;
    let d = 0, inStr = false, esc = false;
    for (let k = i; k < raw.length; k++) {
      const c = raw[k];
      if (esc) { esc = false; continue; }
      if (c === '\\') { esc = true; continue; }
      if (c === '"') { inStr = !inStr; continue; }
      if (inStr) continue;
      if (c === '{') d++;
      else if (c === '}') { d--; if (d === 0) { const p = tryParse(raw.slice(i, k + 1)); if (p) return p; break; } }
    }
  }
  return null;
}

export async function chat(cfg, system, user, timeoutMs = 180000, opts = {}) {
  const r = await fetch(`${cfg.baseUrl.replace(/\/+$/, '')}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.apiKey}` },
    body: JSON.stringify({
      model: cfg.model,
      temperature: opts.temperature ?? 0.3,
      ...(opts.maxTokens ? { max_tokens: opts.maxTokens } : {}),
      messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await r.text();
  if (!r.ok) throw new Error(`HTTP ${r.status} ${text.slice(0, 120)}`);
  const j = JSON.parse(text);
  if (j.error) throw new Error(JSON.stringify(j.error).slice(0, 120));
  return j.choices?.[0]?.message?.content ?? '';
}

/* ---------- 账号定位 ---------- */
// 设置页的账号定位直接进提示词：语气、禁忌词、时长、平台这些不写进去就只是摆设。
function profileLines(profile) {
  if (!profile) return [];
  const lines = [];
  if (profile.domain) lines.push(`账号领域：${profile.domain}`);
  if (profile.audience) lines.push(`目标受众：${profile.audience}`);
  if (profile.tone) lines.push(`语气风格：${profile.tone}`);
  if (profile.platforms?.length) lines.push(`发布平台：${profile.platforms.join('、')}`);
  if (profile.defaultDuration) lines.push(`单条时长偏好：${profile.defaultDuration}`);
  if (profile.speakingRate) lines.push(`口播语速：${profile.speakingRate}`);
  if (profile.cadence) lines.push(`更新节奏：${profile.cadence}`);
  if (profile.cta) lines.push(`常用结尾动作/口头禅：${profile.cta}`);
  if (profile.banned?.length) lines.push(`禁忌词（正文、字幕、标题一律不得出现）：${profile.banned.join('、')}`);
  return lines;
}

function bannedHits(text, banned) {
  if (!text || !Array.isArray(banned) || !banned.length) return [];
  return banned.filter((word) => word && text.includes(word));
}

/* ---------- 参考素材 ---------- */
// 话题下勾选的素材是用户真实掌握的内容。模型只能引用这些，缺什么写进 missingMaterial，
// 避免「话题名一给就凭空编三条案例」。
const MAX_MATERIALS = 8;

function materialLines(input) {
  const list = Array.isArray(input.materials) ? input.materials : [];
  return list
    .map((item) => {
      const title = String(item?.title ?? '').trim();
      if (!title) return '';
      const platform = String(item?.platform ?? '').trim();
      const note = String(item?.note ?? '').trim();
      const head = `${platform ? `[${platform}] ` : ''}${title.slice(0, 70)}`;
      return `- ${head}${note ? `（${note.slice(0, 60)}）` : ''}`;
    })
    .filter(Boolean)
    .slice(0, MAX_MATERIALS);
}

/* ---------- 第一步：内容设定 ---------- */
async function buildSetting(cfg, input) {
  const system = `你是短视频策划。根据用户给的话题、账号定位与参考素材，写出一份"内容设定"，后续所有候选方案共用它。
只依据用户提供的话题、账号定位与参考素材，不要编造事实、数据、案例；素材里没有的内容写进 neededMaterial。
内容设定必须贴合账号定位（领域、受众、语气、平台、时长）。
只输出 JSON：
{"topicType":"话题类型，如 AI 使用场景/工具测评/行业解读","audience":"写给谁看",
 "coreProblem":"这条视频要讲清的核心问题","deliverable":"观众看完能得到什么",
 "neededMaterial":["需要准备的素材，没有就留空数组"]}`;

  const user = [
    `话题：${input.topic}`,
    profileLines(input.profile).length ? `账号定位：\n${profileLines(input.profile).join('\n')}` : '',
    materialLines(input).length ? `可引用素材（只能用这些，不得编造）：\n${materialLines(input).join('\n')}` : '',
    input.audience ? `本次目标受众（覆盖账号定位里的受众）：${input.audience}` : '',
    input.style ? `本次账号风格（覆盖账号定位里的语气）：${input.style}` : '',
    `目标长度：约 ${input.lengthWords} 字口播`,
  ].filter(Boolean).join('\n');

  const parsed = extractJson(await chat(cfg, system, user));
  if (!parsed) throw new Error('内容设定解析失败');
  return {
    topicType: String(parsed.topicType ?? '').trim(),
    audience: String(parsed.audience ?? '').trim(),
    coreProblem: String(parsed.coreProblem ?? '').trim(),
    deliverable: String(parsed.deliverable ?? '').trim(),
    neededMaterial: Array.isArray(parsed.neededMaterial) ? parsed.neededMaterial.map(String) : [],
  };
}

/* ---------- 第二步：匹配方法卡 ---------- */
async function matchCards(cfg, setting, cards, want = 3) {
  const brief = cards.map((c, i) => ({
    index: i,
    title: c.title,
    framework: c.framework.join('→'),
    ratios: c.blockWritings.map((b) => `${b.label}${Math.round(b.medianRatio * 100)}%`).join(' '),
    samples: c.sampleCount,
    status: c.checkStatus,
    // 适用标签与条件：讨论稿要求先按话题标签检索，再判表达任务与素材条件
    tags: Array.isArray(c.topicTags) ? c.topicTags : [],
    task: c.expressionTask ?? null,
    conditions: Array.isArray(c.conditions) ? c.conditions : [],
  }));

  const system = `你是短视频策划。给定内容设定与一批方法卡，挑出最适合的 ${want} 张。
判断顺序：
1. 先看适用标签（tags）与本次话题类型是否接近；
2. 再看表达任务（task）是否一致：教会做法 / 展示经历 / 解释原理；
3. 再看使用条件（conditions）与本次素材是否满足；
4. 最后看样本数与检验等级。
不要只看分数。只输出 JSON：
{"picks":[{"index":0,"reason":"为什么适合这个设定（要提到标签或条件）"}]}`;

  const user = [
    `内容设定：类型=${setting.topicType}，受众=${setting.audience}，核心问题=${setting.coreProblem}，交付=${setting.deliverable}`,
    `候选方法卡：\n${JSON.stringify(brief, null, 1)}`,
  ].join('\n\n');

  const parsed = extractJson(await chat(cfg, system, user));
  const picks = Array.isArray(parsed?.picks) ? parsed.picks : [];
  const safe = picks
    .map((p) => ({ card: cards[Number(p.index)], reason: String(p.reason ?? '').trim() }))
    .filter((p) => p.card)
    .slice(0, want);

  // 模型没给出合法结果时，退化为按样本数排序取前 want 张（并标注这是兜底）
  if (!safe.length) {
    return {
      fallback: true,
      picks: cards.slice(0, want).map((c) => ({ card: c, reason: '模型未给出匹配理由，按样本数兜底' })),
    };
  }
  return { fallback: false, picks: safe };
}

/* ---------- 第三步：逐项约束写作 ---------- */
async function writeScript(cfg, setting, card, input) {
  const budget = card.blockWritings
    .map((b) => `- ${b.label}：约 ${Math.round(b.medianRatio * input.lengthWords)} 字（参考占比 ${Math.round(b.medianRatio * 100)}%）`)
    .join('\n');
  const writings = card.blockWritings
    .filter((b) => b.representative.length)
    .map((b) => `- ${b.label}：${b.representative.join('；')}`)
    .join('\n');

  const system = `你是短视频编剧。严格按给定方法卡与账号定位写作，遵守：
1. 必须按方法卡的板块顺序与字数额度分配；某块没有对应内容就少写，不要硬凑；
2. 每块都要完成它在这套结构里的任务；
3. 只写口播正文，不写画面描述（画面另字段）；
4. 不得编造事实、数据、案例；需要但材料没有的，写进 missingMaterial；
5. 段落之间要有衔接，不要写成要点罗列；
6. 必须符合账号定位：语气照定位来写，禁忌词一个都不许出现（口播和画面字段都不行），
   单条时长与口播语速要和定位匹配，结尾尽量沿用定位里的常用结尾动作。
只输出 JSON：
{"blocks":[{"label":"Hook","targetChars":120,"text":"口播正文","shot":"这一段配什么画面"}],
 "missingMaterial":["还缺什么素材"]}`;

  const user = [
    `内容设定：类型=${setting.topicType}，受众=${setting.audience}，核心问题=${setting.coreProblem}，交付=${setting.deliverable}`,
    profileLines(input.profile).length ? `账号定位（必须遵守）：\n${profileLines(input.profile).join('\n')}` : '',
    setting.neededMaterial.length ? `需要准备的素材：${setting.neededMaterial.join('；')}` : '',
    `话题：${input.topic}`,
    materialLines(input).length ? `可引用素材（只能用这些，不得编造）：\n${materialLines(input).join('\n')}` : '',
    `方法卡：${card.title}`,
    `整篇框架：${card.framework.join(' → ')}`,
    `各块字数额度：\n${budget}`,
    writings ? `各块写法要求：\n${writings}` : '',
    card.reusablePatterns.length ? `可套用的手法：\n${card.reusablePatterns.map((p) => '- ' + p).join('\n')}` : '',
    // 反哺：这个方法卡之前收到的负反馈，这次必须避开
    (() => {
      const c = constraintsForCard(card.id);
      return c ? `历史反馈（上一次这样写被指出过问题，这次不要重复）：\n${c}` : '';
    })(),
    `目标总字数：约 ${input.lengthWords} 字`,
  ].filter(Boolean).join('\n\n');

  const parsed = extractJson(await chat(cfg, system, user));
  if (!parsed) throw new Error('脚本解析失败');

  const blocks = (Array.isArray(parsed.blocks) ? parsed.blocks : []).map((b) => ({
    label: String(b.label ?? '').trim(),
    targetChars: Number(b.targetChars) || null,
    text: String(b.text ?? '').trim(),
    shot: String(b.shot ?? '').trim(),
    chars: String(b.text ?? '').replace(/\s/g, '').length,
  }));
  const totalChars = blocks.reduce((a, b) => a + b.chars, 0);

  return {
    blocks: blocks.map((b) => ({ ...b, ratio: totalChars ? Math.round((b.chars / totalChars) * 1000) / 1000 : 0 })),
    totalChars,
    missingMaterial: Array.isArray(parsed.missingMaterial) ? parsed.missingMaterial.map(String) : [],
  };
}

/* ---------- 第四步：独立核查 ---------- */
async function reviewScript(cfg, setting, card, script) {
  const system = `你是短视频审稿人。对给定脚本做独立核查，不要重写，只指出问题。
四个维度都要看：
1. 结构与任务：每块是否完成它在框架里的任务，是否跑题；
2. 前后对应：问题与回答、困难与方法、承诺与结果是否对上；
3. 篇幅与衔接：重点是否展开够、是否重复、段落能否接上；
4. 事实与画面：有没有编造的内容，口播与拟用画面是否一致。
只输出 JSON：
{"verdict":"可用|需修改","issues":[{"dimension":"结构与任务","problem":"具体问题","fix":"怎么改"}]}`;

  const scriptText = script.blocks
    .map((b) => `【${b.label}】(${b.chars}字)\n${b.text}\n画面：${b.shot}`)
    .join('\n\n');

  const user = [
    `内容设定：类型=${setting.topicType}，受众=${setting.audience}，核心问题=${setting.coreProblem}，交付=${setting.deliverable}`,
    `采用的框架：${card.framework.join(' → ')}`,
    `脚本：\n${scriptText}`,
  ].join('\n\n');

  const parsed = extractJson(await chat(cfg, system, user));
  if (!parsed) return { verdict: '需修改', issues: [], error: '核查解析失败' };

  const issues = (Array.isArray(parsed.issues) ? parsed.issues : []).map((x) => ({
    dimension: String(x.dimension ?? '').trim(),
    problem: String(x.problem ?? '').trim(),
    fix: String(x.fix ?? '').trim(),
  })).filter((x) => x.problem);

  return {
    verdict: parsed.verdict === '可用' ? '可用' : '需修改',
    issues,
  };
}

/* ---------- 第五步：分镜拍摄稿 ---------- */
// 口播脚本只有段落和一句"画面"，真正开拍要的是带时间码的分镜表：
// 每一镜多长、景别、画面怎么拍、对应哪句口播、屏幕字幕写什么。
async function buildShots(cfg, setting, card, script, input) {
  const scriptText = script.blocks
    .map((b, i) => `【${i + 1}. ${b.label}】（${b.chars}字）\n${b.text}`)
    .join('\n\n');

  const system = `你是短视频分镜师。把口播脚本拆成可以直接开拍的分镜表。
规则：
1. 必须覆盖全部口播，顺序不变，不得新增事实、数据、案例；
2. 每个分镜 2–6 秒，口播字数按每秒 4.5–5.5 字估算；
3. 画面必须具体可拍：景别（特写/近景/中景/全景/空镜）、机位、动作、屏幕字、道具；
   禁止写"相关素材""示意画面""配图"这类空话；
4. 字幕只写观众要看到的关键词，不要整句重复口播；
5. 所有分镜时长加起来要和口播总字数匹配（误差 ±10%）；
6. vo 直接引用或缩写对应口播原文，不要改观点；
7. 需要提前准备的物料放 props。
只输出 JSON：
{"totalDurationSec":75,
 "shots":[{"startSec":0,"endSec":4,"shotType":"特写","picture":"画面怎么拍","subtitle":"屏幕字幕","vo":"对应口播","transition":"切"}],
 "props":["拍摄要准备的物料"]}`;

  const user = [
    `话题：${input.topic}`,
    profileLines(input.profile).length ? `账号定位（时长/语速按它来）：\n${profileLines(input.profile).join('\n')}` : '',
    materialLines(input).length ? `参考素材：\n${materialLines(input).join('\n')}` : '',
    `内容设定：受众=${setting.audience}，核心问题=${setting.coreProblem}，交付=${setting.deliverable}`,
    `方法卡：${card.title}（${card.framework.join(' → ')}）`,
    `口播脚本（共 ${script.totalChars} 字，按约 5 字/秒估算时长）：\n${scriptText}`,
  ].join('\n\n');

  const parsed = extractJson(await chat(cfg, system, user));
  if (!parsed || !Array.isArray(parsed.shots) || !parsed.shots.length) return null;

  let cursor = 0;
  const shots = parsed.shots.map((s, i) => {
    const vo = String(s.vo ?? '').trim();
    const chars = vo.replace(/\s/g, '').length || 12;
    const estimate = Math.max(2, Math.min(8, Math.round((chars / 5) * 10) / 10));
    const rawStart = Number(s.startSec);
    const rawEnd = Number(s.endSec);
    const start = Number.isFinite(rawStart) && rawStart >= 0 ? rawStart : cursor;
    const end = Number.isFinite(rawEnd) && rawEnd > start ? rawEnd : Math.round((start + estimate) * 10) / 10;
    cursor = Math.max(cursor, end);
    return {
      no: i + 1,
      startSec: Math.round(start * 10) / 10,
      endSec: Math.round(end * 10) / 10,
      shotType: String(s.shotType ?? '').trim() || '中景',
      picture: String(s.picture ?? '').trim(),
      subtitle: String(s.subtitle ?? '').trim(),
      vo,
      transition: String(s.transition ?? '').trim(),
    };
  }).filter((s) => s.picture || s.vo);

  if (!shots.length) return null;
  const declared = Number(parsed.totalDurationSec);
  return {
    totalDurationSec: Math.round((declared > 0 ? declared : cursor) * 10) / 10,
    shots,
    props: Array.isArray(parsed.props) ? parsed.props.map(String).filter(Boolean) : [],
  };
}

/* ---------- 同条件重复生成对比 ---------- */
// 讨论稿的「持续校准」：固定同一份内容设定、结构、篇幅要求和板块写法，重复生成，
// 用相同标准检查。措辞变化而任务完成的可以保留；反复出现的问题才值得改方法卡。
async function clusterIssues(cfg, issues, maxRun) {
  if (!issues.length) return [];
  const lines = issues.map((x, i) => `${i + 1}. [第${x.run}轮][${x.dimension}] ${x.problem}`).join('\n');
  const system = `下面是把同一份脚本要求重复生成几次后，审稿每轮给出的问题清单。
请挑出「反复出现」的问题：不同轮次里说的是同一件事（即使措辞不同）算一个。
只列出现在 2 个及以上轮次的；只出现在一轮里的不算反复。

注意区分两件事：
  count = 出现在几个不同轮次（不是问题条数）
  runs  = 具体是哪几轮，用给出的「第N轮」里的 N
轮次范围是 0 到 ${maxRun}，不要编造不存在的轮次编号。

只输出 JSON：
{"groups":[{"dimension":"结构/篇幅等","problem":"归并后的一句话","count":2,"runs":[0,2]}]}`;
  const user = `问题清单：\n${lines}`;
  const parsed = extractJson(await chat(cfg, system, user));
  const groups = Array.isArray(parsed?.groups) ? parsed.groups : [];
  return groups
    .map((g) => {
      const runs = Array.isArray(g.runs)
        ? [...new Set(g.runs.map(Number).filter((n) => Number.isFinite(n) && n >= 0 && n <= maxRun))].sort((a, b) => a - b)
        : [];
      return {
        dimension: String(g.dimension ?? '').trim(),
        problem: String(g.problem ?? '').trim(),
        // 轮次数以真实出现的轮次为准，模型给的 count 只作参考
        count: runs.length || Number(g.count) || 0,
        runs,
      };
    })
    .filter((g) => g.problem && g.count >= 2)
    .sort((a, b) => b.count - a.count);
}

export async function repeatGeneration(gen, times = 2) {
  const cfg = loadLlm();
  if (!cfg) throw new Error('no_llm_config');

  const stored = readMethodCards();
  if (!stored?.cards?.length) throw new Error('method_library_empty');

  const target = (gen.candidates ?? []).find((c) => c.cardId && c.script);
  if (!target) throw new Error('no_candidate_to_repeat');
  const card = stored.cards.find((c) => c.id === target.cardId);
  if (!card) throw new Error('card_not_found');

  const setting = gen.setting ?? {};
  const input = {
    topic: gen.input?.topic ?? '',
    lengthWords: gen.input?.lengthWords ?? 600,
  };

  const runs = [];
  const allIssues = [];

  // 第 0 轮：原稿已有的核查结论，作为基线
  for (const issue of target.review?.issues ?? []) {
    allIssues.push({ ...issue, run: 0 });
  }
  runs.push({
    run: 0,
    totalChars: target.script.totalChars,
    blocks: target.script.blocks.length,
    verdict: target.review?.verdict ?? null,
    issueCount: target.review?.issues?.length ?? 0,
  });

  for (let i = 1; i <= times; i++) {
    const script = await writeScript(cfg, setting, card, input);
    const review = await reviewScript(cfg, setting, card, script);
    runs.push({
      run: i,
      totalChars: script.totalChars,
      blocks: script.blocks.length,
      verdict: review.verdict,
      issueCount: review.issues.length,
    });
    for (const issue of review.issues) allIssues.push({ ...issue, run: i });
  }

  const recurring = await clusterIssues(cfg, allIssues, times);

  return {
    cardId: card.id,
    cardTitle: card.title,
    times: times + 0,
    runs,
    totalIssues: allIssues.length,
    recurring,
    issues: allIssues,
    generatedAt: new Date().toISOString(),
  };
}

/* ---------- 主流程 ---------- */
export async function generateFromMethods(input) {
  const cfg = loadLlm();
  if (!cfg) throw new Error('no_llm_config');

  const stored = readMethodCards();
  if (!stored?.cards?.length) throw new Error('method_library_empty');

  const topic = String(input.topic || '').trim();
  if (!topic) throw new Error('topic_required');

  // 话题下勾选的素材：标题 + 来源平台 + 说明，作为唯一可引用的事实来源
  const materials = (Array.isArray(input.materials) ? input.materials : [])
    .map((item) => ({
      title: String(item?.title ?? '').trim(),
      platform: String(item?.platform ?? '').trim(),
      note: String(item?.note ?? '').trim(),
    }))
    .filter((item) => item.title)
    .slice(0, MAX_MATERIALS);

  // 账号定位：领域/受众/语气/禁忌词/时长/平台等，直接作为写作约束
  const rawProfile = input.profile && typeof input.profile === 'object' ? input.profile : null;
  const profile = rawProfile ? {
    domain: String(rawProfile.domain ?? '').trim().slice(0, 60),
    audience: String(rawProfile.audience ?? '').trim().slice(0, 80),
    tone: String(rawProfile.tone ?? '').trim().slice(0, 80),
    platforms: Array.isArray(rawProfile.platforms) ? rawProfile.platforms.map((p) => String(p).trim()).filter(Boolean).slice(0, 8) : [],
    defaultDuration: String(rawProfile.defaultDuration ?? '').trim().slice(0, 30),
    speakingRate: String(rawProfile.speakingRate ?? '').trim().slice(0, 30),
    cadence: String(rawProfile.cadence ?? '').trim().slice(0, 30),
    cta: String(rawProfile.cta ?? '').trim().slice(0, 80),
    banned: Array.isArray(rawProfile.banned)
      ? [...new Set(rawProfile.banned.map((w) => String(w).trim()).filter(Boolean))].slice(0, 30)
      : [],
  } : null;

  const lengthWords = Math.max(150, Math.min(2000, Number(input.lengthWords) || 600));
  const want = Math.max(2, Math.min(3, Number(input.candidates) || 2));

  // 前端可以指定方法卡（1–3 张）；没指定时才退回自动匹配
  const requested = Array.isArray(input.cardIds)
    ? [...new Set(input.cardIds.map((id) => String(id ?? '')).filter(Boolean))].slice(0, 3)
    : [];

  const setting = await buildSetting(cfg, { topic, materials, profile, audience: input.audience, style: input.style, lengthWords });

  let picks;
  let matchFallback = false;
  if (requested.length) {
    const byId = new Map(stored.cards.map((card) => [card.id, card]));
    picks = requested.map((id) => {
      const card = byId.get(id);
      if (!card) throw new Error('card_not_found');
      return { card, reason: '你选定的方法卡' };
    });
  } else {
    const matched = await matchCards(cfg, setting, stored.cards, want);
    picks = matched.picks;
    matchFallback = Boolean(matched.fallback);
  }

  const candidates = [];
  for (const pick of picks) {
    try {
      const script = await writeScript(cfg, setting, pick.card, { topic, materials, profile, lengthWords });
      const review = await reviewScript(cfg, setting, pick.card, script);
      // 分镜稿失败不影响整版脚本，缺了就标 null，前端会提示补生成
      let shots = null;
      try { shots = await buildShots(cfg, setting, pick.card, script, { topic, materials, profile, lengthWords }); } catch { shots = null; }
      // 生成后按禁忌词自查：命中的词交给前端标出来，方便改
      const scriptText = script.blocks.map((b) => `${b.text} ${b.shot}`).join('\n');
      const hits = bannedHits(scriptText, profile?.banned ?? []);
      candidates.push({
        cardId: pick.card.id,
        cardTitle: pick.card.title,
        framework: pick.card.framework,
        matchReason: pick.reason,
        sampleCount: pick.card.sampleCount,
        checkStatus: pick.card.checkStatus,
        bannedHits: hits,
        script,
        review,
        shots,
      });
    } catch (e) {
      candidates.push({
        cardId: pick.card.id,
        cardTitle: pick.card.title,
        matchReason: pick.reason,
        error: e.message.slice(0, 160),
      });
    }
  }

  return {
    generatedAt: new Date().toISOString(),
    model: cfg.name || cfg.model,
    input: { topic, audience: input.audience ?? null, lengthWords, want: candidates.length || want, materials, profile },
    setting,
    matchFallback,
    candidates,
  };
}

/** 给旧记录补分镜稿：只处理已有脚本、还没有 shots 的版本 */
export async function buildShotsForGeneration(gen) {
  const cfg = loadLlm();
  if (!cfg) throw new Error('no_llm_config');

  const cards = readMethodCards()?.cards ?? [];
  const input = {
    topic: gen.input?.topic ?? '',
    lengthWords: gen.input?.lengthWords ?? 600,
  };
  const setting = gen.setting ?? {};

  const results = [];
  for (let i = 0; i < (gen.candidates ?? []).length; i++) {
    const candidate = gen.candidates[i];
    if (!candidate?.script || candidate.shots) continue;
    const card = cards.find((c) => c.id === candidate.cardId) ?? {
      title: candidate.cardTitle ?? '',
      framework: candidate.framework ?? [],
      blockWritings: [],
      reusablePatterns: [],
    };
    const shots = await buildShots(cfg, setting, card, candidate.script, input);
    if (shots) results.push({ index: i, shots });
  }

  if (!results.length) throw new Error('nothing_to_build');
  return results;
}
