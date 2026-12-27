CREATE TABLE "TaxHousehold" (
 "id" TEXT NOT NULL PRIMARY KEY DEFAULT 'household',
 "marriageDate" TEXT, "communityFrom" TEXT, "communityTo" TEXT,
 "updatedAt" DATETIME NOT NULL
);
CREATE TABLE "TaxPerson" (
 "id" TEXT NOT NULL PRIMARY KEY, "householdId" TEXT NOT NULL DEFAULT 'household',
 "name" TEXT NOT NULL, "birthDate" TEXT, "taxResidence" TEXT NOT NULL DEFAULT 'UNKNOWN',
 "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL,
 CONSTRAINT "TaxPerson_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "TaxHousehold"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "TaxPerson_householdId_idx" ON "TaxPerson"("householdId");
CREATE TABLE "TaxAccountMetadata" (
 "accountId" TEXT NOT NULL PRIMARY KEY, "ownerId" TEXT,
 "taxTreatment" TEXT NOT NULL DEFAULT 'UNKNOWN', "openingDate" TEXT,
 "updatedAt" DATETIME NOT NULL,
 CONSTRAINT "TaxAccountMetadata_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 CONSTRAINT "TaxAccountMetadata_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "TaxPerson"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "TaxAccountMetadata_ownerId_idx" ON "TaxAccountMetadata"("ownerId");
CREATE TABLE "TaxIncomeEntry" (
 "id" TEXT NOT NULL PRIMARY KEY, "personId" TEXT NOT NULL, "taxYear" INTEGER NOT NULL,
 "sourceType" TEXT NOT NULL, "receivedOn" TEXT NOT NULL,
 "revenueMinor" BIGINT NOT NULL, "costsMinor" BIGINT NOT NULL DEFAULT 0,
 "socialMinor" BIGINT NOT NULL DEFAULT 0, "advancesMinor" BIGINT NOT NULL DEFAULT 0,
 "evidence" TEXT NOT NULL DEFAULT 'MANUAL', "note" TEXT,
 "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL,
 CONSTRAINT "TaxIncomeEntry_personId_fkey" FOREIGN KEY ("personId") REFERENCES "TaxPerson"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "TaxIncomeEntry_personId_taxYear_receivedOn_idx" ON "TaxIncomeEntry"("personId", "taxYear", "receivedOn");
