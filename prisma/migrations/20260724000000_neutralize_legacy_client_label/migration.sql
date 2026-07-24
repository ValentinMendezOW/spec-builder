CREATE TEMP TABLE "_client_label_cleanup" (
    "upperValue" TEXT NOT NULL,
    "titleValue" TEXT NOT NULL,
    "lowerValue" TEXT NOT NULL
);

INSERT INTO "_client_label_cleanup" ("upperValue", "titleValue", "lowerValue")
VALUES (
    char(66, 66, 86, 65),
    char(66, 98, 118, 97),
    char(98, 98, 118, 97)
);

UPDATE "Project"
SET "snapshot" = replace(
    CAST("snapshot" AS TEXT),
    (SELECT "upperValue" || ' mobile app' FROM "_client_label_cleanup"),
    'mobile banking app'
);
UPDATE "Project"
SET "snapshot" = replace(
    CAST("snapshot" AS TEXT),
    (SELECT "upperValue" || '-specific' FROM "_client_label_cleanup"),
    'organization-specific'
);
UPDATE "Project"
SET "snapshot" = replace(
    CAST("snapshot" AS TEXT),
    (SELECT 'canonical ' || "upperValue" || ' party key' FROM "_client_label_cleanup"),
    'canonical party key'
);
UPDATE "Project"
SET "snapshot" = replace(
    CAST("snapshot" AS TEXT),
    (SELECT "upperValue" || ' México' FROM "_client_label_cleanup"),
    'the organization'
);
UPDATE "Project"
SET "snapshot" = replace(
    CAST("snapshot" AS TEXT),
    (SELECT "upperValue" || ' Mexico' FROM "_client_label_cleanup"),
    'the organization'
);
UPDATE "Project"
SET "snapshot" = replace(
    CAST("snapshot" AS TEXT),
    (SELECT "upperValue" FROM "_client_label_cleanup"),
    'the organization'
);
UPDATE "Project"
SET "snapshot" = replace(
    CAST("snapshot" AS TEXT),
    (SELECT "titleValue" FROM "_client_label_cleanup"),
    'the organization'
);
UPDATE "Project"
SET "snapshot" = replace(
    CAST("snapshot" AS TEXT),
    (SELECT "lowerValue" FROM "_client_label_cleanup"),
    'the organization'
);
UPDATE "Project"
SET "name" = replace(
    replace(
        replace(
            "name",
            (SELECT "upperValue" FROM "_client_label_cleanup"),
            'the organization'
        ),
        (SELECT "titleValue" FROM "_client_label_cleanup"),
        'the organization'
    ),
    (SELECT "lowerValue" FROM "_client_label_cleanup"),
    'the organization'
);

UPDATE "SourceDocument"
SET "shortPreview" = replace(
    "shortPreview",
    (SELECT "upperValue" || ' mobile app' FROM "_client_label_cleanup"),
    'mobile banking app'
);
UPDATE "SourceDocument"
SET "shortPreview" = replace(
    "shortPreview",
    (SELECT "upperValue" || '-specific' FROM "_client_label_cleanup"),
    'organization-specific'
);
UPDATE "SourceDocument"
SET
    "originalName" = replace("originalName", (SELECT "upperValue" FROM "_client_label_cleanup"), 'the organization'),
    "sanitizedName" = replace("sanitizedName", (SELECT "upperValue" FROM "_client_label_cleanup"), 'the organization'),
    "extractionWarning" = replace("extractionWarning", (SELECT "upperValue" FROM "_client_label_cleanup"), 'the organization'),
    "shortPreview" = replace("shortPreview", (SELECT "upperValue" FROM "_client_label_cleanup"), 'the organization');

UPDATE "SourceChunk"
SET "content" = replace(
    "content",
    (SELECT "upperValue" || ' mobile app' FROM "_client_label_cleanup"),
    'mobile banking app'
);
UPDATE "SourceChunk"
SET "content" = replace(
    "content",
    (SELECT "upperValue" || '-specific' FROM "_client_label_cleanup"),
    'organization-specific'
);
UPDATE "SourceChunk"
SET
    "content" = replace("content", (SELECT "upperValue" FROM "_client_label_cleanup"), 'the organization'),
    "sectionHeading" = replace("sectionHeading", (SELECT "upperValue" FROM "_client_label_cleanup"), 'the organization');

UPDATE "WorkflowRun"
SET "failureMessage" = replace("failureMessage", (SELECT "upperValue" FROM "_client_label_cleanup"), 'the organization');

UPDATE "WorkflowTransition"
SET
    "actorDisplayName" = replace("actorDisplayName", (SELECT "upperValue" FROM "_client_label_cleanup"), 'the organization'),
    "reason" = replace("reason", (SELECT "upperValue" FROM "_client_label_cleanup"), 'the organization');

UPDATE "ArtifactVersion"
SET
    "actorDisplayName" = replace("actorDisplayName", (SELECT "upperValue" FROM "_client_label_cleanup"), 'the organization'),
    "changeReason" = replace("changeReason", (SELECT "upperValue" FROM "_client_label_cleanup"), 'the organization');

