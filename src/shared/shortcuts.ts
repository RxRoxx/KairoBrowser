export type ShortcutId =
  | 'new-tab'
  | 'close-tab'
  | 'reopen-tab'
  | 'next-tab'
  | 'previous-tab'
  | 'tab-1'
  | 'tab-2'
  | 'tab-3'
  | 'tab-4'
  | 'tab-5'
  | 'tab-6'
  | 'tab-7'
  | 'tab-8'
  | 'last-tab'
  | 'new-window'
  | 'incognito'
  | 'close-window'
  | 'quit'
  | 'back'
  | 'forward'
  | 'reload'
  | 'reload-hard'
  | 'stop'
  | 'home'
  | 'focus-address'
  | 'search'
  | 'history'
  | 'downloads'
  | 'clear-data'
  | 'bookmark'
  | 'bookmarks-bar'
  | 'bookmarks'
  | 'find'
  | 'find-next'
  | 'find-prev'
  | 'print'
  | 'save'
  | 'source'
  | 'split'
  | 'zoom-in'
  | 'zoom-out'
  | 'zoom-reset'
  | 'fullscreen'
  | 'devtools'
  | 'console'
  | 'inspect'
  | 'copy-url'
  | 'sidebar'
  | 'workspace-1'
  | 'workspace-2'
  | 'workspace-3'
  | 'workspace-4';

export interface ShortcutRow {
  id: ShortcutId;
  label: string;
  group: string;
  keys: string;
}

/** Default chords shown on the settings page. Order is the page order. */
export const SHORTCUTS: ShortcutRow[] = [
  { id: 'new-tab', group: 'Tabs and windows', label: 'New tab', keys: 'Ctrl+T' },
  { id: 'close-tab', group: 'Tabs and windows', label: 'Close tab', keys: 'Ctrl+W' },
  { id: 'reopen-tab', group: 'Tabs and windows', label: 'Reopen closed tab', keys: 'Ctrl+Shift+T' },
  { id: 'next-tab', group: 'Tabs and windows', label: 'Next tab', keys: 'Ctrl+Tab' },
  { id: 'previous-tab', group: 'Tabs and windows', label: 'Previous tab', keys: 'Ctrl+Shift+Tab' },
  { id: 'tab-1', group: 'Tabs and windows', label: 'Go to tab 1', keys: 'Ctrl+1' },
  { id: 'tab-2', group: 'Tabs and windows', label: 'Go to tab 2', keys: 'Ctrl+2' },
  { id: 'tab-3', group: 'Tabs and windows', label: 'Go to tab 3', keys: 'Ctrl+3' },
  { id: 'tab-4', group: 'Tabs and windows', label: 'Go to tab 4', keys: 'Ctrl+4' },
  { id: 'tab-5', group: 'Tabs and windows', label: 'Go to tab 5', keys: 'Ctrl+5' },
  { id: 'tab-6', group: 'Tabs and windows', label: 'Go to tab 6', keys: 'Ctrl+6' },
  { id: 'tab-7', group: 'Tabs and windows', label: 'Go to tab 7', keys: 'Ctrl+7' },
  { id: 'tab-8', group: 'Tabs and windows', label: 'Go to tab 8', keys: 'Ctrl+8' },
  { id: 'last-tab', group: 'Tabs and windows', label: 'Go to last tab', keys: 'Ctrl+9' },
  { id: 'new-window', group: 'Tabs and windows', label: 'New window', keys: 'Ctrl+N' },
  { id: 'incognito', group: 'Tabs and windows', label: 'New incognito window', keys: 'Ctrl+Shift+N' },
  { id: 'close-window', group: 'Tabs and windows', label: 'Close window', keys: 'Ctrl+Shift+W' },
  { id: 'quit', group: 'Tabs and windows', label: 'Quit', keys: 'Ctrl+Q' },
  { id: 'workspace-1', group: 'Tabs and windows', label: 'Tabs workspace', keys: 'Ctrl+Alt+1' },
  { id: 'workspace-2', group: 'Tabs and windows', label: 'Wallet workspace', keys: 'Ctrl+Alt+2' },
  { id: 'workspace-3', group: 'Tabs and windows', label: 'Research workspace', keys: 'Ctrl+Alt+3' },
  { id: 'workspace-4', group: 'Tabs and windows', label: 'Social workspace', keys: 'Ctrl+Alt+4' },
  { id: 'back', group: 'Navigation', label: 'Back', keys: 'Alt+Left' },
  { id: 'forward', group: 'Navigation', label: 'Forward', keys: 'Alt+Right' },
  { id: 'reload', group: 'Navigation', label: 'Reload', keys: 'Ctrl+R' },
  { id: 'reload-hard', group: 'Navigation', label: 'Reload, ignoring cache', keys: 'Ctrl+Shift+R' },
  { id: 'stop', group: 'Navigation', label: 'Stop', keys: 'Esc' },
  { id: 'home', group: 'Navigation', label: 'Home', keys: 'Alt+Home' },
  { id: 'focus-address', group: 'Address bar', label: 'Focus address bar', keys: 'Ctrl+L' },
  { id: 'search', group: 'Address bar', label: 'Search', keys: 'Ctrl+K' },
  { id: 'bookmark', group: 'Bookmarks', label: 'Bookmark this tab', keys: 'Ctrl+D' },
  { id: 'bookmarks-bar', group: 'Bookmarks', label: 'Show bookmarks bar', keys: 'Ctrl+Shift+B' },
  { id: 'bookmarks', group: 'Bookmarks', label: 'Bookmarks', keys: 'Ctrl+Shift+O' },
  { id: 'sidebar', group: 'Bookmarks', label: 'Toggle sidebar', keys: 'Ctrl+B' },
  { id: 'history', group: 'History', label: 'History', keys: 'Ctrl+H' },
  { id: 'downloads', group: 'History', label: 'Downloads', keys: 'Ctrl+J' },
  { id: 'clear-data', group: 'History', label: 'Delete browsing data', keys: 'Ctrl+Shift+Delete' },
  { id: 'find', group: 'Page', label: 'Find', keys: 'Ctrl+F' },
  { id: 'find-next', group: 'Page', label: 'Find next', keys: 'Ctrl+G' },
  { id: 'find-prev', group: 'Page', label: 'Find previous', keys: 'Ctrl+Shift+G' },
  { id: 'print', group: 'Page', label: 'Print', keys: 'Ctrl+P' },
  { id: 'save', group: 'Page', label: 'Save page', keys: 'Ctrl+S' },
  { id: 'source', group: 'Page', label: 'View page source', keys: 'Ctrl+U' },
  { id: 'split', group: 'Page', label: 'Split view', keys: 'Ctrl+\\' },
  { id: 'zoom-in', group: 'Zoom', label: 'Zoom in', keys: 'Ctrl+Plus' },
  { id: 'zoom-out', group: 'Zoom', label: 'Zoom out', keys: 'Ctrl+Minus' },
  { id: 'zoom-reset', group: 'Zoom', label: 'Reset zoom', keys: 'Ctrl+0' },
  { id: 'fullscreen', group: 'Zoom', label: 'Full screen', keys: 'F11' },
  { id: 'devtools', group: 'Developer', label: 'Developer tools', keys: 'Ctrl+Shift+I' },
  { id: 'console', group: 'Developer', label: 'JavaScript console', keys: 'Ctrl+Shift+J' },
  { id: 'inspect', group: 'Developer', label: 'Inspect', keys: 'Ctrl+Shift+E' },
  { id: 'copy-url', group: 'Developer', label: 'Copy link', keys: 'Ctrl+Shift+C' },
];

