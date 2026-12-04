import { app, type WebContents } from 'electron';
import { IpcChannels } from '../shared/channels';
import { matchShortcut, type ShortcutId } from '../shared/shortcuts';
import { windowOwning } from './window-owner';

const MAIN_ONLY = new Set<ShortcutId>(['quit', 'close-window']);

function pageIsLoading(contents: WebContents): boolean {
  return !contents.isDestroyed() && contents.isLoading();
}

export function installShortcutRelay(): void {
  app.on('web-contents-created', (_event, contents) => {
    contents.on('before-input-event', (event, input) => {
      if (input.type !== 'keyDown') return;
      const id = matchShortcut({
        key: input.key,
        ctrl: input.control || input.meta,
        shift: input.shift,
        alt: input.alt,
        repeat: input.isAutoRepeat,
      });
      if (!id) return;
      const win = windowOwning(contents);
      if (!win || win.isDestroyed()) return;
      if (id === 'stop' && !pageIsLoading(contents)) return;
      event.preventDefault();
      if (id === 'quit') {
        app.quit();
        return;
      }
      if (id === 'close-window') {
        win.close();
        return;
      }
      if (MAIN_ONLY.has(id)) return;
      win.webContents.send(IpcChannels.SHORTCUT, id);
    });
  });
}
