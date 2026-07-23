-- Preserve append-only service semantics while allowing the explicit local
-- project-deletion operation to cascade through related operational records.
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;

CREATE TABLE "new_Approval" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "projectId" TEXT NOT NULL,
    "artifactVersionId" TEXT NOT NULL,
    "approvalType" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "actorType" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "actorDisplayName" TEXT NOT NULL,
    "decisionReason" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" DATETIME,
    CONSTRAINT "Approval_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Approval_artifactVersionId_fkey" FOREIGN KEY ("artifactVersionId") REFERENCES "ArtifactVersion" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_Approval" ("actorDisplayName", "actorId", "actorType", "approvalType", "artifactVersionId", "createdAt", "decisionReason", "id", "projectId", "revokedAt", "status")
SELECT "actorDisplayName", "actorId", "actorType", "approvalType", "artifactVersionId", "createdAt", "decisionReason", "id", "projectId", "revokedAt", "status" FROM "Approval";
DROP TABLE "Approval";
ALTER TABLE "new_Approval" RENAME TO "Approval";
CREATE INDEX "Approval_projectId_createdAt_idx" ON "Approval"("projectId", "createdAt");
CREATE INDEX "Approval_artifactVersionId_idx" ON "Approval"("artifactVersionId");

CREATE TABLE "new_ArtifactVersion" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "projectId" TEXT NOT NULL,
    "runId" TEXT,
    "previousVersionId" TEXT,
    "artifactType" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "canonicalJson" TEXT NOT NULL,
    "contentSha256" TEXT NOT NULL,
    "actorType" TEXT NOT NULL,
    "actorId" TEXT,
    "actorDisplayName" TEXT,
    "changeReason" TEXT NOT NULL,
    "promptVersion" TEXT,
    "model" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ArtifactVersion_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ArtifactVersion_runId_fkey" FOREIGN KEY ("runId") REFERENCES "WorkflowRun" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "ArtifactVersion_previousVersionId_fkey" FOREIGN KEY ("previousVersionId") REFERENCES "ArtifactVersion" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_ArtifactVersion" ("actorDisplayName", "actorId", "actorType", "artifactType", "canonicalJson", "changeReason", "contentSha256", "createdAt", "id", "model", "previousVersionId", "projectId", "promptVersion", "runId", "status", "version")
SELECT "actorDisplayName", "actorId", "actorType", "artifactType", "canonicalJson", "changeReason", "contentSha256", "createdAt", "id", "model", "previousVersionId", "projectId", "promptVersion", "runId", "status", "version" FROM "ArtifactVersion";
DROP TABLE "ArtifactVersion";
ALTER TABLE "new_ArtifactVersion" RENAME TO "ArtifactVersion";
CREATE INDEX "ArtifactVersion_projectId_artifactType_createdAt_idx" ON "ArtifactVersion"("projectId", "artifactType", "createdAt");
CREATE INDEX "ArtifactVersion_runId_idx" ON "ArtifactVersion"("runId");
CREATE UNIQUE INDEX "ArtifactVersion_projectId_artifactType_version_key" ON "ArtifactVersion"("projectId", "artifactType", "version");

CREATE TABLE "new_JiraPublication" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "projectId" TEXT NOT NULL,
    "runId" TEXT,
    "artifactVersionId" TEXT NOT NULL,
    "approvalId" TEXT,
    "idempotencyKey" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "targetBaseUrl" TEXT,
    "targetProjectKey" TEXT NOT NULL,
    "payloadSha256" TEXT NOT NULL,
    "itemCount" INTEGER NOT NULL,
    "requestedBy" TEXT NOT NULL,
    "confirmedBy" TEXT,
    "attemptedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" DATETIME,
    "errorSummary" TEXT,
    CONSTRAINT "JiraPublication_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "JiraPublication_runId_fkey" FOREIGN KEY ("runId") REFERENCES "WorkflowRun" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "JiraPublication_artifactVersionId_fkey" FOREIGN KEY ("artifactVersionId") REFERENCES "ArtifactVersion" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "JiraPublication_approvalId_fkey" FOREIGN KEY ("approvalId") REFERENCES "Approval" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_JiraPublication" ("approvalId", "artifactVersionId", "attemptedAt", "completedAt", "confirmedBy", "errorSummary", "id", "idempotencyKey", "itemCount", "mode", "payloadSha256", "projectId", "requestedBy", "runId", "status", "targetBaseUrl", "targetProjectKey")
SELECT "approvalId", "artifactVersionId", "attemptedAt", "completedAt", "confirmedBy", "errorSummary", "id", "idempotencyKey", "itemCount", "mode", "payloadSha256", "projectId", "requestedBy", "runId", "status", "targetBaseUrl", "targetProjectKey" FROM "JiraPublication";
DROP TABLE "JiraPublication";
ALTER TABLE "new_JiraPublication" RENAME TO "JiraPublication";
CREATE UNIQUE INDEX "JiraPublication_idempotencyKey_key" ON "JiraPublication"("idempotencyKey");
CREATE INDEX "JiraPublication_projectId_attemptedAt_idx" ON "JiraPublication"("projectId", "attemptedAt");
CREATE INDEX "JiraPublication_artifactVersionId_idx" ON "JiraPublication"("artifactVersionId");

PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
