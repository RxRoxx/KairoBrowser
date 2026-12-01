import { useEffect, useState } from 'react';
import { Globe, X } from 'lucide-react';
import { peekTokenSite, type TokenSite } from '../../../shared/domain-check';
import { getApi } from '../../services/ipc';
import { useBrowserStore } from '../../stores/browser-store';

export function DomainCheckMenu({ mint, placed = false }: { mint: string; placed?: boolean }) {
  const anchor = useBrowserStore((s) => s.domainCheck);
  const [site, setSite] = useState<TokenSite | null>(() => peekTokenSite(mint));
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    setSite(peekTokenSite(mint));
    setFailed(false);
    void getApi()
      .tokenSite(mint)
      .then((next) => {
        if (alive && next) setSite(next);
        if (alive && !next) setFailed(true);
      })
      .catch(() => {
        if (alive) setFailed(true);
      });
    return () => {
      alive = false;
    };
  }, [mint]);

  const close = () => useBrowserStore.setState({ domainCheck: null });

  const open = (url: string) => {
    const overlay = new URLSearchParams(window.location.search).get('panel') === 'chrome';
    useBrowserStore.setState({ domainCheck: null });
    if (overlay) {
      getApi().sendChromeAction({ type: 'new-tab', url });
      return;
    }
    const tab = useBrowserStore.getState().addTab(url);
    void getApi().createTab(tab.id, tab.url);
  };

  const ready = site != null;
  const rows: { label: string; value: string }[] = [];
  if (site?.domain) rows.push({ label: 'Domain', value: site.domain });
  if (site?.created) {
    rows.push({ label: 'Created', value: formatDay(site.created) });
    rows.push({ label: 'Age', value: formatAge(site.created) });
  }
  if (site?.expires) rows.push({ label: 'Expires', value: formatDay(site.expires) });
  if (site?.updated) rows.push({ label: 'Updated', value: formatDay(site.updated) });
  if (site?.registrar) rows.push({ label: 'Registrar', value: site.registrar });
  if (site?.nameservers.length) rows.push({ label: 'Nameservers', value: site.nameservers.join(', ') });
  if (site?.status.length) rows.push({ label: 'Status', value: site.status.join(', ') });

  return (
    <div
      data-domain-check
      className="w-[340px] overflow-hidden rounded-xl border border-line bg-surface-1 text-ink shadow-2xl"
      style={placed || !anchor ? undefined : { position: 'fixed', left: anchor.x, top: anchor.y, zIndex: 80 }}
    >
      <div className="flex items-center gap-2 px-3 py-2.5">
        <Globe size={15} className="shrink-0 text-white" />
        <p className="min-w-0 flex-1 truncate text-[15px]">Website</p>
        <button
          type="button"
          title="Close"
          onClick={close}
          className="flex h-6 w-6 items-center justify-center rounded-md text-ink-soft hover:bg-white/10 hover:text-ink"
        >
          <X size={14} />
        </button>
      </div>
      <div className="max-h-[420px] overflow-y-auto border-t border-white/10 px-3 py-3">
        {!ready && !failed ? <p className="text-[12px] text-white/45">Checking the domain…</p> : null}
        {failed ? <p className="text-[12px] text-white/45">The domain record did not load.</p> : null}
        {ready && !site.website ? <p className="text-[12px] text-white/45">This token has no website listed.</p> : null}
        {site?.website ? (
          <button
            type="button"
            onClick={() => open(site.website!)}
            className="block max-w-full truncate text-left text-[13px] text-white underline decoration-white/25 underline-offset-4"
          >
            {site.website.replace(/^https?:\/\//, '')}
          </button>
        ) : null}
        {rows.length > 0 ? (
          <dl className="mt-3 flex flex-col gap-2">
            {rows.map((row) => (
              <div key={row.label}>
                <dt className="text-[11px] text-white/40">{row.label}</dt>
                <dd className="mt-0.5 break-words text-[13px] leading-5 text-ink">{row.value}</dd>
              </div>
            ))}
          </dl>
        ) : null}
        {site && site.socials.length > 0 ? (
          <div className="mt-3 flex flex-wrap gap-2">
            {site.socials.map((item) => (
              <button
                key={item.url}
                type="button"
                onClick={() => open(item.url)}
                className="text-[12px] text-white/70 underline decoration-white/20 underline-offset-4 hover:text-ink"
              >
                {socialName(item.type)}
              </button>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function formatDay(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

function formatAge(iso: string): string {
  const start = new Date(iso);
  if (Number.isNaN(start.getTime())) return '—';
  const now = new Date();
  let months = (now.getFullYear() - start.getFullYear()) * 12 + (now.getMonth() - start.getMonth());
  if (now.getDate() < start.getDate()) months -= 1;
  if (months < 0) months = 0;
  const years = Math.floor(months / 12);
  const rest = months % 12;
  if (years > 0 && rest > 0) return `${years}y ${rest}mo`;
  if (years > 0) return `${years}y`;
  if (rest > 0) return `${rest}mo`;
  const days = Math.max(0, Math.round((now.getTime() - start.getTime()) / 86_400_000));
  return `${days}d`;
}

function socialName(type: string): string {
  if (type === 'twitter') return 'X';
  return type.charAt(0).toUpperCase() + type.slice(1);
}
