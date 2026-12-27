import { useEffect, useMemo, useState } from 'react';
import { Alert, Button, Card, CardContent, CardHeader, Chip, Stack, Table, TableBody, TableCell, TableHead, TableRow, TableSortLabel } from '@mui/material';
import AccountBalanceOutlinedIcon from '@mui/icons-material/AccountBalanceOutlined';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import type { DepositCapitalizationDto } from '@shared/contracts';
import { formatDateISO, formatMoney } from '../../lib/format';
import { savingPlnMinor } from '../../lib/pln';
import { ColumnVisibilityControl, TableActionButton, type SortDir } from '../../ui/tableTools';
import type { MutationLike } from './savingsTypes';
import { SavingsPayoutButton } from './SavingsPayoutButton';

type DepositSortKey = 'status' | 'name' | 'account' | 'startDate' | 'maturityDate' | 'principal' | 'accruedInterest' | 'tax' | 'projectedValue' | 'capitalization';
type BondSortKey = 'status' | 'account' | 'seriesCode' | 'type' | 'purchaseDate' | 'maturityDate' | 'nominal' | 'accruedInterest' | 'earlyRedemptionFee' | 'currentValue' | 'projectedRedemptionValue' | 'realizedProfit' | 'currentRate';

type SortState<K extends string> = { key: K; dir: SortDir };
type SavingsColumn<K extends string> = { key: K; label: string; align?: 'left' | 'right' | 'center' };

const DEPOSIT_COLUMNS: Array<SavingsColumn<DepositSortKey>> = [
  { key: 'status', label: 'Status' },
  { key: 'name', label: 'Nazwa' },
  { key: 'account', label: 'Konto' },
  { key: 'startDate', label: 'Start' },
  { key: 'maturityDate', label: 'Wykup' },
  { key: 'principal', label: 'Kapitał', align: 'right' },
  { key: 'accruedInterest', label: 'Odsetki netto', align: 'right' },
  { key: 'tax', label: 'Podatek', align: 'right' },
  { key: 'projectedValue', label: 'Wartość końcowa netto', align: 'right' },
  { key: 'capitalization', label: 'Kapitalizacja' }
];

const BOND_COLUMNS: Array<SavingsColumn<BondSortKey>> = [
  { key: 'status', label: 'Status' },
  { key: 'account', label: 'Konto' },
  { key: 'seriesCode', label: 'Seria' },
  { key: 'type', label: 'Typ' },
  { key: 'purchaseDate', label: 'Zakup' },
  { key: 'maturityDate', label: 'Wykup' },
  { key: 'nominal', label: 'Nominał', align: 'right' },
  { key: 'accruedInterest', label: 'Odsetki przed podatkiem', align: 'right' },
  { key: 'earlyRedemptionFee', label: 'Opłata za wykup', align: 'right' },
  { key: 'currentValue', label: 'Wartość teraz', align: 'right' },
  { key: 'projectedRedemptionValue', label: 'Koniec okresu', align: 'right' },
  { key: 'realizedProfit', label: 'Zysk z wykupu', align: 'right' },
  { key: 'currentRate', label: 'Akt. %', align: 'right' }
];

// Tabele lokat i obligacji: słowa nie łamią się w połowie, liczby i daty w jednej linii, więcej oddechu.
// Gdy kolumn jest więcej niż miejsca, tabela przewija się w poziomie (CardContent ma overflowX: auto).
const WRAPPING_TABLE_SX = {
  width: '100%',
  // Układ automatyczny (motyw domyślnie ma fixed): kolumny dostają tyle miejsca, ile potrzebuje treść.
  tableLayout: 'auto',
  '& th, & td': { overflow: 'visible', textOverflow: 'clip', whiteSpace: 'nowrap', overflowWrap: 'normal', wordBreak: 'normal', verticalAlign: 'middle', px: 1.75, py: 1.25, minWidth: 0, maxWidth: 'none' },
  '& th': { whiteSpace: 'normal', lineHeight: 1.3 },
  '& td.savings-text': { whiteSpace: 'normal', minWidth: 140 },
  '& .MuiTableSortLabel-root': { whiteSpace: 'normal', lineHeight: 1.3 },
  '& .MuiChip-root': { maxWidth: 'none' }
} as const;

