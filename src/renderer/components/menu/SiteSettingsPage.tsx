import { useEffect, useRef, useState, type ComponentType } from 'react';
import {
  Activity,
  AppWindow,
  AppWindowMac,
  Ban,
  Bell,
  Cable,
  Camera,
  ChevronDown,
  ChevronLeft,
  Clipboard,
  CodeXml,
  CreditCard,
  Download,
  ExternalLink,
  FilePenLine,
  Gamepad2,
  Glasses,
  Image,
  MapPin,
  Mic,
  Monitor,
  MonitorSmartphone,
  Network,
  Piano,
  PictureInPicture2,
  RefreshCw,
  Sparkles,
  TriangleAlert,
  Type,
  Usb,
  UserRound,
  View,
  Volume2,
  ZoomIn,
} from 'lucide-react';
import {
  siteOrigin,
  siteSettingsOrigin,
  type PermissionChoice,
  type SiteSecurity,
} from '../../../shared/types';
import { getApi } from '../../services/ipc';
import { useBrowserStore } from '../../stores/browser-store';

type Icon = ComponentType<{ size?: number; className?: string }>;

interface PermRow {
  id: string;
  label: string;
  hint?: string;
  icon: Icon;
  neutral: PermissionChoice;
  options: PermissionChoice[];
}

const ROWS: PermRow[] = [
  { id: 'location', label: 'Location', icon: MapPin, neutral: 'ask', options: ['ask', 'allow', 'block'] },
  { id: 'camera', label: 'Camera', icon: Camera, neutral: 'allow', options: ['ask', 'allow', 'block'] },
  { id: 'microphone', label: 'Microphone', icon: Mic, neutral: 'allow', options: ['ask', 'allow', 'block'] },
  { id: 'motion', label: 'Motion sensors', icon: Activity, neutral: 'allow', options: ['ask', 'allow', 'block'] },
  { id: 'notifications', label: 'Notifications', icon: Bell, neutral: 'allow', options: ['ask', 'allow', 'block'] },
  { id: 'javascript', label: 'JavaScript', icon: CodeXml, neutral: 'allow', options: ['ask', 'allow', 'block'] },
  { id: 'images', label: 'Images', icon: Image, neutral: 'allow', options: ['ask', 'allow', 'block'] },
  { id: 'popups', label: 'Pop-ups and redirects', icon: ExternalLink, neutral: 'allow', options: ['ask', 'allow', 'block'] },
  {
    id: 'ads',
    label: 'Intrusive ads',
    hint: 'Block if site shows intrusive or misleading ads',
    icon: Ban,
    neutral: 'block',
    options: ['ask', 'allow', 'block'],
  },
  { id: 'background-sync', label: 'Background sync', icon: RefreshCw, neutral: 'allow', options: ['ask', 'allow', 'block'] },
  { id: 'sound', label: 'Sound', icon: Volume2, neutral: 'automatic', options: ['automatic', 'allow', 'block'] },
  { id: 'downloads', label: 'Automatic downloads', icon: Download, neutral: 'ask', options: ['ask', 'allow', 'block'] },
  { id: 'midi', label: 'MIDI device control & reprogram', icon: Piano, neutral: 'ask', options: ['ask', 'allow', 'block'] },
  { id: 'usb', label: 'USB devices', icon: Usb, neutral: 'ask', options: ['ask', 'allow', 'block'] },
  { id: 'serial', label: 'Serial ports', icon: Cable, neutral: 'ask', options: ['ask', 'allow', 'block'] },
  { id: 'file', label: 'File editing', icon: FilePenLine, neutral: 'ask', options: ['ask', 'allow', 'block'] },
  { id: 'hid', label: 'HID devices', icon: Gamepad2, neutral: 'ask', options: ['ask', 'allow', 'block'] },
  { id: 'clipboard', label: 'Clipboard', icon: Clipboard, neutral: 'allow', options: ['ask', 'allow', 'block'] },
  { id: 'payment', label: 'Payment handlers', icon: CreditCard, neutral: 'allow', options: ['ask', 'allow', 'block'] },
  { id: 'insecure', label: 'Insecure content', icon: TriangleAlert, neutral: 'block', options: ['ask', 'allow', 'block'] },
  {
    id: 'javascript-opt',
    label: 'JavaScript optimization & security',
    icon: Sparkles,
    neutral: 'allow',
    options: ['ask', 'allow', 'block'],
  },
  { id: 'third-party-signin', label: 'Third-party sign-in', icon: UserRound, neutral: 'allow', options: ['ask', 'allow', 'block'] },
  { id: 'ar', label: 'Augmented reality', icon: Glasses, neutral: 'ask', options: ['ask', 'allow', 'block'] },
  { id: 'vr', label: 'Virtual reality', icon: View, neutral: 'ask', options: ['ask', 'allow', 'block'] },
  { id: 'device-use', label: 'Your device use', icon: MonitorSmartphone, neutral: 'ask', options: ['ask', 'allow', 'block'] },
  { id: 'window', label: 'Window management', icon: AppWindow, neutral: 'ask', options: ['ask', 'allow', 'block'] },
  { id: 'fonts', label: 'Fonts', icon: Type, neutral: 'ask', options: ['ask', 'allow', 'block'] },
  { id: 'pip', label: 'Automatic picture-in-picture', icon: PictureInPicture2, neutral: 'ask', options: ['ask', 'allow', 'block'] },
  { id: 'scroll-zoom', label: 'Scrolling and zooming shared tabs', icon: ZoomIn, neutral: 'ask', options: ['ask', 'allow', 'block'] },
  { id: 'web-app', label: 'Web app installations', icon: AppWindowMac, neutral: 'ask', options: ['ask', 'allow', 'block'] },
  { id: 'local-network', label: 'Local network', icon: Network, neutral: 'ask', options: ['ask', 'allow', 'block'] },
  { id: 'apps', label: 'Apps on device', icon: Monitor, neutral: 'ask', options: ['ask', 'allow', 'block'] },
];

