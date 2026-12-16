-- A re-application task remembers the original recipe that triggered it so the
-- agronomist's new prescription can be preloaded from it.
BEGIN;

-- AlterTable
ALTER TABLE "Task" ADD COLUMN "sourceRecipeId" TEXT;

-- CreateIndex
CREATE INDEX "Task_sourceRecipeId_idx" ON "Task"("sourceRecipeId");

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_sourceRecipeId_fkey" FOREIGN KEY ("sourceRecipeId") REFERENCES "Recipe"("id") ON DELETE SET NULL ON UPDATE CASCADE;

COMMIT;
