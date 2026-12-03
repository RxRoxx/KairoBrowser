import tls from 'node:tls';
import type { Session } from 'electron';
import type { NotificationChoice, PermissionChoice, SitePermission, SiteSecurity } from '../shared/types';
import { siteOrigin } from '../shared/types';

interface OriginPerm {
  notifications: NotificationChoice;
  fingerprint: boolean;
  thirdParty: boolean;
  grants: Record<string, PermissionChoice>;
}

const CHOICES = new Set<PermissionChoice>(['ask', 'allow', 'block', 'automatic']);

function readGrants(value: SitePermission['grants']): Record<string, PermissionChoice> {
  const grants: Record<string, PermissionChoice> = {};
  if (!value) return grants;
  for (const [key, choice] of Object.entries(value)) {
    if (key.length > 0 && key.length < 40 && CHOICES.has(choice)) grants[key] = choice;
  }
  return grants;
}

const permissions = new WeakMap<Session, Map<string, OriginPerm>>();
const certificates = new Map<string, { issuer: string; subject: string; validTo: string; at: number }>();

function table(ses: Session): Map<string, OriginPerm> {
  let map = permissions.get(ses);
  if (!map) {
    map = new Map();
    permissions.set(ses, map);
  }
  return map;
}

export function setSitePermissions(ses: Session, list: Array<SitePermission & { origin: string }>): void {
  const map = table(ses);
  map.clear();
  for (const item of list) {
    const origin = siteOrigin(item.origin);
    if (!origin) continue;
    map.set(origin, {
      notifications: item.notifications,
      fingerprint: item.fingerprint !== false,
      thirdParty: item.thirdParty === true,
      grants: readGrants(item.grants),
    });
  }
}

export function siteChoice(ses: Session, url: string, key: string): PermissionChoice | null {
  const origin = siteOrigin(url);
  if (!origin) return null;
  return table(ses).get(origin)?.grants[key] ?? null;
}

/** An unset choice keeps the current browser default. Ask has no prompt, so it denies. */
export function choiceAllows(choice: PermissionChoice | null, fallback: boolean): boolean {
  if (choice == null) return fallback;
  return choice === 'allow' || choice === 'automatic';
}

export function popupsAllowed(ses: Session, url: string): boolean {
  return choiceAllows(siteChoice(ses, url, 'popups'), true);
}

export function notificationAllowed(ses: Session, url: string): boolean {
  const origin = siteOrigin(url);
  if (!origin) return false;
  return (table(ses).get(origin)?.notifications ?? 'allow') === 'allow';
}

export function thirdPartyAllowed(ses: Session, pageUrl: string): boolean {
  const origin = siteOrigin(pageUrl);
  if (!origin) return false;
  return table(ses).get(origin)?.thirdParty === true;
}

export function fingerprintProtected(ses: Session, url: string): boolean {
  const origin = siteOrigin(url);
  if (!origin) return true;
  return table(ses).get(origin)?.fingerprint !== false;
}

function readCertificate(host: string): Promise<{ issuer: string; subject: string; validTo: string } | null> {
  const cached = certificates.get(host);
  if (cached && Date.now() - cached.at < 10 * 60 * 1000) {
    return Promise.resolve(cached);
  }
  return new Promise((resolve) => {
    let done = false;
    const finish = (value: { issuer: string; subject: string; validTo: string } | null) => {
      if (done) return;
      done = true;
      if (value) {
        certificates.set(host, { ...value, at: Date.now() });
        if (certificates.size > 80) {
          const first = certificates.keys().next().value;
          if (typeof first === 'string') certificates.delete(first);
        }
      }
      resolve(value);
    };
    const socket = tls.connect({ host, port: 443, servername: host, timeout: 4000 }, () => {
      const cert = socket.getPeerCertificate();
      socket.end();
      if (!cert || Object.keys(cert).length === 0) {
        finish(null);
        return;
      }
      const name = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) || '';
      finish({
        subject: name(cert.subject?.CN) || host,
        issuer: name(cert.issuer?.O) || name(cert.issuer?.CN),
        validTo: cert.valid_to || '',
      });
    });
    socket.on('error', () => finish(null));
    socket.on('timeout', () => {
      socket.destroy();
      finish(null);
    });
  });
}

export async function describeSite(ses: Session, url: string): Promise<SiteSecurity | null> {
  const origin = siteOrigin(url);
  if (!origin) return null;
  const parsed = new URL(origin);
  const secure = parsed.protocol === 'https:';
  const cert = secure ? await readCertificate(parsed.hostname) : null;
  const cookies = await ses.cookies.get({ url: origin });
  const bytes = cookies.reduce((sum, cookie) => sum + cookie.name.length + cookie.value.length, 0);
  return {
    origin,
    host: parsed.hostname,
    secure,
    protocol: parsed.protocol.replace(':', ''),
    issuer: cert?.issuer ?? '',
    subject: cert?.subject ?? parsed.hostname,
    validTo: cert?.validTo ?? '',
    cookies: cookies.length,
    bytes,
  };
}

export async function clearSite(ses: Session, value: string): Promise<void> {
  const origin = siteOrigin(value);
  if (!origin) return;
  const cookies = await ses.cookies.get({ url: origin });
  await ses.clearStorageData({ origin });
  await Promise.all(
    cookies.map((cookie) => {
      const host = (cookie.domain || '').replace(/^\./, '');
      if (!host) return Promise.resolve();
      const scheme = cookie.secure ? 'https' : 'http';
      return ses.cookies.remove(`${scheme}://${host}${cookie.path || '/'}`, cookie.name);
    }),
  );
}
