# Settings and execution mode

The server defaults to demo unless `DEMO_MODE=false`. The published environment can therefore be live while a prepared BRD example is offline. A prepared example is identified by its server-created ID and audit marker, not its displayed project name, role selection or presentation toggle.

Provider and execution mode are server-managed. The Settings view previously represented these values using read-only radios and a disabled provider dropdown; they looked like editable controls. They are now informational cards and a definition list, with a clear explanation for prepared examples. The model label reports a recorded live run rather than implying it is the current configured model; old fixture runs are excluded in live mode.

Section links navigate to real panels. The view points to the existing new-project setup, new-version workflow and header preferences. Setup creates a new project; it is not an editor for the current project's canonical metadata. No new server configuration mutation or live-model activation path is added. The shared prepared-example predicate retains the existing server decision unchanged.

Validation on 5 November 2026: `pnpm verify` passed all 640 tests, 10 deterministic evaluations, lint, strict type checking and production build. The full production E2E suite passed 71/71. After a narrow-screen layout adjustment, the production build and all 5 affected settings/layout E2E cases passed again (including English, Spanish, reload and mobile layout). No live model calls or deployment were performed.
