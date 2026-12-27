-- Skarbiec v4: majątek netto, budżety, cele, benchmarki i aktywa własne.
CREATE TABLE IF NOT EXISTS "CustomAsset" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "name" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "currentValueMinor" BIGINT NOT NULL,
  "purchaseValueMinor" BIGINT,
  "currency" TEXT NOT NULL DEFAULT 'PLN',
  "valuationDate" DATETIME NOT NULL,
  "note" TEXT,
  "isActive" INTEGER NOT NULL DEFAULT 1,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL
);
CREATE INDEX IF NOT EXISTS "CustomAsset_type_idx" ON "CustomAsset"("type");
CREATE INDEX IF NOT EXISTS "CustomAsset_isActive_idx" ON "CustomAsset"("isActive");

CREATE TABLE IF NOT EXISTS "Liability" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "name" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "currentBalanceMinor" BIGINT NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'PLN',
  "interestRateBps" INTEGER,
  "monthlyPaymentMinor" BIGINT,
  "dueDate" DATETIME,
  "note" TEXT,
  "isActive" INTEGER NOT NULL DEFAULT 1,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL
);
CREATE INDEX IF NOT EXISTS "Liability_type_idx" ON "Liability"("type");
CREATE INDEX IF NOT EXISTS "Liability_isActive_idx" ON "Liability"("isActive");

CREATE TABLE IF NOT EXISTS "FinancialGoal" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "name" TEXT NOT NULL,
  "type" TEXT NOT NULL DEFAULT 'SAVING',
  "targetAmountMinor" BIGINT NOT NULL,
  "currentAmountMinor" BIGINT NOT NULL DEFAULT 0,
  "currency" TEXT NOT NULL DEFAULT 'PLN',
  "targetDate" DATETIME,
  "note" TEXT,
  "isArchived" INTEGER NOT NULL DEFAULT 0,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL
);
CREATE INDEX IF NOT EXISTS "FinancialGoal_type_idx" ON "FinancialGoal"("type");
CREATE INDEX IF NOT EXISTS "FinancialGoal_isArchived_idx" ON "FinancialGoal"("isArchived");

CREATE TABLE IF NOT EXISTS "MonthlyBudget" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "year" INTEGER NOT NULL,
  "month" INTEGER NOT NULL,
  "categoryId" TEXT,
  "categoryName" TEXT NOT NULL,
  "plannedMinor" BIGINT NOT NULL,
  "rolloverMinor" BIGINT NOT NULL DEFAULT 0,
  "currency" TEXT NOT NULL DEFAULT 'PLN',
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "MonthlyBudget_year_month_categoryId_key" ON "MonthlyBudget"("year", "month", "categoryId");
CREATE INDEX IF NOT EXISTS "MonthlyBudget_year_month_idx" ON "MonthlyBudget"("year", "month");

CREATE TABLE IF NOT EXISTS "BenchmarkSnapshot" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "symbol" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "date" DATETIME NOT NULL,
  "valueMinor" BIGINT NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'PLN',
  "source" TEXT NOT NULL DEFAULT 'MANUAL',
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS "BenchmarkSnapshot_symbol_date_key" ON "BenchmarkSnapshot"("symbol", "date");
CREATE INDEX IF NOT EXISTS "BenchmarkSnapshot_symbol_date_idx" ON "BenchmarkSnapshot"("symbol", "date");
