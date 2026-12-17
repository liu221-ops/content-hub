import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { CollectRun, InteractionSummary } from '@shared/types';
import { commentStats, dmStats, getItem, listComments, listDms, listRuns } from '../../db/repo';
import { enqueueInteraction, interactionQueueState, MAX_ITEMS_PER_RUN } from '../../interaction/queue';

const interactSources = new Set(['comments', 'dms', 'interaction']);

const collectBody = z.object({
  scope: z.enum(['comments', 'dms', 'all']).default('all'),
  itemIds: z.array(z.number().int().positive()).max(MAX_ITEMS_PER_RUN).optional(),
  limit: z.number().int().min(1).max(MAX_ITEMS_PER_RUN).optional(),
});

interface InteractionSummaryPayload extends InteractionSummary {
  queue: { queued: number; working: boolean; blockedUntil: string | null };
}

function startOfTodayIso(): string {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  return date.toISOString();
}

function lastInteractionRun(): CollectRun | null {
  return listRuns(30).find((run) => interactSources.has(run.source)) ?? null;
}

export function registerInteractions(app: FastifyInstance): void {
  app.get('/api/interactions/summary', async (): Promise<InteractionSummaryPayload> => {
    const since = startOfTodayIso();
    return {
      comments: commentStats(since),
      dms: dmStats(since),
      lastRun: lastInteractionRun(),
      queue: interactionQueueState(),
    };
  });

  app.post('/api/interactions/collect', async (request, reply) => {
    const body = collectBody.parse(request.body ?? {});
    return reply.code(202).send(enqueueInteraction(body.scope, body.itemIds, body.limit));
  });

  app.post('/api/items/:id/comments/collect', async (request, reply) => {
    const id = Number((request.params as { id: string }).id);
    if (!getItem(id)) return reply.code(404).send({ error: 'not_found' });
    return reply.code(202).send(enqueueInteraction('comments', [id]));
  });

  app.get('/api/comments', async (request) => {
    const query = request.query as { itemId?: string; q?: string; limit?: string; offset?: string };
    const itemId = query.itemId ? Number(query.itemId) : undefined;
    return listComments({
      itemId: Number.isFinite(itemId) ? itemId : undefined,
      q: query.q?.trim() || undefined,
      limit: Math.min(Number(query.limit ?? 50) || 50, 200),
      offset: Math.max(Number(query.offset ?? 0) || 0, 0),
    });
  });

  app.get('/api/dms', async (request) => {
    const query = request.query as { limit?: string; offset?: string };
    return listDms({
      limit: Math.min(Number(query.limit ?? 50) || 50, 200),
      offset: Math.max(Number(query.offset ?? 0) || 0, 0),
    });
  });
}
