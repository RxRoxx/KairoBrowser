import { useEffect, useRef, useState } from 'react';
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
import { guardChromeDismiss } from '../../services/chrome-sync';
import { AddressSuggestions } from './AddressSuggestions';
import { ContractActions } from './ContractActions';
import { DomainCheckMenu } from './DomainCheckMenu';
import { SiteInfoMenu } from './SiteInfoMenu';
import { buildSuggestions } from './suggestions';
import { isHomeUrl, siteOrigin } from '../../../shared/types';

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
  const setAddressDraft = useBrowserStore((s) => s.setAddressDraft);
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
  const inputRef = useRef<HTMLInputElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  const parsed = parseAddressBarInput(addressDraft);
  const solana = isSolanaAddress(addressDraft);
  const coin = solanaAddressInLink(addressDraft);
  const coinLinks = coin ? solanaQuickLinks(coin) : null;
  const shown = focused ? addressDraft : cleanLink(addressDraft);
  const rows = focused && editing && !solana ? buildSuggestions(history, addressDraft) : [];
  const electron = isElectron();
  const starred = Boolean(
    activeUrl && !isHomeUrl(activeUrl) && favorites.some((fav) => fav.url === activeUrl),
  );

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      const target = e.target as Node;
      if (target instanceof Element && target.closest('[data-site-info], [data-bookmark-menu]')) return;
      if (!wrapRef.current?.contains(target)) {
        setShowContractActions(false);
        setArmed(false);
        useBrowserStore.setState({ omnibox: null, siteInfo: null, domainCheck: null });
      }
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [setShowContractActions]);

  const closeSuggestions = () => {
    setArmed(false);
    setEditing(false);
    useBrowserStore.setState({ omnibox: null });
  };

  const placeSuggestions = (index: number) => {
    const rect = wrapRef.current?.getBoundingClientRect();
    if (!rect || rows.length === 0) {
      useBrowserStore.setState({ omnibox: null });
      return;
    }
    useBrowserStore.setState({
      omnibox: {
        x: Math.round(rect.left),
        y: Math.round(rect.bottom + 6),
        width: Math.round(rect.width),
        index,
      },
      commandPaletteOpen: false,
      browserPanel: null,
      extensionsMenu: null,
      tabMenu: null,
      quote: null,
    });
  };

  useEffect(() => {
    if (solana) {
      useBrowserStore.setState({ omnibox: null });
      return;
    }
    if (!focused) return;
    const index = armed ? (useBrowserStore.getState().omnibox?.index ?? 0) : 0;
    placeSuggestions(index);
    // Reposition when the text or the number of matches changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addressDraft, focused, rows.length, solana]);

  const openCoinTab = (url: string) => {
    const tab = addTab(url);
    void getApi().createTab(tab.id, tab.url);
  };

  const submit = () => {
    if (solana) {
      setShowContractActions(true);
      return;
    }
    const chosen = armed ? rows[Math.min(omnibox?.index ?? 0, Math.max(rows.length - 1, 0))] : undefined;
    const url = chosen?.url ?? parseAddressBarInput(addressDraft).url;
    onNavigate(url);
    setShowContractActions(false);
    closeSuggestions();
    inputRef.current?.blur();
  };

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
        ) : !addressDraft.trim() || parsed.kind === 'search' ? (
          <Search size={13} className="shrink-0 text-ink-faint" />
        ) : siteOrigin(focused ? addressDraft : activeUrl) ? (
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
                tabMenu: null,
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
          value={shown}
          onChange={(e) => {
            setEditing(true);
            setArmed(false);
            setAddressDraft(e.target.value);
            if (isSolanaAddress(e.target.value)) {
              setShowContractActions(true);
            } else {
              setShowContractActions(false);
            }
          }}
          onFocus={(event) => {
            const field = event.currentTarget;
            const keep = field.dataset.keep === '1';
            delete field.dataset.keep;
            setFocused(true);
            if (keep) return;
            setEditing(false);
            setArmed(false);
            const typedBefore = field.value;
            requestAnimationFrame(() => {
              if (document.activeElement !== field || field.value !== typedBefore) return;
              field.select();
            });
            if (isSolanaAddress(addressDraft)) setShowContractActions(true);
          }}
          onBlur={() => {
            setFocused(false);
            if (!electron) closeSuggestions();
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown' && rows.length > 0) {
              e.preventDefault();
              setArmed(true);
              placeSuggestions(Math.min((omnibox?.index ?? 0) + 1, rows.length - 1));
              return;
            }
            if (e.key === 'ArrowUp' && rows.length > 0) {
              e.preventDefault();
              setArmed(true);
              placeSuggestions(Math.max((omnibox?.index ?? 0) - 1, 0));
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
          placeholder="Pesquisar no DuckDuckGo, URL ou contrato Solana"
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
                  tabMenu: null,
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
          title="Favoritos"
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

      {!electron && siteInfo && <SiteInfoMenu url={siteInfo.url} />}
      {!electron && domainCheck && <DomainCheckMenu mint={domainCheck.mint} />}

      {!electron && omnibox && rows.length > 0 && (
        <div className="absolute left-0 right-0 top-10 z-50">
          <AddressSuggestions
            rows={rows}
            index={omnibox.index}
            onPick={(url) => {
              onNavigate(url);
              closeSuggestions();
              inputRef.current?.blur();
            }}
          />
        </div>
      )}

      {showContractActions && solana && (
        <ContractActions
          address={addressDraft.trim()}
          onOpen={(url) => {
            onNavigate(url);
            setShowContractActions(false);
          }}
        />
      )}
    </div>
  );
}
