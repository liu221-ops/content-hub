import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { providerStatuses } from '../../asr';
import { asrConfigView, updateAsrConfig } from '../../asr/store';

const configBody = z.object({
  whisperCpp: z.object({ binaryPath: z.string().max(512).optional(), modelPath: z.string().max(512).optional() }).optional(),
  cloud: z.object({ baseUrl: z.string().max(512).optional(), apiKey: z.string().max(512).optional(), model: z.string().max(128).optional() }).optional(),
});

export function registerAsr(app: FastifyInstance): void {
  app.get('/api/asr/config', async () => ({ config: asrConfigView(), providers: providerStatuses() }));

  app.put('/api/asr/config', async (request) => {
    updateAsrConfig(configBody.parse(request.body));
    return { config: asrConfigView(), providers: providerStatuses() };
  });
}
