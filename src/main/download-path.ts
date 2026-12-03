import { app, type WebContents } from 'electron';
import fs from 'node:fs';
import path from 'node:path';

const askSave = new WeakSet<WebContents>();

export function askWhereNext(contents: WebContents): void {
  askSave.add(contents);
}

export function consumeAskWhere(contents: WebContents): boolean {
  if (!askSave.has(contents)) return false;
  askSave.delete(contents);
  return true;
}

export function downloadPath(filename: string): string {
  const dir = app.getPath('downloads');
  const clean = filename.replace(/[/\\?%*:|"<>]/g, ' ').replace(/\s+/g, ' ').trim() || 'download';
  const ext = path.extname(clean);
  const base = path.basename(clean, ext);
  let target = path.join(dir, clean);
  let count = 1;
  while (fs.existsSync(target)) {
    target = path.join(dir, `${base} (${count})${ext}`);
    count += 1;
  }
  return target;
}
