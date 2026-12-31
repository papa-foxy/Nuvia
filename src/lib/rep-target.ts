/**
 * Reads a routine's reps text: "10-12", "15 per side", "30-45 sec", "1 min".
 * Timed exercises (planks, holds) are counted in seconds everywhere.
 */
export interface RepTarget {
  min: number;
  max: number;
  unit: 'reps' | 'sec';
  perSide: boolean;
  /** No number was given ("to failure"), so there is no range to compare with. */
  open: boolean;
}

export function parseRepTarget(text: string | null | undefined): RepTarget {
  const t = (text || '').toLowerCase();
  const inMinutes = /\d\s*(?:m|mins?|minutes?)\b/.test(t);
  const inSeconds = /\d\s*(?:s|secs?|seconds?)\b/.test(t);
  const range = t.match(/(\d+(?:\.\d+)?)(?:\s*(?:-|–|to)\s*(\d+(?:\.\d+)?))?/);
  const scale = inMinutes && !inSeconds ? 60 : 1;
  const a = range ? Math.round(Number(range[1]) * scale) : 10;
  const b = range?.[2] ? Math.round(Number(range[2]) * scale) : a;
  return {
    min: Math.max(1, Math.min(a, b)),
    max: Math.max(1, Math.max(a, b)),
    unit: inMinutes || inSeconds ? 'sec' : 'reps',
    perSide: /per (?:side|leg|arm)|each (?:side|leg|arm)|\/ ?side/.test(t),
    open: !range,
  };
}

/** "12 reps", "38 sec" */
export function formatAmount(value: number, unit: 'reps' | 'sec'): string {
  return unit === 'sec' ? `${value} sec` : `${value} ${value === 1 ? 'rep' : 'reps'}`;
}

export function formatRange(t: RepTarget): string {
  const n = t.min === t.max ? `${t.min}` : `${t.min}–${t.max}`;
  return t.unit === 'sec' ? `${n} sec` : `${n} reps`;
}
