// Kolory wykresów (seria piaskowa, kategorie, zysk/strata). Przeniesione z App.tsx bez zmian wartości.

// Kolory serii wykresów: primary, gold, neutral, blue, danger, violet.
// Zysk/strata (POSITIVE_COLOR/NEGATIVE_COLOR) i paleta kategorii bez zmian.
export const SAND_SERIES_LIGHT = ['#1D7656', '#946508', '#5B6862', '#2F6690', '#B13F49', '#6A57B8'];
export const SAND_SERIES_DARK = ['#5FC39A', '#E0BA70', '#C4C3BB', '#A0C7E3', '#F18B82', '#BDB4F0'];
const CATEGORY_CHART_COLORS = {
  light: [
    '#23825F', '#C45F5F', '#56617F', '#D08A1D', '#2E7D96',
    '#7A5BA6', '#277DA1', '#4F7A73', '#B24F7A', '#5D7C3A',
    '#3F88C5', '#3D6F8F', '#6A6FC1', '#6B7B3F', '#A15C7A',
    '#2F6F55', '#7B6FA8', '#D29A18', '#708090', '#3B82A0'
  ],
  dark: [
    '#2B946D', '#E2776F', '#7684A1', '#DDB15A', '#75A9C3',
    '#9A7BC0', '#59A7C5', '#69A093', '#D0789D', '#7FA260',
    '#67A9D4', '#5D93B2', '#8D91DD', '#91A35A', '#C981A0',
    '#66B889', '#9588C8', '#E2B44D', '#9CA79E', '#62A8C2'
  ]
} as const;
export const POSITIVE_COLOR = '#66B889';
export const NEGATIVE_COLOR = '#E2776F';
const OTHER_CATEGORY_COLORS = { light: '#5C78A8', dark: '#8299C4' };
const UNCATEGORIZED_COLORS = { light: '#B8AFA5', dark: '#6F7A72' };
const CATEGORY_COLOR_OVERRIDES: Record<string, { light: string; dark: string }> = {
  'bez kategorii': UNCATEGORIZED_COLORS,
  'edukacja i kursy': { light: '#7A5BA6', dark: '#9A7BC0' },
  'inne': OTHER_CATEGORY_COLORS,
  'mieszkanie': { light: '#23825F', dark: '#2B946D' },
  'mieszkanie i rachunki': { light: '#23825F', dark: '#2B946D' },
  'podatki i opłaty': { light: '#3D6F8F', dark: '#5D93B2' },
  'restauracje': { light: '#D08A1D', dark: '#DDB15A' },
  'transport': { light: '#4F7A73', dark: '#69A093' },
  'transfer wewnętrzny': { light: '#56617F', dark: '#7684A1' },
  'ubrania': { light: '#3F88C5', dark: '#67A9D4' },
  'wakacje': { light: '#B24F7A', dark: '#D0789D' },
  'zakupy online': { light: '#C48A2B', dark: '#E2B44D' },
  'zakupy spożywcze': { light: '#C45F5F', dark: '#E2776F' },
  'zdrowie': { light: '#5D7C3A', dark: '#7FA260' }
};
export const chartLabelColorFor = (color: string): string => {
  const hex = color.replace('#', '');
  const r = Number.parseInt(hex.slice(0, 2), 16);
  const g = Number.parseInt(hex.slice(2, 4), 16);
  const b = Number.parseInt(hex.slice(4, 6), 16);
  const luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  return luminance > 0.52 ? '#0a0d0c' : '#f1eadf';
};
const hashString = (value: string): number => {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index++) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
};
const clamp = (value: number): number => Math.max(0, Math.min(255, Math.round(value)));
const adjustHexColor = (hex: string, amount: number): string => {
  const raw = hex.replace('#', '');
  const r = Number.parseInt(raw.slice(0, 2), 16);
  const g = Number.parseInt(raw.slice(2, 4), 16);
  const b = Number.parseInt(raw.slice(4, 6), 16);
  const adjust = (channel: number): number => amount >= 0 ? channel + (255 - channel) * amount : channel * (1 + amount);
  return `#${[adjust(r), adjust(g), adjust(b)].map((value) => clamp(value).toString(16).padStart(2, '0')).join('')}`;
};
export const categoryChartColor = (key: string, mode: 'light' | 'dark' = 'dark'): string => {
  if (key === 'Inne') return OTHER_CATEGORY_COLORS[mode];
  if (key === 'Bez kategorii' || key === '__NULL__') return UNCATEGORIZED_COLORS[mode];
  const override = CATEGORY_COLOR_OVERRIDES[key.trim().toLocaleLowerCase('pl-PL')];
  if (override) return override[mode];
  const palette = CATEGORY_CHART_COLORS[mode];
  const hash = hashString(key || 'category');
  const base = palette[hash % palette.length] ?? palette[0]!;
  const variant = Math.floor(hash / palette.length) % 4;
  if (variant === 0) return base;
  if (mode === 'light') return variant === 1 ? adjustHexColor(base, -0.1) : variant === 2 ? adjustHexColor(base, 0.1) : adjustHexColor(base, -0.18);
  return variant === 1 ? adjustHexColor(base, 0.12) : variant === 2 ? adjustHexColor(base, -0.06) : adjustHexColor(base, 0.22);
};
