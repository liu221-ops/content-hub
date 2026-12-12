import type { MonitoringPolicy } from '@shared/types';
import { expireMonitoring, getSetting, setSetting } from '../db/repo';

const KEYS = {
  windowDays: 'monitor_window_days',
  defaultPerDay: 'detail_freq_default_per_day',
  risingPerDay: 'detail_freq_rising_per_day',
  hotPerDay: 'detail_freq_hot_per_day',
} as const;

export const DEFAULT_POLICY: MonitoringPolicy = {
  windowDays: 7,
  defaultPerDay: 1,
  risingPerDay: 2,
  hotPerDay: 4,
};

function numberSetting(key: string, fallback: number): number {
  const stored = Number(getSetting(key));
  return Number.isFinite(stored) && stored > 0 ? stored : fallback;
}

export function monitoringPolicy(): MonitoringPolicy {
  return {
    windowDays: numberSetting(KEYS.windowDays, DEFAULT_POLICY.windowDays),
    defaultPerDay: numberSetting(KEYS.defaultPerDay, DEFAULT_POLICY.defaultPerDay),
    risingPerDay: numberSetting(KEYS.risingPerDay, DEFAULT_POLICY.risingPerDay),
    hotPerDay: numberSetting(KEYS.hotPerDay, DEFAULT_POLICY.hotPerDay),
  };
}

export function setMonitoringPolicy(patch: Partial<MonitoringPolicy>): MonitoringPolicy {
  const current = monitoringPolicy();
  const next = { ...current, ...patch };
  setSetting(KEYS.windowDays, String(next.windowDays));
  setSetting(KEYS.defaultPerDay, String(next.defaultPerDay));
  setSetting(KEYS.risingPerDay, String(next.risingPerDay));
  setSetting(KEYS.hotPerDay, String(next.hotPerDay));
  return next;
}

export function expireDueMonitoring(now = Date.now()): number {
  const cutoff = new Date(now - monitoringPolicy().windowDays * 86_400_000).toISOString();
  return expireMonitoring(cutoff);
}
