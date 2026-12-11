import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Globe, Search, SlidersHorizontal, Star } from 'lucide-react';
import {
  cleanLink,
  isSolanaAddress,
  parseAddressBarInput,
  solanaAddressInLink,
  solanaQuickLinks,
} from '../../../shared/address';
import { getApi, isElectron } from '../../services/ipc';
import { useBrowserStore } from '../../stores/browser-store';
import dexscreenerLogo from '../../assets/dexscreener.png';
import solscanLogo from '../../assets/solscan.png';
import { addressTyping, guardChromeDismiss, setLiveAddressDraft } from '../../services/chrome-sync';
import type { ChromeSnapshot } from '../../../shared/types';
import { AddressSuggestions } from './AddressSuggestions';
import { ContractActions } from './ContractActions';
import { DomainCheckMenu } from './DomainCheckMenu';
import { SiteInfoMenu } from './SiteInfoMenu';
import { buildSuggestions } from './suggestions';
import { addressBarValue, isHomeUrl, isShellUrl, siteOrigin } from '../../../shared/types';

interface Props {
  onNavigate: (url: string) => void;
}

export function AddressBar({ onNavigate }: Props) {
  const addressDraft = useBrowserStore((s) => s.addressDraft);
  const pageLoading = useBrowserStore((s) => {
    const workspace = s.workspaces[s.activeWorkspaceId];
    return workspace?.tabs.find((tab) => tab.id === workspace.activeTabId)?.isLoading ?? false;
  });
  const addTab = useBrowserStore((s) => s.addTab);
  const showContractActions = useBrowserStore((s) => s.showContractActions);
  const setShowContractActions = useBrowserStore((s) => s.setShowContractActions);
  const history = useBrowserStore((s) => s.history);
  const omnibox = useBrowserStore((s) => s.omnibox);
  const siteInfo = useBrowserStore((s) => s.siteInfo);
  const domainCheck = useBrowserStore((s) => s.domainCheck);
  const bookmarkMenu = useBrowserStore((s) => s.bookmarkMenu);
  const favorites = useBrowserStore((s) => s.favorites);
  const activeUrl = useBrowserStore((s) => s.getActiveTab()?.url ?? '');
  const bookmarkWasOpen = useRef(false);
  const [focused, setFocused] = useState(false);
  const [editing, setEditing] = useState(false);
  const [armed, setArmed] = useState(false);
  const [query, setQuery] = useState(addressDraft);
  const [localIndex, setLocalIndex] = useState(0);
  const [box, setBox] = useState<{ x: number; y: number; width: number } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const textRef = useRef(addressDraft);
  const focusedRef = useRef(false);
  const suggestTimer = useRef(0);

  const electron = isElectron();
  const shellTab = isShellUrl(activeUrl);
  const windowGlass = useBrowserStore(
    (s) => s.sidebarTransparent && s.sidebarStyle !== 'clean',
  );
  /** Home / shell / glass can paint suggestions in this window. Site tabs need the overlay. */
  const localSuggest = !electron || shellTab || windowGlass;
  const parsed = parseAddressBarInput(query);
  const solana = isSolanaAddress(query);
  const coin = solanaAddressInLink(query);
  const coinLinks = coin ? solanaQuickLinks(coin) : null;
  const rows = focused && editing && !solana ? buildSuggestions(history, query) : [];
  const starred = Boolean(
    activeUrl && !isHomeUrl(activeUrl) && favorites.some((fav) => fav.url === activeUrl),
  );

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      const target = e.target as Node;
      if (target instanceof Element && target.closest('[data-site-info], [data-bookmark-menu], [data-omnibox]')) {
        return;
      }
      if (!wrapRef.current?.contains(target)) {
        setShowContractActions(false);
        setArmed(false);
        setEditing(false);
        setBox(null);
        useBrowserStore.setState({ omnibox: null, siteInfo: null, domainCheck: null });
      }
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [setShowContractActions]);

  const closeSuggestions = () => {
    setArmed(false);
    setEditing(false);
    setBox(null);
    useBrowserStore.setState({ omnibox: null });
  };

  const measureBox = () => {
    const rect = wrapRef.current?.getBoundingClientRect();
    if (!rect) return null;
    return {
      x: Math.round(rect.left),
      y: Math.round(rect.bottom + 6),
      width: Math.round(rect.width),
    };
  };

  const placeOverlaySuggestions = (index: number, count: number) => {
    const next = measureBox();
    if (!next || count === 0) {
      useBrowserStore.setState({ omnibox: null });
      return;
    }
    useBrowserStore.setState({
      omnibox: { ...next, index },
      commandPaletteOpen: false,
      browserPanel: null,
      extensionsMenu: null,
      adblockMenu: null,
      tabMenu: null,
      pageMenu: null,
      quote: null,
    });
  };

  useEffect(() => {
    let lastId = '';
    let lastUrl = '';
    const showTab = () => {
      const state = useBrowserStore.getState();
      const ws = state.workspaces[state.activeWorkspaceId];
      const id = ws?.activeTabId ?? '';
      const url = ws?.tabs.find((tab) => tab.id === id)?.url ?? '';
      if (id === lastId && addressTyping()) return;
      if (id === lastId && url === lastUrl) return;
      const switched = lastId !== '' && id !== lastId;
      lastId = id;
      lastUrl = url;
      if (suggestTimer.current) window.clearTimeout(suggestTimer.current);
      suggestTimer.current = 0;
      const next = addressBarValue(url);
      const field = inputRef.current;
      // Only keep the header caret when focusAddressBar marked it — new-tab may
      // send the caret to the homepage search instead.
      const keepFocus = field?.dataset.keep === '1';
      if (keepFocus && focusedRef.current && addressTyping() && field && document.activeElement === field) {
        setLiveAddressDraft(textRef.current);
        return;
      }
      setLiveAddressDraft(keepFocus ? '' : null);
      textRef.current = next;
      setQuery(next);
      setEditing(false);
      setBox(null);
      if (field) {
        field.value = cleanLink(next);
        if (keepFocus) {
          focusedRef.current = true;
          setFocused(true);
          field.dataset.keep = '1';
          if (document.activeElement !== field) field.focus();
          return;
        }
      }
      focusedRef.current = false;
      setFocused(false);
      if (field && switched && document.activeElement === field) field.blur();
    };
    showTab();
    return useBrowserStore.subscribe(showTab);
  }, []);

  const openCoinTab = (url: string) => {
    const tab = addTab(url);
    void getApi().createTab(tab.id, tab.url);
  };

  const submit = () => {
    const live = textRef.current;
    if (isSolanaAddress(live)) {
      setShowContractActions(true);
      return;
    }
    const liveRows = buildSuggestions(useBrowserStore.getState().history, live);
    const index = localSuggest ? localIndex : omnibox?.index ?? 0;
    const chosen = armed ? liveRows[Math.min(index, Math.max(liveRows.length - 1, 0))] : undefined;
    const url = chosen?.url ?? parseAddressBarInput(live).url;
    onNavigate(url);
    setShowContractActions(false);
    closeSuggestions();
    inputRef.current?.blur();
  };

  const suggestionPortal =
    localSuggest && editing && focused && rows.length > 0 && box
      ? createPortal(
          <div
            className="fixed z-[100]"
            style={{ left: box.x, top: box.y, width: box.width }}
          >
            <AddressSuggestions
              rows={rows}
              index={localIndex}
              onPick={(url) => {
                onNavigate(url);
                closeSuggestions();
                inputRef.current?.blur();
              }}
            />
          </div>,
          document.body,
        )
      : null;

  return (
    <div ref={wrapRef} className="no-drag relative w-full max-w-[520px]">
      <div
        className={`flex h-8 items-center gap-2 rounded-lg border px-2.5 transition-colors ${
          focused
            ? 'border-accent/40 bg-surface-0'
            : 'border-line bg-surface-2 hover:border-line'
        }`}
      >
        {solana ? (
          <span className="rounded bg-accent-dim px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-accent">
            CA
          </span>
        ) : !query.trim() || parsed.kind === 'search' ? (
          <Search size={13} className="shrink-0 text-ink-faint" />
        ) : siteOrigin(focused ? query : activeUrl) ? (
          <button
            type="button"
            title="Site information"
            onMouseDown={(event) => event.preventDefault()}
            onClick={(event) => {
              const open = useBrowserStore.getState().siteInfo;
              if (open) {
                useBrowserStore.setState({ siteInfo: null, domainCheck: null });
                return;
              }
              const rect = event.currentTarget.getBoundingClientRect();
              const page = useBrowserStore.getState().getActiveTab()?.url || addressDraft;
              guardChromeDismiss();
              useBrowserStore.setState({
                siteInfo: {
                  x: Math.round(rect.left),
                  y: Math.round(rect.bottom + 8),
                  url: page,
                },
                omnibox: null,
                commandPaletteOpen: false,
                browserPanel: null,
                extensionsMenu: null,
                adblockMenu: null,
                tabMenu: null,
                pageMenu: null,
                quote: null,
              });
            }}
            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded ${
              siteInfo ? 'bg-white/10 text-ink' : 'text-ink-faint hover:bg-white/10 hover:text-ink'
            }`}
          >
            <SlidersHorizontal size={13} strokeWidth={1.75} />
          </button>
        ) : null}
        <input
          id="kairo-address"
          ref={inputRef}
          defaultValue={cleanLink(addressDraft)}
          onChange={(e) => {
            const live = e.target.value;
            textRef.current = live;
            setLiveAddressDraft(live);
            setQuery(live);
            setEditing(true);
            setArmed(false);
            setLocalIndex(0);
            const nextBox = measureBox();
            if (localSuggest) {
              // Stay in this window — never spawn the chrome overlay while typing on home.
              setBox(live.trim() && nextBox ? nextBox : null);
              if (useBrowserStore.getState().omnibox) useBrowserStore.setState({ omnibox: null });
              return;
            }
            // Site tabs: wait for a real pause before creating the overlay process.
            if (suggestTimer.current) window.clearTimeout(suggestTimer.current);
            suggestTimer.current = window.setTimeout(() => {
              suggestTimer.current = 0;
              if (!focusedRef.current) return;
              const typed = textRef.current;
              if (isSolanaAddress(typed)) {
                if (useBrowserStore.getState().omnibox) useBrowserStore.setState({ omnibox: null });
                if (!useBrowserStore.getState().showContractActions) setShowContractActions(true);
                return;
              }
              if (useBrowserStore.getState().showContractActions) setShowContractActions(false);
              let current = useBrowserStore.getState().omnibox;
              if (!current) {
                const rect = measureBox();
                if (!rect) return;
                current = { ...rect, index: 0 };
                useBrowserStore.setState({ omnibox: current });
              }
              void getApi().publishChromeState({
                addressDraft: typed,
                omnibox: current,
              } as ChromeSnapshot);
            }, 400);
          }}
          onFocus={(event) => {
            const field = event.currentTarget;
            const keep = field.dataset.keep === '1';
            delete field.dataset.keep;
            focusedRef.current = true;
            setFocused(true);
            setLiveAddressDraft(textRef.current);
            if (keep) return;
            setEditing(false);
            setArmed(false);
            setBox(null);
            const typedBefore = field.value;
            requestAnimationFrame(() => {
              if (document.activeElement !== field || field.value !== typedBefore) return;
              field.select();
            });
            if (isSolanaAddress(textRef.current)) setShowContractActions(true);
          }}
          onBlur={() => {
            if (suggestTimer.current) window.clearTimeout(suggestTimer.current);
            suggestTimer.current = 0;
            // Let suggestion clicks land before we tear the list down.
            window.setTimeout(() => {
              if (document.activeElement === inputRef.current) return;
              focusedRef.current = false;
              setFocused(false);
              setEditing(false);
              setBox(null);
              setLiveAddressDraft(null);
              const tab = useBrowserStore.getState().getActiveTab();
              const next = addressBarValue(tab?.url ?? '');
              textRef.current = next;
              setQuery(next);
              if (inputRef.current) inputRef.current.value = cleanLink(next);
              useBrowserStore.setState({ addressDraft: next, omnibox: null });
            }, 120);
          }}
          onKeyDown={(e) => {
            const liveRows = buildSuggestions(useBrowserStore.getState().history, textRef.current);
            if (e.key === 'ArrowDown' && liveRows.length > 0) {
              e.preventDefault();
              setArmed(true);
              setEditing(true);
              if (localSuggest) {
                const next = measureBox();
                if (next) setBox(next);
                setLocalIndex((i) => Math.min(i + 1, liveRows.length - 1));
              } else {
                placeOverlaySuggestions(
                  Math.min((omnibox?.index ?? 0) + 1, liveRows.length - 1),
                  liveRows.length,
                );
              }
              return;
            }
            if (e.key === 'ArrowUp' && liveRows.length > 0) {
              e.preventDefault();
              setArmed(true);
              setEditing(true);
              if (localSuggest) {
                const next = measureBox();
                if (next) setBox(next);
                setLocalIndex((i) => Math.max(i - 1, 0));
              } else {
                placeOverlaySuggestions(Math.max((omnibox?.index ?? 0) - 1, 0), liveRows.length);
              }
              return;
            }
            if (e.key === 'Enter') {
              e.preventDefault();
              submit();
            }
            if (e.key === 'Escape') {
              setShowContractActions(false);
              closeSuggestions();
              inputRef.current?.blur();
            }
          }}
          spellCheck={false}
          autoCorrect="off"
          autoCapitalize="off"
          placeholder="Search DuckDuckGo, URL, or Solana contract"
          className="no-drag min-w-0 flex-1 bg-transparent text-[12.5px] text-ink outline-none placeholder:text-ink-faint"
        />
        {coinLinks && (
          <span className="flex shrink-0 items-center gap-0.5">
            <button
              type="button"
              title="Dexscreener"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => openCoinTab(coinLinks.dexscreener)}
              className="flex h-5 w-5 items-center justify-center rounded hover:bg-white/10"
            >
              <img src={dexscreenerLogo} alt="" className="h-4 w-4 object-contain" />
            </button>
            <button
              type="button"
              title="Solscan"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => openCoinTab(coinLinks.solscan)}
              className="flex h-5 w-5 items-center justify-center rounded hover:bg-white/10"
            >
              <img src={solscanLogo} alt="" className="h-4 w-4 object-contain" />
            </button>
            <button
              type="button"
              title="Website"
              onMouseDown={(event) => event.preventDefault()}
              onClick={(event) => {
                if (!coin) return;
                const open = useBrowserStore.getState().domainCheck;
                if (open?.mint === coin) {
                  useBrowserStore.setState({ domainCheck: null });
                  return;
                }
                const rect = event.currentTarget.getBoundingClientRect();
                guardChromeDismiss();
                useBrowserStore.setState({
                  domainCheck: {
                    x: Math.round(rect.left),
                    y: Math.round(rect.bottom + 8),
                    mint: coin,
                  },
                  siteInfo: null,
                  omnibox: null,
                  commandPaletteOpen: false,
                  browserPanel: null,
                  extensionsMenu: null,
                  adblockMenu: null,
                  tabMenu: null,
                  pageMenu: null,
                  quote: null,
                });
              }}
              className={`flex h-5 w-5 items-center justify-center rounded text-white ${
                domainCheck?.mint === coin ? 'bg-white/10' : 'hover:bg-white/10'
              }`}
            >
              <Globe size={15} strokeWidth={1.75} />
            </button>
          </span>
        )}
        <button
          type="button"
          title="Bookmarks"
          className={`no-drag flex h-5 w-5 shrink-0 items-center justify-center rounded ${
            bookmarkMenu || starred ? 'text-ink' : 'text-ink-faint hover:bg-white/10 hover:text-ink'
          }`}
          onMouseDown={(event) => {
            event.preventDefault();
            event.stopPropagation();
            guardChromeDismiss();
            bookmarkWasOpen.current = useBrowserStore.getState().bookmarkMenu !== null;
          }}
          onClick={(event) => {
            event.stopPropagation();
            if (bookmarkWasOpen.current) {
              bookmarkWasOpen.current = false;
              useBrowserStore.getState().setBookmarkMenu(null);
              return;
            }
            // Drop address typing so the chrome overlay can receive bookmarkMenu.
            setLiveAddressDraft(null);
            inputRef.current?.blur();
            const rect = event.currentTarget.getBoundingClientRect();
            const width = 220;
            useBrowserStore.getState().setBookmarkMenu({
              x: Math.max(8, rect.right - width),
              y: rect.bottom + 6,
            });
          }}
        >
          <Star size={14} strokeWidth={1.75} fill={starred ? 'currentColor' : 'none'} />
        </button>
      </div>
      {pageLoading && (
        <div
          className="pointer-events-none absolute inset-x-2 top-[calc(100%-1px)] h-[2px] overflow-hidden rounded-full bg-accent/30 shadow-[0_0_8px_var(--color-accent-glow)]"
          aria-hidden
        >
          <div className="load-shine h-full w-1/2 rounded-full" />
        </div>
      )}

      {(!electron || windowGlass) && siteInfo && <SiteInfoMenu url={siteInfo.url} />}
      {(!electron || windowGlass) && domainCheck && <DomainCheckMenu mint={domainCheck.mint} />}
      {suggestionPortal}

      {showContractActions && solana && (
        <ContractActions
          address={query.trim()}
          onOpen={(url) => {
            onNavigate(url);
            setShowContractActions(false);
          }}
        />
      )}
    </div>
  );
}
