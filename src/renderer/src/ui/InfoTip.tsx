// Ikona „i” z wyjaśnieniem: działa po najechaniu i po wejściu klawiaturą, dlatego jest przyciskiem, a nie samą ikoną.
import type { ReactNode } from 'react';
import { ButtonBase, Tooltip } from '@mui/material';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';

export function InfoTip({ label, children }: { label: string; children: ReactNode }): JSX.Element {
  return <Tooltip title={children} arrow describeChild componentsProps={{ tooltip: { sx: { bgcolor: '#2b302e', maxWidth: 380, fontSize: 12.5, lineHeight: 1.5, whiteSpace: 'pre-line' } }, arrow: { sx: { color: '#2b302e' } } }}>
    <ButtonBase aria-label={label} sx={{ width: 20, height: 20, borderRadius: '50%', color: 'text.secondary', cursor: 'help', verticalAlign: 'middle', '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main' } }}><InfoOutlinedIcon sx={{ fontSize: 15 }} /></ButtonBase>
  </Tooltip>;
}
