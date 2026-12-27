import { useState } from 'react';
import { Switch, Tooltip } from '@mui/material';
import { trpc } from '../../trpc';
import { Alert, Box, Button, Card, CardContent, CardHeader, MenuItem, Stack, Table, TableBody, TableCell, TableHead, TableRow, TextField } from '@mui/material';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import SaveOutlinedIcon from '@mui/icons-material/SaveOutlined';
import CloseOutlinedIcon from '@mui/icons-material/CloseOutlined';
import { formatDateISO, formatMoney, majorToMinor } from '../../lib/format';
import { Chart } from '../../ui/Chart';
import { TwoColumns } from '../../ui/layout';
import { KpiCard, SectionCard, SidePanel } from '../../ui/kit';
import AccountBalanceOutlinedIcon from '@mui/icons-material/AccountBalanceOutlined';
import { TableActionButton } from '../../ui/tableTools';
import { fillHeightSx } from '../../ui/fillHeight';

const minorToInput = (minor: string): string => (Number(BigInt(minor)) / 100).toFixed(2).replace('.', ',');
const startDateNote = (date: string): string | null => date ? `startDate=${date}` : null;
const isoDateInput = (iso?: string | null): string => iso ? new Date(iso).toISOString().slice(0, 10) : '';
const readStartDate = (note?: string | null): string => note?.match(/startDate=(\d{4}-\d{2}-\d{2})/)?.[1] ?? '';

