# KairoBrowser

A desktop browser for traders. Search stays with DuckDuckGo, a Solana address is recognized in the address bar, and the rest of the browsing data stays on the computer.

## Platforms

KairoBrowser is a desktop app for Windows, macOS, and Linux. This repository is the browser itself. Installers for each system will be published with the releases.

## Browsing

Pages open in real tabs. A new tab is a home page with search: a query goes to DuckDuckGo, a pasted link opens directly, and a Solana mint can jump to Dexscreener or Solscan.

Tabs live in four workspaces: Solana, Memecoins, Research, and Social. Two pages can sit side by side. Bookmarks, history, and downloads are kept locally, with a bookmarks bar and a command palette on top.

SOL, BTC, and ETH prices from Binance can sit in the sidebar and beside the address bar.

## Privacy

There is no KairoBrowser account. Bookmarks, history, theme, and site choices are stored on this machine.

Each site can be inspected on its own: the connection and certificate, notifications, fingerprinting protection, third-party cookies, and a way to clear that site's data. An incognito window uses a separate session that is not written back into the normal profile.

## Wallet and extensions

A Solana wallet can be created or imported on the device. It can show the portfolio, receive, send, and swap. The recovery phrase and keys stay on this computer.

Chrome extensions can be installed, including from the Chrome Web Store. A new profile can start with uBlock Origin, Phantom, and Jupiter. Extension popups open over the page.

## Signing in

Sites that reject an embedded browser are given an identity they accept. Google Accounts is presented as Firefox. Pinterest keeps an Edge token so its Google button opens a normal login window. Every other site stays Chrome, with the client hints the engine already sends, so the page and the request describe the same browser.

## License

KairoBrowser is free software under the [GNU General Public License v3.0](LICENSE). You may use, study, change, and share it. If you distribute a changed version, it stays under the same license and the source goes with it.
