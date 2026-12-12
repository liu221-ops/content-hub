import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { llmUsageSummary } from '../../db/repo';
import { testEndpoint } from '../../llm/client';
import { deleteEndpoint, llmConfigView, setRoles, upsertEndpoint } from '../../llm/store';

const endpointBody = z.object({
  id: z.string().optional(),
  name: z.string().min(1).max(64),
  baseUrl: z.string().url(),
  apiKey: z.string().max(512).optional(),
  model: z.string().min(1).max(128),
});

const rolesBody = z.object({
  light: z.string().nullable().optional(),
  deep: z.string().nullable().optional(),
  fallback: z.string().nullable().optional(),
});

export function registerLlm(app: FastifyInstance): void {
  app.get('/api/llm/config', async () => llmConfigView());

  app.put('/api/llm/endpoints', async (request) => upsertEndpoint(endpointBody.parse(request.body)));

  app.delete('/api/llm/endpoints/:id', async (request) => {
    deleteEndpoint((request.params as { id: string }).id);
    return llmConfigView();
  });

  app.put('/api/llm/roles', async (request) => setRoles(rolesBody.parse(request.body)));

  app.post('/api/llm/endpoints/:id/test', async (request) => testEndpoint((request.params as { id: string }).id));

  app.get('/api/llm/usage', async () => llmUsageSummary());
}
