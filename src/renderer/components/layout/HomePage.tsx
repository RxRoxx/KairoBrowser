import {
  ArrowUp,
  Check,
  Clock3,
  Globe2,
  ImagePlus,
  Monitor,
  Palette,
  Search,
  Shield,
  X,
} from 'lucide-react';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { parseAddressBarInput } from '../../../shared/address';
import {
  HOME_BACKGROUNDS,
  clearHomeBackground,
  loadHomeBackground,
  loadPresetBackground,
  readHomePrefs,
  saveHomeBackground,
  writeHomePrefs,
  type HomeBackgroundId,
} from '../../services/home-background';
import { getApi } from '../../services/ipc';
import { useBrowserStore } from '../../stores/browser-store';
import {
  THEME_COLORS,
  getTheme,
  inkOn,
  resetTheme,
  setCornerStyle,
  setDeviceTheme,
  setThemeColor,
  setWindowTransparent,
  useTheme,
} from '../../theme';
import { buildSuggestions } from '../navigation/suggestions';
import { FrameMeter } from './FrameMeter';

export const HomePage = memo(function HomePage({
  onNavigate,
  showArtwork = true,
}: {
  onNavigate?: (url: string) => void;
  showArtwork?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const shownUrl = useRef<string | null>(null);
  const userChanged = useRef(false);
  const initialPrefs = readHomePrefs();
  const [bg, setBg] = useState<string | null>(null);
  const [preset, setPreset] = useState<HomeBackgroundId | null>(initialPrefs.preset);
  const [showBrand, setShowBrand] = useState(initialPrefs.showBrand);
  const [open, setOpen] = useState(false);
  const [deviceAccent, setDeviceAccent] = useState('#d09db0');
  const theme = useTheme();
  const customizeOpen = useBrowserStore((s) => s.customizeOpen);
  const setCustomizeOpen = useBrowserStore((s) => s.setCustomizeOpen);
  const tabBar = useBrowserStore((s) => s.tabBar);
  const toggleTabBar = useBrowserStore((s) => s.toggleTabBar);
  const sidebarTransparent = useBrowserStore((s) => s.sidebarTransparent);
  const toggleSidebarTransparent = useBrowserStore((s) => s.toggleSidebarTransparent);
  const cryptoPrices = useBrowserStore((s) => s.cryptoPrices);
  const toggleCryptoPrices = useBrowserStore((s) => s.toggleCryptoPrices);
  const topBarPrices = useBrowserStore((s) => s.topBarPrices);
  const toggleTopBarPrices = useBrowserStore((s) => s.toggleTopBarPrices);
  const topBarCoins = useBrowserStore((s) => s.topBarCoins);
  const toggleTopBarCoin = useBrowserStore((s) => s.toggleTopBarCoin);
  const sidebarStyle = useBrowserStore((s) => s.sidebarStyle);
  const setSidebarStyle = useBrowserStore((s) => s.setSidebarStyle);
  const sidebarLocked = useBrowserStore((s) => s.sidebarLocked);
  const toggleSidebarLocked = useBrowserStore((s) => s.toggleSidebarLocked);
  const applyRoundChrome = useBrowserStore((s) => s.applyRoundChrome);
  const roundFrame = theme.corners === 'round';

  useEffect(() => {
    if (roundFrame) applyRoundChrome(true);
  }, [applyRoundChrome, roundFrame]);

  const showBackground = (url: string | null) => {
    userChanged.current = true;
    // Blob lifetime is owned by home-background (customCache), not here.
    shownUrl.current = url;
    setBg(url);
  };

  useEffect(() => {
    if (!showArtwork) return;
    const saved = readHomePrefs();
    let cancelled = false;
    if (saved.preset) {
      const src = loadPresetBackground(saved.preset);
      shownUrl.current = src;
      setBg(src);
      return;
    }
    // Custom photos: cache makes later home tabs instant; first open may
    // recompress a huge legacy file once, then stay fast.
    void loadHomeBackground().then((url) => {
      if (cancelled || userChanged.current) return;
      shownUrl.current = url;
      setBg(url);
    });
    return () => {
      cancelled = true;
    };
  }, [showArtwork]);

  useEffect(() => {
    let cancelled = false;
    void getApi()
      .getDeviceAccent()
      .then((color) => {
        if (cancelled || !color) return;
        setDeviceAccent(color);
        if (getTheme().mode === 'device') setDeviceTheme(color);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!customizeOpen) return;
    setOpen(true);
  }, [customizeOpen]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        setCustomizeOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const choose = (file: File | undefined) => {
    if (!file || !file.type.startsWith('image/')) return;
    setPreset(null);
    writeHomePrefs({ preset: null, showBrand });
    void saveHomeBackground(file)
      .then((url) => showBackground(url))
      .catch(() => {
        // Keep previous background if compress/store fails.
      });
  };

  const choosePreset = (id: HomeBackgroundId) => {
    setPreset(id);
    writeHomePrefs({ preset: id, showBrand });
    showBackground(loadPresetBackground(id));
  };

  const toggleBrand = () => {
    const next = !showBrand;
    setShowBrand(next);
    writeHomePrefs({ preset, showBrand: next });
  };

  const useDevice = () => {
    void getApi()
      .getDeviceAccent()
      .then((color) => {
        const accent = color || deviceAccent;
        setDeviceAccent(accent);
        setDeviceTheme(accent);
      });
  };

  const clearBackground = () => {
    setPreset(null);
    writeHomePrefs({ preset: null, showBrand });
    void clearHomeBackground();
    showBackground(null);
  };

  const deviceOn = theme.mode === 'device';

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#111113]">
      {showArtwork && bg && (
        <img
          src={bg}
          alt=""
          draggable={false}
          decoding="async"
          className="absolute inset-0 h-full w-full object-cover object-center"
        />
      )}
      <div className="pointer-events-none absolute inset-0 z-10 bg-[radial-gradient(ellipse_at_center,rgba(0,0,0,0.42),transparent_62%)]" />
      {showBrand && (
        <div className="absolute inset-0 z-20 flex items-center justify-center px-6">
          <div className="flex w-full max-w-[640px] -translate-y-8 flex-col items-center">
            <FrameMeter className="mb-2 w-full px-1 pb-0 pt-0 text-[11px] text-white/55 drop-shadow-[0_1px_2px_rgba(0,0,0,0.75)]" />
            <HomeSearch onNavigate={onNavigate} />
          </div>
        </div>
      )}
      <button
        type="button"
        title="Customize"
        onClick={() => setOpen(true)}
        className="no-drag absolute bottom-4 right-4 z-30 flex h-8 w-8 items-center justify-center rounded-full bg-black/75 text-white ring-1 ring-white/20 transition-colors hover:bg-black"
      >
        <Palette size={14} strokeWidth={1.75} />
      </button>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(event) => {
          choose(event.target.files?.[0]);
          event.target.value = '';
        }}
      />

      {open && (
        <button
          type="button"
          aria-label="Close"
          className="fixed inset-0 z-40 cursor-default bg-black/25"
          onClick={() => {
            setOpen(false);
            setCustomizeOpen(false);
          }}
        />
      )}

      <aside
        className={`fixed inset-y-0 right-0 z-50 flex w-[280px] flex-col border-l border-line bg-surface-1 text-ink shadow-[0_0_40px_rgba(0,0,0,0.35)] transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          open ? 'translate-x-0' : 'pointer-events-none translate-x-full'
        }`}
      >
        <div className="flex h-11 items-center justify-between border-b border-white/10 px-3">
          <span className="text-[13px] font-medium">Customize</span>
          <button
            type="button"
            title="Close"
            onClick={() => {
              setOpen(false);
              setCustomizeOpen(false);
            }}
            className="flex h-7 w-7 items-center justify-center rounded-md text-ink-soft hover:bg-white/10 hover:text-ink"
          >
            <X size={14} strokeWidth={1.75} />
          </button>
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3">
          <p className="px-0.5 text-[11px] font-medium uppercase tracking-[0.08em] text-ink-faint">
            Theme
          </p>
          <div className="grid grid-cols-4 gap-2">
            {THEME_COLORS.map((color) => {
              const selected =
                theme.mode === 'default'
                  ? color.id === 'gray'
                  : theme.mode === 'color' && theme.colorId === color.id;
              return (
                <button
                  key={color.id}
                  type="button"
                  title={color.id}
                  onClick={() =>
                    color.id === 'gray' ? resetTheme() : setThemeColor(color)
                  }
                  className="relative flex h-11 items-center justify-center rounded-xl ring-1 ring-black/20"
                  style={{ background: color.accent }}
                >
                  {selected && (
                    <Check
                      size={15}
                      strokeWidth={2.25}
                      color={inkOn(color.accent)}
                    />
                  )}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={useDevice}
            className="flex h-9 items-center justify-center gap-2 rounded-lg text-[12.5px] font-medium ring-1 ring-white/15 transition-colors"
            style={
              deviceOn
                ? { background: deviceAccent, color: inkOn(deviceAccent) }
                : { background: 'transparent', color: 'var(--color-ink)' }
            }
          >
            <Monitor size={14} strokeWidth={1.75} />
            Device
          </button>

          <div className="grid grid-cols-2 gap-2">
            {(['sharp', 'round'] as const).map((style) => {
              const selected = theme.corners === style;
              return (
                <button
                  key={style}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => {
                    setCornerStyle(style);
                    if (style === 'round') {
                      applyRoundChrome(true);
                      // Match inspiration: page card beside a locked sidebar + gutter.
                      useBrowserStore.setState({ sidebarLocked: true });
                    }
                  }}
                  className={`h-9 rounded-lg text-[12.5px] font-medium ring-1 ring-white/15 ${
                    selected ? 'bg-white/15 text-ink' : 'text-ink-faint'
                  }`}
                >
                  {style === 'sharp' ? 'Sharp' : 'Round'}
                </button>
              );
            })}
          </div>

          {!roundFrame && (
            <button
              type="button"
              role="switch"
              aria-checked={tabBar && sidebarStyle !== 'clean'}
              aria-disabled={sidebarStyle === 'clean'}
              disabled={sidebarStyle === 'clean'}
              onClick={() => {
                if (sidebarStyle === 'clean') return;
                toggleTabBar();
              }}
              className={`flex h-9 items-center justify-between rounded-lg px-2.5 text-[12.5px] ring-1 ring-white/15 ${
                sidebarStyle === 'clean' ? 'cursor-not-allowed text-ink-faint' : 'text-ink'
              }`}
            >
              <span>Tab bar</span>
              <span
                className={`flex h-5 w-9 items-center rounded-full p-0.5 ${
                  tabBar && sidebarStyle !== 'clean' ? 'bg-white/80' : 'bg-white/15'
                }`}
              >
                <span
                  className={`h-4 w-4 rounded-full bg-[#16171a] transition-transform ${
                    tabBar && sidebarStyle !== 'clean' ? 'translate-x-4' : 'translate-x-0'
                  }`}
                />
              </span>
            </button>
          )}

          <button
            type="button"
            role="switch"
            aria-checked={sidebarTransparent && sidebarStyle !== 'clean'}
            aria-disabled={sidebarStyle === 'clean'}
            disabled={sidebarStyle === 'clean'}
            onClick={() => {
              if (sidebarStyle === 'clean') return;
              const next = !sidebarTransparent;
              toggleSidebarTransparent();
              setWindowTransparent(next);
            }}
            className={`flex h-9 items-center justify-between rounded-lg px-2.5 text-[12.5px] ring-1 ring-white/15 ${
              sidebarStyle === 'clean' ? 'cursor-not-allowed text-ink-faint' : 'text-ink'
            }`}
          >
            <span>Transparent</span>
            <span
              className={`flex h-5 w-9 items-center rounded-full p-0.5 ${
                sidebarTransparent && sidebarStyle !== 'clean' ? 'bg-white/80' : 'bg-white/15'
              }`}
            >
              <span
                className={`h-4 w-4 rounded-full bg-[#16171a] transition-transform ${
                  sidebarTransparent && sidebarStyle !== 'clean' ? 'translate-x-4' : 'translate-x-0'
                }`}
              />
            </span>
          </button>

          <button
            type="button"
            role="switch"
            aria-checked={cryptoPrices}
            onClick={toggleCryptoPrices}
            className="flex h-9 items-center justify-between rounded-lg px-2.5 text-[12.5px] text-ink ring-1 ring-white/15"
          >
            <span>Crypto prices</span>
            <span
              className={`flex h-5 w-9 items-center rounded-full p-0.5 ${
                cryptoPrices ? 'bg-white/80' : 'bg-white/15'
              }`}
            >
              <span
                className={`h-4 w-4 rounded-full bg-[#16171a] transition-transform ${
                  cryptoPrices ? 'translate-x-4' : 'translate-x-0'
                }`}
              />
            </span>
          </button>

          {!roundFrame && (
            <>
              <button
                type="button"
                role="switch"
                aria-checked={topBarPrices && cryptoPrices}
                aria-disabled={!cryptoPrices}
                disabled={!cryptoPrices}
                onClick={() => {
                  if (!cryptoPrices) return;
                  toggleTopBarPrices();
                }}
                className={`flex h-9 items-center justify-between rounded-lg px-2.5 text-[12.5px] ring-1 ring-white/15 ${
                  cryptoPrices ? 'text-ink' : 'cursor-not-allowed text-ink-faint'
                }`}
              >
                <span>Top bar prices</span>
                <span
                  className={`flex h-5 w-9 items-center rounded-full p-0.5 ${
                    topBarPrices && cryptoPrices ? 'bg-white/80' : 'bg-white/15'
                  }`}
                >
                  <span
                    className={`h-4 w-4 rounded-full bg-[#16171a] transition-transform ${
                      topBarPrices && cryptoPrices ? 'translate-x-4' : 'translate-x-0'
                    }`}
                  />
                </span>
              </button>
              <div className="grid grid-cols-3 gap-2">
                {(['SOL', 'BTC', 'ETH'] as const).map((symbol) => {
                  const on = topBarCoins.includes(symbol) && cryptoPrices;
                  return (
                    <button
                      key={symbol}
                      type="button"
                      aria-pressed={on}
                      disabled={!cryptoPrices}
                      onClick={() => {
                        if (!cryptoPrices) return;
                        toggleTopBarCoin(symbol);
                      }}
                      className={`h-8 rounded-lg text-[12px] font-medium ring-1 ring-white/15 ${
                        on ? 'bg-white/15 text-ink' : 'text-ink-faint'
                      } ${topBarPrices && cryptoPrices ? '' : 'opacity-50'} ${
                        cryptoPrices ? '' : 'cursor-not-allowed'
                      }`}
                    >
                      {symbol}
                    </button>
                  );
                })}
              </div>
            </>
          )}

          <p className="px-0.5 pt-1 text-[11px] font-medium uppercase tracking-[0.08em] text-ink-faint">
            Sidebar
          </p>
          {roundFrame ? (
            <button
              type="button"
              role="switch"
              aria-checked={sidebarLocked}
              onClick={toggleSidebarLocked}
              className="flex h-9 items-center justify-between rounded-lg px-2.5 text-[12.5px] text-ink ring-1 ring-white/15"
            >
              <span>Lock sidebar</span>
              <span
                className={`flex h-5 w-9 items-center rounded-full p-0.5 ${
                  sidebarLocked ? 'bg-white/80' : 'bg-white/15'
                }`}
              >
                <span
                  className={`h-4 w-4 rounded-full bg-[#16171a] transition-transform ${
                    sidebarLocked ? 'translate-x-4' : 'translate-x-0'
                  }`}
                />
              </span>
            </button>
          ) : (
            <div className="grid grid-cols-2 gap-3 px-1">
              <SidebarChoice
                label="Slide"
                selected={sidebarStyle === 'slide'}
                onClick={() => setSidebarStyle('slide')}
                preview="slide"
              />
              <SidebarChoice
                label="Clean"
                selected={sidebarStyle === 'clean'}
                onClick={() => setSidebarStyle('clean')}
                preview="clean"
              />
            </div>
          )}

          <p className="px-0.5 text-[11px] font-medium uppercase tracking-[0.08em] text-ink-faint">
            Background
          </p>
          <div className="grid grid-cols-2 gap-2">
            {HOME_BACKGROUNDS.map((item) => {
              const selected = preset === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  title={item.id}
                  onClick={() => choosePreset(item.id)}
                  className={`relative h-16 overflow-hidden rounded-lg ${
                    selected ? 'ring-2 ring-white' : 'ring-1 ring-white/15'
                  }`}
                >
                  <img
                    src={item.thumb}
                    alt=""
                    decoding="async"
                    loading="lazy"
                    className="h-full w-full object-cover object-center"
                  />
                  {selected && (
                    <span className="absolute right-1 top-1 flex h-4 w-4 items-center justify-center rounded-full bg-black/70 text-white">
                      <Check size={11} strokeWidth={2.5} />
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={showBrand}
            onClick={toggleBrand}
            className="flex h-9 items-center justify-between rounded-lg px-2.5 text-[12.5px] text-ink ring-1 ring-white/15"
          >
            <span>Search bar</span>
            <span
              className={`flex h-5 w-9 items-center rounded-full p-0.5 ${
                showBrand ? 'bg-white/80' : 'bg-white/15'
              }`}
            >
              <span
                className={`h-4 w-4 rounded-full bg-[#16171a] transition-transform ${
                  showBrand ? 'translate-x-4' : 'translate-x-0'
                }`}
              />
            </span>
          </button>

          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="flex h-9 items-center justify-center gap-2 rounded-lg text-[12.5px] text-ink ring-1 ring-white/15 hover:bg-white/5"
          >
            <ImagePlus size={14} strokeWidth={1.75} />
            Change background
          </button>

          {bg && (
            <button
              type="button"
              onClick={clearBackground}
              className="flex h-9 items-center justify-center rounded-lg text-[12.5px] text-ink-soft ring-1 ring-white/10 hover:bg-white/5 hover:text-ink"
            >
              Reset background
            </button>
          )}
        </div>
      </aside>
    </div>
  );
});

function HomeSearch({ onNavigate }: { onNavigate?: (url: string) => void }) {
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [value, setValue] = useState('');
  const [focused, setFocused] = useState(false);
  const [index, setIndex] = useState(0);
  const [adblockOn, setAdblockOn] = useState(true);
  const theme = useTheme();
  const history = useBrowserStore((s) => s.history);

  const rows = useMemo(
    () => (focused && value.trim() ? buildSuggestions(history, value) : []),
    [focused, history, value],
  );

  useEffect(() => {
    setIndex(0);
  }, [value, focused]);

  useEffect(() => {
    let alive = true;
    void getApi()
      .adblockState()
      .then((state) => {
        if (alive) setAdblockOn(state.enabled);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!focused) return;
    const onPointer = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (wrapRef.current?.contains(target)) return;
      setFocused(false);
    };
    window.addEventListener('pointerdown', onPointer);
    return () => window.removeEventListener('pointerdown', onPointer);
  }, [focused]);

  const go = (url: string) => {
    if (!url || !onNavigate) return;
    onNavigate(url);
    setValue('');
    setFocused(false);
    setIndex(0);
  };

  const submit = () => {
    const selected = rows[index];
    if (selected) {
      go(selected.url);
      return;
    }
    const trimmed = value.trim();
    if (!trimmed) return;
    go(parseAddressBarInput(trimmed).url);
  };

  return (
    <form
      className="w-full"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <div
        ref={wrapRef}
        className="overflow-hidden rounded-2xl bg-black/45 shadow-[0_20px_60px_rgba(0,0,0,0.45)] ring-1 ring-white/12 backdrop-blur-2xl"
      >
        <label className="block px-5 pt-4">
          <textarea
            id="kairo-home-search"
            ref={fieldRef}
            value={value}
            rows={2}
            placeholder="Search the web or enter an address"
            spellCheck={false}
            autoComplete="off"
            onFocus={() => setFocused(true)}
            onChange={(event) => setValue(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown' && rows.length > 0) {
                event.preventDefault();
                setIndex((current) => Math.min(current + 1, rows.length - 1));
                return;
              }
              if (event.key === 'ArrowUp' && rows.length > 0) {
                event.preventDefault();
                setIndex((current) => Math.max(current - 1, 0));
                return;
              }
              if (event.key === 'Escape') {
                event.preventDefault();
                setFocused(false);
                fieldRef.current?.blur();
                return;
              }
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                submit();
              }
            }}
            className="no-drag min-h-[52px] w-full resize-none bg-transparent text-[15px] leading-relaxed text-white/95 outline-none placeholder:text-white/40"
          />
        </label>

        {rows.length > 0 && (
          <div className="mx-3 mb-2 overflow-hidden rounded-xl bg-white/[0.04] ring-1 ring-white/8">
            {rows.map((row, rowIndex) => {
              const icon =
                row.favicon || (row.host ? `https://icons.duckduckgo.com/ip3/${row.host}.ico` : '');
              const selected = rowIndex === Math.min(Math.max(index, 0), rows.length - 1);
              return (
                <button
                  key={row.id}
                  type="button"
                  className={`flex w-full items-center gap-2.5 px-3 py-2 text-left transition ${
                    selected ? 'bg-white/[0.1]' : 'hover:bg-white/[0.06]'
                  }`}
                  onMouseEnter={() => setIndex(rowIndex)}
                  onMouseDown={(event) => {
                    event.preventDefault();
                    go(row.url);
                  }}
                >
                  {row.kind === 'search' ? (
                    <Search size={14} className="shrink-0 text-white/45" strokeWidth={1.75} />
                  ) : icon ? (
                    <img src={icon} alt="" className="h-4 w-4 shrink-0 rounded-sm" />
                  ) : (
                    <Clock3 size={14} className="shrink-0 text-white/40" strokeWidth={1.75} />
                  )}
                  <span className="min-w-0 flex-1 truncate text-[13px] text-white/88">
                    {row.kind === 'history' && row.visits > 1 && (
                      <span className="text-white/40">({row.visits}) </span>
                    )}
                    {row.title}
                    {row.kind === 'history' && (
                      <span className="text-white/40"> — {row.host}</span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        <div className="flex items-center gap-1.5 px-3 pb-3 pt-1">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-white/55 ring-1 ring-white/10">
            <Search size={14} strokeWidth={1.75} />
          </span>

          <span className="inline-flex h-8 max-w-[46%] items-center gap-1.5 truncate rounded-full bg-white/[0.07] px-2.5 text-[12.5px] text-white/80 ring-1 ring-white/10">
            <Globe2 size={13} strokeWidth={1.75} className="shrink-0 text-white/55" />
            <span className="truncate">DuckDuckGo · Search</span>
          </span>

          <span className="inline-flex h-8 items-center gap-1.5 rounded-full bg-white/[0.07] px-2.5 text-[12.5px] text-white/80 ring-1 ring-white/10">
            <Shield size={13} strokeWidth={1.75} className={adblockOn ? 'text-emerald-300/90' : 'text-white/45'} />
            <span>{adblockOn ? 'Shield on' : 'Shield off'}</span>
          </span>

          <span className="inline-flex h-8 items-center gap-1.5 rounded-full bg-white/[0.07] px-2.5 text-[12.5px] text-white/80 ring-1 ring-white/10">
            <Monitor size={13} strokeWidth={1.75} className="text-white/55" />
            <span className="capitalize">{theme.corners}</span>
          </span>

          <button
            type="submit"
            title="Go"
            disabled={!value.trim() && rows.length === 0}
            className="ml-auto flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-neutral-900 transition enabled:hover:bg-white/90 disabled:bg-white/15 disabled:text-white/35"
          >
            <ArrowUp size={15} strokeWidth={2.25} />
          </button>
        </div>
      </div>
    </form>
  );
}

function SidebarChoice({
  label,
  selected,
  preview,
  onClick,
}: {
  label: string;
  selected: boolean;
  preview: 'slide' | 'clean';
  onClick: () => void;
}) {
  return (
    <button type="button" onClick={onClick} className="flex flex-col items-center gap-2">
      <span
        className={`flex h-[74px] w-full items-stretch gap-1.5 rounded-xl bg-[#16171a] p-2 ${
          selected ? 'ring-2 ring-[#f3a8c9]' : 'ring-1 ring-white/15'
        }`}
      >
        {preview === 'slide' ? (
          <span className="flex w-7 flex-col justify-center gap-1 rounded-md bg-white/20 px-1.5">
            <span className="h-[3px] rounded-full bg-white/80" />
            <span className="h-[3px] w-4 rounded-full bg-white/55" />
            <span className="h-[3px] rounded-full bg-white/40" />
          </span>
        ) : (
          <span className="flex w-3.5 flex-col items-center justify-center gap-1 rounded-full bg-white/25 py-1">
            <span className="h-1 w-1 rounded-full bg-white" />
            <span className="h-1 w-1 rounded-full bg-white/80" />
            <span className="h-1 w-1 rounded-full bg-white/60" />
            <span className="h-1 w-1 rounded-full bg-white/45" />
          </span>
        )}
        <span className="min-w-0 flex-1 rounded-md bg-white/10" />
      </span>
      <span className="text-[12.5px] text-ink">{label}</span>
      <span
        className={`flex h-4 w-4 items-center justify-center rounded-full border ${
          selected ? 'border-[#f3a8c9]' : 'border-white/35'
        }`}
      >
        {selected && <span className="h-2 w-2 rounded-full bg-[#f3a8c9]" />}
      </span>
    </button>
  );
}
