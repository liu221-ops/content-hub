import type { FastifyInstance } from 'fastify';
import { chromeSite, isChromeRunning, withPage } from '../../collectors/chrome';
import { openLoginWindow, probeLogin, probeSelfAccount, publishGuidanceDone, type DouyinLoginState } from '../../collectors/douyin/login';
import { resolveChromePath } from '../../env/probe';

export interface ChromeStatus {
  available: boolean;
  running: boolean;
  site: string | null;
  login: DouyinLoginState | null;
  error: string | null;
}

export interface SelfAccount {
  loggedIn: boolean;
  blocked: boolean;
  secUid: string | null;
  nickname: string | null;
  profileUrl: string | null;
  error: string | null;
}

export function registerChrome(app: FastifyInstance): void {
  app.get('/api/chrome/status', async (request): Promise<ChromeStatus> => {
    const probe = (request.query as { probe?: string }).probe === '1';
    const status: ChromeStatus = {
      available: resolveChromePath() !== null,
      running: await isChromeRunning(),
      site: chromeSite(),
      login: null,
      error: null,
    };
    if (!probe) return status;

    try {
      status.login = await withPage('douyin', (page) => probeLogin(page));
      if (status.login.loggedIn) publishGuidanceDone();
    } catch (error) {
      status.error = error instanceof Error ? error.message : String(error);
    }
    return status;
  });

  app.post('/api/chrome/open-login', async () => {
    await openLoginWindow();
    return { ok: true };
  });

  // 读「我自己的账号」：用已登录的专用 Chrome 打开 /user/self，拿到 secUid 与昵称。
  // 拿到 secUid 后就能把主页加进监控，复用现有采集读到自己发布的作品。
  app.get('/api/chrome/self', async (): Promise<SelfAccount> => {
    const result: SelfAccount = {
      loggedIn: false,
      blocked: false,
      secUid: null,
      nickname: null,
      profileUrl: null,
      error: null,
    };
    try {
      const self = await withPage('douyin', (page) => probeSelfAccount(page));
      if (self.loggedIn) publishGuidanceDone();
      return { ...self, error: null };
    } catch (error) {
      result.error = error instanceof Error ? error.message : String(error);
      return result;
    }
  });
}
