-- AlterTable
ALTER TABLE "Lot" ADD COLUMN "crop" TEXT,
ADD COLUMN "campaign" TEXT;

-- AlterTable
ALTER TABLE "DailyReport" ADD COLUMN "crop" TEXT,
ADD COLUMN "campaign" TEXT,
ADD COLUMN "harvestedKg" DOUBLE PRECISION;