function choiceWord(row: PermRow, choice: PermissionChoice): string {
  if (row.id === 'sound' && choice === 'block') return 'Mute';
  if (choice === 'automatic') return 'Automatic';
  if (choice === 'allow') return 'Allow';
  if (choice === 'block') return 'Block';
  return 'Ask';
}

function formatUsage(info: SiteSecurity | null, cleared: boolean): string {
  if (!info) return cleared ? '0 cookies' : '…';
  const cookies = `${info.cookies.toLocaleString('en-US')} cookie${info.cookies === 1 ? '' : 's'}`;
  if (info.bytes <= 0) return cookies;
  const kb = Math.max(1, Math.round(info.bytes / 1024));
  return `${kb.toLocaleString('en-US')} KB · ${cookies}`;
}

export function SiteSettingsPage({ url, onBack }: { url: string; onBack?: (url: string) => void }) {
  const origin = siteOrigin(siteSettingsOrigin(url));
  const perm = useBrowserStore((s) => (origin ? s.sitePerms[origin] : undefined)) ?? {
    notifications: 'allow' as const,
    fingerprint: true,
    thirdParty: false,
  };
  const setSitePermission = useBrowserStore((s) => s.setSitePermission);
  const [info, setInfo] = useState<SiteSecurity | null>(null);
  const [cleared, setCleared] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [dropUp, setDropUp] = useState(false);
  const pageRef = useRef<HTMLDivElement>(null);
  const host = origin ? new URL(origin).hostname : '';

  useEffect(() => {
    if (!origin) return;
    let stop = false;
    void getApi()
      .getSiteInfo(origin)
      .then((next) => {
        if (!stop) setInfo(next);
      })
      .catch(() => undefined);
    return () => {
      stop = true;
    };
  }, [origin, cleared]);

  useEffect(() => {
    if (!openId) return;
    const close = (event: MouseEvent) => {
      const target = event.target;
      if (target instanceof Node && pageRef.current?.querySelector(`[data-perm="${openId}"]`)?.contains(target)) return;
      setOpenId(null);
    };
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, [openId]);

  if (!origin) {
    return (
      <div className="flex h-full items-center justify-center bg-surface-0 text-ink-soft">
        Open site info from a page to manage that site.
      </div>
    );
  }

  const grants = perm.grants ?? {};

  const storedChoice = (row: PermRow): PermissionChoice | null => {
    if (row.id === 'notifications') return perm.notifications;
    return grants[row.id] ?? null;
  };

  const buttonLabel = (row: PermRow): string => {
    const stored = storedChoice(row);
    const word = choiceWord(row, stored ?? row.neutral);
    const isDefault = row.id === 'notifications' ? perm.notifications === row.neutral : stored == null;
    return isDefault ? `${word} (default)` : word;
  };

  const pick = (row: PermRow, option: PermissionChoice) => {
    if (row.id === 'notifications' && option !== 'automatic') {
      setSitePermission(origin, { notifications: option });
    } else {
      const next = { ...grants };
      if (option === row.neutral) delete next[row.id];
      else next[row.id] = option;
      setSitePermission(origin, { grants: next });
    }
    setOpenId(null);
  };

  const reset = () => {
    setSitePermission(origin, {
      notifications: 'allow',
      fingerprint: true,
      thirdParty: false,
      grants: {},
    });
    setOpenId(null);
  };

  return (
    <div ref={pageRef} className="h-full overflow-y-auto bg-surface-0 text-ink">
      <div className="mx-auto flex max-w-[760px] flex-col px-8 pb-16 pt-5">
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label="Back"
            onClick={() => onBack?.(origin)}
            className="flex h-8 w-8 items-center justify-center rounded-full text-ink-soft hover:bg-white/[0.06] hover:text-ink"
          >
            <ChevronLeft size={18} />
          </button>
          <h1 className="truncate text-[15px]">{host}</h1>
        </div>

        <section className="mt-8">
          <div className="flex items-end justify-between gap-4">
            <div>
              <p className="text-[13px] text-ink-soft">Usage</p>
              <p className="mt-3 text-[14px]">{formatUsage(info, cleared)}</p>
            </div>
            <button
              type="button"
              onClick={() => {
                void getApi().clearSiteData(origin).then(() => setCleared((n) => !n));
              }}
              className="h-8 w-[184px] rounded-full border border-accent text-[13px] text-accent hover:bg-accent/10"
            >
              Delete data
            </button>
          </div>
        </section>

        <section className="mt-8">
          <div className="flex items-center justify-between gap-4">
            <p className="text-[13px] text-ink-soft">Permissions</p>
            <button
              type="button"
              onClick={reset}
              className="h-8 w-[184px] rounded-full border border-accent text-[13px] text-accent hover:bg-accent/10"
            >
              Reset permissions
            </button>
          </div>
          <div className="mt-3">
            {ROWS.map((row) => {
              const Icon = row.icon;
              const open = openId === row.id;
              const selected = storedChoice(row) ?? row.neutral;
              return (
                <div key={row.id} data-perm={row.id} className={`relative flex items-center gap-3 py-2 ${open ? 'z-20' : ''}`}>
                  <Icon size={16} className="shrink-0 text-ink-faint" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[14px]">{row.label}</p>
                    {row.hint ? <p className="truncate text-[12px] text-ink-faint">{row.hint}</p> : null}
                  </div>
                  <button
                    type="button"
                    aria-expanded={open}
                    aria-label={row.label}
                    onClick={(event) => {
                      const rect = event.currentTarget.getBoundingClientRect();
                      setDropUp(rect.bottom > window.innerHeight - 180);
                      setOpenId(open ? null : row.id);
                    }}
                    className="flex h-8 w-[184px] shrink-0 items-center justify-between whitespace-nowrap rounded-full border border-line px-3 text-[13px] text-ink hover:bg-white/[0.04]"
                  >
                    <span>{buttonLabel(row)}</span>
                    <ChevronDown size={14} className="text-ink-faint" />
                  </button>
                  {open && (
                    <div
                      className={`absolute right-0 z-30 w-[184px] overflow-hidden rounded-xl border border-line bg-surface-1 py-1 shadow-[0_16px_40px_rgba(0,0,0,0.45)] ${
                        dropUp ? 'bottom-full mb-1' : 'top-full mt-1'
                      }`}
                    >
                      {row.options.map((option) => (
                        <button
                          key={option}
                          type="button"
                          onClick={() => pick(row, option)}
                          className={`block w-full px-3 py-1.5 text-left text-[13px] ${
                            option === selected ? 'bg-white/10 text-ink' : 'text-ink hover:bg-white/[0.06]'
                          }`}
                        >
                          {choiceWord(row, option)}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
