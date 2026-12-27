-- Skarbiec — migracja inicjalna (SQLite).
-- Aplikowana przez MigrationRunner do ZASZYFROWANEJ bazy w runtime.
-- Uwaga: wartosci dat (createdAt/updatedAt itd.) ustawia klient Prisma — bez DEFAULT na poziomie SQL.
-- Aby wygenerowac kanoniczna wersje, mozna usunac ten plik i uruchomic `npm run prisma:migrate`.

CREATE TABLE "Account" (
  "id"          TEXT PRIMARY KEY NOT NULL,
  "name"        TEXT NOT NULL,
  "institution" TEXT NOT NULL,
  "type"        TEXT NOT NULL,
  "currency"    TEXT NOT NULL,
  "isActive"    INTEGER NOT NULL DEFAULT 1,
  "createdAt"   DATETIME NOT NULL,
  "updatedAt"   DATETIME NOT NULL,
  "deletedAt"   DATETIME
);
CREATE INDEX "Account_type_idx" ON "Account" ("type");
CREATE INDEX "Account_institution_idx" ON "Account" ("institution");

CREATE TABLE "Category" (
  "id"        TEXT PRIMARY KEY NOT NULL,
  "name"      TEXT NOT NULL,
  "kind"      TEXT NOT NULL,
  "parentId"  TEXT,
  "color"     TEXT,
  "icon"      TEXT,
  "createdAt" DATETIME NOT NULL,
  "updatedAt" DATETIME NOT NULL,
  CONSTRAINT "Category_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "Category" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "Category_parentId_idx" ON "Category" ("parentId");

CREATE TABLE "Transaction" (
  "id"                 TEXT PRIMARY KEY NOT NULL,
  "accountId"          TEXT NOT NULL,
  "operationDate"      DATETIME NOT NULL,
  "bookingDate"        DATETIME NOT NULL,
  "description"        TEXT NOT NULL,
  "rawDescription"     TEXT,
  "amountMinor"        BIGINT NOT NULL,
  "currency"           TEXT NOT NULL,
  "amountBaseMinor"    BIGINT,
  "type"               TEXT NOT NULL,
  "categoryId"         TEXT,
  "counterAccountId"   TEXT,
  "isInternalTransfer" INTEGER NOT NULL DEFAULT 0,
  "transferGroupId"    TEXT,
  "note"               TEXT,
  "importBatchId"      TEXT,
  "dedupHash"          TEXT NOT NULL,
  "createdAt"          DATETIME NOT NULL,
  "updatedAt"          DATETIME NOT NULL,
  "deletedAt"          DATETIME,
  CONSTRAINT "Transaction_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "Transaction_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "Transaction_counterAccountId_fkey" FOREIGN KEY ("counterAccountId") REFERENCES "Account" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "Transaction_importBatchId_fkey" FOREIGN KEY ("importBatchId") REFERENCES "ImportBatch" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "Transaction_accountId_dedupHash_key" ON "Transaction" ("accountId", "dedupHash");
CREATE INDEX "Transaction_accountId_bookingDate_idx" ON "Transaction" ("accountId", "bookingDate");
CREATE INDEX "Transaction_bookingDate_idx" ON "Transaction" ("bookingDate");
CREATE INDEX "Transaction_categoryId_idx" ON "Transaction" ("categoryId");
CREATE INDEX "Transaction_type_idx" ON "Transaction" ("type");
CREATE INDEX "Transaction_transferGroupId_idx" ON "Transaction" ("transferGroupId");

CREATE TABLE "CategorizationRule" (
  "id"         TEXT PRIMARY KEY NOT NULL,
  "priority"   INTEGER NOT NULL DEFAULT 100,
  "field"      TEXT NOT NULL DEFAULT 'DESCRIPTION',
  "matchType"  TEXT NOT NULL DEFAULT 'CONTAINS',
  "pattern"    TEXT NOT NULL,
  "categoryId" TEXT NOT NULL,
  "isLearned"  INTEGER NOT NULL DEFAULT 0,
  "isEnabled"  INTEGER NOT NULL DEFAULT 1,
  "hitCount"   INTEGER NOT NULL DEFAULT 0,
  "createdAt"  DATETIME NOT NULL,
  "updatedAt"  DATETIME NOT NULL,
  CONSTRAINT "CategorizationRule_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "CategorizationRule_priority_idx" ON "CategorizationRule" ("priority");

CREATE TABLE "ImportProfile" (
  "id"               TEXT PRIMARY KEY NOT NULL,
  "institution"      TEXT NOT NULL,
  "name"             TEXT NOT NULL,
  "format"           TEXT NOT NULL,
  "delimiter"        TEXT,
  "encoding"         TEXT NOT NULL DEFAULT 'utf-8',
  "dateFormat"       TEXT NOT NULL,
  "decimalSeparator" TEXT NOT NULL DEFAULT ',',
  "columnMapping"    TEXT NOT NULL,
  "isDefault"        INTEGER NOT NULL DEFAULT 0,
  "createdAt"        DATETIME NOT NULL,
  "updatedAt"        DATETIME NOT NULL
);

CREATE TABLE "ImportBatch" (
  "id"            TEXT PRIMARY KEY NOT NULL,
  "profileId"     TEXT,
  "fileName"      TEXT NOT NULL,
  "fileHash"      TEXT NOT NULL,
  "rowCount"      INTEGER NOT NULL,
  "importedCount" INTEGER NOT NULL,
  "skippedCount"  INTEGER NOT NULL,
  "status"        TEXT NOT NULL DEFAULT 'COMPLETED',
  "importedAt"    DATETIME NOT NULL,
  CONSTRAINT "ImportBatch_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "ImportProfile" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE TABLE "Instrument" (
  "id"        TEXT PRIMARY KEY NOT NULL,
  "ticker"    TEXT NOT NULL,
  "isin"      TEXT,
  "name"      TEXT NOT NULL,
  "type"      TEXT NOT NULL,
  "currency"  TEXT NOT NULL,
  "createdAt" DATETIME NOT NULL,
  "updatedAt" DATETIME NOT NULL
);
CREATE UNIQUE INDEX "Instrument_ticker_currency_key" ON "Instrument" ("ticker", "currency");
CREATE INDEX "Instrument_isin_idx" ON "Instrument" ("isin");

CREATE TABLE "Position" (
  "id"               TEXT PRIMARY KEY NOT NULL,
  "instrumentId"     TEXT NOT NULL,
  "accountId"        TEXT NOT NULL,
  "quantity"         DECIMAL NOT NULL,
  "avgPriceMinor"    BIGINT NOT NULL,
  "status"           TEXT NOT NULL DEFAULT 'OPEN',
  "openedAt"         DATETIME NOT NULL,
  "closedAt"         DATETIME,
  "realizedPnlMinor" BIGINT,
  CONSTRAINT "Position_instrumentId_fkey" FOREIGN KEY ("instrumentId") REFERENCES "Instrument" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "Position_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "Position_instrumentId_idx" ON "Position" ("instrumentId");
CREATE INDEX "Position_accountId_status_idx" ON "Position" ("accountId", "status");

CREATE TABLE "Trade" (
  "id"              TEXT PRIMARY KEY NOT NULL,
  "instrumentId"    TEXT NOT NULL,
  "accountId"       TEXT NOT NULL,
  "side"            TEXT NOT NULL,
  "quantity"        DECIMAL NOT NULL,
  "priceMinor"      BIGINT NOT NULL,
  "commissionMinor" BIGINT NOT NULL DEFAULT 0,
  "taxMinor"        BIGINT NOT NULL DEFAULT 0,
  "currency"        TEXT NOT NULL,
  "executedAt"      DATETIME NOT NULL,
  "externalId"      TEXT,
  "createdAt"       DATETIME NOT NULL,
  CONSTRAINT "Trade_instrumentId_fkey" FOREIGN KEY ("instrumentId") REFERENCES "Instrument" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "Trade_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "Trade_accountId_externalId_key" ON "Trade" ("accountId", "externalId");
CREATE INDEX "Trade_instrumentId_executedAt_idx" ON "Trade" ("instrumentId", "executedAt");

CREATE TABLE "DividendEvent" (
  "id"           TEXT PRIMARY KEY NOT NULL,
  "instrumentId" TEXT NOT NULL,
  "amountMinor"  BIGINT NOT NULL,
  "taxMinor"     BIGINT NOT NULL DEFAULT 0,
  "currency"     TEXT NOT NULL,
  "paidAt"       DATETIME NOT NULL,
  "externalId"   TEXT,
  CONSTRAINT "DividendEvent_instrumentId_fkey" FOREIGN KEY ("instrumentId") REFERENCES "Instrument" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "DividendEvent_instrumentId_paidAt_idx" ON "DividendEvent" ("instrumentId", "paidAt");

CREATE TABLE "PriceQuote" (
  "id"           TEXT PRIMARY KEY NOT NULL,
  "instrumentId" TEXT NOT NULL,
  "date"         DATETIME NOT NULL,
  "closeMinor"   BIGINT NOT NULL,
  "source"       TEXT NOT NULL,
  CONSTRAINT "PriceQuote_instrumentId_fkey" FOREIGN KEY ("instrumentId") REFERENCES "Instrument" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "PriceQuote_instrumentId_date_key" ON "PriceQuote" ("instrumentId", "date");
CREATE INDEX "PriceQuote_instrumentId_date_idx" ON "PriceQuote" ("instrumentId", "date");

CREATE TABLE "Bond" (
  "id"                      TEXT PRIMARY KEY NOT NULL,
  "accountId"               TEXT,
  "type"                    TEXT NOT NULL,
  "seriesCode"              TEXT NOT NULL,
  "purchaseDate"            DATETIME NOT NULL,
  "maturityDate"            DATETIME NOT NULL,
  "nominalValueMinor"       BIGINT NOT NULL,
  "quantity"                INTEGER NOT NULL,
  "firstPeriodRateBps"      INTEGER NOT NULL,
  "marginBps"               INTEGER NOT NULL DEFAULT 0,
  "indexation"              TEXT NOT NULL DEFAULT 'NONE',
  "interestHandling"        TEXT NOT NULL,
  "payoutFrequency"         TEXT NOT NULL,
  "earlyRedemptionFeeMinor" BIGINT NOT NULL DEFAULT 0,
  "isRedeemed"              INTEGER NOT NULL DEFAULT 0,
  "redeemedAt"              DATETIME,
  "createdAt"               DATETIME NOT NULL,
  "updatedAt"               DATETIME NOT NULL,
  CONSTRAINT "Bond_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "Bond_type_idx" ON "Bond" ("type");
CREATE INDEX "Bond_maturityDate_idx" ON "Bond" ("maturityDate");

CREATE TABLE "BondInterestPeriod" (
  "id"                   TEXT PRIMARY KEY NOT NULL,
  "bondId"               TEXT NOT NULL,
  "periodIndex"          INTEGER NOT NULL,
  "startDate"            DATETIME NOT NULL,
  "endDate"              DATETIME NOT NULL,
  "rateBps"              INTEGER NOT NULL,
  "isProjected"          INTEGER NOT NULL DEFAULT 0,
  "accruedInterestMinor" BIGINT NOT NULL DEFAULT 0,
  CONSTRAINT "BondInterestPeriod_bondId_fkey" FOREIGN KEY ("bondId") REFERENCES "Bond" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "BondInterestPeriod_bondId_periodIndex_key" ON "BondInterestPeriod" ("bondId", "periodIndex");

CREATE TABLE "InflationReading" (
  "id"        TEXT PRIMARY KEY NOT NULL,
  "year"      INTEGER NOT NULL,
  "month"     INTEGER NOT NULL,
  "cpiYoYBps" INTEGER NOT NULL,
  "source"    TEXT NOT NULL DEFAULT 'GUS'
);
CREATE UNIQUE INDEX "InflationReading_year_month_key" ON "InflationReading" ("year", "month");

CREATE TABLE "ReferenceRate" (
  "id"            TEXT PRIMARY KEY NOT NULL,
  "effectiveDate" DATETIME NOT NULL,
  "rateBps"       INTEGER NOT NULL,
  "source"        TEXT NOT NULL DEFAULT 'NBP'
);
CREATE UNIQUE INDEX "ReferenceRate_effectiveDate_key" ON "ReferenceRate" ("effectiveDate");

CREATE TABLE "FxRate" (
  "id"         TEXT PRIMARY KEY NOT NULL,
  "date"       DATETIME NOT NULL,
  "base"       TEXT NOT NULL,
  "quote"      TEXT NOT NULL,
  "rateMicros" BIGINT NOT NULL,
  "source"     TEXT NOT NULL DEFAULT 'NBP'
);
CREATE UNIQUE INDEX "FxRate_date_base_quote_key" ON "FxRate" ("date", "base", "quote");
CREATE INDEX "FxRate_base_quote_date_idx" ON "FxRate" ("base", "quote", "date");

CREATE TABLE "MonthlySummary" (
  "id"            TEXT PRIMARY KEY NOT NULL,
  "year"          INTEGER NOT NULL,
  "month"         INTEGER NOT NULL,
  "accountId"     TEXT,
  "incomeMinor"   BIGINT NOT NULL DEFAULT 0,
  "expenseMinor"  BIGINT NOT NULL DEFAULT 0,
  "cashflowMinor" BIGINT NOT NULL DEFAULT 0,
  "currency"      TEXT NOT NULL DEFAULT 'PLN',
  "updatedAt"     DATETIME NOT NULL
);
CREATE UNIQUE INDEX "MonthlySummary_year_month_accountId_key" ON "MonthlySummary" ("year", "month", "accountId");

CREATE TABLE "NetWorthSnapshot" (
  "id"             TEXT PRIMARY KEY NOT NULL,
  "date"           DATETIME NOT NULL,
  "cashMinor"      BIGINT NOT NULL,
  "portfolioMinor" BIGINT NOT NULL,
  "bondsMinor"     BIGINT NOT NULL,
  "netWorthMinor"  BIGINT NOT NULL,
  "currency"       TEXT NOT NULL DEFAULT 'PLN'
);
CREATE UNIQUE INDEX "NetWorthSnapshot_date_key" ON "NetWorthSnapshot" ("date");

CREATE TABLE "ChangeLog" (
  "id"         TEXT PRIMARY KEY NOT NULL,
  "entityType" TEXT NOT NULL,
  "entityId"   TEXT NOT NULL,
  "operation"  TEXT NOT NULL,
  "payload"    TEXT,
  "occurredAt" DATETIME NOT NULL,
  "syncedAt"   DATETIME
);
CREATE INDEX "ChangeLog_syncedAt_idx" ON "ChangeLog" ("syncedAt");
CREATE INDEX "ChangeLog_entityType_entityId_idx" ON "ChangeLog" ("entityType", "entityId");

CREATE TABLE "AppSetting" (
  "key"       TEXT PRIMARY KEY NOT NULL,
  "value"     TEXT NOT NULL,
  "updatedAt" DATETIME NOT NULL
);