// Tabele oszczędności (obligacje mają 14 kolumn): gdy karta jest węższa niż tabela, najpierw maleją odstępy, a w wąskiej
// karcie także tekst. Przewijanie w poziomie zostaje dopiero dla jeszcze węższych okien.
// Karta wokół tabeli musi mieć `containerType: 'inline-size'`.
export const COMPACT_TABLE_SX = {
  ...WRAPPING_TABLE_SX,
  minWidth: 0,
  '@container (max-width: 1400px)': {
    '& th, & td': { px: 1 },
    // Długi status („Wykupiona — do wypłaty”) zawija się zamiast rozpychać tabelę.
    '& .MuiChip-root': { maxWidth: 'none', height: 'auto', minHeight: 24, borderRadius: '12px' },
    '& .MuiChip-label': { whiteSpace: 'normal' }
  },
  '@container (max-width: 1240px)': {
    '& th, & td': { px: 0.5, fontSize: 12 },
    '& td.savings-text': { minWidth: 0 },
    // Ukryta strzałka sortowania zajmuje miejsce w każdej kolumnie; zostaje tylko przy aktywnej.
    '& .MuiTableSortLabel-root:not(.Mui-active) .MuiTableSortLabel-icon': { display: 'none' },
    '& .MuiChip-label': { px: 0.75 },
    '& .MuiIconButton-root': { p: 0.375 }
  }
} as const;

