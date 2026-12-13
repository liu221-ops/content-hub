import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';
import puppeteer, { type Browser, type Page } from 'puppeteer-core';
import { config } from '../config';
import { paths } from '../config/paths';
import { resolveChromePath } from '../env/probe';
import { logger } from '../logger';

const CONNECT_ATTEMPTS = 50;
const CONNECT_INTERVAL_MS = 200;

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

let activeSite: string | null = null;
let launchedPid: number | null = null;

function browserUrl(): string {
  return `http://127.0.0.1:${config.cdpPort}`;
}

async function connect(): Promise<Browser | null> {
  try {
    return await puppeteer.connect({ browserURL: browserUrl(), defaultViewport: null });
  } catch {
    return null;
  }
}

export async function isChromeRunning(): Promise<boolean> {
  return (await connect()) !== null;
}

export async function ensureChrome(site = 'douyin'): Promise<Browser> {
  const existing = await connect();
  if (existing) {
    activeSite ??= site;
    return existing;
  }

  const executablePath = resolveChromePath();
  if (!executablePath) throw new Error('chrome_not_found');

  const userDataDir = path.join(paths.chromeProfiles, site);
  const child = spawn(
    executablePath,
    [
      `--remote-debugging-port=${config.cdpPort}`,
      `--user-data-dir=${userDataDir}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--window-size=1280,900',
      // 挪到屏幕外：这个 Chrome 是采集专用的，不需要打断用户。
      // 之前窗口直接开在面前，每条详情抓取都会抢焦点，非常烦。
      '--window-position=-32000,-32000',
      'about:blank',
    ],
    { detached: true, stdio: 'ignore' },
  );
  child.unref();
  launchedPid = child.pid ?? null;

  for (let attempt = 0; attempt < CONNECT_ATTEMPTS; attempt += 1) {
    const browser = await connect();
    if (browser) {
      activeSite = site;
      logger.info('dedicated chrome launched', { site, executablePath });
      return browser;
    }
    await sleep(CONNECT_INTERVAL_MS);
  }
  throw new Error('chrome_launch_failed');
}

export function chromeSite(): string | null {
  return activeSite;
}

export function stopChrome(): void {
  const pid = launchedPid;
  launchedPid = null;
  activeSite = null;
  if (pid === null) return;

  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    try {
      process.kill(-pid, 'SIGTERM');
    } catch {
      // already exited
    }
  }
  logger.info('dedicated chrome stopped', { pid });
}

let pageLock: Promise<unknown> = Promise.resolve();

// Every page visit goes through one lock so the homepage queue, the detail queue and downloads never browse at once.
export function withPage<T>(site: string, fn: (page: Page) => Promise<T>): Promise<T> {
  const run = pageLock.then(async () => {
    const browser = await ensureChrome(site);
    const page = await browser.newPage();
    try {
      return await fn(page);
    } finally {
      await page.close().catch(() => undefined);
    }
  });
  pageLock = run.catch(() => undefined);
  return run;
}