export function WealthTab({
  wealthOverview,
  wealthAssetsChart,
  wealthTrendPeriod,
  setWealthTrendPeriod,
  wealthTrendChart,
  customAssetName,
  setCustomAssetName,
  customAssetType,
  setCustomAssetType,
  customAssetTypes,
  customAssetLabels,
  customAssetValue,
  setCustomAssetValue,
  createCustomAsset,
  updateCustomAsset,
  deleteCustomAsset,
  liabilityName,
  setLiabilityName,
  liabilityType,
  setLiabilityType,
  liabilityTypes,
  liabilityLabels,
  liabilityBalance,
  setLiabilityBalance,
  liabilityStartDate,
  setLiabilityStartDate,
  liabilityEndDate,
  setLiabilityEndDate,
  createLiability,
  updateLiability,
  deleteLiability
}: any): JSX.Element {
  const [panel, setPanel] = useState<'ASSET' | 'LIABILITY' | null>(null);
  const closePanel = (): void => setPanel(null);
  const [editingAssetId, setEditingAssetId] = useState<string | null>(null);
  const [assetDraft, setAssetDraft] = useState({ name: '', type: '', value: '', valuationDate: '' });
  const [editingLiabilityId, setEditingLiabilityId] = useState<string | null>(null);
  const [liabilityDraft, setLiabilityDraft] = useState({ name: '', type: '', balance: '', startDate: '', endDate: '' });
  const customAssets = wealthOverview.data?.customAssets ?? [];
  const utils = trpc.useContext();
  const setDashboard = trpc.finance.setAssetDashboard.useMutation({ onSuccess: () => utils.invalidate() });
  const liabilities = wealthOverview.data?.liabilities ?? [];

  const startAssetEdit = (asset: any): void => {
    setEditingAssetId(asset.id);
    setAssetDraft({ name: asset.name, type: asset.type, value: minorToInput(asset.currentValue.amountMinor), valuationDate: isoDateInput(asset.valuationDate) });
  };
  const saveAssetEdit = (asset: any): void => {
    updateCustomAsset.mutate({
      id: asset.id,
      name: assetDraft.name,
      type: assetDraft.type,
      currentValueMinor: majorToMinor(assetDraft.value, asset.currentValue.currency),
      currency: asset.currentValue.currency,
      valuationDate: new Date(`${assetDraft.valuationDate || isoDateInput(asset.valuationDate)}T12:00:00`).toISOString()
    }, { onSuccess: () => setEditingAssetId(null) });
  };
  const startLiabilityEdit = (liability: any): void => {
    setEditingLiabilityId(liability.id);
    setLiabilityDraft({ name: liability.name, type: liability.type, balance: minorToInput(liability.currentBalance.amountMinor), startDate: readStartDate(liability.note), endDate: isoDateInput(liability.dueDate) });
  };
  const saveLiabilityEdit = (liability: any): void => {
    updateLiability.mutate({
      id: liability.id,
      name: liabilityDraft.name,
      type: liabilityDraft.type,
      currentBalanceMinor: majorToMinor(liabilityDraft.balance, liability.currentBalance.currency),
      currency: liability.currentBalance.currency,
      dueDate: liabilityDraft.endDate ? new Date(`${liabilityDraft.endDate}T12:00:00`).toISOString() : null,
      note: startDateNote(liabilityDraft.startDate)
    }, { onSuccess: () => setEditingLiabilityId(null) });
  };

  return (
    <Stack spacing={2.5} sx={fillHeightSx}>
      <Stack direction="row" justifyContent="flex-end" gap={1} useFlexGap flexWrap="wrap">
        <Button variant="outlined" onClick={() => setPanel('LIABILITY')}>+ Zobowiązanie</Button>
        <Button variant="contained" onClick={() => setPanel('ASSET')}>+ Aktywo własne</Button>
      </Stack>
      <Box component="section" aria-label="Podsumowanie majątku" sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 1.5 }}>
        <Box sx={{ gridColumn: { sm: 'span 2' } }}>
          <KpiCard hero label="Majątek netto" value={wealthOverview.data ? formatMoney(wealthOverview.data.netWorth) : '—'} caption="Aktywa minus zobowiązania" tone={wealthOverview.data && String(wealthOverview.data.netWorth.amountMinor).startsWith('-') ? 'negative' : 'neutral'} icon={<AccountBalanceOutlinedIcon />} />
        </Box>
        <KpiCard label="Aktywa razem" value={wealthOverview.data ? formatMoney(wealthOverview.data.assetsTotal) : '—'} caption="Konta, portfel, obligacje, lokaty i aktywa własne" />
        <KpiCard label="Zobowiązania" value={wealthOverview.data ? formatMoney(wealthOverview.data.liabilitiesValue) : '—'} caption={liabilities.length ? `${liabilities.length} pozycji` : 'Brak zobowiązań'} tone={liabilities.length ? 'negative' : 'neutral'} />
        <KpiCard label="Poduszka finansowa" value={wealthOverview.data?.emergencyFundMonths === null || wealthOverview.data?.emergencyFundMonths === undefined ? '—' : `${wealthOverview.data.emergencyFundMonths.toFixed(1)} mies.`} caption="Na ile miesięcy wydatków wystarczą wolne środki" />
      </Box>
      <TwoColumns>
        <SectionCard eyebrow="Trend" title="Majątek w czasie" action={<TextField select label="Okres" value={wealthTrendPeriod} onChange={(e) => setWealthTrendPeriod(e.target.value)} size="small" sx={{ width: 140 }}><MenuItem value="MONTHS">Miesiące</MenuItem><MenuItem value="YEARS">Lata</MenuItem></TextField>}><Chart option={wealthTrendChart} height={360} /></SectionCard>
        <SectionCard eyebrow="Struktura" title="Struktura aktywów"><Chart option={wealthAssetsChart} height={360} /></SectionCard>
      </TwoColumns>

        <Card variant="outlined">
          <CardHeader title="Aktywa własne" />
          {setDashboard.error && <Alert severity="error">{setDashboard.error.message}</Alert>}
          <CardContent sx={{ p: customAssets.length ? 0 : 2, overflowX: customAssets.length ? 'auto' : 'visible' }}>
            {customAssets.length === 0 ? <Alert severity="info">Nie dodano jeszcze aktywów własnych.</Alert> : (
              <Table size="small">
                <TableHead><TableRow><TableCell>Nazwa</TableCell><TableCell>Typ</TableCell><TableCell align="right">Wartość</TableCell><TableCell>Data wyceny</TableCell><TableCell>Dashboard</TableCell><TableCell align="right">Akcje</TableCell></TableRow></TableHead>
                <TableBody>{customAssets.map((asset: any) => {
                  const editing = editingAssetId === asset.id;
                  return <TableRow key={asset.id}>
                    <TableCell>{editing ? <TextField size="small" value={assetDraft.name} onChange={(e) => setAssetDraft((draft) => ({ ...draft, name: e.target.value }))} /> : asset.name}</TableCell>
                    <TableCell>{editing ? <TextField select size="small" value={assetDraft.type} onChange={(e) => setAssetDraft((draft) => ({ ...draft, type: e.target.value }))}>{customAssetTypes.map((type: string) => <MenuItem key={type} value={type}>{customAssetLabels[type]}</MenuItem>)}</TextField> : customAssetLabels[asset.type]}</TableCell>
                    <TableCell align="right">{editing ? <TextField size="small" value={assetDraft.value} onChange={(e) => setAssetDraft((draft) => ({ ...draft, value: e.target.value }))} sx={{ width: 120 }} /> : formatMoney(asset.currentValue)}</TableCell>
                    <TableCell>{editing ? <TextField type="date" size="small" value={assetDraft.valuationDate} onChange={(e) => setAssetDraft((draft) => ({ ...draft, valuationDate: e.target.value }))} /> : formatDateISO(asset.valuationDate)}</TableCell>
                    <TableCell><Tooltip title="Uwzględnij w kafelku majątku i wykresie dashboardu"><Switch size="small" checked={asset.includeInDashboard !== false} disabled={setDashboard.isLoading} inputProps={{ 'aria-label': `Uwzględnij ${asset.name} na dashboardzie` }} onChange={(event) => setDashboard.mutate({ id: asset.id, included: event.target.checked })} /></Tooltip></TableCell>
                    <TableCell align="right">{editing ? <><TableActionButton label="Zapisz" icon={<SaveOutlinedIcon fontSize="small" />} color="primary" onClick={() => saveAssetEdit(asset)} /><TableActionButton label="Anuluj" icon={<CloseOutlinedIcon fontSize="small" />} onClick={() => setEditingAssetId(null)} /></> : <><TableActionButton label="Edytuj" icon={<EditOutlinedIcon fontSize="small" />} onClick={() => startAssetEdit(asset)} /><TableActionButton label="Usuń" icon={<DeleteOutlineIcon fontSize="small" />} color="error" disabled={deleteCustomAsset.isLoading} onClick={() => { if (window.confirm(`Usunąć aktywo "${asset.name}"?`)) deleteCustomAsset.mutate({ id: asset.id }); }} /></>}</TableCell>
                  </TableRow>;
                })}</TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        <Card variant="outlined">
          <CardHeader title="Zobowiązania" />
          <CardContent sx={{ p: liabilities.length ? 0 : 2, overflowX: liabilities.length ? 'auto' : 'visible' }}>
            {liabilities.length === 0 ? <Alert severity="info">Nie dodano jeszcze zobowiązań.</Alert> : (
              <Table size="small">
                <TableHead><TableRow><TableCell>Nazwa</TableCell><TableCell>Typ</TableCell><TableCell>Start</TableCell><TableCell>Koniec</TableCell><TableCell align="right">Saldo</TableCell><TableCell align="right">Akcje</TableCell></TableRow></TableHead>
                <TableBody>{liabilities.map((liability: any) => {
                  const editing = editingLiabilityId === liability.id;
                  return <TableRow key={liability.id}>
                    <TableCell>{editing ? <TextField size="small" value={liabilityDraft.name} onChange={(e) => setLiabilityDraft((draft) => ({ ...draft, name: e.target.value }))} /> : liability.name}</TableCell>
                    <TableCell>{editing ? <TextField select size="small" value={liabilityDraft.type} onChange={(e) => setLiabilityDraft((draft) => ({ ...draft, type: e.target.value }))}>{liabilityTypes.map((type: string) => <MenuItem key={type} value={type}>{liabilityLabels[type]}</MenuItem>)}</TextField> : liabilityLabels[liability.type]}</TableCell>
                    <TableCell>{editing ? <TextField type="date" size="small" value={liabilityDraft.startDate} onChange={(e) => setLiabilityDraft((draft) => ({ ...draft, startDate: e.target.value }))} /> : readStartDate(liability.note) || '—'}</TableCell>
                    <TableCell>{editing ? <TextField type="date" size="small" value={liabilityDraft.endDate} onChange={(e) => setLiabilityDraft((draft) => ({ ...draft, endDate: e.target.value }))} /> : liability.dueDate ? formatDateISO(liability.dueDate) : '—'}</TableCell>
                    <TableCell align="right">{editing ? <TextField size="small" value={liabilityDraft.balance} onChange={(e) => setLiabilityDraft((draft) => ({ ...draft, balance: e.target.value }))} sx={{ width: 120 }} /> : formatMoney(liability.currentBalance)}</TableCell>
                    <TableCell align="right">{editing ? <><TableActionButton label="Zapisz" icon={<SaveOutlinedIcon fontSize="small" />} color="primary" onClick={() => saveLiabilityEdit(liability)} /><TableActionButton label="Anuluj" icon={<CloseOutlinedIcon fontSize="small" />} onClick={() => setEditingLiabilityId(null)} /></> : <><TableActionButton label="Edytuj" icon={<EditOutlinedIcon fontSize="small" />} onClick={() => startLiabilityEdit(liability)} /><TableActionButton label="Usuń" icon={<DeleteOutlineIcon fontSize="small" />} color="error" disabled={deleteLiability.isLoading} onClick={() => { if (window.confirm(`Usunąć zobowiązanie "${liability.name}"?`)) deleteLiability.mutate({ id: liability.id }); }} /></>}</TableCell>
                  </TableRow>;
                })}</TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

      <SidePanel open={panel === 'ASSET'} onClose={closePanel} eyebrow="Majątek" title="Nowe aktywo własne" width={480}
        footer={<Stack direction="row" justifyContent="space-between" gap={1}><Button variant="outlined" onClick={closePanel}>Zamknij</Button><Button variant="contained" onClick={() => createCustomAsset.mutate({ name: customAssetName, type: customAssetType, currentValueMinor: majorToMinor(customAssetValue, 'PLN'), currency: 'PLN', valuationDate: new Date().toISOString() })}>Dodaj aktywo</Button></Stack>}>
        <Stack spacing={2}>
              <TextField label="Nazwa" value={customAssetName} onChange={(e) => setCustomAssetName(e.target.value)} />
              <TextField select label="Typ" value={customAssetType} onChange={(e) => setCustomAssetType(e.target.value)}>{customAssetTypes.map((type: string) => <MenuItem key={type} value={type}>{customAssetLabels[type]}</MenuItem>)}</TextField>
              <TextField label="Wartość" value={customAssetValue} onChange={(e) => setCustomAssetValue(e.target.value)} />
        </Stack>
      </SidePanel>
      <SidePanel open={panel === 'LIABILITY'} onClose={closePanel} eyebrow="Majątek" title="Nowe zobowiązanie" width={480}
        footer={<Stack direction="row" justifyContent="space-between" gap={1}><Button variant="outlined" onClick={closePanel}>Zamknij</Button><Button variant="contained" onClick={() => createLiability.mutate({ name: liabilityName, type: liabilityType, currentBalanceMinor: majorToMinor(liabilityBalance, 'PLN'), currency: 'PLN', dueDate: liabilityEndDate ? new Date(`${liabilityEndDate}T12:00:00`).toISOString() : null, note: startDateNote(liabilityStartDate) })}>Dodaj zobowiązanie</Button></Stack>}>
        <Stack spacing={2}>
              <TextField label="Nazwa" value={liabilityName} onChange={(e) => setLiabilityName(e.target.value)} />
              <TextField select label="Typ" value={liabilityType} onChange={(e) => setLiabilityType(e.target.value)}>{liabilityTypes.map((type: string) => <MenuItem key={type} value={type}>{liabilityLabels[type]}</MenuItem>)}</TextField>
              <TextField label="Saldo zadłużenia" value={liabilityBalance} onChange={(e) => setLiabilityBalance(e.target.value)} />
              <TextField label="Data rozpoczęcia" type="date" value={liabilityStartDate} onChange={(e) => setLiabilityStartDate(e.target.value)} InputLabelProps={{ shrink: true }} />
              <TextField label="Data zakończenia" type="date" value={liabilityEndDate} onChange={(e) => setLiabilityEndDate(e.target.value)} InputLabelProps={{ shrink: true }} />
        </Stack>
      </SidePanel>
    </Stack>
  );
}
