import fs from 'node:fs';
import path from 'node:path';
import { paths } from './config/paths';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const SECRET_KEY = /key|token|secret|cookie|authorization|password/i;

function redact(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redact);
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = SECRET_KEY.test(k) ? '***' : redact(v);
    }
    return out;
  }
  return value;
}

function write(level: LogLevel, msg: string, meta?: unknown): void {
  const entry = {
    ts: new Date().toISOString(),
    level,
    msg,
    ...(meta === undefined ? {} : { meta: redact(meta) }),
  };
  const line = JSON.stringify(entry);
  try {
    fs.appendFileSync(path.join(paths.logs, 'server.log'), `${line}\n`, 'utf8');
  } catch {
    // logging must never break the service
  }
  if (level === 'error') console.error(line);
  else console.log(line);
}

export const logger = {
  debug: (msg: string, meta?: unknown) => write('debug', msg, meta),
  info: (msg: string, meta?: unknown) => write('info', msg, meta),
  warn: (msg: string, meta?: unknown) => write('warn', msg, meta),
  error: (msg: string, meta?: unknown) => write('error', msg, meta),
};
