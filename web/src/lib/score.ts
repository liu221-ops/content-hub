// 推荐打分：全部由已入库素材、作品卡和账号设置实时计算，不写死分数。
// 每个因子都能在界面上看到分数和一句依据；缺少数据时显示「待评估」，不编造。
import type { FactorKey, Material, Profile, TopicCluster, WorkCard } from '../data/entities';
import type { Layer, Motif, Source, TemplateId, Topic } from '../types';
import { extractVideoId } from './url';

export type Factor = {
  key: FactorKey;
  label: string;
  /** null = 缺少数据，显示「待评估」 */
  score: number | null;
  weight: number;
  note: string;
};

export type Candidate = {
  /** 话题分组 id；一句话入口用 idea-* */
  clusterId: string;
  title: string;
  /** null = 可用因子不足两条，显示「待评估」 */
  score: number | null;
  reason: string;
  motif: Motif;
  layer: Layer;
  factors: Factor[];
  sources: Source[];
  estMinutes: number;
  suggestedTemplate: TemplateId;
  /** 非空表示被账号策略过滤，需要明确标成「不符合」 */
  blocked: string;
  materialIds: string[];
};

export type ScoreContext = {
  materials: Material[];
  workCards: WorkCard[];
  profile: Profile;
};

export const FACTOR_META: { key: FactorKey; label: string; hint: string }[] = [
  { key: 'heat', label: '热度', hint: '素材播放量与互动率' },
  { key: 'fit', label: '账号适配', hint: '领域 / 受众关键词，禁忌词直接一票否决' },
  { key: 'fresh', label: '时效', hint: '最新一条素材的发布时间' },
  { key: 'evidence', label: '证据', hint: '可回溯的素材与作品卡数量' },
  { key: 'cost', label: '制作成本', hint: '按素材与实拍条数估算的人工分钟' },
];

const STOP = new Set([
  '我们', '你们', '他们', '这个', '那个', '什么', '怎么', '可以', '一个', '的是', '没有',
  '就是', '不是', '还是', '已经', '因为', '所以', '但是', '如果', '以及', '关于', '进行',
  '通过', '用户', '内容', '视频', '一条', '一期',
]);

/** 粗粒度关键词：英文词 + 中文二元组，用于定位匹配和一句话找素材 */
export function keywords(text: string): string[] {
  const latin = text.match(/[a-zA-Z][a-zA-Z0-9.+-]{1,20}/g) ?? [];
  const runs = text.match(/[\u4e00-\u9fa5]{2,}/g) ?? [];
  const grams = new Set<string>();
  for (const word of latin) grams.add(word.toLowerCase());
  for (const run of runs) {
    for (let index = 0; index < run.length - 1; index += 1) grams.add(run.slice(index, index + 2));
  }
  return [...grams].filter((gram) => !STOP.has(gram));
}

function hitsOf(source: string, target: string): string[] {
  const lower = target.toLowerCase();
  return [...new Set(keywords(source))].filter((word) => lower.includes(word));
}

export function formatCount(value: number): string {
  if (value >= 100000000) return `${(value / 100000000).toFixed(1)} 亿`;
  if (value >= 10000) return `${(value / 10000).toFixed(1)} 万`;
  return String(value);
}

function engagement(material: Material): number {
  const { views, likes, comments, shares } = material.metrics;
  if (!views) return 0;
  return (likes + comments * 2 + shares * 3) / views;
}

function linkedCards(materials: Material[], cards: WorkCard[]): WorkCard[] {
  const videoIds = new Set(materials.map((material) => extractVideoId(material.url)).filter(Boolean));
  const materialIds = new Set(materials.map((material) => material.id));
  return cards.filter((card) => {
    if (card.materialId && materialIds.has(card.materialId)) return true;
    const id = extractVideoId(card.url);
    return Boolean(id) && videoIds.has(id);
  });
}

