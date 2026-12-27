-- Twój budżet v5: UX, importy bankowe, ustawienia i dane rynkowe.
ALTER TABLE "Category" ADD COLUMN "isActive" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "Transaction" ADD COLUMN "counterpartyName" TEXT;
ALTER TABLE "Transaction" ADD COLUMN "transactionTitle" TEXT;
ALTER TABLE "Transaction" ADD COLUMN "operationType" TEXT;
