import type { FastifyInstance } from 'fastify';
import type { AccessStatus } from '@shared/types';
import { config } from '../../config';
import { lanAddresses, primaryLanAddress } from '../../net';
import {
  consumePairingCode,
  createPairingCode,
  loadAccess,
  regenerateToken,
  setLanEnabled,
} from '../../access/store';
import { listenHost, localUrl, restartServer } from '../server';
import { z } from 'zod';
import QRCode from 'qrcode';

export function accessStatus(): AccessStatus {
  const access = loadAccess();
  const addresses = lanAddresses();
  const primary = primaryLanAddress();
  return {
    lanEnabled: access.lanEnabled,
    listenHost: listenHost(),
    port: config.port,
    localUrl: localUrl(),
    lanUrls: addresses.map((address) => `http://${address}:${config.port}`),
    primaryLanUrl: primary ? `http://${primary}:${config.port}` : null,
    pairing: access.pairing,
    pairedDevices: access.pairedDevices,
    tokenHint: access.token.slice(0, 6),
  };
}

const lanBody = z.object({ enabled: z.boolean() });
const exchangeBody = z.object({ code: z.string().min(4), label: z.string().max(64).optional() });

export function registerAccess(app: FastifyInstance): void {
  app.get('/api/access/status', async () => accessStatus());

  app.post('/api/access/lan', async (request) => {
    const { enabled } = lanBody.parse(request.body);
    setLanEnabled(enabled);
    const status = accessStatus();
    setTimeout(() => void restartServer(), 50);
    return status;
  });

  app.post('/api/access/token/regenerate', async () => {
    regenerateToken();
    return accessStatus();
  });

  app.post('/api/access/pairing', async () => {
    createPairingCode();
    return accessStatus();
  });

  app.get('/api/access/qr', async () => {
    const access = loadAccess();
    if (!access.pairing || Date.parse(access.pairing.expiresAt) < Date.now()) createPairingCode();
    const status = accessStatus();
    if (!status.primaryLanUrl) return { url: null, dataUrl: null, status };
    const url = `${status.primaryLanUrl}/?pair=${loadAccess().pairing?.code}`;
    const dataUrl = await QRCode.toDataURL(url, { margin: 1, width: 240 });
    return { url, dataUrl, status };
  });

  app.post('/api/pairing/exchange', async (request, reply) => {
    const { code, label } = exchangeBody.parse(request.body);
    const token = consumePairingCode(code, label ?? 'unknown');
    if (!token) return reply.code(403).send({ error: 'invalid_or_expired_code' });
    return { token };
  });
}
