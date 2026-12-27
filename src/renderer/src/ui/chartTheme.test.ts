import { describe, expect, it } from 'vitest';
import { applyChartTheme, chartPaletteFor } from './chartTheme';
import { SAND_SERIES_DARK, SAND_SERIES_LIGHT } from './chartColors';

const mui = { text: { primary: '#111111', secondary: '#555555' }, divider: '#DDDDDD' };

describe('chartTheme', () => {
  it('paleta zależy od trybu', () => {
    expect(chartPaletteFor('dark', mui)).toMatchObject({ chartGridColor: '#2E2E2C', chartTooltipBackground: '#EFEEE9', chartAxisColor: '#575750', seriesColors: SAND_SERIES_DARK });
    expect(chartPaletteFor('light', mui)).toMatchObject({ chartGridColor: '#E8EDF1', chartTextColor: '#555555', chartAxisColor: '#C5CDD5', seriesColors: SAND_SERIES_LIGHT });
  });

  it('dopisuje kolory osi, legendy i podpowiedzi, nie nadpisując własnych', () => {
    const palette = chartPaletteFor('light', mui);
    const themed = applyChartTheme({
      legend: { data: ['A'] },
      tooltip: { trigger: 'axis' },
      xAxis: { type: 'category', axisLabel: { color: '#FF0000' } },
      yAxis: [{ type: 'value' }],
      series: [{ type: 'pie', label: { show: true } }]
    }, palette);
    expect(themed.backgroundColor).toBe('transparent');
    expect(themed.legend).toMatchObject({ type: 'scroll', top: 2, data: ['A'], textStyle: { color: '#555555' } });
    expect(themed.tooltip).toMatchObject({ backgroundColor: '#17221D', trigger: 'axis' });
    expect(themed.xAxis.axisLabel.color).toBe('#FF0000');
    expect(themed.yAxis[0].splitLine.lineStyle.color).toBe('#E8EDF1');
    expect(themed.series[0].label).toEqual({ color: '#111111', show: true });
  });

  it('nie dodaje legendy ani podpowiedzi, gdy wykres ich nie ma', () => {
    const themed = applyChartTheme({ series: { type: 'bar' } }, chartPaletteFor('dark', mui));
    expect(themed.legend).toBeUndefined();
    expect(themed.tooltip).toBeUndefined();
  });
});
