import { memo, type ReactNode } from 'react';
import { Box, Card, CardContent, Stack, Tooltip, Typography } from '@mui/material';
import { formatMoney } from '../lib/format';
import appIcon from '../assets/app-icon.png';
import { sectionLabel } from './labels';

// Kolory zysku/straty pochodzą z palety motywu (success/error), a nie ze stałych.
const POSITIVE_COLOR = 'success.main';
const NEGATIVE_COLOR = 'error.main';

export const PageHeader = memo(function PageHeader({ title, description, eyebrow, action }: { title: string; description?: string; eyebrow?: string; action?: ReactNode }): JSX.Element {
  return (
    <Box
      component="header"
      sx={{
        display: 'flex',
        alignItems: { xs: 'flex-start', md: 'flex-end' },
        justifyContent: 'space-between',
        gap: 2,
        flexWrap: 'wrap',
        pt: { xs: 0.5, md: 1 },
        pb: { xs: 1, md: 1.5 }
      }}
    >
      <Box sx={{ minWidth: 0, flex: '1 1 320px' }}>
        <Typography variant="h4" component="h1" sx={{ lineHeight: 1.2, fontSize: { xs: 24, md: 28 }, mt: 0.25 }}>
          {title}
        </Typography>
        {description && (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75, maxWidth: 760 }}>
            {description}
          </Typography>
        )}
      </Box>
      {action && <Box sx={{ flexShrink: 0, maxWidth: '100%', display: 'flex', gap: 1, flexWrap: 'wrap' }}>{action}</Box>}
    </Box>
  );
});

export function MetricGrid({ children }: { children: ReactNode }): JSX.Element {
  return <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))', md: 'repeat(3, minmax(0, 1fr))', xl: 'repeat(5, minmax(0, 1fr))' }, gap: 1.5 }}>{children}</Box>;
}

export function TwoColumns({ children }: { children: ReactNode }): JSX.Element {
  return <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: 'minmax(0, 1fr) minmax(0, 1fr)' }, gap: 1.5 }}>{children}</Box>;
}

export const Metric = memo(function Metric({ title, value, tone, caption, captionTone }: { title: string; value: ReactNode; tone?: 'positive' | 'negative'; caption?: ReactNode; captionTone?: 'positive' | 'negative' }): JSX.Element {
  const color = tone === 'positive' ? POSITIVE_COLOR : tone === 'negative' ? NEGATIVE_COLOR : 'text.primary';
  const tooltip = title === 'Nominalna stopa zwrotu'
    ? 'Wynik portfela bez korekty o inflację. Pokazuje relację zysku lub straty do wpłat netto albo kosztu inwestycji.'
    : title === 'Szac. IRR'
        ? 'Przybliżona wewnętrzna stopa zwrotu uwzględniająca momenty wpłat i wypłat. To orientacyjny wynik pieniężnie ważony.'
        : '';
  return (
    <Card
      variant="outlined"
      sx={{
        height: '100%',
        position: 'relative',
        overflow: 'hidden',
        bgcolor: 'background.paper',
        borderColor: 'divider'
      }}
    >
      <CardContent sx={{ minHeight: 104, pt: 2 }}>
        <Tooltip title={tooltip} arrow disableHoverListener={!tooltip}>
          <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 500, cursor: tooltip ? 'help' : 'inherit' }}>
            {title}
          </Typography>
        </Tooltip>
        <Typography variant="h5" sx={{ mt: 1, fontWeight: 650, color, lineHeight: 1.2, fontSize: { xs: 22, md: 24 }, fontVariantNumeric: 'tabular-nums' }}>
          {value}
        </Typography>
        {caption && <Typography variant="caption" display="block" sx={{ mt: .65, color: captionTone === 'negative' ? NEGATIVE_COLOR : captionTone === 'positive' ? POSITIVE_COLOR : tone === 'negative' ? NEGATIVE_COLOR : tone === 'positive' ? POSITIVE_COLOR : 'text.secondary' }}>{caption}</Typography>}
      </CardContent>
    </Card>
  );
});

export const MetricDelta = memo(function MetricDelta({ title, value, tone, deltaPct, higherIsBetter = true, comparisonLabel }: {
  title: string;
  value: ReactNode;
  tone?: 'positive' | 'negative';
  deltaPct?: number | null;
  higherIsBetter?: boolean;
  comparisonLabel?: string;
}): JSX.Element {
  const color = tone === 'positive' ? POSITIVE_COLOR : tone === 'negative' ? NEGATIVE_COLOR : 'text.primary';
  const hasDelta = deltaPct !== null && deltaPct !== undefined && Number.isFinite(deltaPct);
  const isUp = hasDelta && (deltaPct as number) >= 0;
  const isGood = hasDelta ? isUp === higherIsBetter : false;
  const deltaColor = !hasDelta ? 'text.disabled' : isGood ? POSITIVE_COLOR : NEGATIVE_COLOR;
  return (
    <Card
      variant="outlined"
      sx={{
        height: '100%',
        position: 'relative',
        overflow: 'hidden',
        bgcolor: 'background.paper',
        borderColor: 'divider'
      }}
    >
      <CardContent sx={{ minHeight: 104, pt: 2 }}>
        <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 500 }}>
          {title}
        </Typography>
        <Typography variant="h5" sx={{ mt: 1, fontWeight: 650, color, lineHeight: 1.2, fontSize: { xs: 22, md: 24 }, fontVariantNumeric: 'tabular-nums' }}>
          {value}
        </Typography>
        <Box sx={{ mt: 0.75, display: 'flex', alignItems: 'center', gap: 0.6, flexWrap: 'wrap' }}>
          {hasDelta ? (
            <>
              <Box component="span" aria-label={isUp ? 'wzrost' : 'spadek'} sx={{ color: deltaColor, fontWeight: 600, fontSize: 12.5, display: 'inline-flex', alignItems: 'center', gap: 0.3 }}>
                {isUp ? '▲' : '▼'} {Math.abs(deltaPct as number).toFixed(1)}%
              </Box>
            </>
          ) : (
            <Typography variant="caption" color="text.disabled">brak danych z poprzedniego okresu</Typography>
          )}
        </Box>
      </CardContent>
    </Card>
  );
});

export function MetricWithPnl({ value, pnl }: { value: ReactNode; pnl: { amountMinor: string; currency: string } }): JSX.Element {
  const pnlMinor = BigInt(pnl.amountMinor);
  return <Box>{value}<Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>Niezrealizowany zysk/strata</Typography><Typography variant="body2" sx={{ color: pnlMinor < 0n ? NEGATIVE_COLOR : POSITIVE_COLOR, mt: 0.25, fontWeight: 600 }}>{formatMoney(pnl)}</Typography></Box>;
}

export function Row({ label, value }: { label: string; value: ReactNode }): JSX.Element {
  return <Stack direction="row" justifyContent="space-between" alignItems="center"><Typography color="text.secondary">{label}</Typography><Typography component="div" sx={{ fontWeight: 600 }}>{value}</Typography></Stack>;
}

export function BrandMark({ size = 32 }: { size?: number }): JSX.Element {
  return (
    <Box
      component="img"
      src={appIcon}
      alt=""
      aria-hidden
      sx={{
        width: size,
        height: size,
        flexShrink: 0,
        objectFit: 'contain',
        display: 'block'
      }}
    />
  );
}
