-- Etap v3 — rozbudowa portfela XTB: 4 widoki kont, aliasy tickerów, ledger gotówkowy i rozliczenia zamkniętych pozycji.
ALTER TABLE "Account" ADD COLUMN "brokerAccountKind" TEXT;
ALTER TABLE "Instrument" ADD COLUMN "exchange" TEXT;
ALTER TABLE "Instrument" ADD COLUMN "providerSymbol" TEXT;

CREATE TABLE IF NOT EXISTS "BrokerInstrumentAlias" (
  "id"             TEXT PRIMARY KEY NOT NULL,
  "broker"         TEXT NOT NULL,
  "brokerTicker"   TEXT NOT NULL,
  "brokerName"     TEXT,
  "isin"           TEXT,
  "exchange"       TEXT,
  "providerSymbol" TEXT,
  "instrumentId"   TEXT NOT NULL,
  "confidence"     INTEGER NOT NULL DEFAULT 50,
  "lastSeenAt"     DATETIME NOT NULL,
  "createdAt"      DATETIME NOT NULL,
  "updatedAt"      DATETIME NOT NULL,
  CONSTRAINT "BrokerInstrumentAlias_instrumentId_fkey" FOREIGN KEY ("instrumentId") REFERENCES "Instrument" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "BrokerInstrumentAlias_broker_brokerTicker_key" ON "BrokerInstrumentAlias" ("broker", "brokerTicker");
CREATE INDEX IF NOT EXISTS "BrokerInstrumentAlias_instrumentId_idx" ON "BrokerInstrumentAlias" ("instrumentId");

CREATE TABLE IF NOT EXISTS "XtbCashOperation" (
  "id"                      TEXT PRIMARY KEY NOT NULL,
  "accountId"               TEXT NOT NULL,
  "instrumentId"            TEXT,
  "type"                    TEXT NOT NULL,
  "rawType"                 TEXT NOT NULL,
  "ticker"                  TEXT,
  "instrumentName"          TEXT,
  "time"                    DATETIME NOT NULL,
  "amountMinor"             BIGINT NOT NULL,
  "currency"                TEXT NOT NULL,
  "externalId"              TEXT NOT NULL,
  "comment"                 TEXT,
  "product"                 TEXT,
  "sourceFile"              TEXT NOT NULL,
  "sourceRowHash"           TEXT NOT NULL,
  "matchedClosedPositionId" TEXT,
  "createdAt"               DATETIME NOT NULL,
  CONSTRAINT "XtbCashOperation_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "XtbCashOperation_instrumentId_fkey" FOREIGN KEY ("instrumentId") REFERENCES "Instrument" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "XtbCashOperation_accountId_externalId_key" ON "XtbCashOperation" ("accountId", "externalId");
CREATE INDEX IF NOT EXISTS "XtbCashOperation_accountId_time_idx" ON "XtbCashOperation" ("accountId", "time");
CREATE INDEX IF NOT EXISTS "XtbCashOperation_ticker_idx" ON "XtbCashOperation" ("ticker");

CREATE TABLE IF NOT EXISTS "XtbClosedPosition" (
  "id"                 TEXT PRIMARY KEY NOT NULL,
  "accountId"          TEXT NOT NULL,
  "instrumentId"       TEXT,
  "positionId"         TEXT NOT NULL,
  "ticker"             TEXT NOT NULL,
  "instrumentName"     TEXT NOT NULL,
  "category"           TEXT,
  "side"               TEXT NOT NULL,
  "volume"             DECIMAL NOT NULL,
  "openPriceMinor"     BIGINT NOT NULL,
  "openTime"           DATETIME NOT NULL,
  "closePriceMinor"    BIGINT NOT NULL,
  "closeTime"          DATETIME NOT NULL,
  "purchaseValueMinor" BIGINT NOT NULL,
  "saleValueMinor"     BIGINT NOT NULL,
  "profitLossMinor"    BIGINT NOT NULL,
  "grossProfitMinor"   BIGINT NOT NULL,
  "commissionMinor"    BIGINT NOT NULL DEFAULT 0,
  "currency"           TEXT NOT NULL,
  "comment"            TEXT,
  "product"            TEXT,
  "sourceFile"         TEXT NOT NULL,
  "sourceRowHash"      TEXT NOT NULL,
  "createdAt"          DATETIME NOT NULL,
  CONSTRAINT "XtbClosedPosition_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "XtbClosedPosition_instrumentId_fkey" FOREIGN KEY ("instrumentId") REFERENCES "Instrument" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "XtbClosedPosition_accountId_sourceRowHash_key" ON "XtbClosedPosition" ("accountId", "sourceRowHash");
CREATE INDEX IF NOT EXISTS "XtbClosedPosition_accountId_positionId_idx" ON "XtbClosedPosition" ("accountId", "positionId");
CREATE INDEX IF NOT EXISTS "XtbClosedPosition_accountId_closeTime_idx" ON "XtbClosedPosition" ("accountId", "closeTime");
CREATE INDEX IF NOT EXISTS "XtbClosedPosition_ticker_idx" ON "XtbClosedPosition" ("ticker");
