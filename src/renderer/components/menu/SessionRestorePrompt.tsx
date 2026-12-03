import { useBrowserStore } from '../../stores/browser-store';

export function SessionRestorePrompt() {
  const offer = useBrowserStore((s) => s.sessionRestore);
  const accept = useBrowserStore((s) => s.acceptSessionRestore);
  const decline = useBrowserStore((s) => s.declineSessionRestore);

  if (!offer) return null;

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/50 p-6">
      <section className="w-full max-w-md border border-line bg-surface-1 p-5 text-ink shadow-[0_24px_80px_rgba(0,0,0,0.45)]">
        <h2 className="text-[15px] font-medium">Continue where you left off?</h2>
        <p className="mt-2 text-[13px] leading-relaxed text-ink-soft">
          You had tabs open when you closed KairoBrowser. Reopen them now?
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => decline()}
            className="h-9 min-w-[72px] rounded-lg px-3 text-[13px] text-ink-soft hover:bg-surface-3 hover:text-ink"
          >
            No
          </button>
          <button
            type="button"
            onClick={() => accept()}
            className="h-9 min-w-[72px] rounded-lg bg-surface-3 px-3 text-[13px] text-ink hover:bg-surface-4"
          >
            Yes
          </button>
        </div>
      </section>
    </div>
  );
}
