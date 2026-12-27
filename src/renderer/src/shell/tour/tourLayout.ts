export type Rect = { left: number; top: number; width: number; height: number };
export type Size = { width: number; height: number };

const GAP = 16;
/** Odstęp obwódki od podświetlanego elementu. */
export const HIGHLIGHT_PADDING = 6;

const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(value, Math.max(min, max)));

const overlap = (a: Rect, b: Rect): number =>
  Math.max(0, Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left)) *
  Math.max(0, Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top));

/** Obszar elementu z odstępem, przycięty do okna; null, gdy element jest poza oknem. */
export function highlightRect(rect: Rect, viewport: Size): Rect | null {
  const left = Math.max(2, rect.left - HIGHLIGHT_PADDING);
  const top = Math.max(2, rect.top - HIGHLIGHT_PADDING);
  const right = Math.min(viewport.width - 2, rect.left + rect.width + HIGHLIGHT_PADDING);
  const bottom = Math.min(viewport.height - 2, rect.top + rect.height + HIGHLIGHT_PADDING);
  return right > left && bottom > top ? { left, top, width: right - left, height: bottom - top } : null;
}

/** Miejsce dymku: przy podświetlonym elemencie, a gdy się nie da, tam gdzie najmniej go zasłania. */
export function placeCard(highlights: readonly Rect[], card: Size, viewport: Size): { left: number; top: number } {
  const fit = (left: number, top: number): Rect => ({
    left: clamp(left, GAP, viewport.width - card.width - GAP),
    top: clamp(top, GAP, viewport.height - card.height - GAP),
    ...card
  });
  const centre = fit((viewport.width - card.width) / 2, (viewport.height - card.height) / 2);
  if (highlights.length === 0) return { left: centre.left, top: centre.top };
  const candidates = [
    ...highlights.flatMap((h) => [
      fit(h.left + h.width + GAP, h.top),
      fit(h.left, h.top + h.height + GAP),
      fit(h.left - card.width - GAP, h.top),
      fit(h.left, h.top - card.height - GAP)
    ]),
    fit(viewport.width, viewport.height),
    fit(0, viewport.height)
  ];
  // Liczy się część zasłoniętego elementu, nie piksele: mały przycisk zasłonięty w całości jest gorszy niż róg dużej tabeli.
  const covered = (candidate: Rect): number => highlights.reduce((sum, h) => sum + overlap(candidate, h) / (h.width * h.height), 0);
  const best = candidates.reduce((a, b) => (covered(b) < covered(a) ? b : a));
  return { left: best.left, top: best.top };
}
