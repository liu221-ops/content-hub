import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { getArtifact, getItem, listArtifacts } from '../../db/repo';
import { cacheUsage, clearCache, resolveArtifactPath, resolveCachedPath, setQuotaGb } from '../../media/cache';
import { ensurePreview } from '../../media/preview';
import { enqueueDownload, mediaQueueState } from '../../media/queue';
import { mediaContentType, sendMediaFile } from '../sendMedia';

const quotaBody = z.object({ gb: z.number().min(1).max(2000) });

export function registerMedia(app: FastifyInstance): void {
  app.get('/api/media/cache', async () => ({ ...cacheUsage(), queue: mediaQueueState() }));

  app.put('/api/media/quota', async (request) => {
    const { gb } = quotaBody.parse(request.body);
    setQuotaGb(gb);
    return { ...cacheUsage(), queue: mediaQueueState() };
  });

  app.post('/api/media/cache/clear', async () => {
    const items = clearCache();
    return { cleared: items, ...cacheUsage(), queue: mediaQueueState() };
  });

  app.post('/api/items/:id/download', async (request, reply) => {
    const id = Number((request.params as { id: string }).id);
    if (!getItem(id)) return reply.code(404).send({ error: 'not_found' });
    return reply.code(202).send({ queued: enqueueDownload(id) });
  });

  app.get('/api/items/:id/artifacts', async (request, reply) => {
    const id = Number((request.params as { id: string }).id);
    if (!getItem(id)) return reply.code(404).send({ error: 'not_found' });
    return listArtifacts(id).map((artifact) => ({
      kind: artifact.kind,
      bytes: artifact.bytes,
      createdAt: artifact.created_at,
    }));
  });

  app.get('/api/media/artifact', async (request, reply) => {
    const { itemId, kind } = request.query as { itemId?: string; kind?: string };
    const artifact = itemId && kind ? getArtifact(Number(itemId), kind) : null;
    if (!artifact) return reply.code(404).send({ error: 'not_found' });

    const resolved = resolveArtifactPath(artifact.path);
    if (!resolved) return reply.code(404).send({ error: 'not_found' });
    return sendMediaFile(request, reply, resolved, mediaContentType(resolved));
  });

  app.get('/api/media/file', async (request, reply) => {
    const { itemId } = request.query as { itemId?: string };
    const item = itemId ? getItem(Number(itemId)) : null;
    if (!item?.media_path) return reply.code(404).send({ error: 'not_cached' });

    const resolved = resolveCachedPath(item.media_path);
    if (!resolved) return reply.code(404).send({ error: 'not_cached' });
    return sendMediaFile(request, reply, resolved, mediaContentType(resolved));
  });

  app.get('/api/media/preview', async (request, reply) => {
    const { itemId } = request.query as { itemId?: string };
    const id = Number(itemId);
    if (!itemId || !getItem(id)) return reply.code(404).send({ error: 'not_found' });

    try {
      const preview = await ensurePreview(id);
      const resolved = preview.transcoded ? resolveArtifactPath(preview.path) : resolveCachedPath(preview.path);
      if (!resolved) return reply.code(404).send({ error: 'not_cached' });
      return sendMediaFile(request, reply, resolved, 'video/mp4');
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return reply.code(message === 'media_not_cached' ? 404 : 500).send({ error: message });
    }
  });
}
