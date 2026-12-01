import { AnimatePresence, animate, motion, useMotionValue, useReducedMotion, useTransform } from 'motion/react';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';

export type RollingNumberSize = 'md' | 'lg' | 'xl' | '2xl';
export type RollingNumberDirection = 'up' | 'down';

export interface RollingNumberProps {
  /** The number to show. When it changes, each digit that differs rolls to its new value. */
  value: number;
  /** Turns the number into text. Digits roll; everything else stays put. Default: US dollars with cents. */
  format?: (value: number) => string;
  /** md: 28 px figures. lg: 34 px. xl: 42 px. 2xl: 50 px. */
  size?: RollingNumberSize;
  /**
   * The chip after the number. Leave it out and it shows the last change once the value moves.
   * Pass a number to show that change instead. false hides it.
   */
  delta?: number | false;
  /** Formats the chip's amount, without its sign. Defaults to `format`. */
  formatDelta?: (amount: number) => string;
  /** Which way is good news. up shows a rise in green and a fall in red. */
  goodDirection?: RollingNumberDirection;
  /** Ms between the digits that change, left to right. */
  stagger?: number;
  /** Reads the final value out once each roll lands. */
  announce?: boolean;
  /** Spoken before the value in the announcement. */
  label?: string;
  className?: string;
}

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const formatUsd = (n: number) => usd.format(n);
const MINUS = '−';
/** The wheel: 0–9 twice, so a roll that passes 9 keeps going the same way. */
const WHEEL = Array.from({ length: 20 }, (_, i) => i % 10);
const ROLL = { type: 'spring' as const, stiffness: 170, damping: 24, mass: 1 };
const SIZES: Record<RollingNumberSize, { text: string; gap: string; chip: string }> = {
  '2xl': {
    text: 'text-[50px] leading-[56px] tracking-[-0.035em]',
    gap: 'gap-x-2 gap-y-1',
    chip: 'h-6 px-2 text-[13px] leading-5',
  },
  xl: {
    text: 'text-[42px] leading-[48px] tracking-[-0.03em]',
    gap: 'gap-x-2 gap-y-1',
    chip: 'h-6 px-2 text-[13px] leading-5',
  },
  lg: {
    text: 'text-[34px] leading-[40px] tracking-[-0.022em]',
    gap: 'gap-x-2 gap-y-1',
    chip: 'h-6 px-2 text-[13px] leading-5 tracking-[-0.003em]',
  },
  md: {
    text: 'text-[28px] leading-8 tracking-[-0.02em]',
    gap: 'gap-x-2 gap-y-1',
    chip: 'h-5 px-1.5 text-[12px] leading-4',
  },
};

const noSubscribe = () => () => {};

function useReduce() {
  const prefers = useReducedMotion();
  const hydrated = useSyncExternalStore(noSubscribe, () => true, () => false);
  return hydrated && Boolean(prefers);
}

function Wheel({
  digit,
  dir,
  delay,
  enter,
  reduce,
}: {
  digit: number;
  dir: 1 | -1;
  delay: number;
  enter: boolean;
  reduce: boolean;
}) {
  const [from] = useState(() => (enter && !reduce ? 0 : digit));
  const pos = useMotionValue(from);
  const y = useTransform(pos, (row) => `${-row * 5}%`);
  useEffect(() => {
    const now = ((pos.get() % 10) + 10) % 10;
    if (Math.abs(now - digit) < 0.001) {
      pos.set(digit);
      return;
    }
    if (reduce) {
      pos.set(digit);
      return;
    }
    let start = now;
    let target = digit >= now ? digit : digit + 10;
    if (dir < 0) {
      start = now + 10;
      target = digit + 10 <= start ? digit + 10 : digit;
    }
    pos.set(start);
    const controls = animate(pos, target, { ...ROLL, delay: delay / 1000, onComplete: () => pos.set(target % 10) });
    return () => controls.stop();
  }, [digit, dir, delay, reduce, pos]);
  return (
    <span className="relative inline-block overflow-clip [mask-image:linear-gradient(to_bottom,transparent,#000_14%,#000_86%,transparent)]">
      <span className="invisible before:content-['0']" />
      <motion.span style={{ y }} className="absolute inset-x-0 top-0 flex flex-col items-center">
        {WHEEL.map((d, i) => (
          <span key={i} data-d={d} className="before:content-[attr(data-d)]" />
        ))}
      </motion.span>
    </span>
  );
}

