export type ThemeMode = 'light' | 'dark' | 'system';
export type AccentKey = 'blue' | 'violet' | 'teal' | 'orange';

export const themeOptions: { key: ThemeMode; label: string; desc: string; icon: string }[] = [
  { key: 'light', label: '浅色', desc: '白底，适合白天', icon: '☀' },
  { key: 'dark', label: '深色', desc: '深底，降低亮度', icon: '☾' },
  { key: 'system', label: '跟随系统', desc: '按系统外观切换', icon: '⌘' },
];

export const accentOptions: { key: AccentKey; label: string; rgb: string; softRgb: string; swatch: string }[] = [
  { key: 'blue', label: '品牌蓝', rgb: '93 127 255', softRgb: '125 160 255', swatch: '#5d7fff' },
  { key: 'violet', label: '创意紫', rgb: '139 92 246', softRgb: '167 139 250', swatch: '#8b5cf6' },
  { key: 'teal', label: '青绿', rgb: '13 148 136', softRgb: '45 212 191', swatch: '#0d9488' },
  { key: 'orange', label: '活力橙', rgb: '234 88 12', softRgb: '251 146 60', swatch: '#ea580c' },
];

const MODE_KEY = 'content-hub-theme-mode';
const ACCENT_KEY = 'content-hub-theme-accent';

export function readTheme(): { mode: ThemeMode; accent: AccentKey } {
  try {
    const mode = window.localStorage.getItem(MODE_KEY);
    const accent = window.localStorage.getItem(ACCENT_KEY);
    return {
      mode: mode === 'light' || mode === 'dark' || mode === 'system' ? mode : 'light',
      accent: accentOptions.some((item) => item.key === accent) ? accent as AccentKey : 'blue',
    };
  } catch {
    return { mode: 'light', accent: 'blue' };
  }
}

export function saveTheme(mode: ThemeMode, accent: AccentKey) {
  try {
    window.localStorage.setItem(MODE_KEY, mode);
    window.localStorage.setItem(ACCENT_KEY, accent);
  } catch {
    // 隐私模式等场景忽略写入失败
  }
}

export function resolveTheme(mode: ThemeMode): 'light' | 'dark' {
  if (mode === 'system') {
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return mode;
}

export function applyTheme(mode: ThemeMode, accent: AccentKey) {
  const resolved = resolveTheme(mode);
  document.documentElement.dataset.theme = resolved;
  const option = accentOptions.find((item) => item.key === accent) ?? accentOptions[0];
  document.documentElement.style.setProperty('--brand', option.rgb);
  document.documentElement.style.setProperty('--brand-soft', option.softRgb);
}
