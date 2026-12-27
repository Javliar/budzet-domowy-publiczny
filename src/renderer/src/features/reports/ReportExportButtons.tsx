import { useEffect, useState } from 'react';
import { Button, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, Radio, RadioGroup, Stack, Typography } from '@mui/material';
import DownloadOutlinedIcon from '@mui/icons-material/DownloadOutlined';
import { exportTable, type ExportCellValue, type ExportFormat } from '../../lib/export';

interface ReportExportProps {
  baseName: string;
  headers: string[];
  rows: ExportCellValue[][];
  allHeaders?: string[];
  allRows?: ExportCellValue[][];
  summaryLabel?: string;
  allLabel?: string;
}

/** Wybór zakresu i formatu; okno otwiera przycisk albo pozycja menu. */
export function ReportExportDialog({ open, onClose, baseName, headers, rows, allHeaders, allRows, summaryLabel = 'Eksportuj tylko podsumowanie', allLabel = 'Eksportuj wszystko' }: ReportExportProps & { open: boolean; onClose: () => void }): JSX.Element {
  const [scope, setScope] = useState<'SUMMARY' | 'ALL'>('SUMMARY');
  const [format, setFormat] = useState<ExportFormat>('xlsx');
  useEffect(() => { if (!open) setScope('SUMMARY'); }, [open]);
  const exportSelected = (): void => {
    const includeAll = scope === 'ALL' && allRows && allHeaders;
    void exportTable(baseName, includeAll ? allHeaders : headers, includeAll ? allRows : rows, format);
    onClose();
  };
  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle>Eksport danych</DialogTitle>
      <DialogContent>
        <Stack spacing={2.5} sx={{ pt: 0.5 }}>
          <Stack spacing={0.5}>
            <Typography variant="subtitle2">Zakres</Typography>
            <RadioGroup value={scope} onChange={(event) => setScope(event.target.value as 'SUMMARY' | 'ALL')}>
              <FormControlLabel value="SUMMARY" control={<Radio />} label={summaryLabel} />
              <FormControlLabel value="ALL" control={<Radio />} label={allLabel} disabled={!allRows?.length} />
            </RadioGroup>
          </Stack>
          <Stack spacing={0.5}>
            <Typography variant="subtitle2">Format pliku</Typography>
            <RadioGroup row value={format} onChange={(event) => setFormat(event.target.value as ExportFormat)}>
              <FormControlLabel value="xlsx" control={<Radio />} label="Excel (.xlsx)" />
              <FormControlLabel value="csv" control={<Radio />} label="CSV (.csv)" />
            </RadioGroup>
          </Stack>
        </Stack>
      </DialogContent>
      <DialogActions><Button onClick={onClose}>Anuluj</Button><Button variant="contained" onClick={exportSelected}>Eksportuj</Button></DialogActions>
    </Dialog>
  );
}

export function ReportExportButtons({ disabled, ...report }: ReportExportProps & { disabled?: boolean }): JSX.Element {
  const [open, setOpen] = useState(false);
  const isEmpty = Boolean(disabled) || report.rows.length === 0;
  return (
    <>
      <Button size="small" variant="outlined" startIcon={<DownloadOutlinedIcon fontSize="small" />} disabled={isEmpty} onClick={() => setOpen(true)}>Eksportuj</Button>
      <ReportExportDialog {...report} open={open} onClose={() => setOpen(false)} />
    </>
  );
}
