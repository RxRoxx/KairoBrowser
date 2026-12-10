import { useEffect, useState } from 'react';

interface Sample {
  ms: number;
  fps: number;
  stable: boolean;
}

/** Frame time over half a second. Stable stays at 50 fps or better, without a long hitch. */
export function FrameMeter({ className = '' }: { className?: string }) {
  const [sample, setSample] = useState<Sample | null>(null);

  useEffect(() => {
    let frames = 0;
    let elapsed = 0;
    let worst = 0;
    let last = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const dt = now - last;
      last = now;
      // A hidden window pauses animation frames. That gap is not a hitch.
      if (document.hidden || dt > 1000) {
        raf = requestAnimationFrame(tick);
        return;
      }
      frames += 1;
      elapsed += dt;
      if (dt > worst) worst = dt;
      if (elapsed >= 500) {
        const fps = Math.round((frames * 1000) / elapsed);
        const ms = Math.round(elapsed / frames);
        setSample({ ms, fps, stable: fps >= 50 && worst < 50 });
        frames = 0;
        elapsed = 0;
        worst = 0;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  const stable = sample?.stable ?? true;

  return (
    <div
      className={`no-drag flex items-center gap-2 px-3 pb-1.5 pt-1 text-[10px] tabular-nums text-ink-faint ${className}`.trim()}
    >
      <span>{sample ? `${sample.ms} ms` : '— ms'}</span>
      <span>{sample ? `${sample.fps} fps` : '— fps'}</span>
      <span className={`ml-auto ${stable ? 'text-[#3dd68c]' : 'text-danger'}`}>
        {sample ? (stable ? 'Stable' : 'Issues') : '—'}
      </span>
    </div>
  );
}
