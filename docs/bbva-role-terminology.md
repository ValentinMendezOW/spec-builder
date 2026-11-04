# BBVA role terminology

Current participant and acting-role selectors use App Owner, Secondary App Owner, Tech Lead, Scrum Master, Product Owner, Solutions Architect, QA Coach, Service Owner, Service Reliability Lead, Engineering Partner, Risk Control Assurer and Risk Control Specialist. These are proper role names and remain unchanged in Spanish and English. Administrator remains a separate local application administration role.

The terminology follows the supplied BBVA executive glossary, analysis guide and process presentation, with interview context for secondary application ownership and coordination. The consolidated private evidence map is `Reference Files/BBVA-20261103/bbva-role-terminology.md` in the local Test Plan Generator workspace. Private interview text and original client material are not published in this repository.

Product Owner owns business scope, outcomes and business-rule clarifications. App Owner coordinates the application's functional analysis with Product Owner; Secondary App Owner supplies the affected application's contribution. Tech Lead and Solutions Architect handle their technical specialisms. Scrum Master coordinates outstanding inputs and timing, and does not gain requirements approval through role selection. An unassigned App Owner remains a role label until explicitly registered; the business-outcome owner is not silently assigned to the technical role. Only relevant contributors need to be added; the change does not make all roles mandatory, assert attendance or create another approval circuit.

## Compatibility and prototype permissions

The canonical role enum accepts both the current roles and the previous Business Analyst, Architect and Risk or Control Reviewer values. A saved legacy participant remains visible with its original role; choosing a new current role is an explicit edit. Source text, quotations, human answers, stored approvals, prior versions and approved documents are not rewritten. Current prepared-example role metadata uses the new terminology; its source evidence is retained.

New App Owner and Product Owner acting roles use the existing requirements sign-off capability, subject to all existing readiness, quality and exact-version approval rules. New coordination and specialist roles do not gain overall document approval. Solutions Architect and risk/control specialists can record the existing human review-blocker decision; they do not receive overall requirements sign-off. Scrum Master cannot perform either operation.

For backwards compatibility, callers using the previously supported Business Analyst, Architect, Risk or Control Reviewer and Administrator roles retain prior sign-off acceptance. Requests without an explicit role retain the existing named-reviewer flow; known current role labels are recognized instead of silently falling back to the former default. The current UI always sends a validated explicit role for approval and blocker override. These are prototype capability choices, not a claim that BBVA restricts its formal approval policy to these roles. Role selection is not enterprise authentication.

## Agent and language handling

New versions of the active prompts preserve BBVA role names in both languages, route questions by their business or technical subject, and prohibit reassignment of historical attributions. Older prompt files remain available for provenance. Display translations preserve role names and reject responses that translate them. Their versioned provenance distinguishes the new policy from prior translations. No model call is added to deterministic exports and no source or approved document is translated automatically.

Regression coverage exercises current/legacy schema compatibility, persisted participant assignment, unchanged historical data, EN / ES / EN labels, model instructions, display-translation protection and server rejection of Scrum Master sign-off. The browser regression checks language persistence and roles after navigation.
