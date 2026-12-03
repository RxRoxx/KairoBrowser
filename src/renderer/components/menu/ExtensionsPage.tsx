import { useEffect, useState } from 'react';
import { Shield } from 'lucide-react';
import type { BrowserExtension } from '../../../shared/extensions';
import { getApi } from '../../services/ipc';
import { notifyExtensionsChanged } from './ExtensionsPopup';

const DEV_KEY = 'kairobrowser-extensions-dev';

function readDev(): boolean {
  try {
    if (localStorage.getItem(DEV_KEY) === null && localStorage.getItem('tradeos-extensions-dev') === '1') {
      localStorage.setItem(DEV_KEY, '1');
    }
    return localStorage.getItem(DEV_KEY) === '1';
  } catch {
    return false;
  }
}

function Switch({
  checked,
  label,
  onClick,
}: {
  checked: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onClick}
      className={`flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 ${checked ? 'bg-white/80' : 'bg-white/15'}`}
    >
      <span
        className={`h-4 w-4 rounded-full bg-[#16171a] transition-transform ${checked ? 'translate-x-4' : 'translate-x-0'}`}
      />
    </button>
  );
}

export function ExtensionsPage() {
  const [items, setItems] = useState<BrowserExtension[]>([]);
  const [pinNew, setPinNew] = useState(true);
  const [query, setQuery] = useState('');
  const [dev, setDev] = useState(readDev);
  const [view, setView] = useState<'mine' | 'shortcuts'>('mine');
  const [details, setDetails] = useState<string | null>(null);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [adblock, setAdblock] = useState({ enabled: true, blocked: 0 });

  const refresh = async () => {
    const catalog = await getApi().listExtensions();
    setItems(catalog.items);
    setPinNew(catalog.pinNew);
  };

  useEffect(() => {
    void refresh();
    let alive = true;
    const tick = () => {
      void getApi().adblockState().then((state) => {
        if (alive) setAdblock(state);
      });
    };
    tick();
    const timer = window.setInterval(tick, 1500);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, []);

  const run = async (work: () => Promise<{ ok: boolean; error?: string }>) => {
    if (busy) return;
    setBusy(true);
    setStatus('');
    const result = await work();
    setBusy(false);
    if (!result.ok && result.error) setStatus(result.error);
    if (result.ok) notifyExtensionsChanged();
    await refresh();
  };

  const shown = items.filter((item) => {
    const needle = query.trim().toLowerCase();
    if (!needle) return true;
    return (
      item.name.toLowerCase().includes(needle) ||
      item.description.toLowerCase().includes(needle) ||
      item.id.toLowerCase().includes(needle)
    );
  });

  return (
    <div className="h-full overflow-y-auto bg-surface-0 text-ink">
      <div className="mx-auto flex max-w-6xl gap-10 px-8 py-8">
        <aside className="w-56 shrink-0">
          <h1 className="mb-8 text-[28px] font-medium tracking-tight">Extensions</h1>
          <button
            type="button"
            onClick={() => setView('mine')}
            className={`mb-1 flex h-10 w-full items-center rounded-lg px-3 text-left text-[14px] ${
              view === 'mine' ? 'bg-surface-3' : 'hover:bg-white/5'
            }`}
          >
            My extensions
          </button>
          <button
            type="button"
            onClick={() => setView('shortcuts')}
            className={`flex h-10 w-full items-center rounded-lg px-3 text-left text-[14px] ${
              view === 'shortcuts' ? 'bg-surface-3' : 'hover:bg-white/5'
            }`}
          >
            Keyboard shortcuts
          </button>
        </aside>

        <div className="min-w-0 flex-1">
          <div className="mb-5 flex items-center gap-4">
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search extensions"
              className="no-drag h-10 min-w-0 flex-1 rounded-full bg-surface-2 px-4 text-[14px] outline-none placeholder:text-ink-faint"
            />
            <label className="flex shrink-0 items-center gap-2 text-[13px] text-ink-soft">
              Developer mode
              <Switch
                checked={dev}
                label="Developer mode"
                onClick={() => {
                  const next = !dev;
                  setDev(next);
                  try {
                    localStorage.setItem(DEV_KEY, next ? '1' : '0');
                  } catch {
                    // The toggle still applies for this visit.
                  }
                }}
              />
            </label>
          </div>

          {dev && view === 'mine' && (
            <div className="mb-5 flex gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void run(() => getApi().loadUnpackedExtension())}
                className="h-8 rounded-full bg-surface-3 px-3 text-[13px] hover:bg-surface-4 disabled:opacity-40"
              >
                Load unpacked
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void run(() => getApi().packExtension())}
                className="h-8 rounded-full bg-surface-3 px-3 text-[13px] hover:bg-surface-4 disabled:opacity-40"
              >
                Pack extension
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void run(() => getApi().updateExtensions())}
                className="h-8 rounded-full bg-surface-3 px-3 text-[13px] hover:bg-surface-4 disabled:opacity-40"
              >
                Update
              </button>
            </div>
          )}

          {status && <p className="mb-4 text-[13px] text-ink-soft">{status}</p>}

          {view === 'mine' && (
            <article className="mb-5 flex items-center gap-4 rounded-xl bg-surface-1 px-4 py-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-surface-3">
                <Shield size={18} strokeWidth={1.75} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-[14px] font-medium">KairoAdBlocker</div>
                <p className="mt-0.5 text-[12px] text-ink-soft">
                  {adblock.blocked.toLocaleString('en-US')} ads blocked on sites and YouTube
                </p>
              </div>
              <Switch
                checked={adblock.enabled}
                label={adblock.enabled ? 'Disable KairoAdBlocker' : 'Enable KairoAdBlocker'}
                onClick={() => {
                  const next = !adblock.enabled;
                  setAdblock({ ...adblock, enabled: next });
                  void getApi().setAdblockEnabled(next).then(setAdblock);
                }}
              />
            </article>
          )}

          {view === 'shortcuts' ? (
            <div className="flex flex-col gap-2">
              <h2 className="mb-2 text-[16px] font-medium">Keyboard shortcuts</h2>
              {items.flatMap((item) => item.commands.map((command) => ({ item, command }))).length === 0 ? (
                <p className="text-[13px] text-ink-faint">No keyboard shortcuts in the installed extensions.</p>
              ) : (
                items.flatMap((item) =>
                  item.commands.map((command) => (
                    <div key={`${item.id}-${command.name}`} className="flex items-center gap-3 rounded-xl bg-surface-1 px-4 py-3">
                      <span className="min-w-0 flex-1 truncate text-[13px]">
                        {item.name}
                        <span className="text-ink-faint"> · {command.description}</span>
                      </span>
                      <span className="shrink-0 text-[12px] text-ink-soft">{command.shortcut || 'Not set'}</span>
                    </div>
                  )),
                )
              )}
            </div>
          ) : (
            <>
              <div className="mb-4 flex items-center justify-between gap-4">
                <h2 className="text-[16px] font-medium">All Extensions</h2>
                <label className="flex items-center gap-2 text-[13px] text-ink-soft">
                  Pin new extensions to Toolbar
                  <Switch
                    checked={pinNew}
                    label="Pin new extensions to Toolbar"
                    onClick={() => {
                      void getApi().setPinNewExtensions(!pinNew).then((catalog) => {
                        setPinNew(catalog.pinNew);
                      });
                    }}
                  />
                </label>
              </div>
              {shown.length === 0 ? (
                <p className="text-[13px] text-ink-faint">No extensions installed.</p>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  {shown.map((item) => (
                    <article key={item.id} className="flex flex-col rounded-xl bg-surface-1 p-4">
                      <div className="flex gap-3">
                        {item.icon ? (
                          <img src={item.icon} alt="" className="h-10 w-10 shrink-0 rounded-lg object-contain" />
                        ) : (
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-surface-3 text-[14px]">
                            {item.name.charAt(0).toUpperCase()}
                          </span>
                        )}
                        <div className="min-w-0">
                          <div className="truncate text-[14px] font-medium">
                            {item.name} <span className="font-normal text-ink-faint">{item.version}</span>
                          </div>
                          <p className="mt-1 line-clamp-3 text-[12px] leading-snug text-ink-soft">
                            {item.description || 'No description.'}
                          </p>
                        </div>
                      </div>
                      {dev && (
                        <p className="mt-3 truncate text-[12px] text-ink-faint">
                          ID: {item.id}
                        </p>
                      )}
                      {dev && (
                        <button
                          type="button"
                          className="mt-1 self-start text-[12px] text-ink-soft underline-offset-2 hover:underline"
                          onClick={() => {
                            void getApi().inspectExtension(item.id).then((result) => {
                              if (!result.ok && result.error) setStatus(result.error);
                            });
                          }}
                        >
                          Inspect views
                        </button>
                      )}
                      <div className="mt-4 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setDetails(details === item.id ? null : item.id)}
                          className="h-8 rounded-full bg-surface-3 px-3 text-[12px] hover:bg-surface-4"
                        >
                          Details
                        </button>
                        <button
                          type="button"
                          onClick={() => void run(() => getApi().removeExtension(item.id))}
                          className="h-8 rounded-full bg-surface-3 px-3 text-[12px] hover:bg-surface-4"
                        >
                          Remove
                        </button>
                        <span className="flex-1" />
                        <Switch
                          checked={item.enabled}
                          label={item.enabled ? `Disable ${item.name}` : `Enable ${item.name}`}
                          onClick={() => void run(() => getApi().setExtensionEnabled(item.id, !item.enabled))}
                        />
                      </div>
                      {details === item.id && (
                        <div className="mt-3 border-t border-line pt-3 text-[12px] text-ink-soft">
                          <p>{item.hasPopup ? 'Has a toolbar popup.' : 'Runs inside matching pages.'}</p>
                          <p className="mt-1">
                            {item.hosts.length ? `Sites: ${item.hosts.join(', ')}` : 'Does not request site access.'}
                          </p>
                        </div>
                      )}
                    </article>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
