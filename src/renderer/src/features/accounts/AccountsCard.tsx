import { useState, type ReactNode } from 'react';
import { Box, CircularProgress, Link, Stack, Typography } from '@mui/material';
import type { AccountDto, MoneyDto } from '@shared/contracts';
import { formatMoney } from '../../lib/format';
import { SelectTile } from '../../ui/kit';

export type AccountSummary = { accountId: string; balance: MoneyDto; uncategorizedCount: number };

const uncategorizedLabel = (count: number): string => `${count} bez kategorii`;
const SHOW_INACTIVE_KEY = 'accounts.showInactiveTiles';
const readShowInactive = (): boolean => { try { return localStorage.getItem(SHOW_INACTIVE_KEY) === '1'; } catch { return false; } };

/** Czy pokazywać kafle dezaktywowanych kont (zapamiętane w localStorage). Przycisk jest w pasku strony. */
export function useShowInactiveAccounts(): [boolean, (value: boolean) => void] {
  const [showInactive, setShowInactiveState] = useState(readShowInactive);
  const setShowInactive = (value: boolean): void => { setShowInactiveState(value); try { localStorage.setItem(SHOW_INACTIVE_KEY, value ? '1' : '0'); } catch { /* bez zapamiętania */ } };
  return [showInactive, setShowInactive];
}

/** Liczba dezaktywowanych kont — do etykiety przycisku „Pokaż nieaktywne (n)”. */
export const inactiveAccountCount = (accounts: readonly AccountDto[] | undefined): number => (accounts ?? []).filter((account) => account.isActive === false).length;

/** Wybór konta jako rząd kafli z saldem. Logika wyboru bez zmian: `onSelect(id)`. */
export function AccountsCard({
  accounts,
  activeId,
  loading,
  onSelect,
  accountTypeLabels,
  action,
  onOpenSettings,
  allId,
  allLabel,
  summaries = [],
  showInactive = false
}: {
  accounts: AccountDto[];
  activeId: string | null;
  loading: boolean;
  onSelect: (id: string) => void;
  accountTypeLabels: Record<AccountDto['type'], string>;
  action?: ReactNode;
  onOpenSettings?: () => void;
  allId?: string;
  allLabel?: string;
  /** Salda i liczba transakcji bez kategorii z `finance.accountSummaries`. */
  summaries?: AccountSummary[];
  /** Pokazuj kafle dezaktywowanych kont (przełącznik w pasku strony, `useShowInactiveAccounts`). */
  showInactive?: boolean;
  /** Zachowane dla zgodności wywołań; widok jest zawsze bez własnej karty. */
  embedded?: boolean;
}): JSX.Element {
  const allAccounts = accounts ?? [];
  // Dezaktywowane konta domyślnie ukryte; wybrane konto zostaje widoczne, żeby nie zgubić zaznaczenia.
  const safeAccounts = allAccounts.filter((a) => a.isActive !== false || showInactive || a.id === activeId);
  const summaryById = new Map(summaries.map((summary) => [summary.accountId, summary]));
  if (loading) return <Box sx={{ py: 1 }}><CircularProgress size={22} /></Box>;
  if (allAccounts.length === 0) {
    return (
      <Typography color="text.secondary" data-tour="accounts-card">
        Brak kont.{' '}
        {onOpenSettings
          ? <Link component="button" type="button" onClick={onOpenSettings} underline="hover">Dodaj pierwsze konto w Ustawieniach</Link>
          : 'Dodaj pierwsze konto w Ustawieniach.'}
      </Typography>
    );
  }
  const totalUncategorized = safeAccounts.reduce((sum, account) => sum + (summaryById.get(account.id)?.uncategorizedCount ?? 0), 0);
  return (
    <Stack data-tour="accounts-card" direction="row" gap={1} useFlexGap flexWrap="wrap" alignItems="stretch" role="tablist" aria-label="Wybór konta">
      {allId && allLabel && (
        <SelectTile
          label={allLabel}
          detail={`${safeAccounts.length} ${safeAccounts.length === 1 ? 'konto' : safeAccounts.length < 5 ? 'konta' : 'kont'}`}
          badge={totalUncategorized > 0 ? uncategorizedLabel(totalUncategorized) : undefined}
          selected={activeId === allId}
          onClick={() => onSelect(allId)}
        />
      )}
      {safeAccounts.map((account) => {
        const summary = summaryById.get(account.id);
        return (
          <SelectTile
            key={account.id}
            label={`${account.name} · ${accountTypeLabels[account.type]}${account.isActive === false ? ' · nieaktywne' : ''}`}
            detail={summary ? formatMoney(summary.balance) : account.currency}
            badge={summary && summary.uncategorizedCount > 0 ? uncategorizedLabel(summary.uncategorizedCount) : undefined}
            selected={account.id === activeId}
            onClick={() => onSelect(account.id)}
          />
        );
      })}
      {action}
    </Stack>
  );
}
