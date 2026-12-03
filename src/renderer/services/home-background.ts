import gaze from '../assets/home/gaze.webp';
import gazeThumb from '../assets/home/gaze-thumb.webp';
import red from '../assets/home/red.webp';
import redThumb from '../assets/home/red-thumb.webp';

const DB_NAME = 'kairobrowser-home';
const LEGACY_DB = 'tradeos-home';
const STORE = 'background';
const KEY = 'image';
const LEGACY_KEY = 'tradeos-home-bg';
const PREFS_KEY = 'kairobrowser-home-prefs';
const LEGACY_PREFS = 'tradeos-home-prefs';

/** Cap custom photos at 1080p WebP so home stays fast. */
const MAX_EDGE = 1920;
const MAX_BYTES = 350_000;

/** Thumbs for the customize grid; full presets are already ~50KB WebP. */
export const HOME_BACKGROUNDS = [
  { id: 'gaze', src: gaze, thumb: gazeThumb },
  { id: 'red', src: red, thumb: redThumb },
] as const;

export type HomeBackgroundId = (typeof HOME_BACKGROUNDS)[number]['id'];

/** Keep the custom blob URL alive across home remounts (new tabs). */
let customCache: { url: string; size: number } | null = null;

export function loadPresetBackground(id: HomeBackgroundId): string {
  return HOME_BACKGROUNDS.find((item) => item.id === id)?.src ?? gaze;
}

export function homeBackgroundThumb(id: string | null | undefined): string | null {
  return HOME_BACKGROUNDS.find((item) => item.id === id)?.thumb ?? null;
}

export function isHomeBackgroundId(value: unknown): value is HomeBackgroundId {
  return value === 'gaze' || value === 'red';
}

export interface HomePrefs {
  preset: HomeBackgroundId | null;
  showBrand: boolean;
}

export function readHomePrefs(): HomePrefs {
  try {
    let raw = localStorage.getItem(PREFS_KEY);
    if (!raw) {
      raw = localStorage.getItem(LEGACY_PREFS);
      if (raw) localStorage.setItem(PREFS_KEY, raw);
    }
    if (!raw) return { preset: null, showBrand: true };
    const parsed = JSON.parse(raw) as Partial<HomePrefs>;
    const preset = isHomeBackgroundId(parsed.preset) ? parsed.preset : null;
    return { preset, showBrand: parsed.showBrand !== false };
  } catch {
    return { preset: null, showBrand: true };
  }
}

export function writeHomePrefs(next: HomePrefs): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(next));
  } catch {
    // The choice still applies for this session.
  }
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) {
        request.result.createObjectStore(STORE);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('indexedDB'));
  });
}

function finish(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('indexedDB'));
    tx.onabort = () => reject(tx.error ?? new Error('indexedDB'));
  });
}

async function writeBlob(blob: Blob): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE, 'readwrite');
  tx.objectStore(STORE).put(blob, KEY);
  await finish(tx);
  db.close();
}

/** Downscale custom uploads to 1080p WebP. */
export async function compressHomeImage(
  file: Blob,
  maxEdge = MAX_EDGE,
  quality = 0.72,
): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.drawImage(bitmap, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((next) => resolve(next), 'image/webp', quality);
    });
    return blob ?? file;
  } finally {
    bitmap.close();
  }
}

function needsCompress(blob: Blob): boolean {
  if (blob.size > MAX_BYTES) return true;
  if (blob.type && blob.type !== 'image/webp') return true;
  return false;
}

function rememberCustom(blob: Blob): string {
  if (customCache) URL.revokeObjectURL(customCache.url);
  const url = URL.createObjectURL(blob);
  customCache = { url, size: blob.size };
  return url;
}

export async function saveHomeBackground(file: Blob): Promise<string> {
  const slim = await compressHomeImage(file);
  await writeBlob(slim);
  try {
    localStorage.removeItem(LEGACY_KEY);
  } catch {
    // The new copy is already stored.
  }
  return rememberCustom(slim);
}

function readStoredImage(name: string): Promise<Blob | null> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => {
      if (name === DB_NAME && !request.result.objectStoreNames.contains(STORE)) {
        request.result.createObjectStore(STORE);
      }
    };
    request.onerror = () => reject(request.error ?? new Error('indexedDB'));
    request.onsuccess = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.close();
        resolve(null);
        return;
      }
      const tx = db.transaction(STORE, 'readonly');
      const get = tx.objectStore(STORE).get(KEY);
      get.onsuccess = () => {
        const value: unknown = get.result;
        db.close();
        resolve(value instanceof Blob ? value : null);
      };
      get.onerror = () => {
        db.close();
        reject(get.error ?? new Error('indexedDB'));
      };
    };
  });
}

export async function loadHomeBackground(): Promise<string | null> {
  if (customCache) return customCache.url;

  try {
    let blob = await readStoredImage(DB_NAME);
    if (!blob && indexedDB.databases) {
      const known = await indexedDB.databases();
      if (known.some((db) => db.name === LEGACY_DB)) blob = await readStoredImage(LEGACY_DB);
    }
    if (!blob) {
      try {
        return localStorage.getItem(LEGACY_KEY);
      } catch {
        return null;
      }
    }

    // Old phone photos were stored raw and freeze home on decode. Shrink once.
    if (needsCompress(blob)) {
      blob = await compressHomeImage(blob);
      try {
        await writeBlob(blob);
      } catch {
        // Still use the slim blob in memory even if rewrite fails.
      }
    }

    return rememberCustom(blob);
  } catch {
    try {
      return localStorage.getItem(LEGACY_KEY);
    } catch {
      return null;
    }
  }
}

export async function clearHomeBackground(): Promise<void> {
  if (customCache) {
    URL.revokeObjectURL(customCache.url);
    customCache = null;
  }
  try {
    const db = await openDb();
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(KEY);
    await finish(tx);
    db.close();
  } catch {
    // Clearing the visible image still matters if storage is unavailable.
  }
  try {
    localStorage.removeItem(LEGACY_KEY);
  } catch {
    // Ignore storage failures.
  }
}
