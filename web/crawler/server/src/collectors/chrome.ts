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

export async function ensureChrome(site = 'douyin', opts: { visible?: boolean } = {}): Promise<Browser> {
  const existing = await connect();
  if (existing) {
    activeSite ??= site;
    if (opts.visible) await showChromeWindow(existing);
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
      // 平时挪到屏幕外：这个 Chrome 是采集专用的，每条详情抓取都会抢焦点。
      // 需要扫码登录/过验证码时由 showChromeWindow() 拉回可见区域。
      opts.visible ? '--window-position=60,60' : '--window-position=-32000,-32000',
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
      logger.info('dedicated chrome launched', { site, executablePath, visible: Boolean(opts.visible) });
      return browser;
    }
    await sleep(CONNECT_INTERVAL_MS);
  }
  throw new Error('chrome_launch_failed');
}

// 把专用 Chrome 窗口从屏幕外挪回桌面并置顶，供用户扫码登录 / 过验证码。
export async function showChromeWindow(browser?: Browser): Promise<void> {
  try {
    const target = browser ?? (await connect());
    if (!target) return;
    const session = await target.target().createCDPSession();
    try {
      const { windowId } = (await session.send('Browser.getWindowForTarget')) as { windowId: number };
      await session.send('Browser.setWindowBounds', {
        windowId,
        bounds: { left: 60, top: 60, width: 1180, height: 880, windowState: 'normal' },
      });
    } finally {
      await session.detach().catch(() => undefined);
    }
    logger.info('dedicated chrome brought on screen');
  } catch (error) {
    logger.warn('bring chrome on screen failed', { error: String(error) });
  }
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
// 单次任务也必须有超时：页面卡住时 pageLock 会永远不释放，后面的采集/下载全部排队等死。
const PAGE_TIMEOUT_MS = 120_000;

export function withPage<T>(site: string, fn: (page: Page) => Promise<T>, timeoutMs = PAGE_TIMEOUT_MS): Promise<T> {
  const run = pageLock.then(async () => {
    const browser = await ensureChrome(site);
    const page = await browser.newPage();
    try {
      let timer: NodeJS.Timeout | undefined;
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('page_timeout')), timeoutMs);
      });
      return await Promise.race([fn(page), timeout]).finally(() => {
        if (timer) clearTimeout(timer);
      });
    } finally {
      await page.close().catch(() => undefined);
    }
  });
  pageLock = run.catch(() => undefined);
  return run;
}
