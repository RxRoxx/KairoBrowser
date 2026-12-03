import { Check, ImagePlus, Monitor, Palette, Search, X } from 'lucide-react';
import { memo, useEffect, useRef, useState } from 'react';
import { parseAddressBarInput } from '../../../shared/address';
import { Logo } from '../common/Logo';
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
  useTheme,
} from '../../theme';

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
          <div className="flex w-full max-w-[560px] -translate-y-8 flex-col items-center">
            <Logo className="h-20 drop-shadow-[0_10px_28px_rgba(0,0,0,0.55)]" />
            <HomeSearch onNavigate={onNavigate} />
            <p className="mt-3 text-[12px] tracking-wide text-white/90 drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]">
              powered by DuckDuckGo
            </p>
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
                  onClick={() => setCornerStyle(style)}
                  className={`h-9 rounded-lg text-[12.5px] font-medium ring-1 ring-white/15 ${
                    selected ? 'bg-white/15 text-ink' : 'text-ink-faint'
                  }`}
                >
                  {style === 'sharp' ? 'Sharp' : 'Round'}
                </button>
              );
            })}
          </div>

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

          <button
            type="button"
            role="switch"
            aria-checked={sidebarTransparent && sidebarStyle !== 'clean'}
            aria-disabled={sidebarStyle === 'clean'}
            disabled={sidebarStyle === 'clean'}
            onClick={() => {
              if (sidebarStyle === 'clean') return;
              toggleSidebarTransparent();
            }}
            className={`flex h-9 items-center justify-between rounded-lg px-2.5 text-[12.5px] ring-1 ring-white/15 ${
              sidebarStyle === 'clean' ? 'cursor-not-allowed text-ink-faint' : 'text-ink'
            }`}
          >
            <span>Transparent sidebar</span>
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

          <p className="px-0.5 pt-1 text-[11px] font-medium uppercase tracking-[0.08em] text-ink-faint">
            Sidebar
          </p>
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
            <span>Logo and search</span>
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
  const fieldRef = useRef<HTMLInputElement>(null);
  return (
    <form
      className="mt-3 w-full"
      onSubmit={(event) => {
        event.preventDefault();
        const trimmed = fieldRef.current?.value.trim() ?? '';
        if (!trimmed || !onNavigate) return;
        onNavigate(parseAddressBarInput(trimmed).url);
        if (fieldRef.current) fieldRef.current.value = '';
      }}
    >
      <label className="flex h-12 items-center gap-3 rounded-full bg-white/95 px-4 shadow-[0_10px_32px_rgba(0,0,0,0.28)]">
        <Search size={16} className="shrink-0 text-neutral-500" strokeWidth={1.75} />
        <input
          ref={fieldRef}
          defaultValue=""
          placeholder="Search"
          spellCheck={false}
          autoComplete="off"
          className="no-drag min-w-0 flex-1 bg-transparent text-[15px] text-neutral-900 outline-none placeholder:text-neutral-400"
        />
      </label>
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
