// Stałe i polskie etykiety pojęć domenowych (typy transakcji, kont, instrumentów, aktywów, celów).
// Przeniesione z App.tsx bez zmian wartości.
import type {
  AccountDto,
  BankInstitutionDto,
  BondTypeDto,
  CategorizationRuleDto,
  CategoryKindDto,
  CustomAssetTypeDto,
  DepositCapitalizationDto,
  FinancialGoalTypeDto,
  InstrumentTypeDto,
  LiabilityTypeDto,
  TradeSideDto,
  TransactionTypeDto
} from '@shared/contracts';
import type { TransactionFilterKey } from '../features/tables/columns';

export const TX_TYPES: TransactionTypeDto[] = ['EXPENSE', 'INCOME', 'TRANSFER', 'CORRECTION'];
export const BANKS: BankInstitutionDto[] = ['PKO_BP', 'PEKAO', 'MBANK', 'SANTANDER', 'BNP_PARIBAS', 'CITI_HANDLOWY', 'REVOLUT', 'NEST_BANK', 'VELO_BANK', 'ING', 'MILLENNIUM', 'CUSTOM'];


export const CATEGORY_KINDS: CategoryKindDto[] = ['EXPENSE', 'INCOME', 'TRANSFER'];
export const INSTRUMENT_TYPES: InstrumentTypeDto[] = ['STOCK', 'ETF', 'FUND', 'BOND_MARKET', 'CRYPTO', 'OTHER'];
export const TRADE_SIDES: TradeSideDto[] = ['BUY', 'SELL'];
export const BOND_TYPES: BondTypeDto[] = ['OTS', 'ROR', 'DOR', 'TOS', 'COI', 'EDO'];
export const CUSTOM_ASSET_TYPES: CustomAssetTypeDto[] = ['REAL_ESTATE', 'PRECIOUS_METAL', 'DEPOSIT', 'CASH_OUTSIDE_BANK', 'PRIVATE_LOAN', 'OTHER'];
export const LIABILITY_TYPES: LiabilityTypeDto[] = ['MORTGAGE', 'CREDIT_CARD', 'LOAN', 'LEASING', 'OTHER'];
export const FINANCIAL_GOAL_TYPES: FinancialGoalTypeDto[] = ['EMERGENCY_FUND', 'SAVING', 'INVESTMENT_LIMIT', 'DEBT_PAYDOWN', 'OTHER'];
export const DEPOSIT_CAPITALIZATIONS: DepositCapitalizationDto[] = ['END', 'MONTHLY', 'QUARTERLY', 'YEARLY'];
export const ALL_BANK_ACCOUNTS_ID = '__ALL_BANK_ACCOUNTS__';
export const ALL_BROKER_ACCOUNTS_ID = '__ALL_BROKER_ACCOUNTS__';
export type TransactionServerFilter = {
  field: TransactionFilterKey;
  values?: string[];
  search?: string;
  from?: string;
  to?: string;
};
export type RuleFieldDto = CategorizationRuleDto['field'];
export type RuleMatchTypeDto = CategorizationRuleDto['matchType'];
export const RULE_FIELD_LABELS: Record<RuleFieldDto, string> = {
  COUNTERPARTY: 'Odbiorca/Nadawca',
  OPERATION_TYPE: 'Typ operacji',
  DESCRIPTION: 'Tytuł/Opis',
  AMOUNT: 'Kwota'
};
export const RULE_MATCH_TYPE_LABELS: Record<RuleMatchTypeDto, string> = {
  CONTAINS: 'Zawiera',
  STARTS_WITH: 'Zaczyna się od',
  EQUALS: 'Równa się',
  REGEX: 'Wzorzec zaawansowany (Regex)'
};
export const TRANSACTION_TYPE_LABELS: Record<TransactionTypeDto, string> = {
  INCOME: 'Przychód',
  EXPENSE: 'Wydatek',
  TRANSFER: 'Transfer',
  CORRECTION: 'Korekta'
};
export const CATEGORY_KIND_LABELS: Record<CategoryKindDto, string> = {
  INCOME: 'Przychód',
  EXPENSE: 'Wydatek',
  TRANSFER: 'Transfer'
};
export const ACCOUNT_TYPE_LABELS: Record<AccountDto['type'], string> = {
  CHECKING: 'Konto osobiste',
  SAVINGS: 'Oszczędnościowe',
  CASH: 'Gotówka',
  CREDIT_CARD: 'Karta kredytowa',
  INVESTMENT: 'Inwestycyjne',
  BOND: 'Obligacje'
};
export const ACCOUNT_TYPES: AccountDto['type'][] = ['CHECKING', 'SAVINGS', 'CASH', 'CREDIT_CARD', 'INVESTMENT', 'BOND'];
export const CURRENCIES = ['PLN', 'EUR', 'USD', 'GBP', 'CHF'] as const;
export const TRADE_SIDE_LABELS: Record<TradeSideDto, string> = { BUY: 'Kupno', SELL: 'Sprzedaż' };
export const INSTRUMENT_TYPE_LABELS: Record<InstrumentTypeDto, string> = {
  STOCK: 'Akcja',
  ETF: 'ETF',
  FUND: 'Fundusz',
  BOND_MARKET: 'Obligacja rynkowa',
  CRYPTO: 'Krypto',
  OTHER: 'Inne'
};
export const POSITION_STATUS_LABELS: Record<'OPEN' | 'CLOSED', string> = { OPEN: 'Otwarta', CLOSED: 'Zamknięta' };
export const CUSTOM_ASSET_LABELS: Record<CustomAssetTypeDto, string> = {
  REAL_ESTATE: 'Nieruchomość',
  PRECIOUS_METAL: 'Metal szlachetny',
  DEPOSIT: 'Lokata',
  CASH_OUTSIDE_BANK: 'Gotówka poza bankiem',
  PRIVATE_LOAN: 'Pożyczka prywatna',
  OTHER: 'Inne aktywo'
};
export const LIABILITY_LABELS: Record<LiabilityTypeDto, string> = {
  MORTGAGE: 'Kredyt hipoteczny',
  CREDIT_CARD: 'Karta kredytowa',
  LOAN: 'Pożyczka/kredyt',
  LEASING: 'Leasing',
  OTHER: 'Inne zobowiązanie'
};
export const FINANCIAL_GOAL_LABELS: Record<FinancialGoalTypeDto, string> = {
  EMERGENCY_FUND: 'Poduszka finansowa',
  SAVING: 'Cel oszczędnościowy',
  INVESTMENT_LIMIT: 'Limit inwestycyjny',
  DEBT_PAYDOWN: 'Spłata długu',
  OTHER: 'Inny cel'
};
export const DEPOSIT_CAPITALIZATION_LABELS: Record<DepositCapitalizationDto, string> = {
  END: 'Na koniec',
  MONTHLY: 'Miesięczna',
  QUARTERLY: 'Kwartalna',
  YEARLY: 'Roczna'
};
