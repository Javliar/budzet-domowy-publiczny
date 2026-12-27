import { lazy, memo, Suspense } from 'react';
import { Box, CircularProgress } from '@mui/material';

const ReactECharts = lazy(() => import('echarts-for-react'));

// pomija kosztowne przerysowanie ECharts przy niezwiązanych zmianach stanu (formularze, refetch co 30 s).
export const Chart = memo(function Chart({ option, height = 320 }: { option: Record<string, any>; height?: number | string }): JSX.Element {
  return (
    <Suspense fallback={<Box sx={{ height, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><CircularProgress size={22} /></Box>}>
      <ReactECharts option={option} notMerge lazyUpdate style={{ height }} />
    </Suspense>
  );
});
