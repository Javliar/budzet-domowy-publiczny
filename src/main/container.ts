import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { CreateAccountUseCase } from './application/banking/CreateAccountUseCase';
import { CreateTransactionUseCase } from './application/banking/CreateTransactionUseCase';
import { ListTransactionsUseCase } from './application/banking/ListTransactionsUseCase';
import { FinanceService } from './application/finance/FinanceService';
import { TaxFundingService } from './application/taxFunding/TaxFundingService';
import { LoanService } from './application/loans/LoanService';
import { AccountRepository, CategoryRepository, TransactionRepository } from './domain/ports/repositories';
import { DbHandle, openDatabase } from './infrastructure/persistence/db';
import { PrismaAccountRepository } from './infrastructure/persistence/repositories/PrismaAccountRepository';
import { PrismaCategoryRepository } from './infrastructure/persistence/repositories/PrismaCategoryRepository';
import { PrismaTransactionRepository } from './infrastructure/persistence/repositories/PrismaTransactionRepository';
import { BankImportService } from './infrastructure/importing/BankImportService';
import { BackupService } from './infrastructure/backup/BackupService';
import { AppAuthGate } from './infrastructure/security/AppAuthGate';
import { KeyManager } from './infrastructure/security/KeyManager';
import { ProfileManager } from './infrastructure/profiles/ProfileManager';
import type { ProfileListDto } from '@shared/types/dto';

/** Kontekst aplikacji wstrzykiwany do procedur tRPC. */
export interface AppContext {
  db: DbHandle;
  dbPath: string;
  backupDir: string;
  dbPassphrase: string;
  webContentsId?: number;
  auth: AppAuthGate;
  keyManager?: KeyManager;
  accounts: AccountRepository;
  categories: CategoryRepository;
  transactions: TransactionRepository;
  finance: FinanceService;
  taxFunding: TaxFundingService;
  loans: LoanService;
  backups: BackupService;
  profiles: ProfileManager;
  /** Przełącza aktywną bazę profilu bez ponownego uruchamiania procesu Electron. */
  switchActiveProfile?: (id: string, webContentsId?: number) => Promise<ProfileListDto>;
  useCases: {
    createAccount: CreateAccountUseCase;
    createTransaction: CreateTransactionUseCase;
    listTransactions: ListTransactionsUseCase;
  };
  imports: {
    bankStatements: BankImportService;
  };
}

export interface BuildContainerOptions {
  dbPath: string;
  passphrase: string;
  migrationsDir: string;
  userData?: string;
  backupDir?: string;
  keyManager?: KeyManager;
  auth?: AppAuthGate;
}

/** Korzen kompozycji — recznie spina zaleznosci (bez frameworka DI). */
export function buildContainer(opts: BuildContainerOptions): AppContext {
  const db = openDatabase(opts);

  const accounts = new PrismaAccountRepository(db.prisma);
  const categories = new PrismaCategoryRepository(db.prisma);
  const transactions = new PrismaTransactionRepository(db.prisma);
  const finance = new FinanceService(db.prisma);
  const userData = opts.userData ?? process.cwd();
  const profiles = new ProfileManager(userData);
  const backups = new BackupService(opts.dbPath, opts.backupDir ?? join(userData, 'backups'), opts.passphrase, opts.migrationsDir);
  const auth = opts.auth ?? new AppAuthGate();
  const newId = (): string => randomUUID();

  return {
    db,
    dbPath: opts.dbPath,
    backupDir: opts.backupDir ?? join(userData, 'backups'),
    dbPassphrase: opts.passphrase,
    auth,
    keyManager: opts.keyManager,
    accounts,
    categories,
    transactions,
    finance,
    taxFunding: new TaxFundingService(db.prisma, finance),
    loans: new LoanService(db.prisma),
    backups,
    profiles,
    useCases: {
      createAccount: new CreateAccountUseCase(accounts, newId),
      createTransaction: new CreateTransactionUseCase(accounts, transactions, newId),
      listTransactions: new ListTransactionsUseCase(transactions)
    },
    imports: {
      bankStatements: new BankImportService(db.prisma, accounts, transactions)
    }
  };
}