function weightOf(profile: Profile, key: FactorKey): number {
  const value = profile.weights?.[key];
  return Number.isFinite(value) ? Math.max(0, Number(value)) : 0;
}

function heatFactor(materials: Material[], profile: Profile): Factor {
  const base = { key: 'heat' as const, label: '热度', weight: weightOf(profile, 'heat') };
  const measured = materials.filter((material) => material.metrics.views > 0);
  if (!measured.length) {
    return { ...base, score: null, note: '素材还没回填播放量，热度不参与打分' };
  }
  const maxViews = Math.max(...measured.map((material) => material.metrics.views));
  const reach = Math.min(100, Math.round((Math.log10(maxViews + 1) / 7) * 100));
  const best = measured.reduce((left, right) => (engagement(right) > engagement(left) ? right : left));
  const rate = engagement(best);
  const rateScore = Math.min(100, Math.round((rate / 0.08) * 100));
  const score = Math.round(reach * 0.7 + rateScore * 0.3);
  return {
    ...base,
    score,
    note: `最高播放 ${formatCount(maxViews)}，互动率 ${(rate * 100).toFixed(1)}%`,
  };
}

function fitFactor(materials: Material[], cards: WorkCard[], clusterTitle: string, profile: Profile): Factor {
  const base = { key: 'fit' as const, label: '账号适配', weight: weightOf(profile, 'fit') };
  const text = [
    clusterTitle,
    ...materials.map((material) => `${material.title} ${material.note}`),
    ...cards.map((card) => `${card.account} ${card.motif} ${card.layer} ${card.summary}`),
  ].join(' ');
  const bannedHit = profile.banned.filter(Boolean).find((word) => text.includes(word));
  if (bannedHit) {
    return { ...base, score: 0, note: `命中禁忌词「${bannedHit}」，按账号策略不建议做` };
  }
  if (!profile.domain.trim() && !profile.audience.trim()) {
    return { ...base, score: null, note: '账号定位还没填，适配度待评估' };
  }
  const hits = [...new Set([...hitsOf(profile.domain, text), ...hitsOf(profile.audience, text)])];
  const score = Math.min(100, 40 + hits.length * 15);
  return {
    ...base,
    score,
    note: hits.length
      ? `命中 ${hits.length} 个定位关键词「${hits.slice(0, 3).join('」「')}」`
      : '没有命中领域 / 受众关键词，需要人工判断',
  };
}

function freshFactor(materials: Material[], profile: Profile): Factor {
  const base = { key: 'fresh' as const, label: '时效', weight: weightOf(profile, 'fresh') };
  const dates = materials.map((material) => material.publishedAt).filter(Boolean).sort();
  const latest = dates[dates.length - 1];
  if (!latest) return { ...base, score: null, note: '素材没有发布时间，时效待评估' };
  const days = Math.max(0, Math.floor((Date.now() - new Date(`${latest}T00:00:00`).getTime()) / 86400000));
  let score = 15;
  if (days <= 3) score = 100;
  else if (days <= 7) score = 85;
  else if (days <= 14) score = 70;
  else if (days <= 30) score = 50;
  else if (days <= 90) score = 30;
  return { ...base, score, note: `最新素材 ${latest}，距今 ${days} 天` };
}

function evidenceFactor(materials: Material[], cards: WorkCard[], profile: Profile): Factor {
  const base = { key: 'evidence' as const, label: '证据', weight: weightOf(profile, 'evidence') };
  const linked = linkedCards(materials, cards);
  const score = Math.min(100, materials.length * 30 + linked.length * 15);
  return {
    ...base,
    score,
    note: `${materials.length} 条素材、${linked.length} 张作品卡可回溯`,
  };
}

export function estimateMinutes(materials: Material[], cards: WorkCard[]): number {
  const shootNeeded = linkedCards(materials, cards).filter((card) => !card.zeroShot).length;
  return Math.max(15, 20 + materials.length * 10 + shootNeeded * 15);
}

