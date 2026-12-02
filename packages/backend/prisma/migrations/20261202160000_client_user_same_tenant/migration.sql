-- The invariant "a Client's user belongs to the Client's tenant" relates two rows, so a CHECK
-- cannot express it and a guard on one side leaves the other side free. Both directions are
-- covered here: a Client pointing at another tenant's user, and a User moved to another tenant
-- while a Client still links it.
--
-- The guard also has to hold when the two rows are written concurrently. Two ordinary transactions
-- under READ COMMITTED each read the other table as of their own snapshot, so without serialization
-- both succeed and the cross-tenant row survives.
--
-- The serialization is a statement trigger, not part of the row triggers, and the placement is the
-- whole point: the advisory lock has to be taken before any row lock on either table. Taking it
-- inside the row triggers deadlocked legitimate writes — measured, with PostgreSQL naming the
-- advisory lock and the opposing transaction lock in the DETAIL. A transaction that had only
-- touched a non-link column of "Client" held a row lock and then queued for the advisory lock while
-- another transaction held the advisory lock and queued for that row.
--
-- Cost: writes to "Client" and "User" serialize among themselves. Reads are unaffected, because an
-- advisory lock only excludes other takers of the same key. The serialized set is onboarding, admin
-- and profile writes plus login bookkeeping, not the read path.
--
-- Atomic: Prisma does not wrap a migration in a transaction on PostgreSQL, so a failure halfway
-- would leave one trigger installed and the migration marked as failed.
BEGIN;

CREATE FUNCTION serialize_client_user_writes() RETURNS trigger AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('client_user_same_tenant'));
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER client_write_serialize
BEFORE INSERT OR UPDATE OR DELETE ON "Client"
FOR EACH STATEMENT EXECUTE FUNCTION serialize_client_user_writes();

CREATE TRIGGER user_write_serialize
BEFORE INSERT OR UPDATE OR DELETE ON "User"
FOR EACH STATEMENT EXECUTE FUNCTION serialize_client_user_writes();

CREATE FUNCTION client_user_same_tenant() RETURNS trigger AS $$
DECLARE
  owner_tenant text;
BEGIN
  IF NEW."userId" IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT u."tenantId" INTO owner_tenant FROM "User" u WHERE u.id = NEW."userId";

  -- A missing user is the foreign key's business, not this guard's.
  IF owner_tenant IS NULL THEN
    RETURN NEW;
  END IF;

  IF owner_tenant <> NEW."tenantId" THEN
    RAISE EXCEPTION 'Client.tenantId (%) does not match the linked user tenant (%)',
      NEW."tenantId", owner_tenant
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER client_user_same_tenant_trigger
BEFORE INSERT OR UPDATE OF "userId", "tenantId" ON "Client"
FOR EACH ROW EXECUTE FUNCTION client_user_same_tenant();

CREATE FUNCTION user_tenant_matches_client() RETURNS trigger AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "Client" c
    WHERE c."userId" = NEW.id AND c."tenantId" <> NEW."tenantId"
  ) THEN
    RAISE EXCEPTION 'User.tenantId (%) does not match the tenant of a linked Client', NEW."tenantId"
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER user_tenant_matches_client_trigger
BEFORE UPDATE OF "tenantId" ON "User"
FOR EACH ROW EXECUTE FUNCTION user_tenant_matches_client();

COMMIT;
