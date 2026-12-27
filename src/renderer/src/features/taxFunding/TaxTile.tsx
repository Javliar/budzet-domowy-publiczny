import { Box, Typography } from '@mui/material';
import { planningMoney } from './TaxCalculatorPanel';

export function Tile({ label, value, caption, strong }: { label: string; value: string | null; caption: string; strong?: boolean }): JSX.Element {
  return <Box sx={{ p: 2, border: 1, borderColor: strong ? 'primary.main' : 'divider', borderRadius: 2 }}><Typography variant="body2" color="text.secondary">{label}</Typography><Typography sx={{ fontSize: 22, fontWeight: 650, fontVariantNumeric: 'tabular-nums' }}>{planningMoney(value)}</Typography><Typography variant="caption" color="text.secondary">{caption}</Typography></Box>;
}
