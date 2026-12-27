import { describe, expect, it } from 'vitest';
import { highlightRect, placeCard, type Rect } from './tourLayout';

const viewport = { width: 1400, height: 900 };
const card = { width: 400, height: 260 };
const intersects = (p: { left: number; top: number }, r: Rect): boolean =>
  p.left < r.left + r.width && p.left + card.width > r.left && p.top < r.top + r.height && p.top + card.height > r.top;

describe('ułożenie dymku samouczka', () => {
  it('stawia dymek obok pozycji menu i jej nie zasłania', () => {
    const target = { left: 10, top: 100, width: 220, height: 40 };
    const place = placeCard([target], card, viewport);
    expect(place.left).toBeGreaterThan(230);
    expect(intersects(place, target)).toBe(false);
  });

  it('nie zasłania żadnego z kilku podświetlonych elementów', () => {
    const targets = [{ left: 10, top: 820, width: 220, height: 40 }, { left: 1300, top: 10, width: 38, height: 38 }, { left: 1350, top: 10, width: 38, height: 38 }];
    const place = placeCard(targets, card, viewport);
    for (const target of targets) expect(intersects(place, target)).toBe(false);
  });

  it('woli zasłonić róg dużej tabeli niż małą zakładkę nad nią', () => {
    const tab = { left: 520, top: 130, width: 140, height: 40 };
    const table = { left: 250, top: 200, width: 1140, height: 690 };
    expect(intersects(placeCard([tab, table], card, viewport), tab)).toBe(false);
  });

  it('zostaje w oknie przy elemencie na krawędzi i przy elemencie na cały ekran', () => {
    for (const target of [{ left: 1360, top: 860, width: 38, height: 38 }, { left: 2, top: 2, width: 1396, height: 896 }]) {
      const place = placeCard([target], card, viewport);
      expect(place.left).toBeGreaterThanOrEqual(16);
      expect(place.top).toBeGreaterThanOrEqual(16);
      expect(place.left + card.width).toBeLessThanOrEqual(viewport.width - 16);
      expect(place.top + card.height).toBeLessThanOrEqual(viewport.height - 16);
    }
  });

  it('bez podświetlenia stoi na środku', () => {
    expect(placeCard([], card, viewport)).toEqual({ left: 500, top: 320 });
  });

  it('przycina podświetlenie do okna, a element poza oknem pomija', () => {
    expect(highlightRect({ left: 100, top: 700, width: 300, height: 900 }, viewport)).toEqual({ left: 94, top: 694, width: 312, height: 204 });
    expect(highlightRect({ left: 100, top: 1200, width: 300, height: 90 }, viewport)).toBeNull();
  });
});
