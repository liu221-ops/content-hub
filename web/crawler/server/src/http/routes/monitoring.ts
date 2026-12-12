import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { detailQueueState, enqueueDueDetailUpdates } from '../../monitoring/detailQueue';
import { addManualVideo } from '../../monitoring/manual';
import { monitoringPolicy, setMonitoringPolicy } from '../../monitoring/policy';

const policyBody = z.object({
  windowDays: z.number().int().min(1).max(90).optional(),
  defaultPerDay: z.number().int().min(1).max(24).optional(),
  risingPerDay: z.number().int().min(1).max(24).optional(),
  hotPerDay: z.number().int().min(1).max(24).optional(),
});

const manualBody = z.object({ url: z.string().min(3) });

export function registerMonitoring(app: FastifyInstance): void {
  app.get('/api/monitoring/policy', async () => ({ policy: monitoringPolicy(), queue: detailQueueState() }));

  app.put('/api/monitoring/policy', async (request) => {
    const patch = policyBody.parse(request.body);
    return { policy: setMonitoringPolicy(patch), queue: detailQueueState() };
  });

  app.post('/api/monitoring/detail/due', async (_request, reply) => {
    return reply.code(202).send({ queued: enqueueDueDetailUpdates(), queue: detailQueueState() });
  });

  app.post('/api/items/manual', async (request, reply) => {
    const { url } = manualBody.parse(request.body);
    try {
      return reply.code(202).send(await addManualVideo(url));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (message === 'unrecognized_video_link') return reply.code(400).send({ error: message });
      if (message === 'blocked') return reply.code(503).send({ error: message });
      throw error;
    }
  });
}
