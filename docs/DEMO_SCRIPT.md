# Guided BRD demo

For a client presentation, start with the [output-first walkthrough](output-first-walkthrough.md). It shows the actual Analysis Document preview before explaining the BRD workflow. The generation rehearsal below is a separate path; the prepared example does not start approved.

## Fast offline path: initial sources to ready for approval

Use this path to demonstrate generation, rather than opening an already prepared draft. Copy `.env.example` to your private `.env`: it now explicitly sets `DEMO_MODE=true` and leaves `OPENAI_API_KEY` empty. Start the server with the literal value `true`. Demo shortcuts are unavailable when the server has `DEMO_MODE=false`, even if an existing prepared example itself uses deterministic content. They cannot be enabled by a browser flag, a selected role or a saved project's mode.

Use a disposable demo workspace. **Reset demonstration / Restablecer demostración** is available in the header and Settings. Its in-app confirmation dialog explains that it clears that example's draft, decisions and approval. Confirm the reset; the app returns to Dashboard with the initial Alta Digital PyME sources ready for analysis and no approval.

Then follow these actions in order. **Next step / Siguiente paso** points to the next valid action or human decision from the saved workflow state:

1. **Analyze sources / Analizar fuentes.** Open discovery when analysis completes. This is deterministic in demo mode and does not call a model.
2. **Complete discovery with demo example / Completar descubrimiento con ejemplo de demo.** Review the curated answers labelled **Demo example / Ejemplo de demo**, with their original source references. Loading proposals records no human answers and checks no confirmation boxes.
3. **I confirm I reviewed the example answers / Confirmo que he revisado las respuestas de ejemplo.** This explicitly records the displayed ordinary answers as reviewed assumptions. Individual row confirmation is still available if you prefer. It does not approve the BRD.
4. Review the separate retention-conflict proposal in the existing composer. Its text is prefilled and labelled as a demo example; inspect it, then press **Send answer / Enviar respuesta** yourself. It is never submitted by the batch action. The fixture distinguishes the document reuse window from retention of evidence rather than treating them as the same rule.
5. **Generate BRD / Generar BRD.** Inspect the full unapproved draft, its sections and evidence.
6. **Review and apply safe corrections / Revisar y aplicar correcciones seguras.** The demo action runs the normal quality review and applies only findings already eligible for safe revision through the existing endpoints. Human-owned findings remain open.
7. The remaining human decision opens automatically after the safe review. The proposed rationale is visible and editable, labelled **Demo example / Suggested rationale** or **Ejemplo de demo / Motivo sugerido**. Review it and press **Confirm this rationale / Confirmar este motivo**. The saved rationale and acting role are recorded; this is not document approval.

The BRD can now be ready for approval, subject to its actual quality and blocker checks. Choose the highlighted **Next step: Review BRD for approval / Siguiente paso: Revisar BRD para aprobar** to load the latest version and open the existing approval dialog. For a demonstration of the gate, stop there with its attestation box unchecked. Neither this path nor the next-step button ticks that box or approves the document. Exports remain blocked until a person separately attests and approves the exact version.

This path removes repeated typing and per-row checks for the curated example. It still contains separate human confirmations, including retention and the quality rationale; do not describe it as a three-click approval or claim measured timing gains. If project sources or questions no longer match the curated example, use the normal discovery controls; do not treat synthetic answers as facts about a real project.

The interface and document output languages remain independent. Select the desired document language before generating. EN/ES changes interface labels; it does not translate source quotations, previously recorded human answers or an existing approved version. To reopen closed discovery after drafting, use **Start new version / Iniciar nueva versión**, or explicitly reset the disposable demonstration.

## Presentation mode: the reliable walkthrough

For a concise client presentation, choose **Presentation mode / Modo presentación** beside View BRD. Choose **Open prepared example / Abrir ejemplo preparado** to create a separate, editable Alta Digital PyME example with fixed results and no live-model wait. This action preserves the current project. The prepared example is a draft, not an approval or a claim of live generation.

Use the six numbered stops: business need, evidence, outstanding decisions, editable BRD, quality, and the functional handover. Stops only navigate; they never answer questions, run a model, change quality scores or grant approvals. The compact guide sits below the single saved-progress header and can be collapsed. **Full workspace / Espacio completo** restores the normal interface on the same project, including all edits and the original section index, scores and evidence controls. The guide position survives reload in the same browser tab.

