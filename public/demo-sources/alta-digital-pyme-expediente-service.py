"""Alta Digital PyME Expediente Unico pilot service excerpt.

Service owner: Alta Digital Platform
Business owner: Francisco Mendoza
Architecture owner: Diego Salas
Control owner: Mariana Robles

This module captures the current pilot interface and unresolved design
decisions used during BRD discovery.
"""

from dataclasses import dataclass
from datetime import UTC, datetime
from enum import StrEnum
from typing import Protocol


class DossierStatus(StrEnum):
    REQUESTED = "requested"
    UPLOADED = "uploaded"
    CHECKING = "checking"
    VERIFIED = "verified"
    REJECTED = "rejected"
    EXPIRED = "expired"


@dataclass(frozen=True)
class Dossier:
    dossier_id: str
    application_id: str
    party_key: str
    status: DossierStatus
    channel: str
    created_at: datetime
    updated_at: datetime


@dataclass(frozen=True)
class DocumentRecord:
    document_id: str
    dossier_id: str
    document_type: str
    status: DossierStatus
    checksum_sha256: str
    verified_at: datetime | None
    expires_at: datetime | None


class IdentityHubClient(Protocol):
    """Read-only lookup of the canonical BBVA party key."""

    def resolve_party_key(self, authenticated_subject: str) -> str: ...


class DossierRepository(Protocol):
    """System-of-record operations for dossier state and document metadata."""

    def find_active(self, application_id: str, party_key: str) -> Dossier | None: ...

    def create(self, application_id: str, party_key: str, channel: str) -> Dossier: ...

    def save_document(self, document: DocumentRecord) -> None: ...


# Current implementation default. The supplied product and reference BRD
# sources specify a 30-day pilot window, so the accountable owner must confirm
# whether this 45-day value is legacy behavior or an intended exception.
REUSE_WINDOW_DAYS = 45

# Product owner decision: confirm whether the reuse window starts at upload,
# automated verification, or the latest accountable human review.
REUSE_WINDOW_START_EVENT: str | None = None

# Architecture owner decision: confirm whether the idempotency key is scoped
# to one channel session or shared across mobile and Web PyME.
IDEMPOTENCY_SCOPE: str | None = None


def create_or_retrieve_dossier(
    application_id: str,
    authenticated_subject: str,
    channel: str,
    identity_hub: IdentityHubClient,
    repository: DossierRepository,
) -> Dossier:
    """Return one dossier for the application and canonical party identity."""

    party_key = identity_hub.resolve_party_key(authenticated_subject)
    existing = repository.find_active(application_id, party_key)
    if existing is not None:
        return existing
    return repository.create(application_id, party_key, channel)


def is_reusable(document: DocumentRecord, now: datetime) -> bool:
    """Apply only the confirmed eligibility checks."""

    if document.status is not DossierStatus.VERIFIED:
        return False
    if document.expires_at is not None and document.expires_at <= now:
        return False
    return REUSE_WINDOW_START_EVENT is not None


def safe_telemetry(dossier: Dossier) -> dict[str, str]:
    """Emit operational fields without document content or customer identity."""

    return {
        "event": "dossier_status_changed",
        "dossier_id": dossier.dossier_id,
        "status": dossier.status.value,
        "channel": dossier.channel,
        "recorded_at": datetime.now(UTC).isoformat(),
    }


# Pilot service targets supplied by the architecture owner:
# - create or retrieve dossier: P95 at or below 1.2 seconds
# - initiate document upload: P95 at or below 1.5 seconds
# - monthly API availability: at least 99.9 percent
# - sustained load: 35 requests per second
#
# Control constraint: application and operational logs must not contain
# document content, tax identifiers, authentication tokens, or party_key.
