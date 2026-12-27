CREATE TABLE "Loan" (
 "id" TEXT NOT NULL PRIMARY KEY, "name" TEXT NOT NULL, "lender" TEXT, "kind" TEXT NOT NULL DEFAULT 'MORTGAGE',
 "principalMinor" BIGINT NOT NULL, "currency" TEXT NOT NULL DEFAULT 'PLN', "startDate" DATETIME, "firstPaymentDate" DATETIME NOT NULL,
 "termMonths" INTEGER NOT NULL, "annualRateBps" INTEGER NOT NULL, "installmentType" TEXT NOT NULL DEFAULT 'ANNUITY',
 "paymentAccountId" TEXT, "liabilityId" TEXT, "note" TEXT, "isActive" INTEGER NOT NULL DEFAULT 1,
 "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL
);
CREATE INDEX "Loan_isActive_idx" ON "Loan"("isActive");
CREATE TABLE "LoanEvent" (
 "id" TEXT NOT NULL PRIMARY KEY, "loanId" TEXT NOT NULL, "type" TEXT NOT NULL, "date" DATETIME NOT NULL,
 "amountMinor" BIGINT, "annualRateBps" INTEGER, "mode" TEXT, "repeatMonthly" INTEGER NOT NULL DEFAULT 0,
 "untilDate" DATETIME, "feeBps" INTEGER, "note" TEXT, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "LoanEvent_loanId_fkey" FOREIGN KEY ("loanId") REFERENCES "Loan" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "LoanEvent_loanId_date_idx" ON "LoanEvent"("loanId", "date");
