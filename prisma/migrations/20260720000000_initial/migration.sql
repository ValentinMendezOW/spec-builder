PRAGMA foreign_keys=OFF;

CREATE TABLE "Project" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'DRAFT_INTAKE',
    "snapshot" JSONB NOT NULL,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

CREATE TABLE "SourceDocument" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "projectId" TEXT NOT NULL,
    "originalName" TEXT NOT NULL,
    "sanitizedName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "extension" TEXT NOT NULL,
    "sourceType" TEXT NOT NULL,
    "authority" TEXT NOT NULL,
    "checksumSha256" TEXT NOT NULL,
    "byteSize" INTEGER NOT NULL,
    "extractionStatus" TEXT NOT NULL DEFAULT 'PENDING',
    "extractionWarning" TEXT,
    "shortPreview" TEXT NOT NULL,
    "included" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "SourceDocument_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "SourceChunk" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "documentId" TEXT NOT NULL,
    "ordinal" INTEGER NOT NULL,
    "stableKey" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "pageNumber" INTEGER,
    "sectionHeading" TEXT,
    "included" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SourceChunk_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "SourceDocument" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "WorkflowRun" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "projectId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "correlationId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "promptVersion" TEXT,
    "isMock" BOOLEAN NOT NULL DEFAULT true,
    "revisionLoops" INTEGER NOT NULL DEFAULT 0,
    "startedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" DATETIME,
    "failureCode" TEXT,
    "failureMessage" TEXT,
    CONSTRAINT "WorkflowRun_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "PromptVersion" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "sha256" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "activatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "retiredAt" DATETIME
);

