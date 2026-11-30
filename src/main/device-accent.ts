import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const FALLBACK = '#d09db0';

/** Accent from the Omarchy theme currently applied on this machine. */
export function readDeviceAccent(): string {
  const themeFile = path.join(
    os.homedir(),
    '.local/state/omarchy/current/theme/colors.toml',
  );
  try {
    const text = fs.readFileSync(themeFile, 'utf8');
    const match = text.match(/^accent\s*=\s*"?(#[0-9a-fA-F]{6})"?/m);
    if (match) return match[1].toLowerCase();
  } catch {
    // Theme file is missing outside Omarchy.
  }
  return FALLBACK;
}
