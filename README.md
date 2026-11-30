# KairoOs

First fast and private browser for traders, powered by DuckDuckGo and Solana.

KairoOs is a desktop app, not a website: pages load in real browser views, the chrome is a React shell, and bookmarks, history, and settings stay on this machine.

The window title and logo say **KairoOs**. This repository is [KairoBrowser](https://github.com/RxRoxx/KairoBrowser). The npm package and the desktop executable are still named `tradeos`.

## What it does

- Opens real `http` and `https` pages in `WebContentsView`s, one per tab.
- Starts from a home page with search. Queries go to DuckDuckGo. A pasted URL opens directly. A Solana mint address is recognized in the address bar, with shortcuts to Dexscreener and Solscan.
- Keeps tabs in four workspaces: Solana, Memecoins, Research, and Social. Two pages can sit side by side in a split view.
- Shows SOL, BTC, and ETH prices from Binance in the sidebar and beside the address bar.
- Stores bookmarks, history, and downloads locally. A bookmarks bar and a command palette sit on top of that.
- Installs Chrome extensions, including from the Chrome Web Store. uBlock Origin, Phantom, and Jupiter can be seeded on a fresh profile. Extension popups open over the page.
- Includes a local Solana wallet: create or import a recovery phrase, read the portfolio, receive, send, and swap. The keys never leave this computer.
- Opens an incognito window whose session is not written back into the normal profile.
- Shows site information for the current origin: connection and certificate, notification permission, fingerprinting protection, third-party cookies, and a way to clear that site's data.
- Lets the new-tab page be restyled: accent color, background photo, sidebar style, and which prices stay visible.

Sign-in pages are given a browser identity those sites accept. Google Accounts is presented as Firefox. Pinterest keeps an Edge token so its Google button opens a normal login window. Every other site stays Chrome, and the client hints are left as the engine sends them, so a page cannot see one brand in JavaScript and another in the request headers.

## Stack

| Piece | Choice |
| --- | --- |
| Shell | Electron 45 |
| UI | React 19, Tailwind CSS 4 |
| State | Zustand, persisted in `localStorage` |
| Bundler | Vite, through Electron Forge |
| Chain | `@solana/web3.js` for the built-in wallet |
| Icons | lucide-react |

Node.js 20 or newer and npm 10 or newer are required.

## Run it

```bash
npm install
npm start
```

`npm start` is the real app. Quit it fully and start it again after a change to the main process. Reloading the window only refreshes the React shell.

These commands are for development and packaging:

```bash
npm run dev:web    # shell preview in a normal browser; guest pages are not real
npm run typecheck  # tsc --noEmit
npm run lint       # oxlint and oxfmt
npm run package    # unpackaged desktop build
npm run make       # installers (Squirrel, zip, deb, rpm)
```

## Shortcuts

On Linux and Windows the modifier is Ctrl. On macOS it is Command.

| Shortcut | Action |
| --- | --- |
| `Mod+T` | New tab |
| `Mod+W` | Close the current tab |
| `Mod+N` | New window |
| `Mod+Shift+N` | New incognito window |
| `Mod+K` | Command palette |
| `Mod+B` | Pin or auto-hide the sidebar |
| `Mod+\` | Toggle split view |
| `Mod+1` … `Mod+4` | Solana, Memecoins, Research, Social |
| `Mod+F` | Find in page |
| `Mod+D` | Bookmark the current page |
| `Mod+H` | History |
| `Mod+J` | Downloads |
| `Mod+Shift+Backspace` | Clear browsing data |
| `Mod++` / `Mod+-` / `Mod+0` | Zoom in, zoom out, reset |
| `Mod+P` | Print |
| `Mod+S` | Save the page |
| Middle-click a tab | Close that tab |

## How it is put together

```
Renderer (React, no Node)
  Home, sidebar, tab bar, address bar, menus
  Zustand store
        │  IPC through the preload (contextBridge)
Main process
  Window, WebContentsView per tab
  Chrome and sidebar overlays (menus float over the page)
  Permissions, downloads, extensions, site info
```

Guest pages and the shell are isolated:

- `contextIsolation: true`
- `nodeIntegration: false`
- `sandbox: true` on the shell
- Guest views also run without Node

Menus that must appear above a page are drawn in a transparent overlay view. The wide sidebar uses the same idea, so the page underneath is not pushed around while the sidebar opens.

### Layout

```
src/
  main.ts                  # main-process entry
  preload.ts               # shell IPC bridge
  guest-preload.ts         # script injected into guest pages
  main/
    window.ts              # BrowserWindow
    view-manager.ts        # tab views, popups, navigation
    security.ts            # permissions, cookies, request headers
    site-info.ts           # certificate, cookies, per-site choices
    extensions.ts          # install, enable, and load extensions
    extension-shim.ts      # Chrome API compatibility layer
    webstore.ts            # Chrome Web Store and sign-in identity
    chrome-overlay.ts      # menus over the page
    sidebar-overlay.ts     # sidebar over the page
    ipc-handlers.ts        # IPC and downloads
  shared/
    types.ts               # types used by both processes
    channels.ts            # IPC channel names
    address.ts             # URL, search, and Solana address parsing
  renderer/
    components/            # shell, navigation, menus, wallet
    stores/                # browser and wallet state
    services/              # IPC client, quotes, wallet, tab actions
    hooks/                 # keyboard shortcuts and view sync
```

## Data on this machine

Browser state (tabs, bookmarks, theme, site permissions) is stored locally by Zustand under the key `tradeos-browser-v4`. The wallet secret is stored by the wallet store on this machine and is not part of the repository. Extensions are unpacked under the app's user-data directory.

Nothing in this repo is a hosted account. Signing in to a site still requires that site's own login.

## License

[GNU General Public License v3.0](LICENSE). You can use, change, and share this program. Changes you distribute have to stay under the same license, and the source has to travel with them.
