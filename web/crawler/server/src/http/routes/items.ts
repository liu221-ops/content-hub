import type { FastifyInstance } from 'fastify';
import { getItem, listDetailSnapshots, listItems } from '../../db/repo';
import { monitoringPolicy } from '../../monitoring/policy';

export function registerItems(app: FastifyInstance): void {
  app.get('/api/items', async (request) => {
    const query = request.query as {
      accountId?: string;
      lifecycle?: string;
      monitor?: string;
      hot?: string;
      analyzed?: string;
      commercial?: string;
      q?: string;
      sort?: string;
      limit?: string;
      offset?: string;
    };
    const accountId = query.accountId ? Number(query.accountId) : undefined;
    const limit = Math.min(Number(query.limit ?? 50) || 50, 200);
    const offset = Math.max(Number(query.offset ?? 0) || 0, 0);
    return listItems({
      accountId: Number.isFinite(accountId) ? accountId : undefined,
      lifecycle: query.lifecycle || undefined,
      monitor: query.monitor === 'monitoring' || query.monitor === 'removed' ? query.monitor : undefined,
      hot: query.hot === '1' || query.hot === 'true' ? true : undefined,
      analyzed: query.analyzed === '1' || query.analyzed === 'true' ? true : undefined,
      commercial: query.commercial || undefined,
      q: query.q?.trim() || undefined,
      sort: query.sort === 'heat' ? 'heat' : 'published',
      monitorWindowDays: monitoringPolicy().windowDays,
      limit,
      offset,
    });
  });

  app.get('/api/items/:id', async (request, reply) => {
    const id = Number((request.params as { id: string }).id);
    const item = listItems({ id, monitorWindowDays: monitoringPolicy().windowDays, limit: 1, offset: 0 }).items[0];
    if (!item) return reply.code(404).send({ error: 'not_found' });
    return item;
  });

  app.get('/api/items/:id/snapshots', async (request, reply) => {
    const id = Number((request.params as { id: string }).id);
    if (!getItem(id)) return reply.code(404).send({ error: 'not_found' });
    const limit = Math.min(Number((request.query as { limit?: string }).limit ?? 200) || 200, 1000);
    return { snapshots: listDetailSnapshots(id, limit) };
  });
}
