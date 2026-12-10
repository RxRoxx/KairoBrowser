import { useSyncExternalStore } from 'react';

export interface ThemeColor {
  id: string;
  accent: string;
}

export const THEME_COLORS: ThemeColor[] = [
  { id: 'gray', accent: '#9aa0a6' },
  { id: 'blue', accent: '#8eb4ff' },
  { id: 'teal', accent: '#6fd3c4' },
  { id: 'green', accent: '#8ed39a' },
  { id: 'sand', accent: '#e2dac5' },
  { id: 'orange', accent: '#e3a56b' },
  { id: 'rose', accent: '#e08a9a' },
  { id: 'pink', accent: '#d09db0' },
  { id: 'purple', accent: '#b9a2e0' },
  { id: 'red', accent: '#e07d72' },
  { id: 'indigo', accent: '#939ad4' },
  { id: 'gold', accent: '#d4c48a' },
];

export type ThemeMode = 'default' | 'color' | 'device';
export type CornerStyle = 'sharp' | 'round';

export interface ThemeState {
  mode: ThemeMode;
  colorId: string | null;
  accent: string | null;
  corners: CornerStyle;
}

const STORAGE_KEY = 'kairobrowser-theme';
const LEGACY_THEME_KEY = 'tradeos-theme';

const listeners = new Set<() => void>();

function cornerStyle(value: unknown): CornerStyle {
  return value === 'round' ? 'round' : 'sharp';
}

function defaultTheme(corners: CornerStyle = 'sharp'): ThemeState {
  return { mode: 'default', colorId: null, accent: null, corners };
}

function readStored(): ThemeState {
  try {
    let raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      raw = localStorage.getItem(LEGACY_THEME_KEY);
      if (raw) localStorage.setItem(STORAGE_KEY, raw);
    }
    if (!raw) return defaultTheme();
    const parsed = JSON.parse(raw) as Partial<ThemeState>;
    const corners = cornerStyle(parsed.corners);
    if (
      parsed.mode === 'color' &&
      parsed.accent &&
      parsed.accent.toLowerCase() !== '#ffffff' &&
      parsed.colorId !== 'white'
    ) {
      return { mode: 'color', colorId: parsed.colorId ?? null, accent: parsed.accent, corners };
    }
    if (parsed.mode === 'device' && parsed.accent) {
      return { mode: 'device', colorId: null, accent: parsed.accent, corners };
    }
    return defaultTheme(corners);
  } catch {
    // Ignore a broken saved theme.
  }
  return defaultTheme();
}

let state: ThemeState = readStored();

function emit(): void {
  for (const listener of listeners) listener();
}

function persist(next: ThemeState): void {
  state = next;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // The color still applies for this session.
  }
  applyTheme(next);
  emit();
}

export function getTheme(): ThemeState {
  return state;
}

export function subscribeTheme(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useTheme(): ThemeState {
  return useSyncExternalStore(subscribeTheme, getTheme, getTheme);
}

export function setThemeColor(color: ThemeColor): void {
  persist({ mode: 'color', colorId: color.id, accent: color.accent, corners: state.corners });
}

export function setDeviceTheme(accent: string): void {
  persist({ mode: 'device', colorId: null, accent, corners: state.corners });
}

export function resetTheme(): void {
  persist(defaultTheme(state.corners));
}

export function setCornerStyle(corners: CornerStyle): void {
  persist({ ...state, corners });
}

function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!match) return null;
  const value = match[1];
  return {
    r: Number.parseInt(value.slice(0, 2), 16),
    g: Number.parseInt(value.slice(2, 4), 16),
    b: Number.parseInt(value.slice(4, 6), 16),
  };
}

export function mixHex(from: string, to: string, amount: number): string {
  const a = hexToRgb(from);
  const b = hexToRgb(to);
  if (!a || !b) return from;
  const channel = (start: number, end: number) =>
    Math.round(start + (end - start) * amount)
      .toString(16)
      .padStart(2, '0');
  return `#${channel(a.r, b.r)}${channel(a.g, b.g)}${channel(a.b, b.b)}`;
}

const GRAY_SURFACE_0 = '#101010';
const GRAY_SURFACE_1 = '#141414';

function paint(name: string, value: string): void {
  document.documentElement.style.setProperty(name, value);
}

function clearPaint(names: string[]): void {
  for (const name of names) document.documentElement.style.removeProperty(name);
}