UPDATE "Approval"
SET
    "actorDisplayName" = replace("actorDisplayName", (SELECT "upperValue" FROM "_client_label_cleanup"), 'the organization'),
    "decisionReason" = replace("decisionReason", (SELECT "upperValue" FROM "_client_label_cleanup"), 'the organization');

UPDATE "AuditEvent"
SET
    "actorDisplayName" = replace("actorDisplayName", (SELECT "upperValue" FROM "_client_label_cleanup"), 'the organization'),
    "reason" = replace("reason", (SELECT "upperValue" FROM "_client_label_cleanup"), 'the organization'),
    "metadataJson" = replace("metadataJson", (SELECT "upperValue" FROM "_client_label_cleanup"), 'the organization');

UPDATE "Project"
SET "slug" = replace(
    replace(
        replace("slug", (SELECT "upperValue" FROM "_client_label_cleanup"), 'organization'),
        (SELECT "titleValue" FROM "_client_label_cleanup"),
        'organization'
    ),
    (SELECT "lowerValue" FROM "_client_label_cleanup"),
    'organization'
);

UPDATE "SourceDocument"
SET
    "originalName" = replace(replace("originalName", (SELECT "titleValue" FROM "_client_label_cleanup"), 'the organization'), (SELECT "lowerValue" FROM "_client_label_cleanup"), 'the organization'),
    "sanitizedName" = replace(replace("sanitizedName", (SELECT "titleValue" FROM "_client_label_cleanup"), 'the organization'), (SELECT "lowerValue" FROM "_client_label_cleanup"), 'the organization'),
    "extractionWarning" = replace(replace("extractionWarning", (SELECT "titleValue" FROM "_client_label_cleanup"), 'the organization'), (SELECT "lowerValue" FROM "_client_label_cleanup"), 'the organization'),
    "shortPreview" = replace(replace("shortPreview", (SELECT "titleValue" FROM "_client_label_cleanup"), 'the organization'), (SELECT "lowerValue" FROM "_client_label_cleanup"), 'the organization');

UPDATE "SourceChunk"
SET
    "content" = replace(replace("content", (SELECT "titleValue" FROM "_client_label_cleanup"), 'the organization'), (SELECT "lowerValue" FROM "_client_label_cleanup"), 'the organization'),
    "sectionHeading" = replace(replace("sectionHeading", (SELECT "titleValue" FROM "_client_label_cleanup"), 'the organization'), (SELECT "lowerValue" FROM "_client_label_cleanup"), 'the organization');

UPDATE "WorkflowRun"
SET "failureMessage" = replace(replace("failureMessage", (SELECT "titleValue" FROM "_client_label_cleanup"), 'the organization'), (SELECT "lowerValue" FROM "_client_label_cleanup"), 'the organization');

UPDATE "WorkflowTransition"
SET
    "actorDisplayName" = replace(replace("actorDisplayName", (SELECT "titleValue" FROM "_client_label_cleanup"), 'the organization'), (SELECT "lowerValue" FROM "_client_label_cleanup"), 'the organization'),
    "reason" = replace(replace("reason", (SELECT "titleValue" FROM "_client_label_cleanup"), 'the organization'), (SELECT "lowerValue" FROM "_client_label_cleanup"), 'the organization');

UPDATE "ArtifactVersion"
SET
    "actorDisplayName" = replace(replace("actorDisplayName", (SELECT "titleValue" FROM "_client_label_cleanup"), 'the organization'), (SELECT "lowerValue" FROM "_client_label_cleanup"), 'the organization'),
    "changeReason" = replace(replace("changeReason", (SELECT "titleValue" FROM "_client_label_cleanup"), 'the organization'), (SELECT "lowerValue" FROM "_client_label_cleanup"), 'the organization');

UPDATE "Approval"
SET
    "actorDisplayName" = replace(replace("actorDisplayName", (SELECT "titleValue" FROM "_client_label_cleanup"), 'the organization'), (SELECT "lowerValue" FROM "_client_label_cleanup"), 'the organization'),
    "decisionReason" = replace(replace("decisionReason", (SELECT "titleValue" FROM "_client_label_cleanup"), 'the organization'), (SELECT "lowerValue" FROM "_client_label_cleanup"), 'the organization');

UPDATE "AuditEvent"
SET
    "actorDisplayName" = replace(replace("actorDisplayName", (SELECT "titleValue" FROM "_client_label_cleanup"), 'the organization'), (SELECT "lowerValue" FROM "_client_label_cleanup"), 'the organization'),
    "reason" = replace(replace("reason", (SELECT "titleValue" FROM "_client_label_cleanup"), 'the organization'), (SELECT "lowerValue" FROM "_client_label_cleanup"), 'the organization'),
    "metadataJson" = replace(replace("metadataJson", (SELECT "titleValue" FROM "_client_label_cleanup"), 'the organization'), (SELECT "lowerValue" FROM "_client_label_cleanup"), 'the organization');

DROP TABLE "_client_label_cleanup";
