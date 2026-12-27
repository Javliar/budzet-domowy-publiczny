import { useEffect, useMemo, useState } from 'react';
import { moneyPlnMinor } from '../../lib/pln';
import {
  Alert,
  Button,
  Card,
  CardContent,
  CardHeader,
  Collapse,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography
} from '@mui/material';
import AddCircleOutlineIcon from '@mui/icons-material/AddCircleOutline';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import HistoryOutlinedIcon from '@mui/icons-material/HistoryOutlined';
import AddCircleOutlineRoundedIcon from '@mui/icons-material/AddCircleOutlineRounded';
import type { AccountDto, EmployeeSavingsPlanDto, SavingsContributionSourceDto } from '@shared/contracts';
import { trpc } from '../../trpc';
import { todayDateInput as today } from '../../lib/dates';
import { formatDateISO, formatMoney } from '../../lib/format';
import { TableActionButton } from '../../ui/tableTools';
import { SavingsPayoutButton } from './SavingsPayoutButton';
import { COMPACT_TABLE_SX } from './SavingsTables';

const sourceLabels: Record<SavingsContributionSourceDto, string> = { USER: 'Moja wpłata', EMPLOYER: 'Wpłata pracodawcy' };
const minor = (value: string): string | null => {
  const parsed = Number(value.trim().replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(parsed) && parsed > 0 ? String(Math.round(parsed * 100)) : null;
};

export function EmployeeSavingsPanel({ accounts, showCreateForm }: { accounts: AccountDto[]; showCreateForm: boolean }): JSX.Element {
  const utils = trpc.useContext();
  const plans = trpc.finance.listEmployeeSavingsPlans.useQuery();
  const createPlan = trpc.finance.createEmployeeSavingsPlan.useMutation({
    onSuccess: () => {
      void utils.finance.listEmployeeSavingsPlans.invalidate();
      setAmount('');
    }
  });
  const addContribution = trpc.finance.addEmployeeSavingsContribution.useMutation({
    onSuccess: () => {
      void utils.finance.listEmployeeSavingsPlans.invalidate();
      setContributionAmount('');
    }
  });
  const deletePlan = trpc.finance.deleteEmployeeSavingsPlan.useMutation({
    onSuccess: () => void utils.finance.listEmployeeSavingsPlans.invalidate()
  });
  const [accountId, setAccountId] = useState('');
  const [name, setName] = useState('Obligacje służbowe');
  const [currency, setCurrency] = useState('PLN');
  const [rate, setRate] = useState('3,00');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(today());
  const [source, setSource] = useState<SavingsContributionSourceDto>('EMPLOYER');
  const [detailsPlanId, setDetailsPlanId] = useState<string | null>(null);
  const [contributionAmount, setContributionAmount] = useState('');
  const [contributionCurrency, setContributionCurrency] = useState('PLN');
  const [contributionDate, setContributionDate] = useState(today());
  const [contributionSource, setContributionSource] = useState<SavingsContributionSourceDto>('EMPLOYER');

  useEffect(() => {
    if (!accountId && accounts[0]) {
      setAccountId(accounts[0].id);
      setCurrency(accounts[0].currency);
    }
  }, [accountId, accounts]);

  const rows = plans.data ?? [];
  const selectedPlan = rows.find((plan) => plan.id === detailsPlanId) ?? null;
  const totals = useMemo(() => rows.filter(p => !p.payout).reduce((sum, plan) => ({
    principal: sum.principal + moneyInPln(plan, plan.principal.amountMinor),
    interest: sum.interest + moneyInPln(plan, plan.accruedInterest.amountMinor),
    current: sum.current + moneyInPln(plan, plan.currentValue.amountMinor)
  }), { principal: 0n, interest: 0n, current: 0n }), [rows]);

  const create = (): void => {
    const amountMinor = minor(amount);
    const parsedRate = Number(rate.replace(',', '.'));
    if (!accountId || !amountMinor || !name.trim() || !Number.isFinite(parsedRate)) return;
    createPlan.mutate({
      accountId,
      name: name.trim(),
      currency,
      annualRateBps: Math.round(parsedRate * 100),
      initialAmountMinor: amountMinor,
      initialContributionDate: new Date(`${date}T12:00:00`).toISOString(),
      initialSource: source
    });
  };

  const openDetails = (plan: EmployeeSavingsPlanDto): void => {
    setDetailsPlanId(plan.id);
    setContributionCurrency(plan.currency);
    setContributionAmount('');
    setContributionDate(today());
    setContributionSource('EMPLOYER');
    addContribution.reset();
  };

  const add = (): void => {
    if (!selectedPlan) return;
    const amountMinor = minor(contributionAmount);
    if (!amountMinor) return;
    addContribution.mutate({
      planId: selectedPlan.id,
      amountMinor,
      currency: contributionCurrency.trim().toUpperCase(),
      contributionDate: new Date(`${contributionDate}T12:00:00`).toISOString(),
      source: contributionSource
    });
  };

  return <Stack spacing={2}>
    <Collapse in={showCreateForm} unmountOnExit>
      <Card variant="outlined">
        <CardHeader title="Dodaj oszczędzanie z nieregularnymi wpłatami" subheader="Dla programu pracowniczego, obligacji służbowych lub innego produktu, do którego wpłaty dodajesz ręcznie." />
        <CardContent>
          <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} flexWrap="wrap" useFlexGap>
            <TextField select label="Konto" value={accountId} onChange={(event) => { const id = event.target.value; setAccountId(id); const account = accounts.find((item) => item.id === id); if (account) setCurrency(account.currency); }} size="small" sx={{ minWidth: 220 }}>
              {accounts.map((account) => <MenuItem key={account.id} value={account.id}>{account.name} · {account.currency}</MenuItem>)}
            </TextField>
            <TextField label="Nazwa" value={name} onChange={(event) => setName(event.target.value)} size="small" />
            <TextField label="Kwota wpłaty" value={amount} onChange={(event) => setAmount(event.target.value)} size="small" inputProps={{ inputMode: 'decimal' }} />
            <TextField label="Data wpłaty" type="date" value={date} onChange={(event) => setDate(event.target.value)} size="small" InputLabelProps={{ shrink: true }} />
            <TextField label="Waluta" value={currency} onChange={(event) => setCurrency(event.target.value.toUpperCase())} size="small" sx={{ width: 100 }} />
            <TextField label="Oprocentowanie %" value={rate} onChange={(event) => setRate(event.target.value)} size="small" sx={{ width: 150 }} />
            <TextField select label="Źródło wpłaty" value={source} onChange={(event) => setSource(event.target.value as SavingsContributionSourceDto)} size="small" sx={{ minWidth: 190 }}>
              {Object.entries(sourceLabels).map(([value, label]) => <MenuItem key={value} value={value}>{label}</MenuItem>)}
            </TextField>
            <Button variant="contained" startIcon={<AddCircleOutlineIcon />} disabled={createPlan.isLoading || !minor(amount)} onClick={create}>Dodaj produkt</Button>
          </Stack>
          {createPlan.isError && <Alert severity="error" sx={{ mt: 2 }}>{createPlan.error.message}</Alert>}
        </CardContent>
      </Card>
    </Collapse>

    <Card variant="outlined">
      <CardHeader title="Inne oszczędności" subheader="Produkty z nieregularnymi wpłatami, np. programy pracownicze i obligacje służbowe." />
      <CardContent sx={{ p: 0, overflowX: 'auto', containerType: 'inline-size' }}>
        <Table size="small" sx={COMPACT_TABLE_SX}>
          <TableHead>
            <TableRow>
              <TableCell>Nazwa</TableCell>
              <TableCell>Konto</TableCell>
              <TableCell align="right">Oprocentowanie</TableCell>
              <TableCell align="right">Liczba wpłat</TableCell>
              <TableCell align="right">Suma wpłat</TableCell>
              <TableCell align="right">Naliczony zysk</TableCell>
              <TableCell align="right">Wartość teraz</TableCell>
              <TableCell align="right">Akcje</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.map((plan) => <TableRow key={plan.id} hover>
              <TableCell className="savings-text"><Typography variant="body2" fontWeight={500}>{plan.name}</Typography></TableCell>
              <TableCell className="savings-text">{plan.accountName ?? 'Konto'}</TableCell>
              <TableCell align="right">{(plan.annualRateBps / 100).toFixed(2)}%</TableCell>
              <TableCell align="right">{plan.contributions.length}</TableCell>
              <TableCell align="right">{formatMoney(plan.principal)}</TableCell>
              <TableCell align="right" sx={{ color: BigInt(plan.accruedInterest.amountMinor) >= 0n ? 'success.main' : 'error.main', fontWeight: 500 }}>{formatMoney(plan.accruedInterest)}</TableCell>
              <TableCell align="right">
                <Typography variant="body2" fontWeight={600}>{formatMoney(plan.currentValue)}</Typography>
                {plan.currentValuePln && plan.currency !== 'PLN' && <Typography variant="caption" color="text.secondary">{formatMoney(plan.currentValuePln)}</Typography>}
              </TableCell>
              <TableCell align="right" sx={{ width: "1%", whiteSpace: "nowrap", maxWidth: "none !important" }}>
                <Stack direction="row" spacing={0.25} justifyContent="flex-end" alignItems="center" flexWrap="nowrap" sx={{ whiteSpace: 'nowrap' }}>
                  <SavingsPayoutButton kind="OTHER" productId={plan.id} name={plan.name} value={plan.currentValue} payout={plan.payout} />
                  <TableActionButton label="Dodaj wpłatę" icon={<AddCircleOutlineRoundedIcon fontSize="small" />} disabled={!!plan.payout} color="primary" onClick={() => openDetails(plan)} />
                  <TableActionButton label="Historia wpłat" icon={<HistoryOutlinedIcon fontSize="small" />} onClick={() => openDetails(plan)} />
                  <TableActionButton label="Usuń" icon={<DeleteOutlineIcon fontSize="small" />} color="error" disabled={deletePlan.isLoading} onClick={() => { if (window.confirm(`Usunąć ${plan.name} wraz z historią wpłat?`)) deletePlan.mutate({ id: plan.id }); }} />
                </Stack>
              </TableCell>
            </TableRow>)}
            {rows.length > 0 && <TableRow sx={{ bgcolor: 'action.hover' }}>
              <TableCell colSpan={8}>
                <Stack direction="row" spacing={3} useFlexGap flexWrap="wrap" justifyContent="flex-end" sx={{ fontWeight: 600 }}>
                  <span>Suma</span>
                  <span>Wpłaty: {formatMoney({ amountMinor: totals.principal.toString(), currency: 'PLN' })}</span>
                  <span>Zysk: {formatMoney({ amountMinor: totals.interest.toString(), currency: 'PLN' })}</span>
                  <span>Wartość: {formatMoney({ amountMinor: totals.current.toString(), currency: 'PLN' })}</span>
                </Stack>
              </TableCell>
            </TableRow>}
          </TableBody>
        </Table>
        {!plans.isLoading && rows.length === 0 && <Alert severity="info" sx={{ m: 2 }}>Nie masz jeszcze produktów z nieregularnymi wpłatami.</Alert>}
      </CardContent>
    </Card>

    <Dialog open={Boolean(selectedPlan)} onClose={() => setDetailsPlanId(null)} fullWidth maxWidth="md">
      <DialogTitle>{selectedPlan?.name ?? 'Historia wpłat'}</DialogTitle>
      <DialogContent dividers>
        {selectedPlan && <Stack spacing={2.5}>
          <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} alignItems={{ md: 'center' }}>
            <TextField label="Kwota" value={contributionAmount} onChange={(event) => setContributionAmount(event.target.value)} size="small" />
            <TextField label="Waluta" value={contributionCurrency} onChange={(event) => setContributionCurrency(event.target.value.toUpperCase())} size="small" sx={{ width: 100 }} />
            <TextField label="Data" type="date" value={contributionDate} onChange={(event) => setContributionDate(event.target.value)} size="small" InputLabelProps={{ shrink: true }} />
            <TextField select label="Źródło" value={contributionSource} onChange={(event) => setContributionSource(event.target.value as SavingsContributionSourceDto)} size="small" sx={{ minWidth: 190 }}>
              {Object.entries(sourceLabels).map(([value, label]) => <MenuItem key={value} value={value}>{label}</MenuItem>)}
            </TextField>
            <Button variant="contained" disabled={!minor(contributionAmount) || contributionCurrency.trim().toUpperCase() !== selectedPlan.currency || addContribution.isLoading} onClick={add}>Dodaj wpłatę</Button>
          </Stack>
          {contributionCurrency.trim().toUpperCase() !== selectedPlan.currency && <Alert severity="warning">Wpłata musi być w walucie produktu: {selectedPlan.currency}.</Alert>}
          {addContribution.isError && <Alert severity="error">{addContribution.error.message}</Alert>}
          {addContribution.isSuccess && <Alert severity="success">Wpłata została dodana.</Alert>}
          <Table size="small">
            <TableHead><TableRow><TableCell>Data</TableCell><TableCell>Źródło</TableCell><TableCell align="right">Wpłata</TableCell><TableCell align="right">Odsetki</TableCell><TableCell align="right">Wartość teraz</TableCell></TableRow></TableHead>
            <TableBody>{selectedPlan.contributions.map((item) => <TableRow key={item.id}><TableCell>{formatDateISO(item.contributionDate)}</TableCell><TableCell>{sourceLabels[item.source]}</TableCell><TableCell align="right">{formatMoney(item.amount)}</TableCell><TableCell align="right">{formatMoney(item.accruedInterest)}</TableCell><TableCell align="right">{formatMoney(item.currentValue)}</TableCell></TableRow>)}</TableBody>
          </Table>
        </Stack>}
      </DialogContent>
      <DialogActions><Button onClick={() => setDetailsPlanId(null)}>Zamknij</Button></DialogActions>
    </Dialog>
  </Stack>;
}

function moneyInPln(plan: EmployeeSavingsPlanDto, amountMinor: string): bigint {
  const rates=new Map((plan.fx?.rates ?? []).filter(r=>r.mode==='CURRENT').map(r=>[r.currency,r.rate]));
  return moneyPlnMinor({amountMinor,currency:plan.currency},rates) ?? 0n;
}
