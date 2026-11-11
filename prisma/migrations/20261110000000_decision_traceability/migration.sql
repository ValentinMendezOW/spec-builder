-- Additive, nullable fields retain historical records without inventing authors.
ALTER TABLE "WorkflowTransition" ADD COLUMN "actorRole" TEXT;
ALTER TABLE "WorkflowTransition" ADD COLUMN "identityKind" TEXT;
ALTER TABLE "ArtifactVersion" ADD COLUMN "actorRole" TEXT;
ALTER TABLE "ArtifactVersion" ADD COLUMN "identityKind" TEXT;
ALTER TABLE "AuditEvent" ADD COLUMN "actorRole" TEXT;
ALTER TABLE "AuditEvent" ADD COLUMN "identityKind" TEXT;
ALTER TABLE "AuditEvent" ADD COLUMN "decisionKind" TEXT;
ALTER TABLE "AuditEvent" ADD COLUMN "stage" TEXT;
ALTER TABLE "AuditEvent" ADD COLUMN "documentVersion" TEXT;
ALTER TABLE "AuditEvent" ADD COLUMN "decisionJson" TEXT;
ALTER TABLE "AuditEvent" ADD COLUMN "beforeSnapshotId" TEXT REFERENCES "ArtifactVersion"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AuditEvent" ADD COLUMN "afterSnapshotId" TEXT REFERENCES "ArtifactVersion"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AuditEvent" ADD COLUMN "supersedesEventId" TEXT REFERENCES "AuditEvent"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AuditEvent" ADD COLUMN "requestKey" TEXT;
CREATE UNIQUE INDEX "AuditEvent_requestKey_key" ON "AuditEvent"("requestKey");
CREATE INDEX "AuditEvent_projectId_decisionKind_occurredAt_idx" ON "AuditEvent"("projectId", "decisionKind", "occurredAt");
