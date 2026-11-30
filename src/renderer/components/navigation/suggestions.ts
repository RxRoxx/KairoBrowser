import { parseAddressBarInput } from '../../../shared/address';
import type { HistoryEntry } from '../../../shared/types';

export interface SuggestRow {
  id: string;
  url: string;
  kind: 'search' | 'history';
  title: string;
  host: string;
  visits: number;
  favicon: string | null;
  query: string;
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

function score(entry: HistoryEntry, query: string): number | null {
  const host = hostOf(entry.url).toLowerCase();
  const title = (entry.title || '').toLowerCase();
  const url = entry.url.toLowerCase();
  const visits = entry.visits ?? 1;
  if (!query) return visits * 100 + entry.visitedAt / 1e13;
  if (!host.includes(query) && !title.includes(query) && !url.includes(query)) return null;
  let value = visits * 100;
  if (host.startsWith(query) || host.split('.').some((part) => part.startsWith(query))) value += 80;
  if (title.includes(query)) value += 20;
  value += entry.visitedAt / 1e13;
  return value;
}

export function buildSuggestions(history: HistoryEntry[], draft: string): SuggestRow[] {
  const query = draft.trim().toLowerCase();
  const ranked = history
    .map((entry) => ({ entry, score: score(entry, query) }))
    .filter((item): item is { entry: HistoryEntry; score: number } => item.score !== null)
    .sort((a, b) => b.score - a.score)
    .slice(0, 6)
    .map((item): SuggestRow => ({
      id: item.entry.id,
      url: item.entry.url,
      kind: 'history',
      title: item.entry.title || hostOf(item.entry.url),
      host: hostOf(item.entry.url),
      visits: item.entry.visits ?? 1,
      favicon: item.entry.favicon ?? null,
      query,
    }));

  if (!query) return ranked;
  const parsed = parseAddressBarInput(draft);
  if (parsed.kind === 'url') return ranked;
  return [
    {
      id: 'search',
      url: parsed.url,
      kind: 'search',
      title: `${draft.trim()} — Pesquisa DuckDuckGo`,
      host: '',
      visits: 0,
      favicon: null,
      query,
    },
    ...ranked,
  ];
}
