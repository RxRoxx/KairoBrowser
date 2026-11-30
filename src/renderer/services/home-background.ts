import gaze from '../assets/home/gaze.jpg';
import red from '../assets/home/red.jpg';

const DB_NAME = 'kairobrowser-home';
const LEGACY_DB = 'tradeos-home';
const STORE = 'background';
const KEY = 'image';
const LEGACY_KEY = 'tradeos-home-bg';
const PREFS_KEY = 'kairobrowser-home-prefs';
const LEGACY_PREFS = 'tradeos-home-prefs';

export const HOME_BACKGROUNDS = [
  { id: 'gaze', src: gaze },
  { id: 'red', src: red },
] as const;

export type HomeBackgroundId = (typeof HOME_BACKGROUNDS)[number]['id'];

export interface HomePrefs {
  preset: HomeBackgroundId | null;
  showBrand: boolean;
}

export function homeBackgroundSrc(id: string | null | undefined): string | null {
  return HOME_BACKGROUNDS.find((item) => item.id === id)?.src ?? null;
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
    const preset = homeBackgroundSrc(parsed.preset) ? (parsed.preset as HomeBackgroundId) : null;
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

export async function saveHomeBackground(file: Blob): Promise<string> {
  const db = await openDb();
  const tx = db.transaction(STORE, 'readwrite');
  tx.objectStore(STORE).put(file, KEY);
  await finish(tx);
  db.close();
  try {
    localStorage.removeItem(LEGACY_KEY);
  } catch {
    // The new copy is already stored.
  }
  return URL.createObjectURL(file);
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
  try {
    let blob = await readStoredImage(DB_NAME);
    if (!blob && indexedDB.databases) {
      const known = await indexedDB.databases();
      if (known.some((db) => db.name === LEGACY_DB)) blob = await readStoredImage(LEGACY_DB);
      if (blob) await saveHomeBackground(blob);
    }
    if (blob) return URL.createObjectURL(blob);
  } catch {
    // Fall back to a background saved before this store existed.
  }
  try {
    return localStorage.getItem(LEGACY_KEY);
  } catch {
    return null;
  }
}

export async function clearHomeBackground(): Promise<void> {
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