function costFactor(materials: Material[], cards: WorkCard[], profile: Profile): Factor {
  const base = { key: 'cost' as const, label: '制作成本', weight: weightOf(profile, 'cost') };
  const minutes = estimateMinutes(materials, cards);
  const score = Math.max(0, Math.min(100, 110 - minutes));
  const shootNeeded = linkedCards(materials, cards).filter((card) => !card.zeroShot).length;
  return {
    ...base,
    score,
    note: `预计 ${minutes} 分钟${shootNeeded ? `（含 ${shootNeeded} 条需实拍）` : '（可零拍摄）'}`,
  };
}

const MOTIFS: Motif[] = ['工具实测', '产品发布', '行业事件', '教程方法', '观点争论', '人物团队', '翻车复盘', '横向对比'];
const LAYERS: Layer[] = ['资讯', '解读', '方法', '观点', '预测'];

function toMotif(value: string | undefined, text: string): Motif {
  if (value && (MOTIFS as string[]).includes(value)) return value as Motif;
  if (/盘点|周报|一周|大事|新闻|事件/.test(text)) return '行业事件';
  if (/对比|横评|谁更强|三个|3 个/.test(text)) return '横向对比';
  if (/发布|上线|融资|价格|营收|ARR/.test(text)) return '产品发布';
  if (/复盘|翻车|失败|踩坑/.test(text)) return '翻车复盘';
  if (/人物|创始|CEO|团队|黄仁勋/.test(text)) return '人物团队';
  if (/教程|怎么做|方法|步骤|提示词|实测/.test(text)) return '教程方法';
  if (/争议|观点|为什么|到底/.test(text)) return '观点争论';
  return '工具实测';
}

function toLayer(value: string | undefined, text: string): Layer {
  if (value && (LAYERS as string[]).includes(value)) return value as Layer;
  if (/盘点|周报|发布|新闻|融资/.test(text)) return '资讯';
  if (/预测|明年|未来|将/.test(text)) return '预测';
  if (/为什么|观点|判断|本质/.test(text)) return '观点';
  if (/方法|步骤|教程|怎么做|提示词/.test(text)) return '方法';
  return '解读';
}

const TEMPLATE_BY_MOTIF: Record<Motif, TemplateId> = {
  工具实测: 'single_feature_test',
  产品发布: 'screenshot_opinion',
  行业事件: 'list_roundup',
  教程方法: 'prompt_card',
  观点争论: 'screenshot_opinion',
  人物团队: 'screenshot_opinion',
  翻车复盘: 'effect_first',
  横向对比: 'single_feature_test',
};

function totalScore(factors: Factor[]): number | null {
  const usable = factors.filter((factor) => factor.score !== null && factor.weight > 0);
  const weightSum = usable.reduce((sum, factor) => sum + factor.weight, 0);
  if (usable.length < 2 || weightSum === 0) return null;
  return Math.round(usable.reduce((sum, factor) => sum + (factor.score as number) * factor.weight, 0) / weightSum);
}

function blockedReason(factors: Factor[], minutes: number, profile: Profile): string {
  const fit = factors.find((factor) => factor.key === 'fit');
  if (fit && fit.score === 0 && fit.note.includes('禁忌词')) return fit.note;
  if (profile.durationLimit > 0 && minutes > profile.durationLimit) {
    return `预计 ${minutes} 分钟，超过单条 ${profile.durationLimit} 分钟上限`;
  }
  return '';
}

