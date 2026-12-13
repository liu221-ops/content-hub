import { config } from './config';
import { ensureDirs, paths } from './config/paths';
import { loadAccess } from './access/store';
import { stopChrome } from './collectors/chrome';
import { localUrl, startServer, stopServer } from './http/server';
import { logger } from './logger';
import { enqueueMonitoringDownloads } from './media/queue';
import { resetStaleDownloads } from './db/repo';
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

  // 队列是内存态，重启后要自己接上：先把上次中断的 downloading 复位，再补跑未缓存的作品
  const reset = resetStaleDownloads();
  const queued = enqueueMonitoringDownloads();
  if (reset > 0 || queued > 0) logger.info('media queue resumed', { reset, queued });

  logger.info('server started', {
    url: localUrl(),
    dataDir: paths.root,
    lanEnabled: access.lanEnabled,
    lanAddresses: lanAddresses(),
    version: config.version,
  });
  // 前端已并入 content-platform，这里只提供 API，不再有页面可开。
  // 打印地址是为了方便直接调接口排查，不要再当"工作台地址"用。
  console.log(`\n采集 API（本机）：${localUrl()}/api/health`);
  console.log(`前端页面请打开：http://127.0.0.1:8787`);
  console.log(`数据目录：${paths.root}\n`);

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