export interface KeyChord {
  key: string;
  ctrl: boolean;
  shift: boolean;
  alt: boolean;
  repeat?: boolean;
}

interface Binding {
  id: ShortcutId;
  key: string;
  ctrl: boolean;
  shift: boolean;
  alt: boolean;
}

const BINDINGS: Binding[] = [
  { id: 'reopen-tab', key: 't', ctrl: true, shift: true, alt: false },
  { id: 'new-tab', key: 't', ctrl: true, shift: false, alt: false },
  { id: 'close-window', key: 'w', ctrl: true, shift: true, alt: false },
  { id: 'close-tab', key: 'w', ctrl: true, shift: false, alt: false },
  { id: 'incognito', key: 'n', ctrl: true, shift: true, alt: false },
  { id: 'new-window', key: 'n', ctrl: true, shift: false, alt: false },
  { id: 'quit', key: 'q', ctrl: true, shift: false, alt: false },
  { id: 'previous-tab', key: 'Tab', ctrl: true, shift: true, alt: false },
  { id: 'next-tab', key: 'Tab', ctrl: true, shift: false, alt: false },
  { id: 'previous-tab', key: 'PageUp', ctrl: true, shift: false, alt: false },
  { id: 'next-tab', key: 'PageDown', ctrl: true, shift: false, alt: false },
  { id: 'tab-1', key: '1', ctrl: true, shift: false, alt: false },
  { id: 'tab-2', key: '2', ctrl: true, shift: false, alt: false },
  { id: 'tab-3', key: '3', ctrl: true, shift: false, alt: false },
  { id: 'tab-4', key: '4', ctrl: true, shift: false, alt: false },
  { id: 'tab-5', key: '5', ctrl: true, shift: false, alt: false },
  { id: 'tab-6', key: '6', ctrl: true, shift: false, alt: false },
  { id: 'tab-7', key: '7', ctrl: true, shift: false, alt: false },
  { id: 'tab-8', key: '8', ctrl: true, shift: false, alt: false },
  { id: 'last-tab', key: '9', ctrl: true, shift: false, alt: false },
  { id: 'workspace-1', key: '1', ctrl: true, shift: false, alt: true },
  { id: 'workspace-2', key: '2', ctrl: true, shift: false, alt: true },
  { id: 'workspace-3', key: '3', ctrl: true, shift: false, alt: true },
  { id: 'workspace-4', key: '4', ctrl: true, shift: false, alt: true },
  { id: 'back', key: 'ArrowLeft', ctrl: false, shift: false, alt: true },
  { id: 'forward', key: 'ArrowRight', ctrl: false, shift: false, alt: true },
  { id: 'reload-hard', key: 'r', ctrl: true, shift: true, alt: false },
  { id: 'reload', key: 'r', ctrl: true, shift: false, alt: false },
  { id: 'reload', key: 'F5', ctrl: false, shift: false, alt: false },
  { id: 'reload-hard', key: 'F5', ctrl: false, shift: true, alt: false },
  { id: 'stop', key: 'Escape', ctrl: false, shift: false, alt: false },
  { id: 'home', key: 'Home', ctrl: false, shift: false, alt: true },
  { id: 'focus-address', key: 'l', ctrl: true, shift: false, alt: false },
  { id: 'focus-address', key: 'd', ctrl: false, shift: false, alt: true },
  { id: 'search', key: 'k', ctrl: true, shift: false, alt: false },
  { id: 'bookmark', key: 'd', ctrl: true, shift: false, alt: false },
  { id: 'bookmarks-bar', key: 'b', ctrl: true, shift: true, alt: false },
  { id: 'bookmarks', key: 'o', ctrl: true, shift: true, alt: false },
  { id: 'sidebar', key: 'b', ctrl: true, shift: false, alt: false },
  { id: 'history', key: 'h', ctrl: true, shift: false, alt: false },
  { id: 'downloads', key: 'j', ctrl: true, shift: false, alt: false },
  { id: 'clear-data', key: 'Delete', ctrl: true, shift: true, alt: false },
  { id: 'clear-data', key: 'Backspace', ctrl: true, shift: true, alt: false },
  { id: 'find-prev', key: 'g', ctrl: true, shift: true, alt: false },
  { id: 'find-next', key: 'g', ctrl: true, shift: false, alt: false },
  { id: 'find-next', key: 'F3', ctrl: false, shift: false, alt: false },
  { id: 'find-prev', key: 'F3', ctrl: false, shift: true, alt: false },
  { id: 'find', key: 'f', ctrl: true, shift: false, alt: false },
  { id: 'print', key: 'p', ctrl: true, shift: false, alt: false },
  { id: 'save', key: 's', ctrl: true, shift: false, alt: false },
  { id: 'source', key: 'u', ctrl: true, shift: false, alt: false },
  { id: 'split', key: '\\', ctrl: true, shift: false, alt: false },
  { id: 'zoom-in', key: '=', ctrl: true, shift: false, alt: false },
  { id: 'zoom-in', key: '=', ctrl: true, shift: true, alt: false },
  { id: 'zoom-in', key: '+', ctrl: true, shift: false, alt: false },
  { id: 'zoom-in', key: '+', ctrl: true, shift: true, alt: false },
  { id: 'zoom-out', key: '-', ctrl: true, shift: false, alt: false },
  { id: 'zoom-reset', key: '0', ctrl: true, shift: false, alt: false },
  { id: 'fullscreen', key: 'F11', ctrl: false, shift: false, alt: false },
  { id: 'devtools', key: 'i', ctrl: true, shift: true, alt: false },
  { id: 'console', key: 'j', ctrl: true, shift: true, alt: false },
  { id: 'inspect', key: 'e', ctrl: true, shift: true, alt: false },
  { id: 'copy-url', key: 'c', ctrl: true, shift: true, alt: false },
];

const REPEATABLE = new Set<ShortcutId>(['next-tab', 'previous-tab', 'zoom-in', 'zoom-out']);

export function matchShortcut(chord: KeyChord): ShortcutId | null {
  const raw = chord.key === '+' ? '+' : chord.key.length === 1 ? chord.key.toLowerCase() : chord.key;
  const hit = BINDINGS.find(
    (binding) =>
      binding.key === raw &&
      binding.ctrl === chord.ctrl &&
      binding.shift === chord.shift &&
      binding.alt === chord.alt,
  );
  if (!hit) return null;
  if (chord.repeat && !REPEATABLE.has(hit.id)) return null;
  return hit.id;
}
