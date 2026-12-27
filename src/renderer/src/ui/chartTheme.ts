// Motyw wykresów ECharts: kolory tekstu, osi, siatki i podpowiedzi zależne od trybu jasny/ciemny.
// Kolory siatki, osi i podpowiedzi pochodzą z sand.*.chart (theme/index.ts).
import { SAND_SERIES_DARK, SAND_SERIES_LIGHT } from './chartColors';
import { sand } from '../theme';

export type ChartPalette = {
  chartTextColor: string;
  chartPrimaryTextColor: string;
  chartAxisColor: string;
  chartGridColor: string;
  chartTooltipBackground: string;
  chartTooltipText: string;
  seriesColors: readonly string[];
};

type ThemeTextPalette = { text: { primary: string; secondary: string }; divider: string };

export function chartPaletteFor(mode: 'light' | 'dark', palette: ThemeTextPalette): ChartPalette {
  return {
    chartTextColor: palette.text.secondary,
    chartPrimaryTextColor: palette.text.primary,
    // Siatka, oś i podpowiedź z tokenów motywu (sand.*.chart).
    chartAxisColor: sand[mode].chart.axis,
    chartGridColor: sand[mode].chart.grid,
    chartTooltipBackground: sand[mode].chart.tooltipBackground,
    chartTooltipText: sand[mode].chart.tooltipText,
    seriesColors: mode === 'dark' ? SAND_SERIES_DARK : SAND_SERIES_LIGHT
  };
}

/**
 * Uzupełnia opcje wykresu o kolory motywu. Wartości podane w `option` mają pierwszeństwo
 * (np. własny `axisLabel.color`), motyw dopisuje tylko brakujące.
 */
export function applyChartTheme(option: Record<string, any>, palette: ChartPalette): Record<string, any> {
  const { chartTextColor, chartPrimaryTextColor, chartAxisColor, chartGridColor, chartTooltipBackground, chartTooltipText } = palette;
  const themeSeries = (series: any): any => {
    if (Array.isArray(series)) return series.map(themeSeries);
    if (!series) return series;
    return {
      ...series,
      label: series.label ? { color: chartPrimaryTextColor, ...series.label } : series.label,
      labelLine: series.labelLine ? { lineStyle: { color: chartAxisColor }, ...series.labelLine } : series.labelLine
    };
  };
  const themeAxis = (axis: any): any => {
    if (Array.isArray(axis)) return axis.map(themeAxis);
    if (!axis) return axis;
    return {
      ...axis,
      axisLine: { lineStyle: { color: chartAxisColor }, ...axis.axisLine },
      axisTick: { lineStyle: { color: chartAxisColor }, ...axis.axisTick },
      axisLabel: { color: chartTextColor, ...axis.axisLabel },
      nameTextStyle: { color: chartTextColor, ...axis.nameTextStyle },
      splitLine: { lineStyle: { color: chartGridColor }, ...axis.splitLine }
    };
  };
  return {
    backgroundColor: 'transparent',
    textStyle: { color: chartTextColor },
    ...option,
    title: option.title ? { ...option.title, textStyle: { color: chartPrimaryTextColor, ...option.title.textStyle }, subtextStyle: { color: chartTextColor, ...option.title.subtextStyle } } : option.title,
    legend: option.legend ? {
      type: 'scroll',
      left: 'center',
      itemWidth: 18,
      itemHeight: 10,
      itemGap: 16,
      pageButtonGap: 8,
      ...(option.legend.top === undefined && option.legend.bottom === undefined ? { top: 2 } : {}),
      ...option.legend,
      textStyle: { color: chartTextColor, ...option.legend.textStyle }
    } : option.legend,
    tooltip: option.tooltip ? {
      backgroundColor: chartTooltipBackground,
      borderColor: chartAxisColor,
      textStyle: { color: chartTooltipText },
      ...option.tooltip
    } : option.tooltip,
    xAxis: themeAxis(option.xAxis),
    yAxis: themeAxis(option.yAxis),
    series: themeSeries(option.series)
  };
}

/** Wszystko, czego funkcje budujące wykresy potrzebują z motywu aplikacji. */
export type ChartContext = { palette: ChartPalette; categoryMode: 'light' | 'dark'; paperColor: string; errorColor: string };
