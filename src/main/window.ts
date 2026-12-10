import { BrowserWindow, Menu, type Session } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { getSecureWebPreferences } from './security';

function windowIcon(): string | undefined {
  const candidates = [
    path.join(process.resourcesPath, 'icon.png'),
    path.join(process.cwd(), 'assets/icon.png'),
    path.join(__dirname, '../../assets/icon.png'),
  ];
  return candidates.find((file) => fs.existsSync(file));
}

/** Solid chrome vs desktop show-through. Window is created with transparent:true. */
export function applyWindowGlass(win: BrowserWindow, glass: boolean, solid: string): void {
  if (win.isDestroyed()) return;
  if (glass) {
    win.setBackgroundColor('#00000000');
    if (process.platform === 'darwin') {
      try {
        win.setVibrancy('under-window');
      } catch {
        /* older Electron */
      }
    } else if (process.platform === 'win32') {
      try {
        win.setBackgroundMaterial('acrylic');
      } catch {
        /* unsupported */
      }
    }
    return;
  }
  if (process.platform === 'darwin') {
    try {
      win.setVibrancy(null);
    } catch {
      /* ignore */
    }
  } else if (process.platform === 'win32') {
    try {
      win.setBackgroundMaterial('none');
    } catch {
      /* ignore */
    }
  }
  win.setBackgroundColor(solid);
}

export function createMainWindow(options?: {
  incognito?: boolean;
  fresh?: boolean;
  ses?: Session;
  openUrl?: string;
}): BrowserWindow {
  const incognito = options?.incognito ?? false;
  const fresh = options?.fresh ?? false;
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 640,
    // Always transparent at create time so Customize → Transparent can show the desktop.
    transparent: true,
    backgroundColor: '#101010',
    hasShadow: true,
    title: incognito ? 'KairoBrowser — Incognito' : 'KairoBrowser',
    icon: windowIcon(),
    autoHideMenuBar: true,
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    trafficLightPosition: { x: 14, y: 14 },
    show: false,
    webPreferences: getSecureWebPreferences(
      path.join(__dirname, 'preload.cjs'),
      options?.ses,
    ),
  });

  win.once('ready-to-show', () => {
    win.show();
  });

  const query: Record<string, string> = {};
  if (incognito) query.incognito = '1';
  if (fresh && !incognito) {
    query.fresh = '1';
    query.wid = String(Date.now());
  }
  if (options?.openUrl && /^https?:\/\//i.test(options.openUrl)) {
    query.open = options.openUrl;
  }

  if (MAIN_WINDOW_VITE_DEV_SERVER_URL) {
    const url = new URL(MAIN_WINDOW_VITE_DEV_SERVER_URL);
    for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
    void win.loadURL(url.toString());
  } else {
    void win.loadFile(
      path.join(__dirname, `../renderer/${MAIN_WINDOW_VITE_NAME}/index.html`),
      Object.keys(query).length ? { query } : undefined,
    );
  }

  Menu.setApplicationMenu(null);

  return win;
}