const THEME_VARS = [
  '--color-surface-0',
  '--color-surface-1',
  '--color-surface-2',
  '--color-surface-3',
  '--color-surface-4',
  '--color-line',
  '--color-line-soft',
  '--color-ink',
  '--color-ink-soft',
  '--color-ink-faint',
  '--color-accent',
  '--color-accent-dim',
  '--color-accent-glow',
];

/** Matches `--kairo-frame-inset` when Round is on in Customize. Gap around the page card. */
export const ROUND_FRAME_INSET = 10;
/** Matches `--kairo-frame-radius` when Round is on in Customize. */
export const ROUND_FRAME_RADIUS = 16;

function windowTransparent(): boolean {
  return document.documentElement.dataset.transparent === '1';
}

function pushNativeChrome(surface0: string, surface1: string, frameInset = 0): void {
  const glass = windowTransparent();
  void import('./services/ipc').then(({ getApi }) => {
    void getApi().setChromeColor(surface0, surface1, frameInset, glass);
  });
}

/** Keep Customize → Transparent in sync with the native window + CSS. */
export function setWindowTransparent(on: boolean): void {
  document.documentElement.dataset.transparent = on ? '1' : '0';
  applyTheme(state);
}

export function inkOn(accent: string): string {
  const rgb = hexToRgb(accent);
  if (!rgb) return '#111111';
  const luma = (rgb.r * 299 + rgb.g * 587 + rgb.b * 114) / 1000;
  return luma > 170 ? '#16171a' : '#f7f7f7';
}

const LIGHT_INK = '#f7f7f8';

/** White text and icons, warmed with the theme so they are not flat gray. */
function inkColors(accent: string): { ink: string; soft: string; faint: string } {
  return {
    ink: mixHex(accent, LIGHT_INK, 0.94),
    soft: mixHex(accent, LIGHT_INK, 0.84),
    faint: mixHex(accent, LIGHT_INK, 0.72),
  };
}

export function applyTheme(theme: ThemeState): void {
  document.documentElement.dataset.corners = theme.corners === 'round' ? 'round' : 'sharp';
  const frameInset = theme.corners === 'round' ? ROUND_FRAME_INSET : 0;
  const accent = theme.mode === 'default' ? null : theme.accent;
  if (!accent || accent.toLowerCase() === '#ffffff') {
    clearPaint(THEME_VARS);
    // Round gutters / radius cutouts use chrome (surface-1), not pure black.
    const chrome = frameInset > 0 ? GRAY_SURFACE_1 : GRAY_SURFACE_0;
    pushNativeChrome(chrome, GRAY_SURFACE_1, frameInset);
    return;
  }

  const surface0 = mixHex('#09080a', accent, 0.5);
  const surface1 = mixHex('#100e12', accent, 0.64);
  const surface2 = mixHex('#161216', accent, 0.7);
  const surface3 = mixHex('#1e181e', accent, 0.76);
  const surface4 = mixHex('#282028', accent, 0.82);
  const line = mixHex('#322830', accent, 0.62);
  const lineSoft = mixHex('#241c22', accent, 0.55);
  const rgb = hexToRgb(accent);

  paint('--color-surface-0', surface0);
  paint('--color-surface-1', surface1);
  paint('--color-surface-2', surface2);
  paint('--color-surface-3', surface3);
  paint('--color-surface-4', surface4);
  paint('--color-line', line);
  paint('--color-line-soft', lineSoft);
  const ink = inkColors(accent);
  paint('--color-ink', ink.ink);
  paint('--color-ink-soft', ink.soft);
  paint('--color-ink-faint', ink.faint);
  paint('--color-accent', accent);
  paint('--color-accent-dim', mixHex(surface1, accent, 0.4));
  paint(
    '--color-accent-glow',
    rgb ? `rgb(${rgb.r} ${rgb.g} ${rgb.b} / 0.24)` : 'rgb(255 255 255 / 0.14)',
  );
  // Window bg fills Round gutters + page corner cutouts — match theme chrome.
  pushNativeChrome(frameInset > 0 ? surface1 : surface0, surface1, frameInset);
}

window.addEventListener('storage', (event) => {
  if (event.key !== STORAGE_KEY) return;
  state = readStored();
  applyTheme(state);
  emit();
});

applyTheme(state);
