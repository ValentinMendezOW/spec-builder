-- Approval names already exist; retain the declared role and identity provenance.
ALTER TABLE "Approval" ADD COLUMN "actorRole" TEXT;
ALTER TABLE "Approval" ADD COLUMN "identityKind" TEXT;
