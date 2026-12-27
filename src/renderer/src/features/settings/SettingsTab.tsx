import AutoFixHighOutlinedIcon from '@mui/icons-material/AutoFixHighOutlined';
import { BackupRetentionCard } from './BackupRetentionCard';
import { PageToolbar, SectionTabs } from '../../ui/kit';
import { SETTINGS_SECTIONS } from '../../shell/navConfig';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import RestoreOutlinedIcon from '@mui/icons-material/RestoreOutlined';
import UploadFileOutlinedIcon from '@mui/icons-material/UploadFileOutlined';
import VisibilityOffOutlinedIcon from '@mui/icons-material/VisibilityOffOutlined';
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined';
import SchoolOutlinedIcon from '@mui/icons-material/SchoolOutlined';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import { Alert, Box, Button, Card, CardContent, CardHeader, Chip, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, Divider, FormControlLabel, Link, MenuItem, Stack, Switch, Tab, Table, TableBody, TableCell, TableHead, TableRow, Tabs, TextField, Tooltip, Typography } from '@mui/material';
import { useMemo, useState } from 'react';
import { ListOrderControl } from '../../ui/ListOrderControl';
import type { AccountDto, BankInstitutionDto, CategorizationRuleDto, CategorizationSuggestionGroupDto, CategoryDto, CategoryKindDto } from '@shared/contracts';
import { formatDateISO, formatMoney } from '../../lib/format';
import { TableActionButton } from '../../ui/tableTools';
import { ReportExportButtons } from '../reports/ReportExportButtons';
import { DataQualityPanel } from './SettingsPanels';
import { RuleEditDialog } from './RuleEditDialog';
import { RuleAddRow } from './RuleAddRow';
import { HouseholdPeopleCard, NewPersonButton, type HouseholdPerson } from './HouseholdPeople';
import { RULE_ISSUE_LABELS, ruleIssues, type RuleIssue } from './ruleIssues';
import { RuleDuplicatesButton } from './RuleDuplicatesButton';
import { accountTypeHasTaxTreatment, applyAccountTypeChoice, applyTaxTreatmentChoice, taxTreatmentForNewAccount, type AccountTaxTreatment } from '@shared/accountOwnership';
import { fillHeightSx } from '../../ui/fillHeight';

type RuleFieldDto = CategorizationRuleDto['field'];
type RuleFieldSelection = RuleFieldDto | 'COUNTERPARTY_AND_DESCRIPTION';
type RuleMatchTypeDto = CategorizationRuleDto['matchType'];
type RuleSortKey = 'field' | 'pattern' | 'matchType' | 'category' | 'status' | 'priority' | 'hitCount';
type RuleSortDir = 'asc' | 'desc';

const RULE_PAGE_SIZES = [10, 25, 50, 100, 200, 500];
const BANK_PARSERS: BankInstitutionDto[] = ['PKO_BP', 'PEKAO', 'MBANK', 'SANTANDER', 'BNP_PARIBAS', 'CITI_HANDLOWY', 'REVOLUT', 'NEST_BANK', 'VELO_BANK', 'ING', 'MILLENNIUM', 'CUSTOM'];
const ACCOUNT_VISIBILITY = { ACCOUNTS: 'Tylko Konta i transakcje', SAVINGS: 'Tylko Oszczędzanie', BOTH: 'W obu modułach' } as const;

const TAX_TREATMENT_LABELS: Record<string, string> = { STANDARD: 'Zwykły rachunek', IKE: 'IKE', IKZE: 'IKZE', PPK: 'PPK', OKI: 'OKI (od 2027)', UNKNOWN: 'Do ustalenia' };

// Baza pierwszego profilu leży poza katalogiem „profiles” i usunięcie profilu jej nie kasuje.
const deleteProfileQuestion = (profile: { name: string; dbPath: string }): string => /[\\/]profiles[\\/]/.test(profile.dbPath)
  ? `Usunąć profil „${profile.name}” razem z jego danymi i kopiami zapasowymi? Tego nie da się cofnąć.`
  : `Usunąć profil „${profile.name}” z listy? Jego zaszyfrowany plik danych zostanie na dysku:\n${profile.dbPath}`;

