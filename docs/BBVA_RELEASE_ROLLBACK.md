# BBVA visual release / rollback preparation

Status: verified release candidate, 26 October 2026. The release is identified by the Git tag `bbva-ui-20261026`. Confirm its exact commit at the hosted health endpoint before considering deployment complete.

## Confirmed baseline

| Application | Hosted address | Pre-release commit |
| --- | --- | --- |
| Spec Builder | https://www.specbuilder.xyz/ | `bef3b4a25badc1bed8f2b6088d99cd673af322ad` |
| Test Plan Generator | https://test-plan-generator.onrender.com/ | `3cf6a5c52492571687bbebad0ba576830c3040d6` |

The live health responses and read-only `origin/main` checks matched these commits on 26 October. Both local preview branches, `codex/bbva-local-preview`, start at their corresponding baseline. Local `main` branches are older; do not use them as release or rollback references. Recheck remote and live commits immediately before publishing.

The safety tag `pre-bbva-ui-20261026` preserves the exact baseline commit in each repository. Preserve the full baseline SHAs independently of the tag.

Spec Builder's Render service ID is `srv-d9gpttbeo5us73cjfae0`. Capture its current successful deployment ID, and verify it matches the Spec Builder baseline above, before releasing.

## Release steps

1. Complete repository lint, type checking, unit tests, evaluation, production build and browser checks for the final candidate. Review the login, bilingual interface, supplied PNG and desktop/mobile layout.
2. Keep existing SQLite data and controlled provenance/exchange archives in place. This release adds no schema migrations. Retain existing operational backups; do not seed, reset or replace hosted data.
3. Preserve the baseline reference, publish the reviewed candidate through the repository's normal review process and record the resulting commit. Inspect the Render service's current linked branch and auto-deploy setting before triggering deployment.
4. Deploy that exact reviewed commit. If a matching automatic deployment has already started, verify that deployment instead of creating a duplicate. Render supports selecting a specific commit for a manual deployment; selecting a SHA in the dashboard disables auto-deploys until re-enabled. See [Render deployment controls](https://render.com/docs/deploys).
5. Verify `/api/health` reports the released commit, then check the demonstration entry/exit, language selection, dashboard, source/evidence views, BRD intake and human approval/export behavior. Record the successful deployment ID and verification outcome here.

The candidate changes presentation, display copy, the client demonstration entrance and corresponding checks. There are no database/schema migrations, provider changes or workflow/approval changes. Keep existing environment settings and persistent storage. Do not reapply Blueprint defaults merely to publish this visual change.

## Rollback steps

In the Render service's deployment history, select the successful pre-release deployment matching `bef3b4a25badc1bed8f2b6088d99cd673af322ad` and choose **Rollback**. Render reuses the retained build artifact; if it is unavailable, manually deploy that exact baseline commit instead. Dashboard rollback disables automatic deployments; inspect that setting before a later release. See [Render rollback behavior](https://render.com/docs/rollbacks).

Verify the health commit and essential workflow after rollback. Record the rollback deployment ID and reason. A code rollback retains the current persistent disk, projects, decisions and archives; it does not restore an earlier database. No schema reversal is required for this visual candidate. Never reset or seed the disk to undo a visual release. The disk-backed service can have brief restart downtime during deployment. See [persistent disk deployment behavior](https://render.com/docs/disks).

Test Plan Generator is a separate service and release. If both applications need rollback, repeat the same procedure there using its own baseline commit; reverting one service does not change the other.

## Release record

- Final candidate commit: resolve `bbva-ui-20261026` in this repository.
- Final verification: lint, TypeScript, 384 unit/integration tests, 10 deterministic evaluations, production build and 36 browser scenarios passed.
- Pre-release Render deployment: locate the exact baseline commit above in the service history; its SHA is the fallback deployment reference.
- Released Render deployment ID: record from Render after deploying the release tag.
- Hosted acceptance: health commit must match the release tag; verify entry/exit, both languages and retained project records.
