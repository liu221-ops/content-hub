const UNIT_MULTIPLIER: Record<string, number> = {
  万: 10_000,
  亿: 100_000_000,
};

export function parseCount(text: string | null | undefined): number | null {
  if (!text) return null;
  const match = text.replace(/,/g, '').match(/(\d+(?:\.\d+)?)\s*([万亿])?/);
  if (!match) return null;
  const value = Number(match[1]);
  const multiplier = match[2] ? UNIT_MULTIPLIER[match[2]] : 1;
  return Math.round(value * multiplier);
}

const RELATIVE_MS: Record<string, number> = {
  分钟: 60_000,
  小时: 3_600_000,
  天: 86_400_000,
  周: 604_800_000,
  个月: 2_592_000_000,
  年: 31_536_000_000,
};

export function parsePublishTime(text: string | null | undefined, now: Date = new Date()): string | null {
  if (!text) return null;
  const value = text.trim();

  if (/刚刚/.test(value)) return new Date(now.getTime() - 60_000).toISOString();

  const relative = value.match(/(\d+)\s*(分钟|小时|天|周|个月|年)前/);
  if (relative) {
    const amount = Number(relative[1]);
    return new Date(now.getTime() - amount * RELATIVE_MS[relative[2]]).toISOString();
  }

  if (/昨天/.test(value)) return new Date(now.getTime() - 86_400_000).toISOString();
  if (/前天/.test(value)) return new Date(now.getTime() - 2 * 86_400_000).toISOString();

  const fullDate = value.match(/(\d{4})-(\d{1,2})-(\d{1,2})(?:\s+(\d{1,2}):(\d{2}))?/);
  if (fullDate) {
    return new Date(
      Number(fullDate[1]),
      Number(fullDate[2]) - 1,
      Number(fullDate[3]),
      Number(fullDate[4] ?? 0),
      Number(fullDate[5] ?? 0),
    ).toISOString();
  }

  const monthDay = value.match(/(\d{1,2})-(\d{1,2})/);
  if (monthDay) {
    const date = new Date(now);
    date.setMonth(Number(monthDay[1]) - 1, Number(monthDay[2]));
    date.setHours(0, 0, 0, 0);
    if (date.getTime() > now.getTime()) date.setFullYear(date.getFullYear() - 1);
    return date.toISOString();
  }

  const clock = value.match(/(\d{1,2}):(\d{2})/);
  if (clock) {
    const date = new Date(now);
    date.setHours(Number(clock[1]), Number(clock[2]), 0, 0);
    return date.toISOString();
  }

  return null;
}

export function extractTimeToken(text: string): string | null {
  return (
    text.match(
      /刚刚|昨天|前天|\d+\s*(?:分钟|小时|天|周|个月|年)前|\d{4}-\d{1,2}-\d{1,2}|\d{1,2}-\d{1,2}|\d{1,2}:\d{2}/,
    )?.[0] ?? null
  );
}

export function lastCountToken(text: string): string | null {
  const matches = text.match(/\d+(?:\.\d+)?\s*[万亿]?/g);
  return matches && matches.length > 0 ? matches[matches.length - 1] : null;
}
