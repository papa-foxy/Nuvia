/**
 * Body fat % from height and waist (Relative Fat Mass, Woolcott & Bergman 2018).
 * One reading can be several points off; the change over time is what is useful.
 */
export function bodyFatFromWaist(
  sex: string | null | undefined,
  heightCm: number | null | undefined,
  waistCm: number | null | undefined,
): number | null {
  const h = Number(heightCm);
  const w = Number(waistCm);
  if ((sex !== 'male' && sex !== 'female') || !(h > 0) || !(w > 0)) return null;
  const pct = (sex === 'male' ? 64 : 76) - 20 * (h / w);
  return pct >= 3 && pct <= 65 ? Math.round(pct * 10) / 10 : null;
}

/** The latest estimate, and the change since the first waist measurement. */
export function bodyFatProgress(
  checkins: { date: string; waist_cm: number | null }[],
  sex: string | null | undefined,
  heightCm: number | null | undefined,
): { latest: number; date: string; change: number | null } | null {
  const points = [...checkins]
    .sort((a, b) => a.date.localeCompare(b.date))
    .flatMap((c) => {
      const pct = bodyFatFromWaist(sex, heightCm, c.waist_cm);
      return pct === null ? [] : [{ date: c.date, pct }];
    });
  if (points.length === 0) return null;
  const last = points[points.length - 1];
  return {
    latest: last.pct,
    date: last.date,
    change: points.length > 1 ? Math.round((last.pct - points[0].pct) * 10) / 10 : null,
  };
}
