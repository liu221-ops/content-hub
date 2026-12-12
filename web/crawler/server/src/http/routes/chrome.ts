import type { FastifyInstance } from 'fastify';
import { chromeSite, isChromeRunning, withPage } from '../../collectors/chrome';
import { openLoginWindow, probeLogin, publishGuidanceDone, type DouyinLoginState } from '../../collectors/douyin/login';
import { resolveChromePath } from '../../env/probe';

export interface ChromeStatus {
  available: boolean;
  running: boolean;
  site: string | null;
  login: DouyinLoginState | null;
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
}
