import type { FastifyInstance } from 'fastify';
import { config } from '../config';
import { loadAccess } from '../access/store';
import { logger } from '../logger';
import { createApp } from './app';

let app: FastifyInstance | null = null;

export function listenHost(): string {
  return loadAccess().lanEnabled ? '0.0.0.0' : config.host;
}

export function localUrl(): string {
  const host = listenHost() === '0.0.0.0' ? '127.0.0.1' : listenHost();
  return `http://${host}:${config.port}`;
}

export async function startServer(): Promise<void> {
  app = await createApp();
  await app.listen({ port: config.port, host: listenHost() });
  logger.info('server listening', { host: listenHost(), port: config.port });
}

export async function stopServer(): Promise<void> {
  if (!app) return;
  await app.close();
  app = null;
}

export async function restartServer(): Promise<void> {
  logger.info('restarting listener');
  await stopServer();
  await startServer();
}
