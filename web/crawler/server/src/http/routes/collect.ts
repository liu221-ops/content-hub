import type { FastifyInstance } from 'fastify';
import { enqueueCollect, enqueueDueAccounts, queueState } from '../../collectors/runner';
import { getAccount, listRuns } from '../../db/repo';

export function registerCollect(app: FastifyInstance): void {
  app.get('/api/runs', async (request) => {
    const limit = Math.min(Number((request.query as { limit?: string }).limit ?? 50) || 50, 200);
    return listRuns(limit);
  });

  app.get('/api/collect/queue', async () => queueState());

  app.post('/api/accounts/:id/collect', async (request, reply) => {
    const id = Number((request.params as { id: string }).id);
    if (!getAccount(id)) return reply.code(404).send({ error: 'not_found' });
    return reply.code(202).send(enqueueCollect(id, 'manual'));
  });

  app.post('/api/collect/due', async (_request, reply) => {
    return reply.code(202).send(enqueueDueAccounts('scheduled'));
  });
}
