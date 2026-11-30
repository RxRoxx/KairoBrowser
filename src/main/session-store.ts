import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type { SessionSnapshot } from '../shared/types';

function sessionPath(name: string): string {
  return path.join(app.getPath('userData'), name);
}

function currentSessionPath(): string {
  return sessionPath('kairobrowser-session.json');
}

function readableSessionPath(): string {
  const next = currentSessionPath();
  if (fs.existsSync(next)) return next;
  const previous = sessionPath('tradeos-session.json');
  if (fs.existsSync(previous)) return previous;
  return next;
}

export function saveSession(snapshot: SessionSnapshot): void {
  const file = currentSessionPath();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(snapshot, null, 2), 'utf8');
}

export function loadSession(): SessionSnapshot | null {
  const file = readableSessionPath();
  try {
    if (!fs.existsSync(file)) return null;
    const raw = fs.readFileSync(file, 'utf8');
    const data = JSON.parse(raw) as SessionSnapshot;
    if (data?.version !== 1) return null;
    return data;
  } catch {
    return null;
  }
}
