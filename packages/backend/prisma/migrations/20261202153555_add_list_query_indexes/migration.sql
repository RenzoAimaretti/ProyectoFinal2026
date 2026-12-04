-- DropIndex
DROP INDEX "MachineActivity_companyId_idx";

-- DropIndex
DROP INDEX "Reception_clientId_idx";

-- CreateIndex
CREATE INDEX "Expense_companyId_date_idx" ON "Expense"("companyId", "date");

-- CreateIndex
CREATE INDEX "MachineActivity_companyId_date_idx" ON "MachineActivity"("companyId", "date");

-- CreateIndex
CREATE INDEX "Reception_clientId_date_idx" ON "Reception"("clientId", "date");
