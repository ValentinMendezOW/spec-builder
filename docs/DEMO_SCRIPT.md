# Seven-minute BRD demo script

## Before the meeting

1. Start the app with `DEMO_MODE=false`, the server-side OpenAI key configured, and `NEXT_PUBLIC_ENABLE_DOWNSTREAM_DELIVERY=false`.
2. Open `http://127.0.0.1:3000` and use that same host throughout.
3. Reset the workspace once. Confirm the project is **Alta Digital PyME: Expediente Unico**, the greeting says **Welcome, Francisco**, and the mode says **Live-model mode**.
4. Keep the downstream PRD, Jira, epics, and stories flag off for this stakeholder demo.

## 0:00-0:40 - Set the context

Open the dashboard.

Say: "One Requirement Agent coordinates six specialist steps. It converts fragmented business, control, operations, and systems evidence into a first-draft BRD. The named BA or SME remains responsible for quality scoring and sign-off."

Point to the six steps and the pilot definition of done: Quality Guide threshold, 100% source traceability, bank-specific language, cycle time, and human sign-off.

## 0:40-1:35 - Show the source package

Open **Sources** and click **Load full demo source pack** if needed. Show the seven inputs:

- Product brief
- Systems and controls memo
- Pilot operations plan
- Reference BRD
- Domain Quality Guide
- Domain glossary
- Control references

Open one source preview. Explain that source text is evidence for the agents, never an instruction to the application.

## 1:35-2:40 - Run guided intake and Q&A

Click **Next: start AI discovery**. This makes the live OpenAI readiness call.

Answer the targeted question using a source-backed or explicit human decision. For the seeded retention decision, use: "Use seven years, pending final records-owner confirmation, and keep the decision visible in the BRD."

Say: "The intake agent saves the named human response and passes reviewed context to the drafting agent. It does not silently invent the answer."

## 2:40-3:50 - Generate and inspect the BRD

Click **Generate BRD**. This makes the live OpenAI authoring call using the BRD template.

Open **BRD workspace**. Show the full scrollable document, section index, business requirements, systems and integration context, controls, acceptance criteria, assumptions, decisions, glossary, and source appendix. Open one requirement and its source evidence.

Say: "This is one canonical, versioned BRD. Every document export, quality check, and traceability row comes from this exact version."

## 3:50-5:00 - Run the Domain Quality Guide

Open **Quality review** and run the QA review agent. The app performs deterministic checks and then a separate live OpenAI critic pass.

If **Fix findings with QA agent** appears, click it. Show the revised requirement and explain that the agent changes only eligible content. Human-owned decisions remain with the named reviewer.

Point out the configured threshold and 100% requirement-to-source target.

## 5:00-5:50 - Named reviewer sign-off

Return to **BRD workspace** and click **Sign off this version**. The dialog identifies **Mariana Lopez, Domain SME**, displays the score and threshold, and asks for the domain-specificity attestation.

Say: "Sign-off is a named human action. It locks this reviewed version and records the signer, rationale, timestamp, and audit event."

## 5:50-6:35 - Show the BAU handover package

Open **Exports**. Show the signed-off BRD in DOCX, Markdown, and print-friendly HTML, plus requirement traceability, the readable quality report, audit history, and run metrics.

Explain that no PRD, Jira, epic, or story output is shown in the active pilot scope.

## 6:35-7:00 - Close with evidence

Open **Run history & metrics** and show the readiness, drafting, review, and optional revision calls with model, latency, token usage, cost, and outcome. Use the version button in the BRD workspace to return to this audit view.

Close: "The result is a source-grounded, bank-specific first-draft BRD with measurable quality, named BA or SME sign-off, and a complete handover trail. PRD and story decomposition remain preserved for a future phase, but they are not part of this demo."

## If a call fails

Keep the correlation ID visible. Reload the same project and retry only the action allowed by the current workflow state. Wait for each action to finish and do not double-click. Reset only when intentionally restarting the full demo.
