# BBVA México local visual preview

This branch is a local visual preview for Spec Builder. It does not change canonical BRDs, project data, routes, AI providers, evidence, workflow rules or approval/export authority. The initial review ran locally before the release; see `BBVA_RELEASE_ROLLBACK.md` for publishing and rollback references.

`components/BbvaLogo.tsx` uses the supplied transparent PNG at `public/bbva-wordmark.png` (3840 × 1151 px; SHA-256 `1f5c31b72ee12de27c95f4618b9104b30e5f4a405698b34487aba9d93e5b48d8`). The application header renders the asset at 26 px high with its original proportions and 26 px separation from the product title, without recoloring or redrawing it. `app/bbva-tokens.css` is the central palette, font, spacing and radius definition. Existing global and component styles now reference those tokens; `app/bbva-theme.css` applies the white header/sidebar, action-blue navigation indicator, square panels and tables, 8 px controls and small cards, and 16 px large cards and dialogs. Primary actions use action blue with white text and navy pressed states. Status labels retain their text and add an icon; critical findings also retain an explicit red border.

Benton Sans BBVA and Tiempos Headline are proprietary fonts. No font files are bundled or downloaded. The preview uses installed licensed copies when available, with Helvetica/Arial and Georgia/Times fallbacks. Only page `h1` headings use the headline family; other headings, labels and content use the body family. BBVA warning gold remains an accent; normal warning text uses the darker `--bbva-warning-ink` token to maintain AA contrast on the warning background.

The separate demonstration entry screen is explicitly a mock, not authentication. Its sample account does not change server roles, QA/BA decisions or API permissions. The interface selector stays accessible with an offscreen label and aligns with the name-and-role control and account menu. The displayed sample name `simple` is a demo identity, not a new approval actor. Existing create/view BRD actions remain in the project context bar.

Focused browser checks inspect the computed palette, original logo aspect ratio, header alignment at 1440 and 1280 px, icon-plus-text statuses, critical borders, control/panel radii, mobile navigation, accessibility and unchanged synthetic project content. PNG previews are saved under ignored `output/playwright/bbva-preview/`. Deterministic local checks do not establish the fidelity of proprietary fonts that are not installed or a live model's output quality.

## Verification and local access

Preview: [http://127.0.0.1:4100](http://127.0.0.1:4100). Use `simple` as both username and password. The non-secret marker only enters the client demonstration; underlying APIs and human approval requirements are unchanged.

Lint, type checking, all 382 unit/integration tests, all 10 evaluation cases and the production build passed. The complete browser suite passed all 34 scenarios. After the final one-property panel-radius correction, the production build and all three focused desktop/mobile visual scenarios passed again. The mobile badge overflow found during verification was corrected by wrapping the summary badges, without hiding page overflow or changing navigation behavior. Tests used a separate migrated, seeded local database and made no live-model calls.

The initial previews used local databases. The subsequent release is tracked by `bbva-ui-20261026`; see `BBVA_RELEASE_ROLLBACK.md` for rollback and hosted verification.

The check results above record the initial local preview pass. Final verification and deployment of the polished PNG-based candidate remain pending; see [release and rollback preparation](BBVA_RELEASE_ROLLBACK.md).