const keyed = (text: string) => text.split('').map((c, i) => ({ c, key: text.length - i }));

export function RollingNumber({
  value,
  format = formatUsd,
  size = 'lg',
  delta,
  formatDelta,
  goodDirection = 'up',
  stagger = 40,
  announce = true,
  label,
  className = '',
}: RollingNumberProps) {
  const reduce = useReduce();
  const text = format(value);
  const s = SIZES[size];
  const [last, setLast] = useState({
    value,
    text,
    dir: 1 as 1 | -1,
    change: 0,
    delays: {} as Record<number, number>,
    changed: 0,
  });
  if (value !== last.value || text !== last.text) {
    const dir: 1 | -1 = value >= last.value ? 1 : -1;
    const before = new Map(keyed(last.text).map((k) => [k.key, k.c]));
    const delays: Record<number, number> = {};
    let order = 0;
    for (const k of keyed(text)) {
      if (/\d/.test(k.c) && before.get(k.key) !== k.c) delays[k.key] = order++ * stagger;
    }
    setLast({ value, text, dir, change: value - last.value, delays, changed: order });
  }

  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(id);
  }, []);

  const shownDelta = delta === false ? null : typeof delta === 'number' ? delta : last.change !== 0 ? last.change : null;
  const fmtDelta = formatDelta ?? format;
  const deltaText =
    shownDelta === null ? '' : `${shownDelta > 0 ? '+' : shownDelta < 0 ? MINUS : ''}${fmtDelta(Math.abs(shownDelta))}`;
  const good = shownDelta === null || shownDelta === 0 ? null : (shownDelta > 0) === (goodDirection === 'up');
  const tone =
    good === null ? 'bg-white/10 text-white/55' : good ? 'bg-[#3dd68c]/15 text-[#3dd68c]' : 'bg-danger/15 text-danger';

  const [spoken, setSpoken] = useState('');
  const seenText = useRef(text);
  useEffect(() => {
    const changed = text !== seenText.current;
    seenText.current = text;
    if (!announce || !changed) return;
    setSpoken('');
    const words = shownDelta ? `, ${shownDelta > 0 ? 'up' : 'down'} ${fmtDelta(Math.abs(shownDelta))}` : '';
    const id = window.setTimeout(
      () => setSpoken(`${label ? `${label}: ` : ''}${text}${words}`),
      reduce ? 0 : 650 + last.changed * stagger,
    );
    return () => window.clearTimeout(id);
  }, [text, announce, shownDelta, fmtDelta, label, reduce, last.changed, stagger]);

  return (
    <span className={`relative inline-flex min-w-0 max-w-full flex-wrap items-center ${s.gap} ${className}`}>
      <span className={`relative whitespace-nowrap font-medium text-ink tabular-nums ${s.text}`}>
        <span className="sr-only">{text}</span>
        <span aria-hidden className="inline-flex select-none">
          {keyed(text).map(({ c, key }) =>
            /\d/.test(c) ? (
              <Wheel key={key} digit={Number(c)} dir={last.dir} delay={last.delays[key] ?? 0} enter={mounted} reduce={reduce} />
            ) : (
              <span key={`${key}${c}`} data-c={c} className="whitespace-pre before:content-[attr(data-c)]" />
            ),
          )}
        </span>
      </span>
      <AnimatePresence initial={false} mode="popLayout">
        {deltaText && (
          <motion.span
            key={`${deltaText}${last.value}`}
            initial={{ opacity: 0, y: reduce ? 0 : 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, transition: { duration: 0.12 } }}
            transition={
              reduce
                ? { duration: 0.15 }
                : {
                    opacity: { duration: 0.28, delay: 0.08 },
                    y: { type: 'spring', stiffness: 420, damping: 34, delay: 0.08 },
                  }
            }
            className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-full font-medium tabular-nums ${s.chip} ${tone}`}
          >
            {deltaText}
          </motion.span>
        )}
      </AnimatePresence>
      <span role="status" aria-live="polite" className="sr-only">
        {spoken}
      </span>
    </span>
  );
}
