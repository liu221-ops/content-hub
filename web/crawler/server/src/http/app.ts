import fs from 'node:fs';
import Fastify, { type FastifyInstance } from 'fastify';
import fastifyStatic from '@fastify/static';
import fastifyWebsocket from '@fastify/websocket';
import { config } from '../config';
import { verifyToken } from '../access/store';
import { logger } from '../logger';
import { registerAccess } from './routes/access';
import { registerAccounts } from './routes/accounts';
import { registerAnalysis } from './routes/analysis';
import { registerAsr } from './routes/asr';
import { registerChrome } from './routes/chrome';
import { registerCollect } from './routes/collect';
import { registerEnv } from './routes/env';
import { registerHealth } from './routes/health';
import { registerInteractions } from './routes/interactions';
import { registerItems } from './routes/items';
import { registerLlm } from './routes/llm';
import { registerMedia } from './routes/media';
import { registerMonitoring } from './routes/monitoring';
import { registerWs } from './routes/ws';
import { extractToken } from './token';

const PUBLIC_API_PATHS = new Set(['/api/health', '/api/pairing/exchange']);

export async function createApp(): Promise<FastifyInstance> {
  const app = Fastify({ logger: false, bodyLimit: 8 * 1024 * 1024 });
  await app.register(fastifyWebsocket);

  app.addHook('onRequest', async (request, reply) => {
    const path = request.url.split('?')[0];
    if (!path.startsWith('/api/') || PUBLIC_API_PATHS.has(path)) return;
    if (!verifyToken(extractToken(request))) {
      return reply.code(401).send({ error: 'unauthorized' });
    }
  });

  registerHealth(app);
  registerAccess(app);
  registerAccounts(app);
  registerChrome(app);
  registerCollect(app);
  registerEnv(app);
  registerItems(app);
  registerInteractions(app);
  registerMedia(app);
  registerMonitoring(app);
  registerAnalysis(app);
  registerLlm(app);
  registerAsr(app);
  registerWs(app, (request) => verifyToken(extractToken(request)));

  if (fs.existsSync(config.webDist)) {
    await app.register(fastifyStatic, { root: config.webDist, prefix: '/', wildcard: false });
    app.setNotFoundHandler((request, reply) => {
      if (request.url.startsWith('/api/') || request.url.startsWith('/ws')) {
        return reply.code(404).send({ error: 'not_found' });
      }
      return reply.sendFile('index.html');
    });
  } else {
    logger.warn('web dist not found, serving API only', { webDist: config.webDist });
  }

  return app;
}