export function BankDepositsTable({
  bankDeposits,
  deleteBankDeposit,
  depositCapitalizationLabels
}: {
  bankDeposits: any[];
  deleteBankDeposit: MutationLike;
  depositCapitalizationLabels: Record<DepositCapitalizationDto, string>;
}): JSX.Element {
  const [sort, setSort] = useState<SortState<DepositSortKey>>({ key: 'maturityDate', dir: 'asc' });
  const [visibleColumns, setVisibleColumns] = usePersistentColumns('budzet-domowy:deposit-visible-columns', DEPOSIT_COLUMNS);
  const sortedDeposits = useMemo(() => sortSavingsRows(bankDeposits, sort, (deposit, key) => depositSortValue(deposit, key, depositCapitalizationLabels)), [bankDeposits, depositCapitalizationLabels, sort]);
  const totals = useMemo(() => sortedDeposits.filter(d => !d.payout).reduce((sum, deposit) => ({ principal: sum.principal + savingPlnMinor(deposit,'principal'), interest: sum.interest + savingPlnMinor(deposit,'accruedInterest'), tax: sum.tax + savingPlnMinor(deposit,'tax'), projected: sum.projected + savingPlnMinor(deposit,'projectedValue') }), { principal: 0n, interest: 0n, tax: 0n, projected: 0n }), [sortedDeposits]);
  const toggleSort = (key: DepositSortKey): void => setSort((current) => ({ key, dir: current.key === key && current.dir === 'asc' ? 'desc' : 'asc' }));

  return (
    <Card variant="outlined">
      <CardHeader title="Lokaty bankowe" subheader="Po zakończeniu możesz wypłacić całość lub część środków. Pozostała wartość nadal jest uwzględniana w oszczędnościach." action={<ColumnVisibilityControl columns={DEPOSIT_COLUMNS} value={visibleColumns} onChange={setVisibleColumns} />} />
      <CardContent sx={{ p: 0, overflowX: 'auto', containerType: 'inline-size' }}>
        <Table size="small" sx={{ ...COMPACT_TABLE_SX, ...hiddenColumnsSx(DEPOSIT_COLUMNS, visibleColumns) }}>
          <TableHead>
            <TableRow>
              {DEPOSIT_COLUMNS.map((column) => (
                <TableCell key={column.key} align={column.align}>
                  <TableSortLabel active={sort.key === column.key} direction={sort.key === column.key ? sort.dir : 'asc'} onClick={() => toggleSort(column.key)}>
                    {column.label}
                  </TableSortLabel>
                </TableCell>
              ))}
              <TableCell align="right">Akcje</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {sortedDeposits.map((deposit) => (
              <TableRow key={deposit.id}>
                <TableCell><Chip size="small" variant="outlined" label={deposit.payout ? 'Wypłacona' : deposit.withdrawals?.length ? 'Częściowo wypłacona' : deposit.isMatured ? 'Zakończona — do wypłaty' : 'Aktywna'} /></TableCell>
                <TableCell className="savings-text">{deposit.name}</TableCell>
                <TableCell className="savings-text">{deposit.accountName}</TableCell>
                <TableCell>{formatDateISO(deposit.startDate)}</TableCell>
                <TableCell>{formatDateISO(deposit.maturityDate)}</TableCell>
                <TableCell align="right">{formatMoney(deposit.principal)}</TableCell>
                <TableCell align="right">{formatMoney(deposit.accruedInterest)}</TableCell>
                <TableCell align="right">{formatMoney(deposit.tax)}</TableCell>
                <TableCell align="right" title={deposit.withdrawals?.length ? `Pozostała wartość. Przed wypłatami: ${formatMoney(deposit.originalProjectedValue)}` : undefined}>{formatMoney(deposit.projectedValue)}</TableCell>
                <TableCell>{depositCapitalizationLabels[deposit.capitalization as DepositCapitalizationDto]}</TableCell>
                <TableCell align="right" sx={{ width: '1%', whiteSpace: 'nowrap', maxWidth: 'none !important' }}>
                  <Stack direction="row" spacing={0.25} justifyContent="flex-end" alignItems="center" flexWrap="nowrap" sx={{ whiteSpace: 'nowrap' }}>
                  <SavingsPayoutButton kind="DEPOSIT" productId={deposit.id} name={deposit.name} value={deposit.projectedValue} payout={deposit.payout} withdrawals={deposit.withdrawals} disabled={!deposit.isMatured} />
                  <TableActionButton
                    label="Usuń"
                    icon={<DeleteOutlineIcon fontSize="small" />}
                    color="error"
                    onClick={() => {
                      if (window.confirm(`Usunąć lokatę ${deposit.name}?`)) deleteBankDeposit.mutate({ id: deposit.id });
                    }}
                  />
                  </Stack>
                </TableCell>
              </TableRow>
            ))}
            {sortedDeposits.length > 0 && <TableRow className="savings-total-row" sx={{ bgcolor: 'action.hover' }}><TableCell colSpan={DEPOSIT_COLUMNS.length + 1}><Stack direction="row" spacing={3} useFlexGap flexWrap="wrap" justifyContent="flex-end" sx={{ fontWeight: 600 }}><span>Suma</span>{visibleColumns.includes('principal') && <span>Kapitał: {formatMoney({ amountMinor: totals.principal.toString(), currency: 'PLN' })}</span>}{visibleColumns.includes('accruedInterest') && <span>Odsetki netto: {formatMoney({ amountMinor: totals.interest.toString(), currency: 'PLN' })}</span>}{visibleColumns.includes('tax') && <span>Podatek: {formatMoney({ amountMinor: totals.tax.toString(), currency: 'PLN' })}</span>}{visibleColumns.includes('projectedValue') && <span>Wartość końcowa netto: {formatMoney({ amountMinor: totals.projected.toString(), currency: 'PLN' })}</span>}</Stack></TableCell></TableRow>}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}

export function BondsTable({
  bonds,
  accountNameById,
  refreshBondRates,
  handleRedeemBond,
  handleEditBond,
  deleteBond,
  positiveColor,
  negativeColor
}: {
  bonds: any[];
  accountNameById: Map<string, string>;
  refreshBondRates: MutationLike;
  handleRedeemBond: (bond: any) => void;
  handleEditBond: (bond: any) => void;
  deleteBond: MutationLike;
  positiveColor: string;
  negativeColor: string;
}): JSX.Element {
  const [sort, setSort] = useState<SortState<BondSortKey>>({ key: 'maturityDate', dir: 'asc' });
  const [visibleColumns, setVisibleColumns] = usePersistentColumns('budzet-domowy:bond-visible-columns', BOND_COLUMNS);
  const sortedBonds = useMemo(() => sortSavingsRows(bonds, sort, (bond, key) => bondSortValue(bond, key, accountNameById)), [accountNameById, bonds, sort]);
  const totals = useMemo(() => sortedBonds.filter(b=>!b.payout).reduce((sum, bond) => ({ nominal: sum.nominal + savingPlnMinor(bond,'nominalValue') * BigInt(bond.quantity), interest: sum.interest + savingPlnMinor(bond,'accruedInterest'), fee: sum.fee + savingPlnMinor(bond,'earlyRedemptionFee'), current: sum.current + savingPlnMinor(bond,'currentValue'), projected: sum.projected + savingPlnMinor(bond,'projectedRedemptionValue'), realized: sum.realized + savingPlnMinor(bond,'realizedProfit') }), { nominal: 0n, interest: 0n, fee: 0n, current: 0n, projected: 0n, realized: 0n }), [sortedBonds]);
  const toggleSort = (key: BondSortKey): void => setSort((current) => ({ key, dir: current.key === key && current.dir === 'asc' ? 'desc' : 'asc' }));

  return (
    <Card variant="outlined">
      <CardHeader
        title="Obligacje"
        action={
          <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" justifyContent="flex-end">
          <ColumnVisibilityControl columns={BOND_COLUMNS} value={visibleColumns} onChange={setVisibleColumns} />
          <Button variant="outlined" size="small" disabled={refreshBondRates.isLoading} onClick={() => refreshBondRates.mutate()}>
            {refreshBondRates.isLoading ? 'Odświeżam...' : 'Odśwież % obligacji'}
          </Button>
          </Stack>
        }
      />
      <CardContent sx={{ p: 0, overflowX: 'auto', containerType: 'inline-size' }}>
        {refreshBondRates.isError && <Alert severity="error" sx={{ m: 2 }}>{refreshBondRates.error?.message}</Alert>}
        <Table size="small" sx={{ ...COMPACT_TABLE_SX, ...hiddenColumnsSx(BOND_COLUMNS, visibleColumns) }}>
          <TableHead>
            <TableRow>
              {BOND_COLUMNS.map((column) => (
                <TableCell key={column.key} align={column.align}>
                  <TableSortLabel active={sort.key === column.key} direction={sort.key === column.key ? sort.dir : 'asc'} onClick={() => toggleSort(column.key)}>
                    {column.label}
                  </TableSortLabel>
                </TableCell>
              ))}
              <TableCell align="right">Akcje</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {sortedBonds.map((bond) => {
              const realizedProfitMinor = bond.realizedProfit ? BigInt(bond.realizedProfit.amountMinor) : null;
              return (
                <TableRow key={bond.id}>
                  <TableCell><Chip size="small" variant="outlined" label={bond.payout ? 'Wypłacona' : bond.isRedeemed ? 'Wykupiona — do wypłaty' : new Date(bond.maturityDate) <= new Date() ? 'Zakończona — do wypłaty' : 'Aktywna'} /></TableCell>
                  <TableCell className="savings-text">{accountNameById.get(bond.accountId) ?? 'Konto'}</TableCell>
                  <TableCell>{bond.seriesCode}</TableCell>
                  <TableCell>{bond.type}</TableCell>
                  <TableCell>{formatDateISO(bond.purchaseDate)}</TableCell>
                  <TableCell>{formatDateISO(bond.maturityDate)}</TableCell>
                  <TableCell align="right">{formatMoney({ amountMinor: (BigInt(bond.nominalValue.amountMinor) * BigInt(bond.quantity)).toString(), currency: 'PLN' })}</TableCell>
                  <TableCell align="right" title={BigInt(bond.paidInterest?.amountMinor ?? '0') > 0n ? `Odsetki bieżącego okresu. Wypłacone wcześniej: ${formatMoney(bond.paidInterest)} przed podatkiem` : undefined}>{formatMoney(bond.accruedInterest)}</TableCell>
                  <TableCell align="right">{formatMoney(bond.earlyRedemptionFee)}</TableCell>
                  <TableCell align="right">{formatMoney(bond.currentValue)}</TableCell>
                  <TableCell align="right">{formatMoney(bond.projectedRedemptionValue)}</TableCell>
                  <TableCell align="right" sx={{ color: realizedProfitMinor === null ? 'text.secondary' : realizedProfitMinor < 0n ? negativeColor : positiveColor }}>{bond.realizedProfit ? formatMoney(bond.realizedProfit) : '—'}</TableCell>
                  <TableCell align="right">{(bond.currentRateBps / 100).toFixed(2)}%</TableCell>
                  <TableCell align="right" sx={{ width: "1%", whiteSpace: "nowrap", maxWidth: "none !important" }}>
                    <Stack direction="row" spacing={0.25} justifyContent="flex-end" alignItems="center" flexWrap="nowrap" sx={{ whiteSpace: 'nowrap' }}>
                      <SavingsPayoutButton kind="BOND" productId={bond.id} name={bond.seriesCode} value={bond.currentValue} payout={bond.payout} disabled={!bond.isRedeemed && new Date(bond.maturityDate) > new Date()} />
                      {!bond.isRedeemed && <TableActionButton label="Wykup" icon={<AccountBalanceOutlinedIcon fontSize="small" />} color="primary" onClick={() => handleRedeemBond(bond)} />}
                      <TableActionButton label="Edytuj" icon={<EditOutlinedIcon fontSize="small" />} onClick={() => handleEditBond(bond)} />
                      <TableActionButton
                        label="Usuń"
                        icon={<DeleteOutlineIcon fontSize="small" />}
                        color="error"
                        onClick={() => {
                          if (window.confirm(`Usunąć obligację ${bond.seriesCode}?`)) deleteBond.mutate({ id: bond.id });
                        }}
                      />
                    </Stack>
                  </TableCell>
                </TableRow>
              );
            })}
            {sortedBonds.length > 0 && <TableRow className="savings-total-row" sx={{ bgcolor: 'action.hover' }}><TableCell colSpan={BOND_COLUMNS.length + 1}><Stack direction="row" spacing={3} useFlexGap flexWrap="wrap" justifyContent="flex-end" sx={{ fontWeight: 600 }}><span>Suma</span>{visibleColumns.includes('nominal') && <span>Nominał: {formatMoney({ amountMinor: totals.nominal.toString(), currency: 'PLN' })}</span>}{visibleColumns.includes('accruedInterest') && <span>Odsetki przed podatkiem: {formatMoney({ amountMinor: totals.interest.toString(), currency: 'PLN' })}</span>}{visibleColumns.includes('earlyRedemptionFee') && <span>Opłata za wykup: {formatMoney({ amountMinor: totals.fee.toString(), currency: 'PLN' })}</span>}{visibleColumns.includes('currentValue') && <span>Wartość teraz: {formatMoney({ amountMinor: totals.current.toString(), currency: 'PLN' })}</span>}{visibleColumns.includes('projectedRedemptionValue') && <span>Koniec okresu: {formatMoney({ amountMinor: totals.projected.toString(), currency: 'PLN' })}</span>}{visibleColumns.includes('realizedProfit') && <span style={{ color: totals.realized < 0n ? negativeColor : positiveColor }}>Zysk z wykupu: {formatMoney({ amountMinor: totals.realized.toString(), currency: 'PLN' })}</span>}</Stack></TableCell></TableRow>}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}

function sortSavingsRows<T, K extends string>(rows: T[], sort: SortState<K>, valueGetter: (row: T, key: K) => string | number): T[] {
  const factor = sort.dir === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => compareSavingsValue(valueGetter(a, sort.key), valueGetter(b, sort.key)) * factor);
}

function compareSavingsValue(a: string | number, b: string | number): number {
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a).localeCompare(String(b), 'pl', { numeric: true });
}

