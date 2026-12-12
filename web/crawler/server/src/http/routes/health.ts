import os from 'node:os';
import type { FastifyInstance } from 'fastify';
import type { HealthStatus } from '@shared/types';
import { config } from '../../config';
import { lanAddresses } from '../../net';

const startedAt = new Date().toISOString();

export function healthPayload(): HealthStatus {
  return {
    status: 'ok',
    version: config.version,
    platform: `${process.platform}-${process.arch}`,
    nodeVersion: process.version,
    startedAt,
    listen: { host: config.host, port: config.port },
    lanAddresses: lanAddresses(),
  };
}

export function registerHealth(app: FastifyInstance): void {
  app.get('/api/health', async () => healthPayload());
}

export const hostInfo = { hostname: os.hostname() };