/** 从一个话题分组（或一句话切口）生成可解释的候选 */
export function buildCandidate(cluster: TopicCluster, context: ScoreContext): Candidate {
  const materials = cluster.materialIds
    .map((id) => context.materials.find((material) => material.id === id))
    .filter((material): material is Material => Boolean(material));
  const cards = linkedCards(materials, context.workCards);
  const sources: Source[] = materials.map((material) => ({
    title: material.title || '待补标题',
    url: material.url,
    platform: material.platform,
  }));
  const text = `${cluster.title} ${materials.map((material) => material.title).join(' ')}`;
  const minutes = estimateMinutes(materials, cards);
  const factors: Factor[] = [
    heatFactor(materials, context.profile),
    fitFactor(materials, cards, cluster.title, context.profile),
    freshFactor(materials, context.profile),
    evidenceFactor(materials, cards, context.profile),
    costFactor(materials, cards, context.profile),
  ];
  const score = materials.length ? totalScore(factors) : null;
  const blocked = blockedReason(factors, minutes, context.profile);
  const fit = factors.find((factor) => factor.key === 'fit')!;
  const cost = factors.find((factor) => factor.key === 'cost')!;
  const heat = factors.find((factor) => factor.key === 'heat')!;
  const fresh = factors.find((factor) => factor.key === 'fresh')!;

  const reasonParts = [
    `来自 ${materials.length} 条素材${cards.length ? `、${cards.length} 张作品卡` : ''}`,
    fit.score === null ? '账号定位未填，适配待评估' : fit.note,
    cost.note,
  ];
  if (heat.score !== null) reasonParts.push(heat.note);
  else if (fresh.score !== null) reasonParts.push(fresh.note);

  const cardWithTemplate = cards.find((card) => card.templateId);
  return {
    clusterId: cluster.id,
    title: cluster.title,
    score,
    reason: materials.length ? `${reasonParts.join('；')}。` : '话题里还没有素材，先加入素材才能评估。',
    motif: toMotif(cards[0]?.motif, text),
    layer: toLayer(cards[0]?.layer, text),
    factors,
    sources,
    estMinutes: minutes,
    suggestedTemplate: cardWithTemplate?.templateId ?? TEMPLATE_BY_MOTIF[toMotif(cards[0]?.motif, text)],
    blocked,
    materialIds: cluster.materialIds,
  };
}

/** 一句话入口：用关键词把已入库素材挂成来源；没有匹配素材就明确提示补充 */
export function ideaCandidate(idea: Topic, context: ScoreContext): Candidate {
  const words = keywords(idea.title);
  const matched = context.materials.filter((material) => {
    const text = `${material.title} ${material.note}`.toLowerCase();
    return words.some((word) => word.length >= 2 && text.includes(word));
  });
  const cluster: TopicCluster = {
    id: idea.id,
    title: idea.title,
    materialIds: matched.map((material) => material.id),
    note: '',
    createdAt: '',
  };
  const candidate = buildCandidate(cluster, context);
  if (matched.length) {
    return { ...candidate, estMinutes: Math.min(candidate.estMinutes, idea.estMinutes) };
  }
  return {
    ...candidate,
    score: null,
    reason: '素材库没有匹配到可引用的素材，评分和来源都待补；先去素材库补一条相关链接。',
    sources: [],
    estMinutes: idea.estMinutes,
    blocked: '',
    factors: candidate.factors.map((factor) => ({
      ...factor,
      score: null,
      note: factor.key === 'evidence' ? '0 条可引用素材' : '缺少素材，无法计算',
    })),
  } as Candidate;
}

/** 编辑器只认 Topic，这里把候选转成 Topic（待评估按 0 分传入，仅用于展示） */
export function candidateToTopic(candidate: Candidate): Topic {
  return {
    id: candidate.clusterId,
    title: candidate.title,
    score: candidate.score ?? 0,
    reason: candidate.reason,
    motif: candidate.motif,
    layer: candidate.layer,
    sources: candidate.sources,
    estMinutes: candidate.estMinutes,
    suggestedTemplate: candidate.suggestedTemplate,
  };
}

export function sortCandidates(list: Candidate[]): Candidate[] {
  return [...list].sort((left, right) => (right.score ?? -1) - (left.score ?? -1));
}