To demonstrate early ideation, choose **Show prefilled setup / Mostrar configuración prellenada**. The existing six-step form starts with the editable synthetic example when no saved setup exists. Existing saved inputs are preserved; use the form's fill-empty action if needed. This is the full setup flow, not a second questionnaire. It requires no typing to show the prepared fields, and does not silently confirm the example's business facts.

For a short walkthrough, use the prepared example and its Analysis Document preview. In Exports, the preview has a section index and displays the same content used by DOCX and PDF, including document-control and functional-use-case tables. It is available before approval. The named download controls remain locked until a named human reviews and approves that exact version. To demonstrate downloads, rehearse that separate approval flow and keep the reviewed copy open in a second tab. Live generation is optional and should not be the critical path of a timed demonstration.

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

Show the single saved-progress header and its next action. Open **Stages, completeness and pending items / Etapas, completitud y pendientes** to inspect the five stages and explain the difference between drafting prerequisites, approval blockers and follow-up guidance. The bar counts completed stages; it never estimates model-call progress. Run discovery, inspect the targeted problem/scope/source questions and ask each named contributor for their role-specific input.

Record only answers or explicit dispositions the presenter can justify. Open conflicts require an accountable human decision and evidence. An AI suggestion, a progress indicator or permission to draft does not resolve a conflict or authorize sign-off. If the demo intentionally leaves a blocker open, retain it visibly and demonstrate the relevant gate rather than pretending it is solved.

## 2:30–3:45 — Inspect the complete first draft and its evidence

Generate the first full BRD when drafting prerequisites permit it. The draft is unapproved. Open a requirement and follow **Sources & Traceability** to its exact source excerpt, affected section and Quality Guide material. Show unsupported claims and contradictory input as items needing attention.

Use a saved version or archived intake context to show that historical evidence belongs to that version. Open the audit trail to inspect an actual contribution/edit/review event with actor, time and affected version. Missing legacy history is shown honestly; browsing does not invent it.

## 3:45–5:00 — Turn quality into concrete actions

Open **Quality review**. Point to the indicator and its maximum of three prioritized improvement actions. Follow one action to the affected requirement, section, question or finding, make an explicit reviewed change, and show the new immutable version.

Use **Next step / Siguiente paso** to open the specific outstanding requirement, section or human-decision dialog. If a completed review is still at the revision stage, **Continue to human review / Continuar a revisión humana** records the existing workflow handoff without repeating the quality review. At the two-pass correction limit, the next step sends unresolved findings to human review without another model call. Cancelling a decision keeps it pending; the next-step button opens it again. Other approval conditions appear in **What still prevents approval / Qué falta para aprobar**. Navigation does not resolve findings, change evidence or approve the document.

An initial or changed-version rating is provisional. Run the review before describing the score as reassessed. Open the concise scoring explanation to show actual criteria, equal contributions, zero-denominator treatment, missing evidence and independent blockers. A high score does not validate a bad citation or replace a person's sign-off.

## 5:00–6:00 — Named human sign-off

When the actual quality and workflow conditions permit it, open the sign-off dialog. The named reviewer must explicitly approve the exact current version. Show the recorded signer, rationale, timestamp and saved approval. If blockers remain, show their resolution flow and keep exports locked.

Changing the approved document requires a new version and its own review/approval. Contributor feedback and navigation alone do not change the approval record.

## 6:00–7:00 — Export and inspect history

After human approval, select **Next step: Prepare approved export files / Siguiente paso: Preparar archivos de la versión aprobada**. The server prepares the package before recording completion and moving the bar from 80% to 100%. Then use **Exports / Exportaciones** to download the approved BRD, or inspect the disabled controls and their server reason if approval is still pending. DOCX, readable BRD, traceability, quality, audit and metrics all use the canonical version and matching approval gate.

Also show **Analysis Document** in DOCX and PDF. Describe it as an enhanced functional analysis document: it consolidates requirements, exact source evidence, human decisions, open questions, quality findings and the version's approval record. It is an additional handover output, not a replacement for the BRD and not a claim of conformance with an officially validated bank template. In Spanish the same output appears as **Documento de Análisis**; its document language remains independent of the interface language.

Open **Run history & metrics** to compare saved versions, source context and actual recorded changes. Demo metrics remain labelled simulated. Export completion means successful package preparation; it does not claim that the user downloaded or read the files. Individual downloads do not modify the project. Decision history distinguishes a locally declared identity from an authenticated identity; selecting a role does not authenticate the person. Older records with missing author information show **Not recorded / No registrado**.
