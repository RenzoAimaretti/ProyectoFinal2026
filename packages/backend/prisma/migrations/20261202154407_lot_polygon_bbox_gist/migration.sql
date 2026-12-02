-- Atomic: Prisma does not wrap a migration in a transaction on PostgreSQL, so a failure halfway
-- would leave the column and the trigger behind with the migration marked as failed.
BEGIN;

-- AlterTable
ALTER TABLE "Lot" ADD COLUMN     "polygonBBox" box;

-- Keep derived bounds consistent for every writer, including direct SQL.
CREATE FUNCTION lot_polygon_bbox_from_json() RETURNS trigger AS $$
DECLARE
  min_lng double precision;
  min_lat double precision;
  max_lng double precision;
  max_lat double precision;
BEGIN
  IF NEW."polygon" IS NULL THEN
    NEW."polygonBBox" := NULL;
  ELSE
    SELECT min((position->>0)::double precision),
           min((position->>1)::double precision),
           max((position->>0)::double precision),
           max((position->>1)::double precision)
      INTO min_lng, min_lat, max_lng, max_lat
      FROM jsonb_array_elements(NEW."polygon"->'coordinates'->0) AS position;
    NEW."polygonBBox" := box(point(min_lng, min_lat), point(max_lng, max_lat));
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER lot_polygon_bbox_trigger
BEFORE INSERT OR UPDATE OF "polygon" ON "Lot"
FOR EACH ROW EXECUTE FUNCTION lot_polygon_bbox_from_json();

-- Existing polygons predate the trigger; refresh them before indexing.
UPDATE "Lot" SET "polygon" = "polygon" WHERE "polygon" IS NOT NULL;

-- CreateIndex
CREATE INDEX "Lot_polygonBBox_idx" ON "Lot" USING GIST ("polygonBBox");

COMMIT;