function moneyMinorValue(value?: { amountMinor?: string | bigint | number } | null): number {
  if (!value?.amountMinor) return 0;
  return Number(BigInt(String(value.amountMinor)));
}

function dateValue(value: string): number {
  const time = new Date(value).getTime();
  return Number.isFinite(time) ? time : 0;
}

function depositSortValue(deposit: any, key: DepositSortKey, labels: Record<DepositCapitalizationDto, string>): string | number {
  if (key === 'status') return deposit.payout ? 2 : deposit.isMatured ? 1 : 0;
  if (key === 'account') return deposit.accountName ?? '';
  if (key === 'startDate') return dateValue(deposit.startDate);
  if (key === 'maturityDate') return dateValue(deposit.maturityDate);
  if (key === 'principal') return moneyMinorValue(deposit.principal);
  if (key === 'accruedInterest') return moneyMinorValue(deposit.accruedInterest);
  if (key === 'tax') return moneyMinorValue(deposit.tax);
  if (key === 'projectedValue') return moneyMinorValue(deposit.projectedValue);
  if (key === 'capitalization') return labels[deposit.capitalization as DepositCapitalizationDto] ?? '';
  return String(deposit[key] ?? '');
}

function bondSortValue(bond: any, key: BondSortKey, accountNameById: Map<string, string>): string | number {
  if (key === 'status') return bond.isRedeemed ? 1 : 0;
  if (key === 'account') return accountNameById.get(bond.accountId) ?? '';
  if (key === 'purchaseDate') return dateValue(bond.purchaseDate);
  if (key === 'maturityDate') return dateValue(bond.maturityDate);
  if (key === 'nominal') return moneyMinorValue({ amountMinor: (BigInt(bond.nominalValue.amountMinor) * BigInt(bond.quantity)).toString() });
  if (key === 'accruedInterest') return moneyMinorValue(bond.accruedInterest);
  if (key === 'earlyRedemptionFee') return moneyMinorValue(bond.earlyRedemptionFee);
  if (key === 'currentValue') return moneyMinorValue(bond.currentValue);
  if (key === 'projectedRedemptionValue') return moneyMinorValue(bond.projectedRedemptionValue);
  if (key === 'realizedProfit') return moneyMinorValue(bond.realizedProfit);
  if (key === 'currentRate') return Number(bond.currentRateBps ?? 0);
  return String(bond[key] ?? '');
}

function usePersistentColumns<K extends string>(storageKey: string, columns: Array<SavingsColumn<K>>): [K[], (value: K[]) => void] {
  const available = useMemo(() => columns.map((column) => column.key), [columns]);
  const [value, setValue] = useState<K[]>(() => {
    try {
      const stored = JSON.parse(window.localStorage.getItem(storageKey) ?? '[]');
      const valid = Array.isArray(stored) ? stored.filter((key): key is K => available.includes(key as K)) : [];
      return valid.length > 0 ? valid : available;
    } catch {
      return available;
    }
  });
  useEffect(() => { window.localStorage.setItem(storageKey, JSON.stringify(value)); }, [storageKey, value]);
  return [value, setValue];
}

function hiddenColumnsSx<K extends string>(columns: Array<SavingsColumn<K>>, visibleColumns: K[]): Record<string, { display: string }> {
  return Object.fromEntries(columns.flatMap((column, index) => visibleColumns.includes(column.key)
    ? []
    : [
        [`& thead > tr > *:nth-of-type(${index + 1})`, { display: 'none' }],
        [`& tbody > tr:not(.savings-total-row) > *:nth-of-type(${index + 1})`, { display: 'none' }]
      ]));
}
