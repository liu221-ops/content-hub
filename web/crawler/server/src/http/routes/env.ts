import type { FastifyInstance } from 'fastify';
import { envStatus } from '../../env/probe';

export function registerEnv(app: FastifyInstance): void {
  app.get('/api/env', async () => envStatus());
}