export function SettingsTab({
  settingsSection,
  onStartTour,
  setSettingsSection,
  appInfo,
  securityStatus,
  setAppPassword,
  clearAppPassword,
  newAppPassword,
  setNewAppPassword,
  newAppPasswordRepeat,
  setNewAppPasswordRepeat,
  clearAppPasswordValue,
  setClearAppPasswordValue,
  databaseLocation,
  chooseDatabasePath,
  profiles,
  newProfileName,
  setNewProfileName,
  createProfile,
  switchProfile,
  renameProfile,
  deleteProfile,
  dataQuality,
  updateTransaction,
  updateInstrument,
  ignoreDuplicateTransactionGroup,
  importCategoriesAndRules,
  handleCategoriesRulesImport,
  newCategoryName,
  setNewCategoryName,
  newCategoryKind,
  setNewCategoryKind,
  categoryKinds,
  categoryKindLabels,
  createCategory,
  categories,
  updateCategory,
  deleteCategory,
  hiddenReportCategoryIds,
  updateHiddenReportCategory,
  autoCategorize,
  suggestCategorization,
  applyCategorizationSuggestion,
  rulePattern,
  setRulePattern,
  ruleField,
  setRuleField,
  ruleMatchType,
  setRuleMatchType,
  rulePriority,
  setRulePriority,
  ruleCategoryId,
  setRuleCategoryId,
  createRule,
  ruleSearch,
  setRuleSearch,
  editingRuleId,
  setEditingRuleId,
  editingRulePattern,
  setEditingRulePattern,
  editingRuleField,
  setEditingRuleField,
  editingRuleMatchType,
  setEditingRuleMatchType,
  editingRulePriority,
  setEditingRulePriority,
  editingRuleCategoryId,
  setEditingRuleCategoryId,
  editingRuleEnabled,
  setEditingRuleEnabled,
  updateRule,
  deleteRule,
  ruleFieldLabels,
  ruleMatchTypeLabels,
  rules,
  visibleRules,
  createBackup,
  createDemoBackup,
  restoreBackup,
  deleteBackup,
  exportPortableBackup,
  importPortableBackup,
  backups,
  backupSchedule,
  updateBackupSchedule,
  dashboardSettings,
  saveDashboardSettings,
  handleRestoreBackup,
  resetPhrase,
  setResetPhrase,
  resetAllData,
  accounts,
  accountTypeLabels,
  accountTypes,
  currencies,
  newAccountName,
  setNewAccountName,
  newAccountInstitution,
  setNewAccountInstitution,
  newAccountType,
  newAccountTaxTreatment,
  setNewAccountTaxTreatment,
  accountOwners = [],
  newAccountOwnerId = '',
  setNewAccountOwnerId,
  setNewAccountType,
  newAccountCurrency,
  setNewAccountCurrency,
  createAccount,
  newBrokerName,
  setNewBrokerName,
  newBrokerInstitution,
  setNewBrokerInstitution,
  newBrokerCurrency,
  setNewBrokerCurrency,
  createBrokerAccount,
  updateAccount,
  clearAccountTransactions,
  deleteAccount
}: any): JSX.Element {
  const [editingAccountId, setEditingAccountId] = useState<string | null>(null);
  const [accountDraft, setAccountDraft] = useState<{ name: string; institution: string; type: AccountDto['type']; currency: string; defaultImportInstitution: BankInstitutionDto | ''; creditLimit: string; visibility: AccountDto['visibility']; taxTreatment: 'STANDARD' | 'IKE' | 'IKZE' | 'PPK' | 'OKI'; ownerId: string; closedOn: string }>({ name: '', institution: '', type: 'CHECKING', currency: 'PLN', defaultImportInstitution: '', creditLimit: '', visibility: 'BOTH', taxTreatment: 'STANDARD', ownerId: '', closedOn: '' });
  const owners: HouseholdPerson[] = accountOwners;
  const ownerName = (ownerId?: string | null): string => (ownerId ? owners.find((owner) => owner.id === ownerId)?.name ?? 'Osoba usunięta' : '—');
  const newAccountDraft = { type: newAccountType as AccountDto['type'], taxTreatment: (newAccountTaxTreatment ?? 'STANDARD') as AccountTaxTreatment };
  const chooseNewAccountType = (type: AccountDto['type']): void => { const next = applyAccountTypeChoice(newAccountDraft, type); setNewAccountType(next.type); setNewAccountTaxTreatment(next.taxTreatment); };
  const chooseNewAccountTaxTreatment = (treatment: AccountTaxTreatment): void => { const next = applyTaxTreatmentChoice(newAccountDraft, treatment); setNewAccountType(next.type); setNewAccountTaxTreatment(next.taxTreatment); };
  const [clearAccountTarget, setClearAccountTarget] = useState<AccountDto | null>(null);
  const [rulePageSize, setRulePageSize] = useState(25);
  const [dismissedSuggestionIds, setDismissedSuggestionIds] = useState<string[]>([]);
  const [suggestionCategoryByGroup, setSuggestionCategoryByGroup] = useState<Record<string, string>>({});
  const [suggestionCreateRuleByGroup, setSuggestionCreateRuleByGroup] = useState<Record<string, boolean>>({});
  const [suggestionRulePatternByGroup, setSuggestionRulePatternByGroup] = useState<Record<string, string>>({});
  const [suggestionLimit, setSuggestionLimit] = useState(10);
  const [ruleFieldSelection, setRuleFieldSelection] = useState<RuleFieldSelection>(ruleField);
  const [rulePage, setRulePage] = useState(0);
  const [portableExportPassword, setPortableExportPassword] = useState('');
  const [portableImportPassword, setPortableImportPassword] = useState('');
  const [securityProfileOpen, setSecurityProfileOpen] = useState(false);
  const [renameProfileTarget, setRenameProfileTarget] = useState<any | null>(null);
  const [renameProfileDraft, setRenameProfileDraft] = useState('');
  const [backupPanel, setBackupPanel] = useState<'PORTABLE' | 'LOCATION' | null>(null);
  const [categoriesRulesImportFile, setCategoriesRulesImportFile] = useState<File | null>(null);
  const [ruleSort, setRuleSort] = useState<{ key: RuleSortKey; dir: RuleSortDir }>({ key: 'priority', dir: 'asc' });
  const [useSavedRuleOrder, setUseSavedRuleOrder] = useState(true);
  const [showRuleOrder, setShowRuleOrder] = useState(false);
  const [ruleIssueFilter, setRuleIssueFilter] = useState<'ALL' | 'ISSUES' | 'DUPLICATE' | 'NO_HITS' | 'DISABLED'>('ALL');
  const allAccounts: AccountDto[] = accounts.data ?? [];
  const dashboardConfig = dashboardSettings?.data ?? { mode: 'LAST_MONTHS', months: 12, dateFrom: null, dateTo: null, positionRiskProfile: 'BALANCED', refreshOnStartup: true, attentionCenter: { recurringPayments: true, investmentAnalysis: true, deposits: true, bonds: true, liabilities: true, dataQuality: true, budgetsAndGoals: true } };
  const appPasswordMismatch = Boolean(newAppPassword || newAppPasswordRepeat) && newAppPassword !== newAppPasswordRepeat;
  const canSetAppPassword = newAppPassword.length >= 6 && newAppPassword.trim().length > 0 && !appPasswordMismatch;
  const canExportPortableBackup = portableExportPassword.trim().length >= 8;
  const canImportPortableBackup = portableImportPassword.trim().length > 0;
  const saveDashboardConfig = (patch: Record<string, unknown>): void => {
    saveDashboardSettings?.mutate(patch);
  };
  const saveAttentionPreference = (key: keyof typeof dashboardConfig.attentionCenter, checked: boolean): void => {
    saveDashboardConfig({ attentionCenter: { ...dashboardConfig.attentionCenter, [key]: checked } });
  };
  const categoryRows: CategoryDto[] = categories.data ?? [];
  const categoryExportRows = useMemo(() => categoryRows.map((category) => [category.name, category.kind, category.transactionCount ?? 0, category.isActive ? 'TAK' : 'NIE']), [categoryRows]);
  const categoriesRulesExportRows = useMemo(() => categoryRows.flatMap((category) => {
    const categoryRules = (rules.data ?? []).filter((rule: CategorizationRuleDto) => rule.categoryId === category.id);
    if (!categoryRules.length) return [[category.name, category.kind, category.transactionCount ?? 0, category.isActive ? 'TAK' : 'NIE', '', '', '', '', '']];
    return categoryRules.map((rule: CategorizationRuleDto) => [category.name, category.kind, category.transactionCount ?? 0, category.isActive ? 'TAK' : 'NIE', rule.field, rule.matchType, rule.pattern, rule.priority, rule.isEnabled ? 'TAK' : 'NIE']);
  }), [categoryRows, rules.data]);
  const hiddenReportCategorySet = new Set<string>(hiddenReportCategoryIds.data ?? []);
  const ruleCategoryNameById = useMemo(() => new Map(categoryRows.map((category) => [category.id, category.name])), [categoryRows]);
  const ruleIssueMap = useMemo(() => ruleIssues((rules.data ?? []) as CategorizationRuleDto[]), [rules.data]);
  const ruleIssueCount = [...ruleIssueMap.values()].filter((list) => list.length > 0).length;
  const matchesIssueFilter = (issues: RuleIssue[], enabled: boolean) => ruleIssueFilter === 'ALL' || (ruleIssueFilter === 'DISABLED' ? !enabled : ruleIssueFilter === 'ISSUES' ? issues.length > 0 : ruleIssueFilter === 'DUPLICATE' ? issues.some((i) => i === 'DUPLICATE' || i === 'CONFLICT') : issues.includes('NO_HITS'));
  const ruleRows = useMemo(() => {
    const factor = ruleSort.dir === 'asc' ? 1 : -1;
    return (visibleRules as CategorizationRuleDto[])
      .map((rule) => ({
        ...rule,
        categoryName: ruleCategoryNameById.get(rule.categoryId) ?? rule.categoryId,
        statusLabel: rule.isEnabled ? 'Aktywna' : 'Wyłączona'
      }))
      .filter((rule) => matchesIssueFilter(ruleIssueMap.get(rule.id) ?? [], rule.isEnabled))
      .sort((a, b) => {
        if (useSavedRuleOrder) return 0;
        const left = ruleSort.key === 'field' ? String(ruleFieldLabels[a.field] ?? a.field)
          : ruleSort.key === 'matchType' ? String(ruleMatchTypeLabels[a.matchType] ?? a.matchType)
            : ruleSort.key === 'category' ? a.categoryName
              : ruleSort.key === 'status' ? a.statusLabel
                : ruleSort.key === 'priority' ? a.priority
                  : ruleSort.key === 'hitCount' ? a.hitCount
                    : a.pattern;
        const right = ruleSort.key === 'field' ? String(ruleFieldLabels[b.field] ?? b.field)
          : ruleSort.key === 'matchType' ? String(ruleMatchTypeLabels[b.matchType] ?? b.matchType)
            : ruleSort.key === 'category' ? b.categoryName
              : ruleSort.key === 'status' ? b.statusLabel
                : ruleSort.key === 'priority' ? b.priority
                  : ruleSort.key === 'hitCount' ? b.hitCount
                    : b.pattern;
        if (typeof left === 'number' && typeof right === 'number') return (left - right) * factor;
        return String(left).localeCompare(String(right), 'pl', { numeric: true }) * factor;
      });
  }, [ruleFieldLabels, ruleMatchTypeLabels, ruleSort, ruleCategoryNameById, visibleRules, useSavedRuleOrder, ruleIssueMap, ruleIssueFilter]);
  const rulePageCount = Math.max(1, Math.ceil(ruleRows.length / rulePageSize));
  const currentRulePage = Math.min(rulePage, rulePageCount - 1);
  const pagedRules = ruleRows.slice(currentRulePage * rulePageSize, currentRulePage * rulePageSize + rulePageSize);
  const toggleRuleSort = (key: RuleSortKey): void => { setUseSavedRuleOrder(false); setRuleSort((current) => ({ key, dir: current.key === key && current.dir === 'asc' ? 'desc' : 'asc' })); };
  const ruleHeader = (key: RuleSortKey, label: string, align?: 'right'): JSX.Element => (
    <Button size="small" variant={!useSavedRuleOrder && ruleSort.key === key ? 'contained' : 'text'} onClick={() => toggleRuleSort(key)} sx={{ minWidth: 0, px: 0.75, justifyContent: align === 'right' ? 'flex-end' : 'flex-start' }}>
      {label}{!useSavedRuleOrder && ruleSort.key === key ? (ruleSort.dir === 'asc' ? ' ↑' : ' ↓') : ''}
    </Button>
  );
  const startAccountEdit = (account: AccountDto): void => {
    updateAccount.reset();
    setEditingAccountId(account.id);
    setAccountDraft({ name: account.name, institution: account.institution, type: account.type, currency: account.currency, defaultImportInstitution: account.defaultImportInstitution ?? '', creditLimit: account.creditLimit ? (Number(account.creditLimit.amountMinor) / 100).toFixed(2) : '', visibility: account.visibility, taxTreatment: account.taxTreatment && account.taxTreatment !== 'UNKNOWN' ? account.taxTreatment : account.brokerAccountKind === 'IKE' || account.brokerAccountKind === 'IKZE' ? account.brokerAccountKind : 'STANDARD', ownerId: account.ownerId ?? '', closedOn: account.closedOn ?? '' });
  };
  const saveAccountEdit = (account: AccountDto): void => {
    const parsedCreditLimit = Number(accountDraft.creditLimit.trim().replace(',', '.'));
    if (accountDraft.type === 'CREDIT_CARD' && accountDraft.creditLimit.trim() && (!Number.isFinite(parsedCreditLimit) || parsedCreditLimit < 0)) return;
    updateAccount.mutate({
      id: account.id,
      name: accountDraft.name.trim(),
      institution: accountDraft.institution.trim() || account.institution,
      type: accountDraft.type,
      currency: accountDraft.currency,
      defaultImportInstitution: accountDraft.defaultImportInstitution || null,
      creditLimitMinor: accountDraft.type === 'CREDIT_CARD' && accountDraft.creditLimit.trim() ? String(Math.round(parsedCreditLimit * 100)) : null,
      visibility: accountDraft.visibility,
      ...(!account.isActive && accountDraft.closedOn && accountDraft.closedOn !== account.closedOn ? { closedOn: accountDraft.closedOn } : {}),
      ...(accountDraft.ownerId !== (account.ownerId ?? '') ? { ownerId: accountDraft.ownerId || null } : {}),
      ...((['INVESTMENT', 'BOND', 'SAVINGS'].includes(accountDraft.type) || ['IKE', 'IKZE', 'PPK', 'OKI'].includes(account.taxTreatment ?? account.brokerAccountKind ?? '')) ? { taxTreatment: accountDraft.taxTreatment } : {})
    }, { onSuccess: () => setEditingAccountId(null) });
  };
  const clearAccountPhrase = clearAccountTarget?.type === 'INVESTMENT' ? 'Potwierdzam wyczyszczenie portfela' : 'Potwierdzam usunięcie transakcji';
  const confirmClearAccount = (): void => {
    if (!clearAccountTarget) return;
    clearAccountTransactions.mutate(
      { accountId: clearAccountTarget.id, confirmation: clearAccountPhrase },
      { onSuccess: () => setClearAccountTarget(null) }
    );
  };

  return (
    <Stack spacing={2.5} sx={fillHeightSx}>
      <PageToolbar title="Ustawienia" context={SETTINGS_SECTIONS.find((section) => section.value === settingsSection)?.label} />
      {/* Podsekcje jako zakładki u góry (układ A): treść ma całą szerokość środka zamiast drugiej kolumny nawigacji. */}
      <Stack spacing={0.75}>
        <SectionTabs label="Sekcje ustawień" value={settingsSection} onChange={(value) => setSettingsSection(value)} options={SETTINGS_SECTIONS.map((section) => ({ value: section.value, label: section.label }))} />
        <Stack direction="row" justifyContent="space-between" gap={2}>
          <Typography variant="body2" color="text.secondary" data-settings-section-description>{SETTINGS_SECTIONS.find((section) => section.value === settingsSection)?.description}</Typography>
          {settingsSection !== 'ABOUT' && <Typography variant="body2" color="text.secondary" noWrap data-testid="app-version">Wersja {__APP_VERSION__}</Typography>}
        </Stack>
      </Stack>
      <Box sx={fillHeightSx}>
        <Stack spacing={2.5} sx={{ ...fillHeightSx, minWidth: 0 }}>

      {settingsSection === 'SYSTEM' && (
        <Stack spacing={3} sx={fillHeightSx}>
          <Card variant="outlined" data-tour="profiles">
            <CardHeader title="Profile użytkownika i bezpieczeństwo" subheader="Każdy profil ma własną bazę, backupy oraz hasło chroniące dostęp do jego danych." />
            <CardContent>
              <Stack spacing={2}>
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems={{ sm: 'center' }}>
                  <TextField
                    label="Nazwa profilu"
                    value={newProfileName}
                    onChange={(event) => setNewProfileName(event.target.value)}
                    size="small"
                    sx={{ width: { xs: '100%', sm: 260 }, maxWidth: '100%' }}
                  />
                  <Button
                    variant="contained"
                    disabled={!newProfileName.trim() || createProfile.isLoading}
                    onClick={() => createProfile.mutate({ name: newProfileName.trim() }, { onSuccess: () => setNewProfileName('') })}
                  >
                    Dodaj profil
                  </Button>
                </Stack>
                {createProfile.isError && <Alert severity="error">{createProfile.error.message}</Alert>}
                {switchProfile.isError && <Alert severity="error">{switchProfile.error.message}</Alert>}
                {deleteProfile.isError && <Alert severity="error">{deleteProfile.error.message}</Alert>}
                <Box sx={{ width: '100%', maxWidth: '100%', minWidth: 0, overflowX: 'auto' }}>
                  <Table size="small" sx={{ width: '100%', minWidth: { xs: 560, md: 720 }, tableLayout: { md: 'fixed' } }}>
                    <TableHead>
                      <TableRow>
                        <TableCell sx={{ width: { md: '17%' } }}>Nazwa</TableCell>
                        <TableCell sx={{ width: { md: '16%' } }}>Status</TableCell>
                        <TableCell sx={{ display: { xs: 'none', lg: 'table-cell' }, width: { lg: '17%' } }}>Plik bazy</TableCell>
                        <TableCell sx={{ display: { xs: 'none', md: 'table-cell' }, width: { md: '15%' } }}>Utworzono</TableCell>
                        <TableCell sx={{ display: { xs: 'none', sm: 'table-cell' }, width: { md: '15%' } }}>Ostatnio użyty</TableCell>
                        <TableCell align="right" sx={{ width: { md: 176 } }}>Akcje</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {(profiles.data?.profiles ?? []).map((profile: any) => (
                        <TableRow key={profile.id}>
                          <TableCell sx={{ overflowWrap: 'anywhere' }}>{profile.name}</TableCell>
                          <TableCell><Chip size="small" color={profile.isActive ? 'success' : 'default'} label={profile.isActive ? 'Aktywny' : 'Nieaktywny'} /></TableCell>
                          <TableCell sx={{ display: { xs: 'none', lg: 'table-cell' }, overflowWrap: 'anywhere' }}>{profile.dbFileName}</TableCell>
                          <TableCell sx={{ display: { xs: 'none', md: 'table-cell' } }}>{formatDateISO(profile.createdAt)}</TableCell>
                          <TableCell sx={{ display: { xs: 'none', sm: 'table-cell' } }}>{profile.lastUsedAt ? formatDateISO(profile.lastUsedAt) : '—'}</TableCell>
                          <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                            <TableActionButton label="Hasło profilu" icon={<LockOutlinedIcon fontSize="small" />} disabled={!profile.isActive} onClick={() => setSecurityProfileOpen(true)} />
                            <TableActionButton label="Zmień nazwę profilu" icon={<EditOutlinedIcon fontSize="small" />} onClick={() => { setRenameProfileTarget(profile); setRenameProfileDraft(profile.name); }} />
                            <TableActionButton label="Przełącz" icon={<VisibilityOutlinedIcon fontSize="small" />} disabled={profile.isActive || switchProfile.isLoading} onClick={() => switchProfile.mutate({ id: profile.id })} />
                            <TableActionButton label="Usuń profil" icon={<DeleteOutlineIcon fontSize="small" />} color="error" disabled={profile.isActive || deleteProfile.isLoading} onClick={() => { if (window.confirm(deleteProfileQuestion(profile))) deleteProfile.mutate({ id: profile.id }); }} />
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </Box>
                {profiles.isLoading && <Alert severity="info" icon={<CircularProgress size={18} />}>Ładuję profile.</Alert>}
              </Stack>
            </CardContent>
          </Card>
          <Dialog open={securityProfileOpen} onClose={() => setSecurityProfileOpen(false)} fullWidth maxWidth="sm">
            <DialogTitle>Hasło profilu „{profiles.data?.profiles?.find((profile: any) => profile.isActive)?.name ?? 'aktywnego'}”</DialogTitle>
            <DialogContent><Stack spacing={2} sx={{ pt: 1 }}><Alert severity={securityStatus.data?.passwordEnabled ? 'success' : 'info'}>{securityStatus.data?.passwordEnabled ? 'Hasło tego profilu jest aktywne.' : 'Hasło dla tego profilu nie jest ustawione.'}</Alert><TextField label="Nowe hasło" type="password" value={newAppPassword} onChange={(event) => setNewAppPassword(event.target.value)} helperText="Minimum 6 znaków." /><TextField label="Powtórz hasło" type="password" value={newAppPasswordRepeat} onChange={(event) => setNewAppPasswordRepeat(event.target.value)} error={appPasswordMismatch} helperText={appPasswordMismatch ? 'Hasła nie są takie same.' : ' '} />{securityStatus.data?.passwordEnabled && <><Divider /><Typography variant="subtitle2">Usunięcie zabezpieczenia</Typography><TextField label="Aktualne hasło" type="password" value={clearAppPasswordValue} onChange={(event) => setClearAppPasswordValue(event.target.value)} /><Button color="warning" variant="outlined" disabled={!clearAppPasswordValue || clearAppPassword.isLoading} onClick={() => clearAppPassword.mutate({ password: clearAppPasswordValue })}>Usuń hasło profilu</Button></>}{setAppPassword.isError && <Alert severity="error">{setAppPassword.error.message}</Alert>}{setAppPassword.isSuccess && <Alert severity="success">Hasło profilu zostało zapisane.</Alert>}{clearAppPassword.isError && <Alert severity="error">{clearAppPassword.error.message}</Alert>}{clearAppPassword.isSuccess && <Alert severity="success">Hasło profilu zostało usunięte.</Alert>}</Stack></DialogContent>
            <DialogActions><Button onClick={() => setSecurityProfileOpen(false)}>Zamknij</Button><Button variant="contained" disabled={!canSetAppPassword || setAppPassword.isLoading} onClick={() => setAppPassword.mutate({ password: newAppPassword })}>Zapisz hasło</Button></DialogActions>
          </Dialog>
          <Dialog open={Boolean(renameProfileTarget)} onClose={() => setRenameProfileTarget(null)} fullWidth maxWidth="xs">
            <DialogTitle>Zmień nazwę profilu</DialogTitle>
            <DialogContent><Stack spacing={2} sx={{ pt: 1 }}><TextField autoFocus label="Nazwa profilu" value={renameProfileDraft} onChange={(event) => setRenameProfileDraft(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && renameProfileTarget && renameProfileDraft.trim()) renameProfile.mutate({ id: renameProfileTarget.id, name: renameProfileDraft.trim() }, { onSuccess: () => setRenameProfileTarget(null) }); }} />{renameProfile.isError && <Alert severity="error">{renameProfile.error.message}</Alert>}</Stack></DialogContent>
            <DialogActions><Button onClick={() => setRenameProfileTarget(null)}>Anuluj</Button><Button variant="contained" disabled={!renameProfileDraft.trim() || renameProfile.isLoading} onClick={() => renameProfile.mutate({ id: renameProfileTarget.id, name: renameProfileDraft.trim() }, { onSuccess: () => setRenameProfileTarget(null) })}>Zapisz nazwę</Button></DialogActions>
          </Dialog>
        </Stack>
      )}
      {settingsSection === 'ACCOUNTS' && (
        <Stack spacing={3} sx={fillHeightSx}>
          <Card variant="outlined" data-tour="add-account">
            <CardHeader title="Dodaj konto" subheader="Konto bankowe, gotówka, karta, rachunek maklerski albo obligacje." />
            <CardContent>
              <Stack spacing={2}>
                <Stack direction="row" spacing={2} alignItems="flex-start" useFlexGap flexWrap="wrap">
                  <TextField label="Nazwa konta" value={newAccountName} onChange={(event) => setNewAccountName(event.target.value)} size="small" sx={{ minWidth: 260 }} />
                  <TextField label="Instytucja finansowa" value={newAccountInstitution} onChange={(event) => setNewAccountInstitution(event.target.value)} placeholder="np. ING Bank Śląski" size="small" sx={{ minWidth: 220 }} />
                  <TextField select label="Typ konta" value={newAccountType} onChange={(event) => chooseNewAccountType(event.target.value as AccountDto['type'])} size="small" sx={{ minWidth: 180 }}>
                    {accountTypes.map((type: AccountDto['type']) => <MenuItem key={type} value={type}>{accountTypeLabels[type]}</MenuItem>)}
                  </TextField>
                  <TextField select label="Waluta" value={newAccountCurrency} onChange={(event) => setNewAccountCurrency(event.target.value)} size="small" sx={{ minWidth: 120 }}>
                    {currencies.map((currency: string) => <MenuItem key={currency} value={currency}>{currency}</MenuItem>)}
                  </TextField>
                  {accountTypeHasTaxTreatment(newAccountType) && <TextField select label="Rodzaj podatkowy" value={newAccountTaxTreatment ?? 'STANDARD'} onChange={(event) => chooseNewAccountTaxTreatment(event.target.value as AccountTaxTreatment)} size="small" sx={{ minWidth: 180 }} inputProps={{ 'data-new-account-tax-treatment': true }}>{(Object.entries(TAX_TREATMENT_LABELS) as Array<[string, string]>).filter(([value]) => value !== 'UNKNOWN').map(([value, label]) => <MenuItem key={value} value={value}>{label}</MenuItem>)}</TextField>}
                  <Stack direction="row" spacing={0.5} alignItems="center">
                    <TextField select label="Właściciel" SelectProps={{ displayEmpty: true }} InputLabelProps={{ shrink: true }} value={newAccountOwnerId} onChange={(event) => setNewAccountOwnerId?.(event.target.value)} size="small" sx={{ minWidth: 180 }}>
                      <MenuItem value="">Nie przypisano</MenuItem>
                      {owners.map((owner) => <MenuItem key={owner.id} value={owner.id}>{owner.name}</MenuItem>)}
                    </TextField>
                    <NewPersonButton size="small" onCreated={(id) => setNewAccountOwnerId?.(id)} />
                  </Stack>
                  <Button
                    variant="contained"
                    disabled={!newAccountName.trim() || !newAccountInstitution.trim() || createAccount.isLoading}
                    onClick={() => {
                      const taxTreatment = taxTreatmentForNewAccount(newAccountType, newAccountTaxTreatment ?? 'STANDARD');
                      createAccount.mutate({
                        name: newAccountName.trim(),
                        institution: newAccountInstitution.trim(),
                        type: newAccountType,
                        currency: newAccountCurrency,
                        ...(taxTreatment ? { taxTreatment } : {}),
                        ...(newAccountOwnerId ? { ownerId: newAccountOwnerId } : {})
                      });
                    }}
                  >
                    Dodaj konto
                  </Button>
                </Stack>
                {newAccountTaxTreatment && newAccountTaxTreatment !== 'STANDARD' && <Typography variant="caption" color="text.secondary">IKE, IKZE, PPK i OKI mogą być kontem oszczędnościowym, inwestycyjnym lub obligacyjnym. Konto płatnicze lub gotówkę zmieniamy wtedy na oszczędnościowe.</Typography>}
                {createAccount.isError && <Alert severity="error">{createAccount.error?.message ?? 'Nie udało się dodać konta.'}</Alert>}
              </Stack>
            </CardContent>
          </Card>

          <Card variant="outlined" data-tour="accounts-table">
            <CardHeader title="Konta" subheader="Edycja, dezaktywacja, wznowienie oraz czyszczenie transakcji z konta." />
            <CardContent sx={{ p: 0, overflowX: 'auto' }}>
              <Table size="small" data-accounts-table sx={{ tableLayout: 'auto', minWidth: 1360, '& th, & td': { minWidth: 0, maxWidth: 'none', overflow: 'visible', textOverflow: 'clip', whiteSpace: 'nowrap', overflowWrap: 'normal' }, '& td.account-name': { whiteSpace: 'normal', minWidth: 180 } }}>
                <TableHead>
                  <TableRow>
                    <TableCell>Nazwa</TableCell>
                    <TableCell>Instytucja finansowa</TableCell>
                    <TableCell>Typ</TableCell>
                    <TableCell>Rodzaj podatkowy</TableCell>
                    <TableCell>Właściciel</TableCell>
                    <TableCell>Waluta</TableCell>
                    <TableCell>Domyślny parser</TableCell>
                    <TableCell>Widoczność</TableCell>
                    <TableCell>Limit karty</TableCell>
                    <TableCell>Status</TableCell>
                    <TableCell>Data aktywacji</TableCell>
                    <TableCell>Data dezaktywacji</TableCell>
                    <TableCell align="right">Akcje</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {allAccounts.map((account) => {
                    return (
                      <TableRow key={account.id} sx={{ opacity: account.isActive ? 1 : 0.55 }}>
                        <TableCell className="account-name"><Typography variant="body2" fontWeight={600}>{account.name}</Typography></TableCell>
                        <TableCell>{account.institution}</TableCell>
                        <TableCell>{accountTypeLabels[account.type]}</TableCell>
                        <TableCell>{account.type === 'CREDIT_CARD' ? '—' : <Button size="small" onClick={() => startAccountEdit(account)} sx={{ minWidth: 0, px: 0.75, ml: -0.75, fontWeight: 600, color: ['IKE', 'IKZE', 'PPK'].includes(account.taxTreatment ?? '') ? 'primary.main' : 'text.primary' }} aria-label={`Zmień rodzaj podatkowy konta ${account.name}`}>{TAX_TREATMENT_LABELS[account.taxTreatment ?? (account.brokerAccountKind === 'IKE' || account.brokerAccountKind === 'IKZE' ? account.brokerAccountKind : 'STANDARD')] ?? 'Zwykły rachunek'}</Button>}</TableCell>
                        <TableCell>{ownerName(account.ownerId)}</TableCell>
                        <TableCell>{account.currency}</TableCell>
                        <TableCell>{account.defaultImportInstitution ?? 'Automatycznie'}</TableCell>
                        <TableCell>{ACCOUNT_VISIBILITY[account.visibility]}</TableCell>
                        <TableCell>{account.type === 'CREDIT_CARD' && account.creditLimit ? formatMoney(account.creditLimit) : '—'}</TableCell>
                        <TableCell><Chip size="small" color={account.isActive ? 'success' : 'default'} label={account.isActive ? 'Aktywne' : 'Nieaktywne'} /></TableCell>
                        <TableCell>{formatDateISO(account.createdAt)}</TableCell>
                        <TableCell>{account.isActive ? '—' : formatDateISO(account.closedOn ?? account.updatedAt)}</TableCell>
                        <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                              <TableActionButton label="Edytuj" icon={<EditOutlinedIcon fontSize="small" />} onClick={() => startAccountEdit(account)} />
                              <TableActionButton label={account.isActive ? 'Dezaktywuj' : 'Wznów'} icon={account.isActive ? <VisibilityOffOutlinedIcon fontSize="small" /> : <VisibilityOutlinedIcon fontSize="small" />} color={account.isActive ? 'warning' : 'success'} disabled={updateAccount.isLoading} onClick={() => updateAccount.mutate({ id: account.id, isActive: !account.isActive })} />
                              <TableActionButton label={account.type === 'INVESTMENT' ? 'Wyczyść portfel' : 'Wyczyść transakcje'} icon={<RestoreOutlinedIcon fontSize="small" />} color="warning" disabled={clearAccountTransactions.isLoading} onClick={() => setClearAccountTarget(account)} />
                              <TableActionButton label="Usuń konto" icon={<DeleteOutlineIcon fontSize="small" />} color="error" disabled={deleteAccount.isLoading} onClick={() => { if (window.confirm(`Usunąć konto „${account.name}” i ukryć jego dane?`)) deleteAccount.mutate({ id: account.id }); }} />
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
              {allAccounts.length === 0 && <Alert severity="info" sx={{ m: 2 }}>Brak kont. Dodaj pierwsze konto powyżej.</Alert>}
            </CardContent>
          </Card>
        </Stack>
      )}
      <Dialog open={!!editingAccountId} onClose={() => !updateAccount.isLoading && setEditingAccountId(null)} fullWidth maxWidth="sm"><DialogTitle>Edytuj konto</DialogTitle><DialogContent><Stack spacing={2} sx={{ pt: 1 }}>
        <TextField label="Nazwa konta" value={accountDraft.name} onChange={e => setAccountDraft(d => ({ ...d, name: e.target.value }))} fullWidth />
        <TextField label="Instytucja finansowa" value={accountDraft.institution} onChange={e => setAccountDraft(d => ({ ...d, institution: e.target.value }))} fullWidth />
        <TextField select label="Typ konta" value={accountDraft.type} onChange={e => setAccountDraft(d => ({ ...d, type: e.target.value as AccountDto['type'], ...(!['INVESTMENT', 'BOND', 'SAVINGS'].includes(e.target.value) ? { taxTreatment: 'STANDARD' as const } : {}) }))}>{accountTypes.map((type: AccountDto['type']) => <MenuItem key={type} value={type}>{accountTypeLabels[type]}</MenuItem>)}</TextField>
        {accountDraft.type !== 'CREDIT_CARD' && <TextField select label="Rodzaj podatkowy konta" value={accountDraft.taxTreatment} onChange={e => { const value = e.target.value as 'STANDARD' | 'IKE' | 'IKZE' | 'PPK' | 'OKI'; setAccountDraft(d => ({ ...d, taxTreatment: value, ...(value !== 'STANDARD' && !['INVESTMENT', 'BOND', 'SAVINGS'].includes(d.type) ? { type: 'SAVINGS' as AccountDto['type'] } : {}) })); }} helperText={accountDraft.taxTreatment === 'OKI' ? 'OKI (od 2027): brak 19% podatku od zysku i wypłat; zamiast tego podatek od średniej wartości aktywów ponad 100 000 zł (0,85% w 2027). Konto nie trafia do PIT-38.' : accountDraft.taxTreatment === 'PPK' ? 'PPK: wpłaty pracodawcy są opodatkowanym przychodem z pracy; wcześniejsza wypłata ma osobne zasady (zwrot 30% wpłat pracodawcy do ZUS, 19% od zysku). Konto nie trafia do PIT-38.' : accountDraft.taxTreatment === 'STANDARD' ? 'Oznacz zgodnie z umową rachunku. Zmiana nie tworzy wpłaty ani wypłaty.' : 'IKE, IKZE, PPK i OKI wymagają typu oszczędnościowego, inwestycyjnego lub obligacyjnego — konto płatnicze zmienimy na oszczędnościowe (saldo z transakcji zostaje).'}>{(Object.entries(TAX_TREATMENT_LABELS) as Array<[string, string]>).filter(([value]) => value !== 'UNKNOWN').map(([value, label]) => <MenuItem key={value} value={value}>{label}</MenuItem>)}</TextField>}
        <Stack direction="row" spacing={1} alignItems="flex-start">
        <TextField select fullWidth label="Właściciel konta" SelectProps={{ displayEmpty: true }} InputLabelProps={{ shrink: true }} value={accountDraft.ownerId} onChange={e => setAccountDraft(d => ({ ...d, ownerId: e.target.value }))} helperText="Konto prowadzisz Ty; właściciel służy do raportów i podatków. Osoby: Ustawienia → Domownicy."><MenuItem value="">Nie przypisano</MenuItem>{owners.map((owner) => <MenuItem key={owner.id} value={owner.id}>{owner.name}</MenuItem>)}{accountDraft.ownerId && !owners.some((owner) => owner.id === accountDraft.ownerId) && <MenuItem value={accountDraft.ownerId}>Osoba usunięta</MenuItem>}</TextField>
        <Box sx={{ pt: 1 }}><NewPersonButton onCreated={(id) => setAccountDraft(d => ({ ...d, ownerId: id }))} /></Box>
        </Stack>
        <TextField select label="Waluta konta" value={accountDraft.currency} onChange={e => setAccountDraft(d => ({ ...d, currency: e.target.value }))}>{currencies.map((currency: string) => <MenuItem key={currency} value={currency}>{currency}</MenuItem>)}</TextField>
        <TextField select label="Parser importu" value={accountDraft.defaultImportInstitution} onChange={e => setAccountDraft(d => ({ ...d, defaultImportInstitution: e.target.value as BankInstitutionDto | '' }))}><MenuItem value="">Automatycznie</MenuItem>{BANK_PARSERS.map(parser => <MenuItem key={parser} value={parser}>{parser}</MenuItem>)}</TextField>
        <TextField select label="Widoczność konta" value={accountDraft.visibility} onChange={e => setAccountDraft(d => ({ ...d, visibility: e.target.value as AccountDto['visibility'] }))}>{Object.entries(ACCOUNT_VISIBILITY).map(([value, label]) => <MenuItem key={value} value={value}>{label}</MenuItem>)}</TextField>
        {accountDraft.type === 'CREDIT_CARD' && <TextField label={`Limit (${accountDraft.currency})`} value={accountDraft.creditLimit} onChange={e => setAccountDraft(d => ({ ...d, creditLimit: e.target.value }))} inputProps={{ inputMode: 'decimal' }} />}
        {allAccounts.some((a: AccountDto) => a.id === editingAccountId && !a.isActive) && <TextField label="Data zamknięcia konta" type="date" value={accountDraft.closedOn} onChange={e => setAccountDraft(d => ({ ...d, closedOn: e.target.value }))} InputLabelProps={{ shrink: true }} helperText="Od niej zależą termin PIT-8C i średnia wartość OKI. Przy kontach zamkniętych przed wersją 1.0.46 to dzień ostatniej edycji: sprawdź go z pismem z banku lub od brokera." />}
        {updateAccount.isError && <Alert severity="error">{updateAccount.error?.message ?? 'Nie udało się zapisać konta'}</Alert>}
      </Stack></DialogContent><DialogActions><Button disabled={updateAccount.isLoading} onClick={() => setEditingAccountId(null)}>Anuluj</Button><Button variant="contained" disabled={!accountDraft.name.trim() || updateAccount.isLoading} onClick={() => { const account = allAccounts.find(a => a.id === editingAccountId); if (account) saveAccountEdit(account); }}>Zapisz konto</Button></DialogActions></Dialog>
      {settingsSection === 'HOUSEHOLD' && <HouseholdPeopleCard people={owners} />}
      {settingsSection === 'QUALITY' && (
        <DataQualityPanel
          report={dataQuality.data}
          loading={dataQuality.isLoading}
          error={dataQuality.error?.message ?? null}
          onRefresh={() => void dataQuality.refetch()}
          updateTransaction={updateTransaction}
          updateInstrument={updateInstrument}
          ignoreDuplicateTransactionGroup={ignoreDuplicateTransactionGroup}
          categories={categoryRows}
        />
      )}

      {settingsSection === 'CATEGORIES' && (
        <Stack spacing={3} sx={fillHeightSx}>
          <Card variant="outlined" data-tour="categories">
            <CardHeader
              title="Kategorie"
              action={(
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
                  <ReportExportButtons
                    baseName="kategorie-i-reguly"
                    headers={['Kategoria', 'Typ kategorii', 'Liczba transakcji', 'Aktywna']}
                    rows={categoryExportRows}
                    allHeaders={['Kategoria', 'Typ kategorii', 'Liczba transakcji', 'Aktywna', 'Pole', 'Typ dopasowania', 'Wzorzec', 'Priorytet', 'Reguła aktywna']}
                    allRows={categoriesRulesExportRows}
                    summaryLabel="Eksportuj tylko kategorie"
                    allLabel="Eksportuj kategorie i reguły"
                  />
                  <Button component="label" variant="outlined" startIcon={<UploadFileOutlinedIcon />} disabled={importCategoriesAndRules.isLoading}>
                    Importuj
                    <input hidden type="file" accept=".csv,.xlsx" onChange={(e) => { setCategoriesRulesImportFile(e.target.files?.[0] ?? null); e.currentTarget.value = ''; }} />
                  </Button>
                </Stack>
              )}
            />
            <CardContent>
              <Stack spacing={2}>
                {importCategoriesAndRules.isLoading && <Alert severity="info" icon={<CircularProgress size={18} />}>Trwa import kategorii i reguł.</Alert>}
                {importCategoriesAndRules.isError && <Alert severity="error">{importCategoriesAndRules.error.message}</Alert>}
                {importCategoriesAndRules.data && (
                  <Alert severity={importCategoriesAndRules.data.skippedRows.length > 0 ? 'warning' : 'success'}>
                    Kategorie: dodano {importCategoriesAndRules.data.importedCategories}, zaktualizowano {importCategoriesAndRules.data.updatedCategories}. Reguły: dodano {importCategoriesAndRules.data.importedRules}, zaktualizowano {importCategoriesAndRules.data.updatedRules}. Pominięte wiersze: {importCategoriesAndRules.data.skippedRows.length}.
                  </Alert>
                )}
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                  <TextField label="Nazwa" value={newCategoryName} onChange={(e) => setNewCategoryName(e.target.value)} size="small" />
                  <TextField select label="Typ" value={newCategoryKind} onChange={(e) => setNewCategoryKind(e.target.value as CategoryKindDto)} size="small">
                    {categoryKinds.map((kind: CategoryKindDto) => <MenuItem key={kind} value={kind}>{categoryKindLabels[kind]}</MenuItem>)}
                  </TextField>
                  <Button variant="contained" onClick={() => createCategory.mutate({ name: newCategoryName, kind: newCategoryKind })} disabled={createCategory.isLoading}>Dodaj</Button>
                </Stack>
                <Table size="small">
                  <TableHead>
                    <TableRow><TableCell colSpan={6}><ListOrderControl kind="categories" rows={categories.data ?? []} /></TableCell></TableRow>
                    <TableRow><TableCell>Nazwa</TableCell><TableCell>Typ</TableCell><TableCell align="right">Transakcje</TableCell><TableCell>Status</TableCell><TableCell>Raporty</TableCell><TableCell align="right">Akcje</TableCell></TableRow>
                  </TableHead>
                  <TableBody>
                    {(categories.data ?? []).map((category: any) => (
                      <TableRow key={category.id} sx={{ opacity: category.isActive ? 1 : 0.55 }}>
                        <TableCell>{category.name}</TableCell>
                        <TableCell>{categoryKindLabels[category.kind]}</TableCell>
                        <TableCell align="right"><Chip size="small" variant="outlined" label={(category.transactionCount ?? 0).toLocaleString('pl-PL')} /></TableCell>
                        <TableCell><Chip size="small" color={category.isActive ? 'success' : 'default'} label={category.isActive ? 'Aktywna' : 'Wyłączona'} /></TableCell>
                        <TableCell>
                          <FormControlLabel
                            control={
                              <Switch
                                size="small"
                                checked={!hiddenReportCategorySet.has(category.id)}
                                disabled={updateHiddenReportCategory.isLoading}
                                onChange={(event) => updateHiddenReportCategory.mutate({ categoryId: category.id, hidden: !event.target.checked })}
                              />
                            }
                            label={hiddenReportCategorySet.has(category.id) ? 'Ukryta w wykresach' : 'Widoczna'}
                          />
                        </TableCell>
                        <TableCell align="right">
                          {category.isActive
                             ? <TableActionButton label="Wyłącz" icon={<VisibilityOffOutlinedIcon fontSize="small" />} color="warning" onClick={() => { if (window.confirm(`Wyłączyć kategorię „${category.name}”? Kategoria zniknie z list wyboru, ale pozostanie przy wcześniej przypisanych transakcjach i w ich historii.`)) deleteCategory.mutate({ id: category.id }); }} />
                            : <TableActionButton label="Włącz" icon={<VisibilityOutlinedIcon fontSize="small" />} color="success" onClick={() => updateCategory.mutate({ id: category.id, isActive: true })} />}
                          <TableActionButton label="Usuń kategorię" icon={<DeleteOutlineIcon fontSize="small" />} color="error" disabled={deleteCategory.isLoading} onClick={() => { if (window.confirm(`Usunąć kategorię „${category.name}” Transakcje i budżety zachowają się, ale stracą przypisanie do tej kategorii.`)) deleteCategory.mutate({ id: category.id, permanent: true }); }} />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </Stack>
            </CardContent>
          </Card>

          <Card variant="outlined">
            <CardHeader
              title="Lokalny asystent kategoryzacji"
              subheader="Grupuje podobne nierozpoznane transakcje i podpowiada kategorię na podstawie zaakceptowanej historii. Dane nie opuszczają komputera."
              action={<Stack direction="row" spacing={1} alignItems="center"><TextField select size="small" label="Pokaż" value={suggestionLimit} onChange={(event) => setSuggestionLimit(Number(event.target.value))} sx={{ width: 92 }}>{[10, 25, 50, 100].map((value) => <MenuItem key={value} value={value}>{value}</MenuItem>)}</TextField><Button variant="contained" startIcon={<AutoFixHighOutlinedIcon />} disabled={suggestCategorization.isLoading} onClick={() => { setDismissedSuggestionIds([]); setSuggestionCategoryByGroup({}); setSuggestionCreateRuleByGroup({}); setSuggestionRulePatternByGroup({}); suggestCategorization.mutate({ limit: 5000 }); }}>{suggestCategorization.isLoading ? 'Analizuję…' : 'Znajdź propozycje'}</Button></Stack>}
              sx={{ flexDirection: { xs: 'column', md: 'row' }, alignItems: { xs: 'flex-start', md: 'center' }, '& .MuiCardHeader-action': { alignSelf: { xs: 'stretch', md: 'center' }, mt: { xs: 1.5, md: 0 }, ml: { xs: 0, md: 2 } } }}
            />
            <CardContent>
              <Stack spacing={1.5}>
                {suggestCategorization.isLoading && <Alert severity="info" icon={<CircularProgress size={18} />}>Analizuję nieprzypisane transakcje i dotychczasowe wybory.</Alert>}
                {suggestCategorization.isError && <Alert severity="error">Nie udało się przygotować propozycji: {suggestCategorization.error.message}</Alert>}
                {applyCategorizationSuggestion.isError && <Alert severity="error">Nie udało się zatwierdzić grupy: {applyCategorizationSuggestion.error.message}</Alert>}
                {suggestCategorization.data?.length === 0 && <Alert severity="success">Nie ma nierozpoznanych grup wymagających kategoryzacji.</Alert>}
                {(suggestCategorization.data ?? []).filter((group: CategorizationSuggestionGroupDto) => !dismissedSuggestionIds.includes(group.id)).slice(0, suggestionLimit).map((group: CategorizationSuggestionGroupDto) => {
                  const selectedCategoryId = suggestionCategoryByGroup[group.id] ?? group.suggestedCategoryId ?? '';
                  const createLearnedRule = suggestionCreateRuleByGroup[group.id] ?? true;
                  const rulePattern = suggestionRulePatternByGroup[group.id] ?? group.rule.pattern;
                  return <Box key={group.id} sx={{ p: 1.75, border: 1, borderColor: 'divider', borderRadius: 2 }}>
                    <Stack direction={{ xs: 'column', lg: 'row' }} justifyContent="space-between" gap={2}>
                      <Box sx={{ minWidth: 0, flexGrow: 1 }}>
                        <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                          <Typography variant="subtitle2" fontWeight={600} sx={{ overflowWrap: 'anywhere' }}>{group.label}</Typography>
                          <Chip size="small" label={`${group.transactionCount} transakcji`} />
                          <Chip size="small" color={group.confidence >= 80 ? 'success' : group.confidence >= 60 ? 'warning' : 'default'} variant="outlined" label={group.confidence ? `Pewność ${group.confidence}%` : 'Wymaga wyboru'} />
                        </Stack>
                        <Typography variant="caption" color="text.secondary" display="block" mt={0.5}>{group.reason}</Typography>
                        <Stack spacing={0.35} mt={1}>
                          {group.samples.map((sample) => <Typography key={sample.id} variant="caption" color="text.secondary">{new Date(sample.date).toLocaleDateString('pl-PL')} · {sample.counterparty || sample.description} · {formatMoney(sample.amount)}</Typography>)}
                        </Stack>
                        <Typography variant="caption" color="text.secondary" display="block" mt={0.75}>Proponowana reguła: {ruleFieldLabels[group.rule.field]} · „{group.rule.pattern}”</Typography>
                      </Box>
                      <Stack spacing={1} sx={{ width: { xs: '100%', lg: 320 }, flexShrink: 0 }}>
                        <TextField select size="small" label="Kategoria" value={selectedCategoryId} onChange={(event) => setSuggestionCategoryByGroup((current) => ({ ...current, [group.id]: event.target.value }))}>
                          {(categories.data ?? []).filter((category: CategoryDto) => category.isActive).map((category: CategoryDto) => <MenuItem key={category.id} value={category.id}>{category.name}</MenuItem>)}
                        </TextField>
                        <TextField size="small" label="Wzorzec proponowanej reguły" value={rulePattern} onChange={(event) => setSuggestionRulePatternByGroup((current) => ({ ...current, [group.id]: event.target.value }))} helperText="Możesz skrócić lub poprawić tekst przed zapisaniem reguły." />
                        <FormControlLabel control={<Switch size="small" checked={createLearnedRule} onChange={(event) => setSuggestionCreateRuleByGroup((current) => ({ ...current, [group.id]: event.target.checked }))} />} label="Zapamiętaj jako regułę" />
                        <Stack direction="row" spacing={1}>
                          <Button size="small" variant="contained" disabled={!selectedCategoryId || (createLearnedRule && !rulePattern.trim()) || applyCategorizationSuggestion.isLoading} onClick={() => applyCategorizationSuggestion.mutate({ transactionIds: group.transactionIds, categoryId: selectedCategoryId, createRule: createLearnedRule, rule: { ...group.rule, pattern: rulePattern.trim() || group.rule.pattern } }, { onSuccess: () => setDismissedSuggestionIds((current) => [...current, group.id]) })}>Zatwierdź grupę</Button>
                          <Button size="small" onClick={() => setDismissedSuggestionIds((current) => [...current, group.id])}>Pomiń</Button>
                        </Stack>
                      </Stack>
                    </Stack>
                  </Box>;
                })}
              </Stack>
            </CardContent>
          </Card>

          <Card variant="outlined">
            <CardHeader title="Reguły kategoryzacji" action={<Stack direction="row" spacing={1} alignItems="center" useFlexGap flexWrap="wrap" justifyContent="flex-end"><RuleDuplicatesButton rules={(rules.data ?? []) as CategorizationRuleDto[]} categoryNameById={ruleCategoryNameById} fieldLabels={ruleFieldLabels as Record<string, string>} matchTypeLabels={ruleMatchTypeLabels as Record<string, string>} /><Button variant="outlined" startIcon={<AutoFixHighOutlinedIcon />} onClick={() => autoCategorize.mutate({ limit: 20000 })} disabled={autoCategorize.isLoading}>Zastosuj</Button></Stack>} />
            <CardContent>
              <Stack spacing={2}>
                <RuleAddRow
                  pattern={rulePattern} setPattern={setRulePattern}
                  fieldSelection={ruleFieldSelection} setFieldSelection={(value) => { setRuleFieldSelection(value); if (value !== 'COUNTERPARTY_AND_DESCRIPTION') setRuleField(value); }}
                  matchType={ruleMatchType} setMatchType={setRuleMatchType}
                  priority={rulePriority} setPriority={setRulePriority}
                  categoryId={ruleCategoryId} setCategoryId={setRuleCategoryId}
                  categories={categoryRows} rules={rules.data ?? []}
                  fieldLabels={ruleFieldLabels as Record<string, string>} matchTypeLabels={ruleMatchTypeLabels as Record<string, string>}
                  saving={createRule.isLoading}
                  onAdd={async (fields) => {
                    try {
                      for (const field of fields) await createRule.mutateAsync({ pattern: rulePattern.trim(), categoryId: ruleCategoryId, matchType: ruleMatchType, field, priority: Math.max(1, Number.parseInt(rulePriority, 10) || 100) });
                      setRulePattern('');
                    } catch { /* błąd mutacji jest prezentowany przez wspólną obsługę formularza */ }
                  }}
                />
                {createRule.error && <Alert severity="error">Nie udało się dodać reguły: {createRule.error.message}</Alert>}
                <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} useFlexGap flexWrap="wrap" alignItems={{ md: 'center' }}>
                  <TextField label="Szukaj w regułach" placeholder="wzorzec, kategoria, pole…" value={ruleSearch} onChange={(e) => { setRuleSearch(e.target.value); setRulePage(0); }} size="small" fullWidth />
                  <TextField select label="Pokaż" value={ruleIssueFilter} onChange={(e) => { setRuleIssueFilter(e.target.value as typeof ruleIssueFilter); setRulePage(0); }} size="small" sx={{ minWidth: 200 }}>
                    <MenuItem value="ALL">Wszystkie</MenuItem>
                    <MenuItem value="ISSUES">Z problemami ({ruleIssueCount})</MenuItem>
                    <MenuItem value="DUPLICATE">Duplikaty i konflikty</MenuItem>
                    <MenuItem value="NO_HITS">Bez trafień</MenuItem>
                    <MenuItem value="DISABLED">Wyłączone</MenuItem>
                  </TextField>
                  <TextField select label="Na stronie" value={rulePageSize} onChange={(e) => { setRulePageSize(Number(e.target.value)); setRulePage(0); }} size="small" sx={{ minWidth: 140 }}>
                    {RULE_PAGE_SIZES.map((size) => <MenuItem key={size} value={size}>{size}</MenuItem>)}
                  </TextField>
                  <Typography variant="body2" color="text.secondary" sx={{ minWidth: 170 }}>
                    {ruleRows.length} reguł
                  </Typography>
                  <Button size="small" onClick={() => setShowRuleOrder((v) => !v)} sx={{ whiteSpace: 'nowrap' }}>{showRuleOrder ? 'Ukryj kolejność' : 'Kolejność listy…'}</Button>
                </Stack>
                {autoCategorize.data && <Alert severity="success">Przypisano kategorie do {autoCategorize.data.updatedCount} transakcji.</Alert>}
                <RuleEditDialog
                  open={!!editingRuleId}
                  draft={{ pattern: editingRulePattern, field: editingRuleField, matchType: editingRuleMatchType, priority: editingRulePriority, categoryId: editingRuleCategoryId, isEnabled: editingRuleEnabled }}
                  setDraft={(patch) => {
                    if (patch.pattern !== undefined) setEditingRulePattern(patch.pattern);
                    if (patch.field !== undefined) setEditingRuleField(patch.field);
                    if (patch.matchType !== undefined) setEditingRuleMatchType(patch.matchType);
                    if (patch.priority !== undefined) setEditingRulePriority(patch.priority);
                    if (patch.categoryId !== undefined) setEditingRuleCategoryId(patch.categoryId);
                    if (patch.isEnabled !== undefined) setEditingRuleEnabled(patch.isEnabled);
                  }}
                  categories={categoryRows}
                  fieldLabels={ruleFieldLabels as Record<string, string>}
                  matchTypeLabels={ruleMatchTypeLabels as Record<string, string>}
                  saving={updateRule.isLoading}
                  error={updateRule.error?.message ?? null}
                  onSave={() => updateRule.mutate({ id: editingRuleId, pattern: editingRulePattern.trim(), categoryId: editingRuleCategoryId, field: editingRuleField, matchType: editingRuleMatchType, priority: Math.max(1, Number.parseInt(editingRulePriority, 10) || 100), isEnabled: editingRuleEnabled }, { onSuccess: () => setEditingRuleId(null) })}
                  onClose={() => { updateRule.reset?.(); setEditingRuleId(null); }}
                />
                <Table size="small">
                  <TableHead>
                    {showRuleOrder && <TableRow>
                      <TableCell colSpan={8}><ListOrderControl kind="rules" rows={rules.data ?? []} onOrderChange={() => { setUseSavedRuleOrder(true); setRulePage(0); }} /></TableCell>
                    </TableRow>}<TableRow>
                      <TableCell>{ruleHeader('field', 'Pole')}</TableCell>
                      <TableCell>{ruleHeader('pattern', 'Wzorzec')}</TableCell>
                      <TableCell>{ruleHeader('matchType', 'Dopasowanie')}</TableCell>
                      <TableCell>{ruleHeader('category', 'Kategoria')}</TableCell>
                      <TableCell>{ruleHeader('status', 'Status')}</TableCell>
                      <TableCell align="right">{ruleHeader('priority', 'Priorytet', 'right')}</TableCell>
                      <TableCell align="right">{ruleHeader('hitCount', 'Hit', 'right')}</TableCell>
                      <TableCell align="right">Akcje</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {pagedRules.map((rule: any) => {
                      const isEditing = editingRuleId === rule.id;
                      return (
                        <TableRow key={rule.id} sx={{ opacity: rule.isEnabled ? 1 : 0.55 }}>
                          <TableCell>{ruleFieldLabels[rule.field]}</TableCell>
                          <TableCell>{rule.pattern}{(ruleIssueMap.get(rule.id) ?? []).map((issue) => <Tooltip key={issue} title={RULE_ISSUE_LABELS[issue].hint}><Chip size="small" variant="outlined" color={RULE_ISSUE_LABELS[issue].color} label={RULE_ISSUE_LABELS[issue].label} sx={{ ml: 0.75 }} /></Tooltip>)}</TableCell>
                          <TableCell>{ruleMatchTypeLabels[rule.matchType]}</TableCell>
                          <TableCell>{rule.categoryName}</TableCell>
                          <TableCell><Chip size="small" color={rule.isEnabled ? 'success' : 'default'} label={rule.statusLabel} /></TableCell>
                          <TableCell align="right">{rule.priority}</TableCell>
                          <TableCell align="right">{rule.hitCount}</TableCell>
                          <TableCell align="right">
                            {isEditing
                               ? <Chip size="small" color="primary" label="Edytowana" />
                              : (
                                <>
                                  <TableActionButton label="Edytuj" icon={<EditOutlinedIcon fontSize="small" />} onClick={() => { setEditingRuleId(rule.id); setEditingRulePattern(rule.pattern); setEditingRuleCategoryId(rule.categoryId); setEditingRuleField(rule.field); setEditingRuleMatchType(rule.matchType); setEditingRulePriority(String(rule.priority)); setEditingRuleEnabled(rule.isEnabled); }} />
                                  <TableActionButton label={rule.isEnabled ? 'Wyłącz' : 'Włącz'} icon={rule.isEnabled ? <VisibilityOffOutlinedIcon fontSize="small" /> : <VisibilityOutlinedIcon fontSize="small" />} color={rule.isEnabled ? 'warning' : 'success'} onClick={() => updateRule.mutate({ id: rule.id, isEnabled: !rule.isEnabled })} />
                                  <TableActionButton label="Usuń" icon={<DeleteOutlineIcon fontSize="small" />} color="error" disabled={deleteRule.isLoading} onClick={() => { if (window.confirm(`Usunąć regułę "${rule.pattern}"?`)) deleteRule.mutate({ id: rule.id }); }} />
                                </>
                              )}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                    {pagedRules.length === 0 && (
                      <TableRow>
                        <TableCell colSpan={8}>
                          <Typography variant="body2" color="text.secondary">Brak reguł pasujących do filtrów.</Typography>
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
                <Stack direction="row" spacing={1} justifyContent="flex-end" alignItems="center">
                  <Button size="small" variant="outlined" disabled={currentRulePage === 0} onClick={() => setRulePage((page) => Math.max(0, page - 1))}>Poprzednia</Button>
                  <Typography variant="body2" color="text.secondary">Strona {currentRulePage + 1} z {rulePageCount}</Typography>
                  <Button size="small" variant="outlined" disabled={currentRulePage >= rulePageCount - 1} onClick={() => setRulePage((page) => Math.min(rulePageCount - 1, page + 1))}>Następna</Button>
                </Stack>
              </Stack>
            </CardContent>
          </Card>
        </Stack>
      )}

      {settingsSection === 'DASHBOARD' && (
        <Stack spacing={2.5} sx={fillHeightSx} data-tour="preferences">
          <Card variant="outlined"><CardHeader title="Preferencje" subheader="Dostosuj dashboard, próg koncentracji portfela i informacje pojawiające się w Centrum uwagi." /></Card>
          <Card variant="outlined">
            <CardHeader title="Aktualizacja przy uruchomieniu" subheader="Kontroluj automatyczne pobieranie cen i przeliczanie danych po otwarciu aplikacji." />
            <CardContent>
              <FormControlLabel
                control={<Switch checked={dashboardConfig.refreshOnStartup} onChange={(event) => saveDashboardConfig({ refreshOnStartup: event.target.checked })} />}
                label={<Box><Typography variant="body2" fontWeight={600}>Odświeżaj dane automatycznie</Typography><Typography variant="caption" color="text.secondary">Aktualizuje ceny portfela, obligacje, lokaty oraz Centrum uwagi. Zmiana obowiązuje od następnego uruchomienia.</Typography></Box>}
                sx={{ alignItems: 'flex-start', m: 0 }}
              />
            </CardContent>
          </Card>
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: 'repeat(2, minmax(0, 1fr))' }, gap: 2 }}>
            <Card variant="outlined"><CardHeader title="Zakres danych" subheader="Określ okres używany na dashboardzie i wykresach przekrojowych." /><CardContent><Stack spacing={2}>
              <TextField
                select
                label="Widoczny okres"
                value={dashboardConfig.mode}
                onChange={(event) => saveDashboardConfig({ mode: event.target.value })}
              >
                <MenuItem value="LAST_MONTHS">Ostatnie miesiące</MenuItem>
                <MenuItem value="ALL">Wszystkie dane</MenuItem>
                <MenuItem value="RANGE">Zakres dat</MenuItem>
              </TextField>
              {dashboardConfig.mode === 'LAST_MONTHS' && (
                <TextField
                  label="Liczba miesięcy"
                  type="number"
                  defaultValue={dashboardConfig.months}
                  inputProps={{ min: 1, max: 120 }}
                  onBlur={(event) => saveDashboardConfig({ months: Number(event.target.value) || 12 })}
                />
              )}
              {dashboardConfig.mode === 'RANGE' && (
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                  <TextField
                    label="Od"
                    type="date"
                    defaultValue={dashboardConfig.dateFrom ?? ''}
                    InputLabelProps={{ shrink: true }}
                    onBlur={(event) => saveDashboardConfig({ dateFrom: event.target.value || null })}
                    sx={{ minWidth: 180 }}
                  />
                  <TextField
                    label="Do"
                    type="date"
                    defaultValue={dashboardConfig.dateTo ?? ''}
                    InputLabelProps={{ shrink: true }}
                    onBlur={(event) => saveDashboardConfig({ dateTo: event.target.value || null })}
                    sx={{ minWidth: 180 }}
                  />
                </Stack>
              )}
            </Stack></CardContent></Card>
            <Card variant="outlined"><CardHeader title="Koncentracja portfela" subheader="Od jakiego udziału jednej spółki w portfelu dashboard ma ostrzegać." /><CardContent><Stack spacing={2}>
              <TextField
                select
                label="Próg ostrzeżenia"
                value={dashboardConfig.positionRiskProfile}
                onChange={(event) => saveDashboardConfig({ positionRiskProfile: event.target.value })}
              >
                <MenuItem value="DEFENSIVE">Ostrożny — od 20% portfela</MenuItem>
                <MenuItem value="BALANCED">Zrównoważony — od 25% portfela</MenuItem>
                <MenuItem value="AGGRESSIVE">Swobodny — od 35% portfela</MenuItem>
              </TextField>
            </Stack></CardContent></Card>
          </Box>
          <Card variant="outlined">
            <CardHeader title="Centrum uwagi" subheader="Wybierz rodzaje zdarzeń, które mają pojawiać się na dashboardzie jako sprawy do sprawdzenia." />
            <CardContent>
              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))', xl: 'repeat(3, minmax(0, 1fr))' }, gap: 1 }}>
                {[
                  ['recurringPayments', 'Płatności cykliczne i ich notatki', 'Przypomnienia zgodne z terminem i liczbą dni ustawioną w Planerze.'],
                  ['investmentAnalysis', 'Portfel inwestycyjny', 'Zmiana dzienna kursu o co najmniej 5% i zbyt duży udział jednej spółki.'],
                  ['deposits', 'Lokaty bankowe', 'Informacje o lokatach kończących się w ciągu 30 dni.'],
                  ['bonds', 'Obligacje', 'Informacje o wykupie obligacji z wyprzedzeniem do 60 dni.'],
                  ['liabilities', 'Zobowiązania', 'Zobowiązania z datą zakończenia przypadającą w ciągu 60 dni.'],
                  ['dataQuality', 'Jakość danych', 'Brakujące tickery, kategorie, odbiorcy i inne dane wymagające uzupełnienia.'],
                  ['budgetsAndGoals', 'Budżety i cele', 'Przekroczone budżety oraz cele z bliskim terminem realizacji.']
                ].map(([key, label, description]) => <Box key={key} sx={{ p: 1.5, border: 1, borderColor: 'divider', borderRadius: 2 }}><FormControlLabel control={<Switch checked={dashboardConfig.attentionCenter[key as keyof typeof dashboardConfig.attentionCenter]} onChange={(event) => saveAttentionPreference(key as keyof typeof dashboardConfig.attentionCenter, event.target.checked)} />} label={<Box><Typography variant="body2" fontWeight={600}>{label}</Typography><Typography variant="caption" color="text.secondary">{description}</Typography></Box>} sx={{ alignItems: 'flex-start', m: 0 }} /></Box>)}
              </Box>
            </CardContent>
          </Card>
          {saveDashboardSettings?.isError && <Alert severity="error">{saveDashboardSettings.error.message}</Alert>}
          {saveDashboardSettings?.isSuccess && <Alert severity="success">Zapisano preferencje.</Alert>}
        </Stack>
      )}

      {settingsSection === 'BACKUP' && (
        <Card variant="outlined">
          <CardHeader title="Backup i lokalizacja danych" subheader="Kopie lokalne chronią bieżący profil, a plik .tbbackup służy do bezpiecznego przenoszenia danych." action={<Button variant="contained" data-tour="create-backup" onClick={() => createBackup.mutate()} disabled={createBackup.isLoading || restoreBackup.isLoading || deleteBackup.isLoading}>Utwórz kopię lokalną</Button>} />
          <CardContent>
            <Stack spacing={2}>
              <Alert severity="info">Używaj cyklicznych kopii lokalnych do codziennego bezpieczeństwa. Do przeniesienia profilu na inny komputer użyj eksportu `.tbbackup` zabezpieczonego hasłem.</Alert>
              <Card variant="outlined" data-tour="backup-schedule">
                <CardHeader title="Automatyczne kopie lokalne" subheader="Ustal regularny harmonogram tworzenia kopii aktywnego profilu." />
                <CardContent>
                  <Stack spacing={2}>
                    <TextField
                      select
                      label="Częstotliwość"
                      value={backupSchedule.data?.frequency ?? 'DISABLED'}
                      disabled={backupSchedule.isLoading || updateBackupSchedule.isLoading}
                      onChange={(event) => updateBackupSchedule.mutate({ frequency: event.target.value })}
                      sx={{ maxWidth: 320 }}
                    >
                      <MenuItem value="DISABLED">Wyłączony</MenuItem>
                      <MenuItem value="WEEKLY">Co tydzień</MenuItem>
                      <MenuItem value="MONTHLY">Co miesiąc</MenuItem>
                    </TextField>
                    {backupSchedule.data?.frequency !== 'DISABLED' && (
                      <Alert severity="info">Ostatni backup cykliczny: {backupSchedule.data?.lastBackupAt ? formatDateISO(backupSchedule.data.lastBackupAt) : 'jeszcze nie utworzono'}.</Alert>
                    )}
                    {updateBackupSchedule.isSuccess && <Alert severity="success">Zapisano ustawienia cyklicznego backupu.</Alert>}
                    {updateBackupSchedule.isError && <Alert severity="error">{updateBackupSchedule.error.message}</Alert>}
                  </Stack>
                </CardContent>
              </Card>
              <BackupRetentionCard />
              <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5}>
                <Button variant={backupPanel === 'PORTABLE' ? 'contained' : 'outlined'} onClick={() => setBackupPanel((current) => current === 'PORTABLE' ? null : 'PORTABLE')}>Przenieś między komputerami</Button>
                <Button variant={backupPanel === 'LOCATION' ? 'contained' : 'outlined'} onClick={() => setBackupPanel((current) => current === 'LOCATION' ? null : 'LOCATION')}>Zmień lokalizację przechowywania danych</Button>
              </Stack>
              {backupPanel === 'PORTABLE' && (
              <Card variant="outlined">
                <CardHeader title="Przenoszenie między komputerami" subheader="Eksport i import kompletnego profilu w formacie .tbbackup." />
                <CardContent>
                  <Stack spacing={2}>
                    <Alert severity="info">
                      Plik `.tbbackup` zawiera bazę oraz zaszyfrowany klucz potrzebny do jej otwarcia. Ustaw hasło eksportu, zapisz plik, a na drugim komputerze użyj importu i podaj to samo hasło.
                    </Alert>
                    <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} alignItems="flex-start">
                      <TextField
                        label="Hasło eksportu"
                        type="password"
                        value={portableExportPassword}
                        onChange={(event) => setPortableExportPassword(event.target.value)}
                        size="small"
                        helperText="Minimum 8 znaków."
                        sx={{ minWidth: 240 }}
                      />
                      <Button
                        variant="contained"
                        disabled={!canExportPortableBackup || exportPortableBackup.isLoading}
                        onClick={() => exportPortableBackup.mutate({ exportPassword: portableExportPassword })}
                      >
                        Eksportuj .tbbackup
                      </Button>
                    </Stack>
                    <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} alignItems="flex-start">
                      <TextField
                        label="Hasło importu"
                        type="password"
                        value={portableImportPassword}
                        onChange={(event) => setPortableImportPassword(event.target.value)}
                        size="small"
                        helperText="Hasło użyte przy eksporcie."
                        sx={{ minWidth: 240 }}
                      />
                      <Button
                        variant="outlined"
                        color="warning"
                        disabled={!canImportPortableBackup || importPortableBackup.isLoading}
                        onClick={() => {
                          if (window.confirm('Zaimportować przenośny backup? Aktualna baza zostanie zabezpieczona kopią awaryjną, a aplikacja uruchomi się ponownie.')) {
                            importPortableBackup.mutate({ exportPassword: portableImportPassword, confirmation: 'Potwierdzam import backupu' });
                          }
                        }}
                      >
                        Importuj .tbbackup
                      </Button>
                    </Stack>
                    {exportPortableBackup.data && <Alert severity="success">Wyeksportowano: {exportPortableBackup.data.fileName}</Alert>}
                    {exportPortableBackup.isError && <Alert severity="error">{exportPortableBackup.error.message}</Alert>}
                    {importPortableBackup.isLoading && <Alert severity="warning" icon={<CircularProgress size={18} />}>Trwa import przenośnego backupu. Nie zamykaj aplikacji.</Alert>}
                    {importPortableBackup.isError && <Alert severity="error">{importPortableBackup.error.message}</Alert>}
                  </Stack>
                </CardContent>
              </Card>
              )}
              {backupPanel === 'LOCATION' && (
              <Card variant="outlined">
                <CardHeader title="Lokalizacja aktywnego profilu" subheader="Sprawdź lub zmień miejsce zapisu bazy i jej lokalnych kopii." />
                <CardContent>
                  <Stack spacing={2}>
                    <Stack spacing={0.5} sx={{ p: 1.5, bgcolor: 'action.hover', borderRadius: 2 }}>
                      <Typography variant="body2" color="text.secondary">Aktywny profil: {databaseLocation.data?.profileName ?? '—'}</Typography>
                      <Typography variant="body2" sx={{ wordBreak: 'break-all' }}>Baza: {databaseLocation.data?.dbPath ?? '—'}</Typography>
                      <Typography variant="body2" color="text.secondary" sx={{ wordBreak: 'break-all' }}>Backupy: {databaseLocation.data?.backupDir ?? '—'}</Typography>
                    </Stack>
                    <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
                      <Button
                        variant="contained"
                        disabled={chooseDatabasePath.isLoading}
                        onClick={() => chooseDatabasePath.mutate({ mode: 'MOVE_CURRENT' })}
                      >
                        Przenieś bieżącą bazę
                      </Button>
                      <Button
                        variant="outlined"
                        disabled={chooseDatabasePath.isLoading}
                        onClick={() => chooseDatabasePath.mutate({ mode: 'USE_EXISTING' })}
                      >
                        Wskaż istniejącą bazę
                      </Button>
                    </Stack>
                    <Alert severity="warning">
                      Zmiana ścieżki zacznie działać po ponownym uruchomieniu aplikacji. Do przenoszenia danych między komputerami użyj przenośnego backupu `.tbbackup`.
                    </Alert>
                    {chooseDatabasePath.data?.restartRequired && (
                      <Alert severity="success">
                        Zapisano nową lokalizację bazy: {chooseDatabasePath.data.dbPath}. Uruchom aplikację ponownie.
                      </Alert>
                    )}
                    {chooseDatabasePath.isError && <Alert severity="error">{chooseDatabasePath.error.message}</Alert>}
                  </Stack>
                </CardContent>
              </Card>
              )}
              <Card variant="outlined">
                <CardHeader
                  title="Narzędzia dodatkowe · baza demonstracyjna"
                  subheader="Tworzy lokalny backup demo z ustawieniami kont, kartą kredytową, budżetami, majątkiem, portfelem, lokatami, obligacjami, nieregularnym oszczędzaniem, raportami, planerem i propozycjami kategoryzacji."
                  action={
                    <Button
                      variant="outlined"
                      onClick={() => createDemoBackup.mutate()}
                      disabled={createDemoBackup.isLoading || restoreBackup.isLoading || deleteBackup.isLoading}
                    >
                      Utwórz backup demo
                    </Button>
                  }
                />
                <CardContent>
                  <Stack spacing={1}>
                    <Alert severity="info">
                      Po utworzeniu plik pojawi się na liście poniżej jako <strong>demo-wizualizacje-domowy-portfel.db</strong>.
                      Możesz go przywrócić tak samo jak zwykły lokalny backup.
                    </Alert>
                    {createDemoBackup.isLoading && <Alert severity="info" icon={<CircularProgress size={18} />}>Tworzę bazę demonstracyjną.</Alert>}
                    {createDemoBackup.data && <Alert severity="success">Utworzono bazę demonstracyjną: {createDemoBackup.data.fileName}</Alert>}
                    {createDemoBackup.isError && <Alert severity="error">{createDemoBackup.error.message}</Alert>}
                  </Stack>
                </CardContent>
              </Card>
              {createBackup.isLoading && <Alert severity="info" icon={<CircularProgress size={18} />}>Trwa tworzenie backupu.</Alert>}
              {createBackup.data && <Alert severity="success">Utworzono: {createBackup.data.fileName}</Alert>}
              {restoreBackup.isLoading && <Alert severity="warning" icon={<CircularProgress size={18} />}>Trwa przywracanie backupu. Nie zamykaj aplikacji.</Alert>}
              {restoreBackup.data && (
                <Alert severity="success">
                  Przywrócono: {restoreBackup.data.restoredFrom.fileName}. Kopia aktualnej bazy sprzed przywrócenia: {restoreBackup.data.safetyBackup.fileName}. Uruchom aplikację ponownie.
                </Alert>
              )}
              {restoreBackup.isError && <Alert severity="error">{restoreBackup.error.message}</Alert>}
              {deleteBackup.isError && <Alert severity="error">{deleteBackup.error.message}</Alert>}
              <Box><Typography variant="h6">Lokalne kopie aktywnego profilu</Typography><Typography variant="body2" color="text.secondary">Kopie dostępne do przywrócenia.</Typography></Box>
              <Table size="small">
                <TableHead>
                  <TableRow><TableCell>Plik</TableCell><TableCell>Data</TableCell><TableCell align="right">Rozmiar</TableCell><TableCell>Ścieżka</TableCell><TableCell align="right">Akcje</TableCell></TableRow>
                </TableHead>
                <TableBody>
                  {(backups.data ?? []).map((backup: any) => (
                    <TableRow key={backup.path}>
                      <TableCell>{backup.fileName}</TableCell>
                      <TableCell>{formatDateISO(backup.createdAt)}</TableCell>
                      <TableCell align="right">{Math.round(backup.sizeBytes / 1024)} KB</TableCell>
                      <TableCell sx={{ wordBreak: 'break-all' }}>{backup.path}</TableCell>
                      <TableCell align="right">
                        <TableActionButton label="Przywróć" icon={<RestoreOutlinedIcon fontSize="small" />} color="warning" disabled={restoreBackup.isLoading || createBackup.isLoading} onClick={() => handleRestoreBackup(backup)} />
                        <TableActionButton label="Usuń backup" icon={<DeleteOutlineIcon fontSize="small" />} color="error" disabled={deleteBackup.isLoading || restoreBackup.isLoading || createBackup.isLoading} onClick={() => { if (window.confirm(`Usunąć backup "${backup.fileName}"?`)) deleteBackup.mutate({ path: backup.path, confirmation: 'Potwierdzam usunięcie backupu' }); }} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Stack>
          </CardContent>
        </Card>
      )}

      {settingsSection === 'RESET' && (
        <Card variant="outlined">
          <CardHeader title="Reset" />
          <CardContent>
            <Stack spacing={2}>
              <Alert severity="warning">Reset usuwa dane użytkownika, transakcje, konta, importy, portfel, obligacje, budżety i cele. Kategorie startowe zostaną odtworzone.</Alert>
              <TextField label="Wpisz: Potwierdzam reset danych" value={resetPhrase} onChange={(e) => setResetPhrase(e.target.value)} fullWidth />
              <Button color="error" variant="contained" disabled={resetPhrase !== 'Potwierdzam reset danych' || resetAllData.isLoading} onClick={() => resetAllData.mutate({ confirmation: resetPhrase })}>Resetuj całą bazę danych</Button>
              {resetAllData.isSuccess && <Alert severity="success">Baza została wyczyszczona i odtworzono kategorie startowe.</Alert>}
              {resetAllData.isError && <Alert severity="error">{resetAllData.error.message}</Alert>}
            </Stack>
          </CardContent>
        </Card>
      )}
      {settingsSection === 'ABOUT' && (
        <Card variant="outlined">
          <CardHeader title="O programie" subheader="Informacje o aplikacji i jej twórcy." />
          <CardContent>
            <Stack spacing={1.25}>
              <Typography variant="body2">{appInfo.data?.name ?? 'Budżet Domowy'}{appInfo.data?.version ? ` · wersja ${appInfo.data.version}` : ''}</Typography>
              <Typography variant="body2">Twórca: Javliar</Typography>
              <Typography variant="body2">
                GitHub:{' '}
                <Link href="https://github.com/Javliar" target="_blank" rel="noreferrer noopener">github.com/Javliar</Link>
              </Typography>
              <Typography variant="body2" color="text.secondary">Aplikacja została stworzona przy pomocy Codex oraz Claude Code.</Typography>
              <Box><Button variant="outlined" startIcon={<SchoolOutlinedIcon />} onClick={onStartTour}>Uruchom samouczek</Button></Box>
            </Stack>
          </CardContent>
        </Card>
      )}
      <Dialog open={Boolean(categoriesRulesImportFile)} onClose={() => setCategoriesRulesImportFile(null)} maxWidth="sm" fullWidth>
        <DialogTitle>Zastąpić reguły kategoryzacji?</DialogTitle>
        <DialogContent>
          <Stack spacing={1.5} sx={{ pt: 1 }}>
            <Alert severity="warning">Import usunie wszystkie obecne reguły kategoryzacji i zapisze reguły z wybranego pliku.</Alert>
            <Typography variant="body2">Kategorie przypisane do istniejących transakcji pozostaną bez zmian. Plik: <strong>{categoriesRulesImportFile?.name}</strong></Typography>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setCategoriesRulesImportFile(null)}>Anuluj</Button>
          <Button color="warning" variant="contained" onClick={() => { const file = categoriesRulesImportFile; setCategoriesRulesImportFile(null); if (file) void handleCategoriesRulesImport(file); }}>Zastąp reguły i importuj</Button>
        </DialogActions>
      </Dialog>

      <Dialog open={Boolean(clearAccountTarget)} onClose={() => setClearAccountTarget(null)} maxWidth="sm" fullWidth>
        <DialogTitle>{clearAccountTarget?.type === 'INVESTMENT' ? 'Wyczyścić portfel?' : 'Wyczyścić transakcje?'}</DialogTitle>
        <DialogContent>
          <Stack spacing={2}>
            <Typography variant="body2">
              {clearAccountTarget?.type === 'INVESTMENT'
                ? `Usunę pozycje, transakcje giełdowe, zamknięte inwestycje i operacje gotówkowe konta „${clearAccountTarget?.name ?? ''}”.`
                : `Usunę transakcje przypisane do konta „${clearAccountTarget?.name ?? ''}”.`}
            </Typography>
            <Alert severity="warning">Ta operacja jest nieodwracalna dla wybranego konta.</Alert>
            {clearAccountTransactions.isError && <Alert severity="error">{clearAccountTransactions.error.message}</Alert>}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setClearAccountTarget(null)}>Anuluj</Button>
          <Button color="warning" variant="contained" disabled={clearAccountTransactions.isLoading} onClick={confirmClearAccount}>
            Wyczyść
          </Button>
        </DialogActions>
      </Dialog>
        </Stack>
      </Box>
    </Stack>
  );
}
