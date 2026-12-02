-- The invariant "a Client's user belongs to the Client's tenant" relates two rows, so a CHECK
-- cannot express it and a guard on one side leaves the other side free. Both directions are
-- covered here: a Client pointing at another tenant's user, and a User moved to another tenant
-- while a Client still links it.
--
-- Atomic: Prisma does not wrap a migration in a transaction on PostgreSQL, so a failure halfway
-- would leave one trigger installed and the migration marked as failed.
BEGIN;

-- Both triggers serialize on one advisory key before checking. Without it the guard does not hold
-- under concurrency: two ordinary writers under READ COMMITTED each read the other table as of their
-- own snapshot, both report success, and the cross-tenant row survives. A single key means there is
-- no lock ordering, so no deadlock. The writes it serializes are onboarding and admin operations on
-- Client.userId/tenantId and User.tenantId, not the hot path.
CREATE FUNCTION client_user_same_tenant() RETURNS trigger AS $$
DECLARE
  owner_tenant text;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('client_user_same_tenant'));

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
  PERFORM pg_advisory_xact_lock(hashtext('client_user_same_tenant'));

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
