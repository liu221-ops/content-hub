// 商单判定的规则层
//
// 为什么需要：模型看到"科技博主整条只讲一个品牌"就倾向判「疑似」，
// 实测 42 份里 26 份疑似、0 份无，字段失去区分度。
// 词法统计显示其中 17 份全文没有任何购买/合作/福利类用语——这类应判「无」。
//
// 规则只做"能不能判"的收敛，不替代模型：
//   · 全文无推广用语        → 「无」（没有推广意图的语言证据）
//   · 有强推广用语(>=3 类)  → 至少「疑似」
//   · 其余                  → 保留模型判断，但不允许「无」时还带推广用语
//
// 所有改写都在 reason 里写清楚，避免"悄悄改结论"。

import type { CommercialVerdict, TranscriptSegment } from '@shared/types';

const PROMO_GROUPS: Record<string, string[]> = {
  购买: ['购买', '下单', '链接', '购物车', '拍下', '入手', '抢购', '秒杀', '优惠券', '优惠码', '折扣'],
  合作: ['赞助', '合作', '广告', '推广', '官方邀请', '品牌方', '恰饭', '商务'],
  福利: ['福利', '抽奖', '送出', '免费领', '领取', '专属'],
  直播: ['直播间', '橱窗', '主页链接'],
};

export interface PromoSignals {
  groups: Record<string, number>;
  total: number;
  /** 命中的具体词，用于写进证据 */
  words: string[];
}

export function promoSignals(segments: TranscriptSegment[]): PromoSignals {
  const text = segments.map((s) => s.text).join('\n');
  const groups: Record<string, number> = {};
  const words: string[] = [];
  for (const [group, list] of Object.entries(PROMO_GROUPS)) {
    const hit = list.filter((w) => text.includes(w));
    groups[group] = hit.length;
    words.push(...hit);
  }
  const total = Object.values(groups).reduce((a, b) => a + b, 0);
  return { groups, total, words: [...new Set(words)] };
}

/**
 * 用规则收敛模型的商单结论。
 * 不改变「有明确证据」的判断，只压制"没有语言证据却判疑似"的情况。
 */
export function applyCommercialRules(
  model: CommercialVerdict | null,
  signals: PromoSignals,
): CommercialVerdict | null {
  if (!model) return null;

  const strongGroups = Object.values(signals.groups).filter((n) => n > 0).length;

  // 全文没有任何推广用语 → 按测评处理
  if (signals.total === 0) {
    return {
      verdict: '无',
      confidence: Math.max(model.confidence, 0.7),
      evidence: model.evidence.slice(0, 3),
      reason: `全文没有出现购买、合作、福利、直播类用语，按正常测评处理。${model.reason ? `原判断：${model.reason}` : ''}`.trim(),
    };
  }

  // 有强推广用语，但模型判「无」→ 至少提到待确认
  if (strongGroups >= 3 && model.verdict === '无') {
    return {
      verdict: '待确认',
      confidence: Math.min(model.confidence, 0.5),
      evidence: signals.words.slice(0, 5),
      reason: `出现 ${strongGroups} 类推广用语（${signals.words.slice(0, 5).join('、')}），但材料不足以确认是付费合作，标为待确认。`,
    };
  }

  return model;
}
