-- Optional invoice intent: collection is only recorded separately when the instrument clears.
ALTER TABLE "Cheque" ADD COLUMN "invoiceId" TEXT;
ALTER TABLE "Echeq" ADD COLUMN "invoiceId" TEXT;

CREATE INDEX "Cheque_invoiceId_idx" ON "Cheque"("invoiceId");
CREATE INDEX "Echeq_invoiceId_idx" ON "Echeq"("invoiceId");

ALTER TABLE "Cheque" ADD CONSTRAINT "Cheque_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Echeq" ADD CONSTRAINT "Echeq_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;