CREATE TABLE "ArtifactVersion" (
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
    CONSTRAINT "ArtifactVersion_previousVersionId_fkey" FOREIGN KEY ("previousVersionId") REFERENCES "ArtifactVersion" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "ModelUsage" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "projectId" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "workflowStep" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "promptVersion" TEXT NOT NULL,
    "startedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" DATETIME,
    "latencyMs" INTEGER NOT NULL,
    "inputTokens" INTEGER,
    "cachedInputTokens" INTEGER,
    "outputTokens" INTEGER,
    "reasoningTokens" INTEGER,
    "totalTokens" INTEGER,
    "retryCount" INTEGER NOT NULL DEFAULT 0,
    "outcome" TEXT NOT NULL,
    "errorCode" TEXT,
    "estimatedCostMicros" INTEGER,
    "currency" TEXT,
    "pricingVersion" TEXT,
    "simulated" BOOLEAN NOT NULL DEFAULT false,
    CONSTRAINT "ModelUsage_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ModelUsage_runId_fkey" FOREIGN KEY ("runId") REFERENCES "WorkflowRun" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "WorkflowTransition" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "runId" TEXT NOT NULL,
    "sequence" INTEGER NOT NULL,
    "previousState" TEXT,
    "newState" TEXT NOT NULL,
    "actorType" TEXT NOT NULL,
    "actorId" TEXT,
    "actorDisplayName" TEXT,
    "reason" TEXT NOT NULL,
    "artifactVersionId" TEXT,
    "modelCallId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "WorkflowTransition_runId_fkey" FOREIGN KEY ("runId") REFERENCES "WorkflowRun" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "WorkflowTransition_artifactVersionId_fkey" FOREIGN KEY ("artifactVersionId") REFERENCES "ArtifactVersion" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "WorkflowTransition_modelCallId_fkey" FOREIGN KEY ("modelCallId") REFERENCES "ModelUsage" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE TABLE "Approval" (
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
    CONSTRAINT "Approval_artifactVersionId_fkey" FOREIGN KEY ("artifactVersionId") REFERENCES "ArtifactVersion" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "JiraPublication" (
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
    CONSTRAINT "JiraPublication_artifactVersionId_fkey" FOREIGN KEY ("artifactVersionId") REFERENCES "ArtifactVersion" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "JiraPublication_approvalId_fkey" FOREIGN KEY ("approvalId") REFERENCES "Approval" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "JiraPublicationItem" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "publicationId" TEXT NOT NULL,
    "temporaryId" TEXT NOT NULL,
    "workType" TEXT NOT NULL,
    "parentTemporaryId" TEXT,
    "requestSha256" TEXT NOT NULL,
    "outcome" TEXT NOT NULL,
    "jiraId" TEXT,
    "jiraKey" TEXT,
    "attemptCount" INTEGER NOT NULL DEFAULT 0,
    "errorCode" TEXT,
    "errorMessage" TEXT,
    "attemptedAt" DATETIME,
    CONSTRAINT "JiraPublicationItem_publicationId_fkey" FOREIGN KEY ("publicationId") REFERENCES "JiraPublication" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "AuditEvent" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "projectId" TEXT NOT NULL,
    "runId" TEXT,
    "eventType" TEXT NOT NULL,
    "previousState" TEXT,
    "newState" TEXT,
    "actorType" TEXT NOT NULL,
    "actorId" TEXT,
    "actorDisplayName" TEXT,
    "reason" TEXT NOT NULL,
    "relatedArtifactVersionId" TEXT,
    "modelCallId" TEXT,
    "correlationId" TEXT NOT NULL,
    "metadataJson" TEXT,
    "occurredAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AuditEvent_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AuditEvent_runId_fkey" FOREIGN KEY ("runId") REFERENCES "WorkflowRun" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "AuditEvent_relatedArtifactVersionId_fkey" FOREIGN KEY ("relatedArtifactVersionId") REFERENCES "ArtifactVersion" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "AuditEvent_modelCallId_fkey" FOREIGN KEY ("modelCallId") REFERENCES "ModelUsage" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "SourceChunk_stableKey_key" ON "SourceChunk"("stableKey");
CREATE UNIQUE INDEX "Project_slug_key" ON "Project"("slug");
CREATE UNIQUE INDEX "SourceChunk_documentId_ordinal_key" ON "SourceChunk"("documentId", "ordinal");
CREATE INDEX "SourceDocument_projectId_included_idx" ON "SourceDocument"("projectId", "included");
CREATE INDEX "SourceDocument_projectId_checksumSha256_idx" ON "SourceDocument"("projectId", "checksumSha256");
CREATE INDEX "SourceChunk_documentId_included_idx" ON "SourceChunk"("documentId", "included");
CREATE UNIQUE INDEX "WorkflowRun_correlationId_key" ON "WorkflowRun"("correlationId");
CREATE INDEX "WorkflowRun_projectId_startedAt_idx" ON "WorkflowRun"("projectId", "startedAt");
CREATE UNIQUE INDEX "PromptVersion_name_version_key" ON "PromptVersion"("name", "version");
CREATE UNIQUE INDEX "ArtifactVersion_projectId_artifactType_version_key" ON "ArtifactVersion"("projectId", "artifactType", "version");
CREATE INDEX "ArtifactVersion_projectId_artifactType_createdAt_idx" ON "ArtifactVersion"("projectId", "artifactType", "createdAt");
CREATE INDEX "ArtifactVersion_runId_idx" ON "ArtifactVersion"("runId");
CREATE UNIQUE INDEX "WorkflowTransition_runId_sequence_key" ON "WorkflowTransition"("runId", "sequence");
CREATE INDEX "WorkflowTransition_artifactVersionId_idx" ON "WorkflowTransition"("artifactVersionId");
CREATE INDEX "WorkflowTransition_modelCallId_idx" ON "WorkflowTransition"("modelCallId");
CREATE INDEX "ModelUsage_projectId_startedAt_idx" ON "ModelUsage"("projectId", "startedAt");
CREATE INDEX "ModelUsage_runId_workflowStep_idx" ON "ModelUsage"("runId", "workflowStep");
CREATE INDEX "Approval_projectId_createdAt_idx" ON "Approval"("projectId", "createdAt");
CREATE INDEX "Approval_artifactVersionId_idx" ON "Approval"("artifactVersionId");
CREATE UNIQUE INDEX "JiraPublication_idempotencyKey_key" ON "JiraPublication"("idempotencyKey");
CREATE INDEX "JiraPublication_projectId_attemptedAt_idx" ON "JiraPublication"("projectId", "attemptedAt");
CREATE INDEX "JiraPublication_artifactVersionId_idx" ON "JiraPublication"("artifactVersionId");
CREATE UNIQUE INDEX "JiraPublicationItem_publicationId_temporaryId_key" ON "JiraPublicationItem"("publicationId", "temporaryId");
CREATE INDEX "JiraPublicationItem_publicationId_outcome_idx" ON "JiraPublicationItem"("publicationId", "outcome");
CREATE INDEX "AuditEvent_projectId_occurredAt_idx" ON "AuditEvent"("projectId", "occurredAt");
CREATE INDEX "AuditEvent_runId_occurredAt_idx" ON "AuditEvent"("runId", "occurredAt");
CREATE INDEX "AuditEvent_correlationId_idx" ON "AuditEvent"("correlationId");

PRAGMA foreign_key_check;
PRAGMA foreign_keys=ON;
