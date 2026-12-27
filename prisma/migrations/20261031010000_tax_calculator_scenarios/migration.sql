CREATE TABLE "TaxAnnualData" (
 "personId" TEXT NOT NULL, "taxYear" INTEGER NOT NULL, "valueJson" TEXT NOT NULL, "updatedAt" DATETIME NOT NULL,
 PRIMARY KEY ("personId", "taxYear"),
 FOREIGN KEY ("personId") REFERENCES "TaxPerson"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE TABLE "FundingScenario" (
 "id" TEXT NOT NULL PRIMARY KEY, "name" TEXT NOT NULL, "inputJson" TEXT NOT NULL, "snapshotJson" TEXT NOT NULL,
 "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "FundingScenario_createdAt_idx" ON "FundingScenario"("createdAt");
