import { describe, expect, it } from 'vitest';
import { categoryChartColor, chartLabelColorFor, NEGATIVE_COLOR, POSITIVE_COLOR, SAND_SERIES_DARK, SAND_SERIES_LIGHT } from './chartColors';
import { sand } from '../theme';

function contrast(a: string, b: string): number {
  const lum = (hex: string) => hex.replace('#', '').match(/../g)!.map((part) => { const v = parseInt(part, 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i]!, 0);
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

describe('kolory serii wykresów', () => {
  it('pierwsza seria to akcent motywu', () => {
    expect(SAND_SERIES_LIGHT[0]).toBe(sand.light.brand.primary);
    expect(SAND_SERIES_DARK[0]).toBe(sand.dark.brand.primary);
  });

  it('każda seria odróżnia się od tła karty (≥ 3:1, jak elementy graficzne WCAG)', () => {
    for (const color of SAND_SERIES_LIGHT) expect(contrast(color, sand.light.background.surface)).toBeGreaterThanOrEqual(3);
    for (const color of SAND_SERIES_DARK) expect(contrast(color, sand.dark.background.surface)).toBeGreaterThanOrEqual(3);
  });

  it('serie są unikalne', () => {
    expect(new Set(SAND_SERIES_LIGHT).size).toBe(6);
    expect(new Set(SAND_SERIES_DARK).size).toBe(6);
  });
});

describe('chartColors', () => {
  it('kolory zysku i straty pozostają bez zmian', () => {
    expect(POSITIVE_COLOR).toBe('#66B889');
    expect(NEGATIVE_COLOR).toBe('#E2776F');
  });

  it('kategorie specjalne i nadpisane mają stałe kolory', () => {
    expect(categoryChartColor('Inne', 'light')).toBe('#5C78A8');
    expect(categoryChartColor('__NULL__', 'dark')).toBe('#6F7A72');
    expect(categoryChartColor('Zakupy spożywcze', 'light')).toBe('#C45F5F');
    expect(categoryChartColor('  TRANSPORT ', 'dark')).toBe('#69A093');
  });

  it('kolor pozostałych kategorii jest deterministyczny i poprawnym kodem hex', () => {
    const first = categoryChartColor('Hobby', 'light');
    expect(first).toMatch(/^#[0-9a-fA-F]{6}$/);
    expect(categoryChartColor('Hobby', 'light')).toBe(first);
  });

  it('dobiera ciemny napis na jasnym tle i jasny na ciemnym', () => {
    expect(chartLabelColorFor('#FFFFFF')).toBe('#0a0d0c');
    expect(chartLabelColorFor('#23825F')).toBe('#f1eadf');
  });
});
