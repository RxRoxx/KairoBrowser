import { addressTyping } from './chrome-sync';

/** True when the header, home, or sidebar search field currently has the caret. */
export function searchBarActive(): boolean {
  if (addressTyping()) return true;
  const el = document.activeElement;
  if (!(el instanceof HTMLElement)) return false;
  if (el.id === 'kairo-address' || el.id === 'kairo-home-search') return true;
  if (el.closest('[data-sidebar-search]')) return true;
  return false;
}

function focusHomeField(field: HTMLTextAreaElement | HTMLInputElement) {
  field.focus();
  if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) {
    const end = field.value.length;
    try {
      field.setSelectionRange(end, end);
    } catch {
      // Some inputs reject selection ranges.
    }
  }
}

function focusHeaderField() {
  const field = document.getElementById('kairo-address');
  if (!(field instanceof HTMLInputElement)) return false;
  field.dataset.keep = '1';
  field.focus();
  return true;
}

/** Puts the caret in the top address bar after a new tab has rendered. */
export function focusAddressBar() {
  window.requestAnimationFrame(() => {
    window.requestAnimationFrame(() => {
      focusHeaderField();
    });
  });
}

/** Puts the caret in the homepage search field. */
export function focusHomeSearch() {
  focusNewTabSearch(true);
}

/**
 * New home tab focus:
 * - homepage middle search when it is on screen (Brand/search enabled)
 * - header address bar only when that middle search is off / missing
 */
export function focusNewTabSearch(_preferHome = true) {
  let frames = 0;
  const tryFocus = () => {
    const home = document.getElementById('kairo-home-search');
    if (home instanceof HTMLTextAreaElement || home instanceof HTMLInputElement) {
      // Clear any header keep flag so AddressBar does not steal the caret back.
      const header = document.getElementById('kairo-address');
      if (header instanceof HTMLInputElement) delete header.dataset.keep;
      focusHomeField(home);
      return;
    }
    frames += 1;
    // Home mounts after the tab switch — wait a few frames before falling back.
    if (frames < 45) {
      requestAnimationFrame(tryFocus);
      return;
    }
    focusHeaderField();
  };
  requestAnimationFrame(() => requestAnimationFrame(tryFocus));
}
