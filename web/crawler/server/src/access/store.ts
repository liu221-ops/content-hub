import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { PairedDevice } from '@shared/types';
import { paths } from '../config/paths';

export interface AccessState {
  token: string;
  lanEnabled: boolean;
  pairing: { code: string; expiresAt: string } | null;
  pairedDevices: PairedDevice[];
}

const PAIRING_TTL_MS = 10 * 60 * 1000;
const file = path.join(paths.config, 'access.json');

let state: AccessState | null = null;

function generateToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

function generateCode(): string {
  return String(crypto.randomInt(100_000, 1_000_000));
}

function persist(): void {
  fs.writeFileSync(file, JSON.stringify(state, null, 2), { encoding: 'utf8', mode: 0o600 });
}

export function loadAccess(): AccessState {
  if (state) return state;
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as AccessState;
    state = {
      token: raw.token || generateToken(),
      lanEnabled: Boolean(raw.lanEnabled),
      pairing: raw.pairing ?? null,
      pairedDevices: raw.pairedDevices ?? [],
    };
  } catch {
    state = { token: generateToken(), lanEnabled: false, pairing: null, pairedDevices: [] };
  }
  persist();
  return state;
}

export function verifyToken(candidate: string): boolean {
  const expected = Buffer.from(loadAccess().token);
  const provided = Buffer.from(candidate ?? '');
  return expected.length === provided.length && crypto.timingSafeEqual(expected, provided);
}

export function setLanEnabled(enabled: boolean): AccessState {
  const access = loadAccess();
  access.lanEnabled = enabled;
  persist();
  return access;
}

export function regenerateToken(): AccessState {
  const access = loadAccess();
  access.token = generateToken();
  access.pairing = null;
  access.pairedDevices = [];
  persist();
  return access;
}

export function createPairingCode(): AccessState {
  const access = loadAccess();
  access.pairing = { code: generateCode(), expiresAt: new Date(Date.now() + PAIRING_TTL_MS).toISOString() };
  persist();
  return access;
}

export function consumePairingCode(code: string, label: string): string | null {
  const access = loadAccess();
  if (!access.pairing || access.pairing.code !== code) return null;
  if (Date.parse(access.pairing.expiresAt) < Date.now()) {
    access.pairing = null;
    persist();
    return null;
  }
  access.pairing = null;
  access.pairedDevices.push({
    id: crypto.randomUUID(),
    label: label || 'unknown',
    pairedAt: new Date().toISOString(),
  });
  persist();
  return access.token;
}
