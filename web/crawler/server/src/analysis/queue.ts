import {
  createAnalysisRun,
  finishAnalysisRun,
  getItem,
  setItemAnalysisState,
  startAnalysisRun,
} from '../db/repo';
import { eventBus } from '../events';
import { logger } from '../logger';
import { analyzeItem } from './pipeline';

const LLM_CONCURRENCY = 2;
const PRIORITY: Record<string, number> = { breakout: 2, hot: 2, manual: 1 };

interface Job {
  runId: number;
  itemId: number;
  source: string;
  layers: string;
  priority: number;
}

const queue: Job[] = [];
const running = new Set<number>();
let active = 0;

function publish(runId: number, itemId: number, status: string, layer?: string, message?: string): void {
  eventBus.publish({
    type: 'analysis.run',
    ts: new Date().toISOString(),
    runId,
    itemId,
    status,
    layer,
    message,
  });
}

export function enqueueAnalysis(itemId: number, source: 'manual' | 'breakout' | 'hot' = 'manual'): number | null {
  const item = getItem(itemId);
  if (!item) return null;
  if (queue.some((job) => job.itemId === itemId) || running.has(itemId)) return null;

  const run = createAnalysisRun(itemId, source, 'L0');
  setItemAnalysisState(itemId, 'queued');
  queue.push({ runId: run.id, itemId, source, layers: run.layers, priority: PRIORITY[source] ?? 1 });
  publish(run.id, itemId, 'queued');
  pump();
  return run.id;
}

export function analysisQueueState(): { queued: number; active: number } {
  return { queued: queue.length, active };
}

function takeNext(): Job | undefined {
  let index = 0;
  for (let i = 1; i < queue.length; i += 1) {
    if (queue[i].priority > queue[index].priority) index = i;
  }
  return queue.splice(index, 1)[0];
}

function pump(): void {
  while (active < LLM_CONCURRENCY && queue.length > 0) {
    const job = takeNext();
    if (!job) break;
    active += 1;
    void runJob(job).finally(() => {
      active -= 1;
      pump();
    });
  }
}

async function runJob(job: Job): Promise<void> {
  const started = Date.now();
  running.add(job.itemId);
  startAnalysisRun(job.runId);
  setItemAnalysisState(job.itemId, 'running');
  publish(job.runId, job.itemId, 'running', 'asr');

  try {
    const report = await analyzeItem(job.itemId, (layer, message) =>
      publish(job.runId, job.itemId, 'progress', layer, message),
    );
    finishAnalysisRun(job.runId, { status: 'success', durationMs: Date.now() - started });
    setItemAnalysisState(job.itemId, report.status === 'complete' ? 'done' : 'partial');
    publish(job.runId, job.itemId, 'success', 'report', `报告 v${report.version}`);
    logger.info('analysis finished', { itemId: job.itemId, version: report.version, ms: Date.now() - started });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    finishAnalysisRun(job.runId, { status: 'failed', error: message, durationMs: Date.now() - started });
    setItemAnalysisState(job.itemId, 'failed');
    publish(job.runId, job.itemId, 'failed', undefined, message);
    logger.warn('analysis failed', { itemId: job.itemId, message });
  } finally {
    running.delete(job.itemId);
  }
}
