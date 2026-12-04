-- AlterTable
ALTER TABLE "Cheque" ADD COLUMN     "backPhotoKey" TEXT,
ADD COLUMN     "backPhotoMime" TEXT,
ADD COLUMN     "frontPhotoKey" TEXT,
ADD COLUMN     "frontPhotoMime" TEXT;

-- AlterTable
ALTER TABLE "Echeq" ADD COLUMN     "receiptPhotoKey" TEXT,
ADD COLUMN     "receiptPhotoMime" TEXT;

-- CreateTable
CREATE TABLE "InstrumentStatusChange" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "instrument" TEXT NOT NULL,
    "instrumentId" TEXT NOT NULL,
    "fromStatus" TEXT NOT NULL,
    "toStatus" TEXT NOT NULL,
    "reason" TEXT,
    "changedBy" TEXT NOT NULL,
    "changedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InstrumentStatusChange_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "InstrumentStatusChange_companyId_instrument_instrumentId_ch_idx" ON "InstrumentStatusChange"("companyId", "instrument", "instrumentId", "changedAt", "id");

-- CreateIndex
CREATE INDEX "InstrumentStatusChange_companyId_changedAt_idx" ON "InstrumentStatusChange"("companyId", "changedAt");

-- AddForeignKey
ALTER TABLE "InstrumentStatusChange" ADD CONSTRAINT "InstrumentStatusChange_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InstrumentStatusChange" ADD CONSTRAINT "InstrumentStatusChange_changedBy_fkey" FOREIGN KEY ("changedBy") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
