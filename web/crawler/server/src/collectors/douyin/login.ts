import type { Page } from 'puppeteer-core';
import { eventBus } from '../../events';
import { logger } from '../../logger';
import { ensureChrome, showChromeWindow, sleep } from '../chrome';

export interface DouyinLoginState {
  loggedIn: boolean;
  blocked: boolean;
  url: string;
}

const BLOCK_TEXT_PATTERN = /请完成下列验证|安全验证|访问过于频繁|滑动验证|人机验证/;

// In-page scripts are passed as strings so the TypeScript runner cannot inject helpers into the browser context.
const BLOCK_SCRIPT = `(() => {
  const nodes = Array.from(document.querySelectorAll('[id*="captcha"], [class*="captcha"], [data-e2e*="verify"]'))
    .filter((element) => !/nocaptcha/i.test(element.id + ' ' + String(element.className)))
    .filter((element) => {
      const rect = element.getBoundingClientRect();
      return rect.width > 40 && rect.height > 40;
    });
  return {
    text: document.body ? document.body.innerText : '',
    url: location.href,
    hasCaptchaNode: nodes.length > 0,
  };
})()`;

const LOGIN_PANEL_SCRIPT = `Boolean(document.querySelector('[data-e2e="login-panel"], [class*="login-panel"], [id*="login"]'))`;

export async function detectBlock(page: Page): Promise<boolean> {
  const info = (await page.evaluate(BLOCK_SCRIPT)) as { text: string; url: string; hasCaptchaNode: boolean };
  return info.hasCaptchaNode || BLOCK_TEXT_PATTERN.test(info.text) || /verify|captcha|sec_verify/i.test(info.url);
}

const SESSION_COOKIES = ['sessionid', 'sid_tt', 'sessionid_ss'];

export async function hasSessionCookies(page: Page): Promise<boolean> {
  const cookies = await page.cookies('https://www.douyin.com');
  return cookies.some((cookie) => SESSION_COOKIES.includes(cookie.name));
}

export async function probeLogin(page: Page): Promise<DouyinLoginState> {
  await page.goto('https://www.douyin.com/', { waitUntil: 'domcontentloaded', timeout: 30_000 });
  await sleep(1500);

  const hasSession = await hasSessionCookies(page);
  const hasLoginPanel = (await page.evaluate(LOGIN_PANEL_SCRIPT)) as boolean;
  const blocked = await detectBlock(page);

  return {
    loggedIn: hasSession && !hasLoginPanel,
    blocked,
    url: page.url(),
  };
}

export interface DouyinSelfAccount {
  loggedIn: boolean;
  blocked: boolean;
  secUid: string | null;
  nickname: string | null;
  profileUrl: string | null;
}

// 登录后打开 /user/self，抖音会跳到 /user/<sec_uid>；跳转失败时再从页面内嵌状态里兜底找一次。
const SELF_FALLBACK_SCRIPT = `(() => {
  const html = document.documentElement ? document.documentElement.innerHTML : '';
  const match = html.match(/"sec_uid"\\s*:\\s*"([\\w-]+)"/);
  return match ? match[1] : null;
})()`;

const SELF_NAME_SCRIPT = `(() => {
  const pick = (selectors) => {
    for (const selector of selectors) {
      const element = document.querySelector(selector);
      const text = element && element.textContent ? element.textContent.trim() : '';
      if (text) return text;
    }
    return null;
  };
  const avatar = document.querySelector('[data-e2e="user-info"] img[alt]');
  return (
    pick(['[data-e2e="user-info"] h1', '[data-e2e="user-info"] [class*="nickname"]']) ||
    (avatar ? avatar.getAttribute('alt') : null)
  );
})()`;

export async function probeSelfAccount(page: Page): Promise<DouyinSelfAccount> {
  const state = await probeLogin(page);
  if (!state.loggedIn) {
    return { loggedIn: false, blocked: state.blocked, secUid: null, nickname: null, profileUrl: null };
  }

  await page.goto('https://www.douyin.com/user/self', { waitUntil: 'domcontentloaded', timeout: 45_000 });

  let secUid: string | null = null;
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const match = page.url().match(/\/user\/([\w-]+)/);
    if (match && match[1] !== 'self') {
      secUid = match[1];
      break;
    }
    await sleep(700);
  }
  if (!secUid) {
    try {
      secUid = (await page.evaluate(SELF_FALLBACK_SCRIPT)) as string | null;
    } catch {
      secUid = null;
    }
  }

  const blocked = await detectBlock(page);
  let nickname: string | null = null;
  try {
    nickname = (await page.evaluate(SELF_NAME_SCRIPT)) as string | null;
  } catch {
    nickname = null;
  }

  logger.info('probe self account', { secUid, nickname, blocked });
  return {
    loggedIn: true,
    blocked,
    secUid,
    nickname,
    profileUrl: secUid ? `https://www.douyin.com/user/${secUid}` : null,
  };
}

export async function openLoginWindow(): Promise<void> {
  const browser = await ensureChrome('douyin', { visible: true });
  const page = await browser.newPage();
  await page.goto('https://www.douyin.com/', { waitUntil: 'domcontentloaded', timeout: 30_000 });
  await page.bringToFront();
  // 专用窗口平时在屏幕外，登录时必须拉回桌面，否则用户看不到扫码页
  await showChromeWindow(browser);
  logger.info('opened host login window');
  eventBus.publish({
    type: 'host.guidance',
    ts: new Date().toISOString(),
    action: 'douyin-login',
    message: '已在宿主机打开专用 Chrome 窗口，请在窗口内完成扫码登录。',
    status: 'waiting',
  });
}

export function publishGuidanceDone(): void {
  eventBus.publish({
    type: 'host.guidance',
    ts: new Date().toISOString(),
    action: 'douyin-login',
    message: '登录已完成',
    status: 'done',
  });
}

export function publishBlockGuidance(): void {
  // 验证码/风控页只存在于屏幕外的专用窗口，用户看不到就没法处理，先把它拉到桌面
  void showChromeWindow();
  eventBus.publish({
    type: 'host.guidance',
    ts: new Date().toISOString(),
    action: 'douyin-verify',
    message: '检测到验证码或风控页面，请在宿主机的专用 Chrome 窗口完成验证；采集队列已暂停。',
    status: 'waiting',
  });
}
