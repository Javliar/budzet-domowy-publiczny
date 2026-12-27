import { Accordion, AccordionSummary, AccordionDetails, Box, Stack, Typography, Table, TableHead, TableRow, TableCell, TableBody } from '@mui/material';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import CalculateOutlinedIcon from '@mui/icons-material/CalculateOutlined';
import { formatMoney } from '../../lib/format';

export function AmountExplanation({ title = 'Jak powstały te kwoty?', capturedAt, rule, rows, sources, limitations }: { title?: string; capturedAt?: string; rule: string; rows: Array<[string, string | null | undefined, string]>; sources?: Array<{ id: string; date: string; description: string }>; limitations: string }) {
  const money = (n: string | null | undefined) => n == null ? 'Nie obliczono — dane niepełne' : formatMoney({ amountMinor: n, currency: 'PLN' });
  return <Accordion disableGutters elevation={0} sx={{ border: 1, borderColor: 'divider', borderRadius: '12px !important', '&:before': { display: 'none' } }}><AccordionSummary expandIcon={<ExpandMoreIcon />} sx={{ '& .MuiAccordionSummary-content': { alignItems: 'center', gap: 1 } }}><CalculateOutlinedIcon fontSize="small" color="primary" /><Typography sx={{ fontWeight: 650, color: 'primary.main' }}>{title}</Typography></AccordionSummary><AccordionDetails sx={{ '& td, & th': { whiteSpace: 'normal !important', overflow: 'visible !important', textOverflow: 'clip !important', maxWidth: 'none !important' } }}><Stack spacing={2}>
    {capturedAt && <Typography variant="caption">Wyliczono: {new Date(capturedAt).toLocaleString('pl-PL')}. To moment obliczenia, nie potwierdzenie aktualności wszystkich dokumentów.</Typography>}
    <Typography variant="body2">{rule}</Typography>
    <Box sx={{ overflowX: 'auto' }}><Table size="small"><TableHead><TableRow><TableCell>Kwota</TableCell><TableCell align="right">Wynik</TableCell><TableCell>Skąd pochodzi / jak jest liczona</TableCell></TableRow></TableHead><TableBody>{rows.map(([name, value, detail]) => <TableRow key={name}><TableCell>{name}</TableCell><TableCell align="right">{money(value)}</TableCell><TableCell sx={{ whiteSpace: 'normal', minWidth: 180 }}>{detail}</TableCell></TableRow>)}</TableBody></Table></Box>
    {sources && <Box><Typography variant="subtitle2">Dane wejściowe i ich źródła</Typography>{sources.length ? sources.map(s => <Typography key={s.id} variant="body2" sx={{ overflowWrap: 'anywhere' }}>{s.date} · {s.description}</Typography>) : <Typography variant="body2">Brak wpisów. Zerowy przychód wymaga osobnego potwierdzenia w ustawieniach rocznych.</Typography>}</Box>}
    <Typography variant="body2" color="text.secondary">{limitations}</Typography>
  </Stack></AccordionDetails></Accordion>;
}
