// 画面类型归类：真人出镜 / 录屏界面 / 实拍场景 / 动画特效 / 纯文字图表
//
// 讨论稿要求「提取关键帧……记录真人、录屏、实拍、动画和屏上文字」。
// 之前只有 OCR 文本与切点数，没有类型判断。
//
// 做法：按片长取 3 个关键帧（20% / 50% / 80%），交给视觉模型逐帧分类，
// 再汇总出主导类型与占比。看不到画面就不猜——抽帧或调用失败直接返回 null。

import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { ScreenTypeReport } from '@shared/types';
import { getItem } from '../db/repo';
import { paths } from '../config/paths';
import { resolveFfmpeg } from '../env/probe';

const run = promisify(execFile);

const TYPES = ['真人出镜', '录屏界面', '实拍场景', '动画特效', '纯文字图表'] as const;
const VL_MODEL = 'Qwen/Qwen3-VL-8B-Instruct';

/** 视觉模型走硅基流动（与 ASR 同一份配置里的 key），主对话模型没有视觉能力 */
function loadVisionConfig(): { baseUrl: string; apiKey: string } | null {
  try {
    const asr = JSON.parse(fs.readFileSync(path.join(paths.config, 'asr.json'), 'utf8'));
    const cloud = asr?.cloud;
    if (!cloud?.baseUrl || !cloud?.apiKey) return null;
    return { baseUrl: cloud.baseUrl, apiKey: cloud.apiKey };
  } catch {
    return null;
  }
}

async function grabFrames(mediaPath: string, durationSec: number): Promise<{ timeSec: number; file: string }[]> {
  const ffmpeg = resolveFfmpeg();
  if (!ffmpeg.path) throw new Error('ffmpeg_not_found');

  // 帧目录可用环境变量覆盖：某些受限环境里 ffmpeg 只能写指定目录
  const frameRoot = process.env.SOCIAL_HUB_FRAME_DIR || path.join(paths.root, 'cache');
  fs.mkdirSync(frameRoot, { recursive: true });
  const dir = fs.mkdtempSync(path.join(frameRoot, 'frames-'));
  const times = [0.2, 0.5, 0.8].map((r) => Math.max(0.5, durationSec * r));
  const out: { timeSec: number; file: string }[] = [];

  for (const [i, t] of times.entries()) {
    const file = path.join(dir, `f${i}.jpg`);
    await run(ffmpeg.path, ['-y', '-hide_banner', '-loglevel', 'error', '-ss', String(t), '-i', mediaPath, '-frames:v', '1', '-q:v', '4', file], { timeout: 60_000 });
    if (fs.existsSync(file)) out.push({ timeSec: Math.round(t * 10) / 10, file });
  }
  return out;
}

export async function classifyScreenTypes(itemId: number): Promise<ScreenTypeReport | null> {
  const cfg = loadVisionConfig();
  if (!cfg) return null;

  const item = getItem(itemId);
  if (!item?.media_path || !fs.existsSync(item.media_path)) return null;

  const report = getItemDuration(itemId);
  const frames = await grabFrames(item.media_path, report || 60);
  if (!frames.length) return null;

  const content: unknown[] = [
    {
      type: 'text',
      text: `下面是一条短视频的 ${frames.length} 个关键帧，按时间顺序排列。
逐帧判断画面类型，只能从这些里选：${TYPES.join('、')}。
如果一帧里同时有真人和屏幕内容，按画面主体判断，并在 note 里说明。
只输出 JSON：
{"frames":[{"index":1,"type":"录屏界面","note":"一句话依据"}]}`,
    },
  ];
  for (const f of frames) {
    const b64 = fs.readFileSync(f.file).toString('base64');
    content.push({ type: 'image_url', image_url: { url: `data:image/jpeg;base64,${b64}` } });
  }

  const res = await fetch(`${cfg.baseUrl.replace(/\/+$/, '')}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.apiKey}` },
    body: JSON.stringify({
      model: VL_MODEL,
      temperature: 0.1,
      messages: [
        { role: 'system', content: '你是视频画面分析员。只依据给出的图片判断，不要猜测看不到的内容。' },
        { role: 'user', content },
      ],
    }),
    signal: AbortSignal.timeout(120_000),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`vl_failed_${res.status}: ${text.slice(0, 160)}`);

  const raw = JSON.parse(text)?.choices?.[0]?.message?.content ?? '';
  const jsonText = String(raw).replace(/^```json\s*/i, '').replace(/```$/i, '');
  let parsed: { frames?: { index?: number; type?: string; note?: string }[] } | null = null;
  try { parsed = JSON.parse(jsonText); } catch {
    const start = jsonText.indexOf('{');
    const end = jsonText.lastIndexOf('}');
    if (start >= 0 && end > start) { try { parsed = JSON.parse(jsonText.slice(start, end + 1)); } catch { parsed = null; } }
  }
  if (!parsed?.frames?.length) return null;

  const samples = parsed.frames
    .map((f, i) => {
      const type = TYPES.includes(f.type as (typeof TYPES)[number]) ? String(f.type) : '未判定';
      return { timeSec: frames[i]?.timeSec ?? 0, type, note: String(f.note ?? '').slice(0, 60) };
    })
    .filter((s) => s.type !== '未判定');

  if (!samples.length) return null;

  const counts = new Map<string, number>();
  for (const s of samples) counts.set(s.type, (counts.get(s.type) ?? 0) + 1);
  const distribution = [...counts.entries()]
    .map(([type, count]) => ({ type, count, share: Math.round((count / samples.length) * 100) / 100 }))
    .sort((a, b) => b.count - a.count);

  // 清理临时帧
  try { fs.rmSync(path.dirname(frames[0].file), { recursive: true, force: true }); } catch { /* 忽略 */ }

  return {
    dominant: distribution[0].type,
    distribution,
    samples,
    model: VL_MODEL,
    checkedAt: new Date().toISOString(),
  };
}

/** 从已有报告里取片长，取不到就按 60 秒估 */
function getItemDuration(itemId: number): number {
  try {
    const db = new DatabaseSync(paths.db, { readOnly: true });
    const row = db.prepare(`
      select report_json from analysis_report
      where item_id = ? order by version desc limit 1
    `).get(itemId) as { report_json?: string } | undefined;
    db.close();
    if (!row?.report_json) return 0;
    const rep = JSON.parse(row.report_json);
    return Number(rep.timeline?.durationSec ?? 0);
  } catch {
    return 0;
  }
}
