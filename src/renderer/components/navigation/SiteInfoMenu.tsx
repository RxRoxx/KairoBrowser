import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import {
  BadgeCheck,
  Bell,
  ChevronLeft,
  ChevronRight,
  Cookie,
  Database,
  EyeOff,
  Lock,
  LockOpen,
  Settings,
  Shield,
  SquareArrowOutUpRight,
  X,
} from 'lucide-react';
import {
  SITE_SETTINGS_URL,
  siteOrigin,
  type SiteSecurity,
} from '../../../shared/types';
import { getApi } from '../../services/ipc';
import { useBrowserStore } from '../../stores/browser-store';

type Page = 'main' | 'connection' | 'certificate' | 'fingerprint' | 'cookies';

function Toggle({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={onClick}
      className={`flex h-[22px] w-[40px] shrink-0 items-center rounded-full p-[2px] ${
        on ? 'bg-accent' : 'bg-white/25'
      }`}
    >
      <span
        className={`h-[18px] w-[18px] rounded-full shadow ${on ? 'bg-[#121316]' : 'bg-white'}`}
        style={{ transform: on ? 'translateX(18px)' : 'translateX(0px)' }}
      />
    </button>
  );
}

function Row({
  icon,
  label,
  onClick,
  trailing,
}: {
  icon: ReactNode;
  label: string;
  onClick?: () => void;
  trailing?: ReactNode;
}) {
  const className =
    'flex w-full items-center gap-3 px-3 py-2.5 text-left text-[13px] text-ink hover:bg-white/[0.06]';
  if (!onClick) {
    return (
      <div className={className}>
        <span className="text-ink-soft">{icon}</span>
        <span className="min-w-0 flex-1">{label}</span>
        {trailing}
      </div>
    );
  }
  return (
    <button type="button" onClick={onClick} className={className}>
      <span className="text-ink-soft">{icon}</span>
      <span className="min-w-0 flex-1">{label}</span>
      {trailing ?? <ChevronRight size={14} className="text-ink-faint" />}
    </button>
  );
}

