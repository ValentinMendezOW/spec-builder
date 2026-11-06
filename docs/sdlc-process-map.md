# Interactive SDLC process map

The **SDLC process / Proceso SDLC** sidebar item opens `?view=sdlc` in either PoC. It is an informational view, available without creating a project. Selecting a bank stage changes the explanation, participants and evidence references. It does not advance the project or run a workflow action.

## Evidence and scope

The seven-stage spine and department participation come from the supplied **[DevX] Processes - OW octubre2026**, slides 4 and 6. The Analysis Guide (pages 5, 10 and 14–16), executive glossary, selected consolidated interview passages and five EPP workbooks provide the role and artifact context. The view includes source locators; raw client documents and transcripts are not bundled with the application.

The map separates:

- **Bank process:** Inception, Analysis, Setup & Design, Construction, Test, Delivery and Operations. The last stage specifically covers production change management.
- **Spec Builder:** early idea definition and primary support for functional requirements evaluation, including a consolidated Analysis Document.
- **Test Plan Generator:** test strategy and design starting in design, incremental updates during construction, and reviewed plans for test execution preparation.
- **Current handoff:** users export approved requirements and import them as sources for test planning. There is no automatic synchronization, shared approval or cross-app agent integration.
- **Human controls:** business, technical, risk, BEx and change decisions stay with the relevant people and bank processes. Application role labels do not establish attendance, authentication or an official RACI.

The sala de diseño section records only the initiative described as under development in the 22 October interview (00:55:07–00:59:34). It does not present that workspace as a feature or connection of either PoC. The earlier “Explore the decision handoff” shortcut only selected stage 02; it was removed because its wording implied functionality that did not exist. EPP strategy/planning, historical C204 case/evidence documents and Xray test management remain distinct.

## Implementation

`components/sdlc/` contains the same bilingual data, React component and scoped CSS in both independently deployed repositories. Keep these files aligned when updating the process explanation. The map uses existing BBVA tokens, no new dependency and no server operation. Each app maps its local links through a strict navigation helper to existing views.

Stage selection uses an accessible tab list with arrow keys, Home and End. The two product cards highlight the relevant contribution. Narrow layouts wrap the seven stages and stack the detail panels. Interface language changes the explanatory copy but leaves established role names and source titles intact. No project state or document language is changed.

## Validation

Regression coverage checks stage order and scope, source-reference resolution, both languages, stable role names, sidebar navigation, reload, mouse and keyboard selection, narrow layouts, and no project writes. Test Plan Generator also checks the map inside reversible examples and restoration of the original selected page. Existing approval/export tests remain unchanged.

The process reflects the supplied October–November 2026 materials; it is not a certification of the bank's current policy, completion of an SDLC stage, or a measurement of the PoCs' business impact.

## Verified release: 5 November 2026

| Application | Code checks | Production browser checks |
| --- | --- | --- |
| Spec Builder | `pnpm verify`: lint, typecheck, 697 tests, 10 deterministic evaluations and production build passed | 81/81 passed; after the final standard screen-padding wrapper, lint/typecheck/build and 6 affected SDLC/BBVA visual browser tests passed again |
| Test Plan Generator | `pnpm verify`: lint, typecheck, 702 tests, frozen-set evaluation and production build passed | 67 passed, 2 skipped, 0 failed; the two pre-existing skips require opt-in hosted access configurations |

The new browser checks cover EN/ES, keyboard stage selection, page reload, no-project access, unchanged project state, 1440px/390px layout and map-scoped WCAG A/AA automated checks. Spec Builder checks focus/scroll and screen insets; Test Plan Generator additionally checks reversible-example restoration. The final map was visually inspected in both applications. Automated accessibility checks do not substitute for a full assistive-technology audit.

Spec Builder's database-backed verification used an isolated migrated/seeded SQLite database and a single Vitest worker, avoiding concurrent changes to the existing shared demo fixture. No assertions were disabled. Model calls were disabled in the production demo browser servers. No Render deployment was performed; the repositories remain ready for the owner's manual deployment.

The previous release commits are `77e0cba` in Spec Builder and `92e5146` in Test Plan Generator. This change is isolated from canonical data and has no database migration, so its dedicated commit can be reverted without altering stored projects.

## Wording correction: interview context and real actions

The sala de diseño block is a static account of the 22 October interview, with a timestamp and an explicit distinction from implemented PoC functionality. It has no action button. The document handoff heading now describes a manual artifact transfer, and participant descriptions state that staffing depends on the initiative; QA Coach is qualified as “when assigned,” consistent with Testing interview paragraphs 2418–2423. The Spec Builder action uses “Continue with BRD/PRD” because its existing destination depends on whether a draft exists. No integration, assignment, approval or workflow behavior was added.

Validation for this correction: `pnpm verify` passed in both repositories (697 tests in Spec Builder; 702 in Test Plan Generator, plus lint, typecheck, evaluation and production build). The three focused SDLC browser tests passed against each production build, including both interface languages, keyboard navigation, mobile layout and the absence of misleading actions in the interview context. The full browser suites were not repeated for this copy and control-removal correction.
