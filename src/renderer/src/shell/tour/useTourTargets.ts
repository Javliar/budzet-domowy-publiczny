import { useEffect, useState } from 'react';
import { highlightRect, type Rect } from './tourLayout';
import type { TourStep } from './tourSteps';

const MEASURE_EVERY_MS = 150;
const BELOW_TOPBAR_PX = 96;

function visibleTarget(name: string): HTMLElement | null {
  return [...document.querySelectorAll<HTMLElement>(`[data-tour="${name}"]`)].find((element) => {
    const { width, height } = element.getBoundingClientRect();
    return width > 0 && height > 0 && element.checkVisibility({ visibilityProperty: true });
  }) ?? null;
}

/** Wysokiej karty nie przewijamy, gdy widać jej początek: przewinięcie schowałoby zakładki nad nią. */
function isInView(element: HTMLElement): boolean {
  const { top, bottom } = element.getBoundingClientRect();
  return top >= 0 && (bottom <= window.innerHeight || top < window.innerHeight * 0.5);
}

/** Karty wyższej niż okno nie środkujemy, bo jej nagłówek wyszedłby poza ekran. */
function showElement(element: HTMLElement): void {
  const { top, height } = element.getBoundingClientRect();
  if (height > window.innerHeight * 0.7) window.scrollBy(0, top - BELOW_TOPBAR_PX);
  else element.scrollIntoView({ block: 'center' });
}

function targetsOf(step: TourStep): HTMLElement[] {
  const found = step.targets.map(visibleTarget).filter((element): element is HTMLElement => element !== null);
  if (found.length > 0) return found;
  // W wąskim oknie nie ma menu bocznego, więc pozycje z menu wskazuje przycisk ☰.
  const spare = [step.fallback, 'menu', 'page-toolbar'].map((name) => (name ? visibleTarget(name) : null)).find((element) => element !== null);
  return spare ? [spare] : [];
}

const sameRects = (a: readonly Rect[], b: readonly Rect[]): boolean =>
  a.length === b.length && a.every((rect, index) => {
    const other = b[index]!;
    return rect.left === other.left && rect.top === other.top && rect.width === other.width && rect.height === other.height;
  });

/** Położenie podświetlanych elementów. Mierzy je cyklicznie, bo ekran dorysowuje się po pobraniu danych i zmienia rozmiar okna. */
export function useTourTargets(step: TourStep | null): readonly Rect[] {
  const [rects, setRects] = useState<readonly Rect[]>([]);
  useEffect(() => {
    if (!step) { setRects([]); return; }
    const settled = new Set<HTMLElement>();
    const measure = (): void => {
      const elements = targetsOf(step);
      // Od końca, żeby przy braku miejsca na wszystko widoczny został pierwszy, najważniejszy cel.
      for (const element of [...elements].reverse()) {
        if (settled.has(element)) continue;
        settled.add(element);
        if (!isInView(element)) showElement(element);
      }
      const viewport = { width: window.innerWidth, height: window.innerHeight };
      const next = elements.map((element) => highlightRect(element.getBoundingClientRect(), viewport)).filter((rect): rect is Rect => rect !== null);
      setRects((current) => (sameRects(current, next) ? current : next));
    };
    // Pierwszy pomiar po przejściu na nowy ekran, a nie na poprzednim.
    const first = requestAnimationFrame(measure);
    const timer = window.setInterval(measure, MEASURE_EVERY_MS);
    return () => { cancelAnimationFrame(first); window.clearInterval(timer); };
  }, [step]);
  return rects;
}
