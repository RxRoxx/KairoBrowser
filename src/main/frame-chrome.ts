/** Shared Round chrome metrics for overlays (sidebar ↔ extension popups). */

let sidebarWidth = 280;
let frameInset = 0;

export function setFrameChrome(width: number, inset: number): void {
  sidebarWidth = Math.max(220, Math.min(420, Math.round(width)));
  frameInset = Math.max(0, Math.min(24, Math.round(inset)));
}

export function getFrameChrome(): { width: number; round: boolean } {
  return { width: sidebarWidth, round: frameInset > 0 };
}
