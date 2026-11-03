# Analysis export fonts

`LiberationSans-Regular.ttf` and `LiberationSans-Bold.ttf` are unchanged Liberation Sans font files distributed in the PDF.js standard font bundle. Their SIL Open Font License 1.1 and copyright notices are in `LICENSE`.

The server embeds a subset in each analysis PDF so Spanish accents, punctuation, Greek and Cyrillic technical text do not depend on fonts installed on Render. Unsupported glyphs cause an explicit error; the exporter never silently substitutes or removes source characters. DOCX preserves Unicode text and declares Liberation Sans, with the document reader's normal font fallback.

PDF generation uses pinned `pdf-lib@1.17.1` and `@pdf-lib/fontkit@1.1.1`. They are pure JavaScript dependencies, compatible with the existing Node 22 Alpine deployment, without Chromium, native packages, an external service or additional model calls. This narrow addition is necessary because the existing `pdf-parse` package only reads PDFs. Both formats consume the same deterministic `AnalysisDocument` block stream; neither changes the canonical project.
