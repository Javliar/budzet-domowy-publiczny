import { describe, expect, it } from 'vitest';
import { darkTheme, lightTheme, sand } from './index';

function contrast(a: string, b: string): number {
  const luminance = (hex: string) => {
    const rgb = hex.replace('#', '').match(/../g)!.map((part) => {
      const value = parseInt(part, 16) / 255;
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
    return rgb[0]! * 0.2126 + rgb[1]! * 0.7152 + rgb[2]! * 0.0722;
  };
  const values = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (values[0]! + 0.05) / (values[1]! + 0.05);
}

describe('Kolorystyka aplikacji', () => {
  it('stosuje powierzchnie i akcent palety', () => {
    expect(lightTheme.palette.background.default).toBe('#FFFFFF');
    expect(sand.light.background.sidebar).toBe('#EDF0F3');
    expect(lightTheme.palette.primary.main).toBe('#1D7656');
    expect(lightTheme.palette.divider).toBe('#E1E5E9');
    expect(darkTheme.palette.background.default).toBe('#1C1C1B');
    expect(darkTheme.palette.background.paper).toBe('#212120');
    expect(sand.dark.background.sidebar).toBe('#141414');
    expect(darkTheme.palette.primary.main).toBe('#5FC39A');
  });

  for (const mode of ['light', 'dark'] as const) {
    it(`kolory ostrzeżeń i informacji są czytelne na tle: ${mode}`, () => {
      const tokens = sand[mode];
      expect(contrast(tokens.semantic.warning, tokens.background.surface)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(tokens.semantic.info, tokens.background.surface)).toBeGreaterThanOrEqual(4.5);
    });
  }

  for (const mode of ['light', 'dark'] as const) {
    it(`zachowuje czytelność tekstu i przycisków: ${mode}`, () => {
      const tokens = sand[mode];
      expect(contrast(tokens.brand.primary, tokens.text.inverse)).toBeGreaterThanOrEqual(4.5);
      for (const surface of Object.values(tokens.background)) {
        expect(contrast(tokens.text.primary, surface)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(tokens.text.secondary, surface)).toBeGreaterThanOrEqual(4.5);
      }
    });
  }

  it('siatka, oś i podpowiedź wykresów są neutralne, a podpowiedź czytelna', () => {
    expect(sand.light.chart).toEqual({ grid: '#E8EDF1', axis: '#C5CDD5', tooltipBackground: '#17221D', tooltipText: '#FFFFFF', selection: '#23825F' });
    expect(sand.dark.chart).toEqual({ grid: '#2E2E2C', axis: '#575750', tooltipBackground: '#EFEEE9', tooltipText: '#1C1C1B', selection: '#23825F' });
    for (const mode of ['light', 'dark'] as const) {
      expect(contrast(sand[mode].chart.tooltipText, sand[mode].chart.tooltipBackground)).toBeGreaterThanOrEqual(7);
    }
  });

  it('nie zmienia kolorów zysku i straty', () => {
    expect([lightTheme.palette.success.main, lightTheme.palette.error.main]).toEqual(['#078A5B', '#D33F3F']);
    expect([darkTheme.palette.success.main, darkTheme.palette.error.main]).toEqual(['#66B889', '#E2776F']);
  });
});

describe('Pasek przewijania', () => {
  for (const [mode, theme] of [['light', lightTheme], ['dark', darkTheme]] as const) {
    it(`ma kolory motywu w całej aplikacji i jest widoczny na każdym tle: ${mode}`, () => {
      const css = theme.components?.MuiCssBaseline?.styleOverrides as { html?: { scrollbarColor?: string } };
      const [thumb, track] = css.html?.scrollbarColor?.split(' ') ?? [];
      expect(track).toBe('transparent');
      for (const surface of Object.values(sand[mode].background)) expect(contrast(thumb!, surface)).toBeGreaterThanOrEqual(3);
    });
  }
});
