import type { FastifyInstance } from 'fastify';
import { analysisQueueState, enqueueAnalysis } from '../../analysis/queue';
import {
  getAnalysisReport,
  getItem,
  latestAnalysisReport,
  listAnalysisReports,
  listAnalysisRuns,
} from '../../db/repo';

export function registerAnalysis(app: FastifyInstance): void {
  app.get('/api/analysis/runs', async (request) => {
    const query = request.query as { itemId?: string; limit?: string };
    const limit = Math.min(Number(query.limit ?? 50) || 50, 200);
    const itemId = query.itemId ? Number(query.itemId) : undefined;
    return { runs: listAnalysisRuns({ itemId, limit }), queue: analysisQueueState() };
  });

  app.post('/api/items/:id/analyze', async (request, reply) => {
    const id = Number((request.params as { id: string }).id);
    if (!getItem(id)) return reply.code(404).send({ error: 'not_found' });
    const runId = enqueueAnalysis(id, 'manual');
    if (runId === null) return reply.code(202).send({ queued: false, reason: 'already_queued' });
    return reply.code(202).send({ queued: true, runId });
  });

  app.get('/api/items/:id/reports', async (request, reply) => {
    const id = Number((request.params as { id: string }).id);
    if (!getItem(id)) return reply.code(404).send({ error: 'not_found' });
    return { reports: listAnalysisReports(id), latest: latestAnalysisReport(id) };
  });

  app.get('/api/reports/:id', async (request, reply) => {
    const id = Number((request.params as { id: string }).id);
    const report = getAnalysisReport(id);
    if (!report) return reply.code(404).send({ error: 'not_found' });
    return report;
  });
}
