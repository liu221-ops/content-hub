import { config } from './config';
import { ensureDirs, paths } from './config/paths';
import { loadAccess } from './access/store';
import { stopChrome } from './collectors/chrome';
import { localUrl, startServer, stopServer } from './http/server';
import { logger } from './logger';
import { isPortFree, lanAddresses } from './net';
import { startDetailScheduler, stopDetailScheduler } from './monitoring/detailQueue';

async function main(): Promise<void> {
  ensureDirs();

  const access = loadAccess();
  const host = access.lanEnabled ? '0.0.0.0' : config.host;
  if (!(await isPortFree(config.port, host))) {
    logger.error('port already in use', { host, port: config.port });
    process.exit(1);
  }

  await startServer();
  startDetailScheduler();

  logger.info('server started', {
    url: localUrl(),
    dataDir: paths.root,
    lanEnabled: access.lanEnabled,
    lanAddresses: lanAddresses(),
    version: config.version,
  });
  console.log(`\n工作台地址（本机）：${localUrl()}/?token=${access.token}\n`);

  const shutdown = async (signal: string): Promise<void> => {
    logger.info('shutting down', { signal });
    stopDetailScheduler();
    stopChrome();
    await stopServer();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

void main();
