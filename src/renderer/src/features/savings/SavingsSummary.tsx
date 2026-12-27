import { Box, Typography } from '@mui/material';
import SavingsOutlinedIcon from '@mui/icons-material/SavingsOutlined';
import { formatDateISO, formatMoney } from '../../lib/format';
import { KpiCard } from '../../ui/kit';
import type { NextSavingEnd } from './savingsTypes';
import { trpc } from '../../trpc';
import { FxNotice } from '../../ui/FxNotice';

export function SavingsSummary({
  savingsCurrentValueMinor,
  savingsBondValueMinor,
  savingsDepositValueMinor,
  savingsCurrentProfitMinor,
  savingsPeriodProfitMinor,
  nextSavingEnd
}: {
  savingsCurrentValueMinor: bigint;
  savingsBondValueMinor: bigint;
  savingsDepositValueMinor: bigint;
  savingsCurrentProfitMinor: bigint;
  savingsPeriodProfitMinor: bigint;
  nextSavingEnd: NextSavingEnd;
}): JSX.Element {
  const employeeSavings = trpc.finance.listEmployeeSavingsPlans.useQuery();
  const irregularValueMinor = (employeeSavings.data ?? []).filter(p => !p.payout).reduce((sum, plan) => sum + BigInt(plan.currentValuePln?.amountMinor ?? (plan.currency === 'PLN' ? plan.currentValue.amountMinor : '0')), 0n);
  const irregularProfitMinor = (employeeSavings.data ?? []).filter(p => !p.payout).reduce((sum, plan) => {
    return sum + BigInt(plan.accruedInterestPln?.amountMinor ?? (plan.currency==='PLN' ? plan.accruedInterest.amountMinor : '0'));
  }, 0n);
  const totalCurrentValueMinor = savingsCurrentValueMinor + irregularValueMinor;
  const totalCurrentProfitMinor = savingsCurrentProfitMinor + irregularProfitMinor;
  return (
    <><FxNotice statuses={(employeeSavings.data ?? []).map(p=>p.fx)} />
    <Box component="section" aria-label="Podsumowanie oszczędności" sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 1.5 }}>
      <Box sx={{ gridColumn: { sm: 'span 2' } }}>
        <KpiCard
          hero
          label="Wartość oszczędności"
          value={formatMoney({ amountMinor: totalCurrentValueMinor.toString(), currency: 'PLN' })}
          icon={<SavingsOutlinedIcon />}
          footer={
            <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 1 }}>
              <Typography variant="caption" color="text.secondary">Obligacje<Box component="span" sx={{ display: 'block', color: 'text.primary', fontWeight: 650 }}>{formatMoney({ amountMinor: savingsBondValueMinor.toString(), currency: 'PLN' })}</Box></Typography>
              <Typography variant="caption" color="text.secondary">Lokaty<Box component="span" sx={{ display: 'block', color: 'text.primary', fontWeight: 650 }}>{formatMoney({ amountMinor: savingsDepositValueMinor.toString(), currency: 'PLN' })}</Box></Typography>
              <Typography variant="caption" color="text.secondary">Inne oszczędności<Box component="span" sx={{ display: 'block', color: 'text.primary', fontWeight: 650 }}>{formatMoney({ amountMinor: irregularValueMinor.toString(), currency: 'PLN' })}</Box></Typography>
            </Box>
          }
        />
      </Box>
      <KpiCard label="Aktualny zysk" value={formatMoney({ amountMinor: totalCurrentProfitMinor.toString(), currency: 'PLN' })} tone={totalCurrentProfitMinor < 0n ? 'negative' : 'positive'} caption="Narosłe odsetki i zmiana wartości" />
      <KpiCard label="Zysk na koniec okresu" value={formatMoney({ amountMinor: savingsPeriodProfitMinor.toString(), currency: 'PLN' })} tone={savingsPeriodProfitMinor < 0n ? 'negative' : 'positive'} caption="Przy utrzymaniu do terminu" />
      <KpiCard label="Najbliższe zakończenie" value={nextSavingEnd ? formatDateISO(nextSavingEnd.date) : '—'} caption={nextSavingEnd?.label} />
    </Box></>
  );
}