export function SiteInfoMenu({ url, placed = false }: { url: string; placed?: boolean }) {
  const anchor = useBrowserStore((s) => s.siteInfo);
  const origin = siteOrigin(url);
  const perm = useBrowserStore((s) => s.sitePerms[origin]) ?? {
    notifications: 'allow' as const,
    fingerprint: true,
    thirdParty: false,
  };
  const allowedSites = useBrowserStore(
    (s) => Object.values(s.sitePerms).filter((item) => item.thirdParty).length,
  );
  const setSitePermission = useBrowserStore((s) => s.setSitePermission);
  const [page, setPage] = useState<Page>('main');
  const [info, setInfo] = useState<SiteSecurity | null>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    let stop = false;
    void getApi()
      .getSiteInfo(url)
      .then((next) => {
        if (!stop) setInfo(next);
      })
      .catch(() => undefined);
    return () => {
      stop = true;
    };
  }, [url]);

  const close = () => useBrowserStore.setState({ siteInfo: null });
  const host = info?.host || (() => {
    try {
      return new URL(url).hostname;
    } catch {
      return url;
    }
  })();
  const secure = info ? info.secure : url.startsWith('https://');
  const notificationsOn = perm.notifications === 'allow';

  const openTab = (target: string) => {
    const overlay = new URLSearchParams(window.location.search).get('panel') === 'chrome';
    useBrowserStore.setState({ siteInfo: null });
    if (overlay) {
      getApi().sendChromeAction({ type: 'new-tab', url: target });
      return;
    }
    const tab = useBrowserStore.getState().addTab(target);
    void getApi().createTab(tab.id, tab.url);
  };

  const openSettings = () => {
    if (!origin) return;
    openTab(`${SITE_SETTINGS_URL}?origin=${encodeURIComponent(origin)}`);
  };

  const openCookieSettings = () => {
    useBrowserStore.setState({ siteInfo: null });
    useBrowserStore.getState().openBrowserPanel('clear-data');
  };

  const subTitle =
    page === 'connection' || page === 'certificate'
      ? 'Security'
      : page === 'fingerprint'
        ? 'Fingerprinting protection'
        : page === 'cookies'
          ? 'Cookies and site data'
          : host;

  let body: ReactNode;
  if (page === 'certificate') {
    body = (
      <div className="px-4 py-3 text-[13px] leading-5 text-ink-soft">
        <p className="text-ink">{secure ? 'Certificate is valid' : 'No certificate'}</p>
        <p className="mt-2">Issued to {info?.subject || host}</p>
        {info?.issuer ? <p>Issued by {info.issuer}</p> : null}
        {info?.validTo ? <p>Expires {info.validTo}</p> : <p>Sent over {secure ? 'HTTPS' : 'HTTP'}.</p>}
      </div>
    );
  } else if (page === 'connection') {
    body = (
      <>
        <div className="flex gap-3 px-4 py-3">
          {secure ? <Lock size={16} className="mt-0.5 shrink-0 text-ink-soft" /> : <LockOpen size={16} className="mt-0.5 shrink-0 text-ink-soft" />}
          <div className="min-w-0 text-[13px] leading-5">
            <p>{secure ? 'Connection is secure' : 'Connection is not secure'}</p>
            <p className="text-ink-soft">
              {secure
                ? 'Your information (for example, passwords or credit card numbers) is private when it is sent to this site. '
                : 'Information you send to this site could be seen by others. '}
              <button
                type="button"
                onClick={() => openTab('https://support.google.com/chrome/answer/95617')}
                className="text-accent underline"
              >
                Learn more
              </button>
            </p>
          </div>
        </div>
        <div className="mx-3 h-px bg-line-soft" />
        <button
          type="button"
          onClick={() => setPage('certificate')}
          className="flex w-full items-center gap-3 px-4 py-3 text-left text-[13px] hover:bg-white/[0.06]"
        >
          <BadgeCheck size={16} className="shrink-0 text-ink-soft" />
          <span className="min-w-0 flex-1">{secure ? 'Certificate is valid' : 'Certificate is missing'}</span>
          <SquareArrowOutUpRight size={14} className="text-ink-faint" />
        </button>
      </>
    );
  } else if (page === 'fingerprint') {
    body = (
      <>
        <div className="space-y-4 px-4 py-3 text-[13px] leading-5 text-ink-soft">
          <p>
            When fingerprinting protection is enabled, KairoBrowser adds noise to certain browser features to make it harder
            for sites to track and profile you.
          </p>
          <p>
            <span className="text-ink">Site not working?</span>
            <br />
            Turning off the protection will reduce your privacy, but may fix site features that require fingerprinting.
          </p>
        </div>
        <div className="flex items-center gap-3 px-4 py-2">
          <Shield size={16} className="shrink-0 text-ink-soft" />
          <span className="min-w-0 flex-1 text-[13px]">Fingerprinting protection</span>
          <Toggle
            on={perm.fingerprint}
            label="Fingerprinting protection"
            onClick={() => setSitePermission(origin, { fingerprint: !perm.fingerprint })}
          />
        </div>
        <div className="mx-3 mt-1 h-px bg-line-soft" />
        <button
          type="button"
          onClick={openSettings}
          className="flex w-full items-center gap-3 px-4 py-3 text-left text-[13px] hover:bg-white/[0.06]"
        >
          <Settings size={16} className="shrink-0 text-ink-soft" />
          <span className="min-w-0 flex-1">Manage fingerprinting protection</span>
          <SquareArrowOutUpRight size={14} className="text-ink-faint" />
        </button>
      </>
    );
  } else if (page === 'cookies') {
    body = (
      <>
        <div className="space-y-4 px-4 py-3 text-[13px] leading-5 text-ink-soft">
          <p>
            Cookies and other site data are used to remember you, for example to sign you in or to personalize ads. To
            manage cookies for all sites, see{' '}
            <button type="button" onClick={openCookieSettings} className="text-accent underline">
              Settings
            </button>
            .
          </p>
          <p>
            <span className="text-ink">Site not working?</span>
            <br />
            Try allowing third-party cookies, which means less browsing protection but site features are more likely to
            work as expected.
          </p>
        </div>
        <div className="flex items-center gap-3 px-4 py-2">
          <EyeOff size={16} className="shrink-0 text-ink-soft" />
          <span className="min-w-0 flex-1">
            <span className="block text-[13px]">Third-party cookies</span>
            <span className="block text-[12px] text-ink-faint">{perm.thirdParty ? 'Allowed' : 'Blocked'}</span>
          </span>
          <Toggle
            on={perm.thirdParty}
            label="Third-party cookies"
            onClick={() => setSitePermission(origin, { thirdParty: !perm.thirdParty })}
          />
        </div>
        <div className="mx-3 mt-1 h-px bg-line-soft" />
        <button
          type="button"
          onClick={openSettings}
          className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-white/[0.06]"
        >
          <Database size={16} className="shrink-0 text-ink-soft" />
          <span className="min-w-0 flex-1">
            <span className="block text-[13px]">Manage on-device site data</span>
            <span className="block text-[12px] text-ink-faint">
              {allowedSites} site{allowedSites === 1 ? '' : 's'} allowed
            </span>
          </span>
          <SquareArrowOutUpRight size={14} className="text-ink-faint" />
        </button>
      </>
    );
  } else {
    body = (
      <>
        <Row
          icon={secure ? <Lock size={15} /> : <LockOpen size={15} />}
          label={secure ? 'Connection is secure' : 'Connection is not secure'}
          onClick={() => setPage('connection')}
        />
        <Row
          icon={<Shield size={15} />}
          label="Fingerprinting protection"
          onClick={() => setPage('fingerprint')}
        />
        <div className="mx-3 my-1 h-px bg-line-soft" />
        <Row
          icon={<Bell size={15} />}
          label="Notifications"
          trailing={
            <Toggle
              on={notificationsOn}
              label="Notifications"
              onClick={() =>
                setSitePermission(origin, { notifications: notificationsOn ? 'block' : 'allow' })
              }
            />
          }
        />
        <div className="mx-3 my-1 h-px bg-line-soft" />
        <Row icon={<Cookie size={15} />} label="Cookies and site data" onClick={() => setPage('cookies')} />
        <button
          type="button"
          onClick={openSettings}
          className="flex w-full items-center gap-3 px-3 py-2.5 text-left text-[13px] text-ink hover:bg-white/[0.06]"
        >
          <Settings size={15} className="text-ink-soft" />
          <span className="min-w-0 flex-1">Site settings</span>
          <SquareArrowOutUpRight size={13} className="text-ink-faint" />
        </button>
      </>
    );
  }

  const panel = (
    <div
      data-site-info
      className="w-[340px] overflow-hidden rounded-xl border border-line bg-surface-1 text-ink shadow-2xl"
      style={
        placed || !anchor
          ? undefined
          : { position: 'fixed', left: anchor.x, top: anchor.y, zIndex: 80 }
      }
    >
      {page === 'main' ? (
        <div className="flex items-center gap-2 px-3 py-2.5">
          <p className="min-w-0 flex-1 truncate text-[15px]">{host}</p>
          <button
            type="button"
            title="Close"
            onClick={close}
            className="flex h-6 w-6 items-center justify-center rounded-md text-ink-soft hover:bg-white/10 hover:text-ink"
          >
            <X size={14} />
          </button>
        </div>
      ) : (
        <div className="border-b border-line-soft px-3 pb-3 pt-2.5">
          <div className="flex items-start gap-2.5">
            <button
              type="button"
              title="Back"
              onClick={() => setPage(page === 'certificate' ? 'connection' : 'main')}
              className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-accent text-accent hover:bg-accent/10"
            >
              <ChevronLeft size={16} />
            </button>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[16px] leading-tight">{subTitle}</p>
              <p className="truncate text-[12px] text-ink-faint">{host}</p>
            </div>
            <button
              type="button"
              title="Close"
              onClick={close}
              className="flex h-6 w-6 items-center justify-center rounded-md text-ink-soft hover:bg-white/10 hover:text-ink"
            >
              <X size={14} />
            </button>
          </div>
        </div>
      )}
      {body}
    </div>
  );

  if (placed || typeof document === 'undefined') return panel;
  return createPortal(panel, document.body);
}
