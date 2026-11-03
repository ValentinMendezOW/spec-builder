# Seven-minute guided BRD demo

## Presentation mode: the reliable walkthrough

For a concise client presentation, choose **Presentation mode / Modo presentación** beside View BRD. Choose **Open prepared example / Abrir ejemplo preparado** to create a separate, editable Alta Digital PyME example with fixed results and no live-model wait. This action preserves the current project. The prepared example is a draft, not an approval or a claim of live generation.

Use the six numbered stops: business need, evidence, outstanding decisions, editable BRD, quality, and the functional handover. Stops only navigate; they never answer questions, run a model, change quality scores or grant approvals. The compact guide replaces repetitive progress panels while it is open and can be collapsed. **Full workspace / Espacio completo** restores the normal interface on the same project, including all edits and the original section index, scores and evidence controls. The guide position survives reload in the same browser tab.

To demonstrate early ideation, choose **Show prefilled setup / Mostrar configuración prellenada**. The existing six-step form starts with the editable synthetic example when no saved setup exists. Existing saved inputs are preserved; use the form's fill-empty action if needed. This is the full setup flow, not a second questionnaire. It requires no typing to show the prepared fields, and does not silently confirm the example's business facts.

For tomorrow's short walkthrough, use the prepared example and show the approval gate honestly. If you need to demonstrate actual downloads, complete a named human review and approval during rehearsal in that isolated example and keep it available in a second tab; use the same version for the presentation. Never replace that gate with a simulated completed state. Live generation is optional and variable, and should not be the critical path of the timed demonstration.

For a Spanish presentation, the new example contains the authored Spanish BRD. Historical agent questions can retain their original English wording: select **Traducir al español** on the question you show, then **Ver original** or **Ver traducción** to compare. In English the controls are **Translate to English**, **Show original** and **Show translation**. These are labelled reading translations; sources and human responses remain original. Rehearse the selected question because offline translation supports the curated fixture, not arbitrary new text.

The guide can also be opened with `?presentation=1` on an existing project URL. Interface and document-language preferences remain independent; creating a new prepared example uses the chosen interface language to select its authored English or Spanish fixture. It does not translate an existing document.

## Prepare and verify

Use an isolated demo database and `DEMO_MODE=true`, `NEXT_PUBLIC_ENABLE_DOWNSTREAM_DELIVERY=false`, `JIRA_WRITE_ENABLED=false`, with the provider key unset. Demo discovery, drafting and review use deterministic fixtures; they make no external model or connector calls. Keep voice input disabled at its existing feature boundary.

Apply migrations and seed only that disposable database. Run `pnpm verify`, then `pnpm test:e2e`. `verify` includes the production build. The browser suite starts `pnpm start` against that build on port 3100, migrates/seeds its own disposable SQLite database and clears the provider key. Use `E2E_DATABASE_URL` to choose a distinct disposable database. If supplying `PLAYWRIGHT_BASE_URL`, point it only at an independently prepared production-build test server: the suite does not initialize an external target. Never point destructive browser scenarios at shared hosted data.

These are release requirements, not a claim that the current candidate has completed them. Record the actual results, source revision and any limitations with the release. Offline fixtures and browser checks do not measure live model accuracy or speed.

## 0:00–1:30 — Start with the business problem

Open **Create BRD**. A new setup is prefilled with the editable synthetic **Alta Digital PyME / Expediente Único** example: business problem, desired outcomes, scope, stakeholders, planned sources and Quality Guide. Review or edit the six steps without having to type the example from scratch. The example keeps branch-assisted handoff explicitly undecided. It does not answer discovery questions or approve anything.

Existing saved setups are never replaced by the example. **Fill empty fields with example** adds sample text only to empty fields and preserves entered text, people, document language, quality threshold and progress. Delete or edit example values to use your own case. Interface-language changes translate controls, not saved setup content.

Go back one step, then reload. Show that authored fields and the current step resume. Explain that a second tab cannot silently overwrite a newer saved draft. Choose the document's output language explicitly; switch the interface between English and Spanish and show that the entered words and output choice stay intact.

Name the business/product owners and accountable quality reviewer. The score target is the minimum for sign-off; blockers and explicit human approval still apply. A planned source is only a plan. Create the project and add actual evidence through **Sources**; the offline mode may also show its labelled synthetic source fixture.

## 1:30–2:30 — Discover gaps with contributors

Show the saved workflow stages and next action. Explain the difference between drafting prerequisites, approval blockers and follow-up guidance. Run discovery, inspect the targeted problem/scope/source questions and ask each named contributor for their role-specific input.

Record only answers or explicit dispositions the presenter can justify. Open conflicts require an accountable human decision and evidence. An AI suggestion, a progress indicator or permission to draft does not resolve a conflict or authorize sign-off. If the demo intentionally leaves a blocker open, retain it visibly and demonstrate the relevant gate rather than pretending it is solved.

## 2:30–3:45 — Inspect the complete first draft and its evidence

Generate the first full BRD when drafting prerequisites permit it. The draft is unapproved. Open a requirement and follow **Sources & Traceability** to its exact source excerpt, affected section and Quality Guide material. Show unsupported claims and contradictory input as items needing attention.

Use a saved version or archived intake context to show that historical evidence belongs to that version. Open the audit trail to inspect an actual contribution/edit/review event with actor, time and affected version. Missing legacy history is shown honestly; browsing does not invent it.

## 3:45–5:00 — Turn quality into concrete actions

Open **Quality review**. Point to the indicator and its maximum of three prioritized improvement actions. Follow one action to the affected requirement, section, question or finding, make an explicit reviewed change, and show the new immutable version.

An initial or changed-version rating is provisional. Run the review before describing the score as reassessed. Open the concise scoring explanation to show actual criteria, equal contributions, zero-denominator treatment, missing evidence and independent blockers. A high score does not validate a bad citation or replace a person's sign-off.

## 5:00–6:00 — Named human sign-off

When the actual quality and workflow conditions permit it, open the sign-off dialog. The named reviewer must explicitly approve the exact current version. Show the recorded signer, rationale, timestamp and saved approval. If blockers remain, show their resolution flow and keep exports locked.

Changing the approved document requires a new version and its own review/approval. Contributor feedback and navigation alone do not change the approval record.

## 6:00–7:00 — Export and inspect history

Open **Exports** and download an approved BRD or inspect the disabled controls and their server reason. DOCX, readable BRD, traceability, quality, audit and metrics all use the canonical version and matching approval gate.

Also show **Analysis Document** in DOCX and PDF. Describe it as an enhanced functional analysis document: it consolidates requirements, exact source evidence, human decisions, open questions, quality findings and the version's approval record. It is an additional handover output, not a replacement for the BRD and not a claim of conformance with an officially validated bank template. In Spanish the same output appears as **Documento de Análisis**; its document language remains independent of the interface language.

Open **Run history & metrics** to compare saved versions, source context and actual recorded changes. Demo metrics remain labelled simulated. Direct downloads do not claim a saved completed export event unless that workflow event was recorded. Acting-role labels remain demonstration attribution, not authenticated production identity.
