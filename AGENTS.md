# AGENTS.md

Rules paired with what enforces them. Update this table whenever a recurring mistake is fixed.

| Rule | Enforced by |
| --- | --- |
| Validate `localStorage` JSON structurally at the read boundary, use lazy `useState(() => ...)`, and never validate enum keys with `in` (use `Object.hasOwn` or `Set.has`). | `npm run check:invariants` (`scripts/check-invariants.mjs`: `storage.*`) + CI (`.github/workflows/playwright.yml`) |
| Keep `CanvasViewport` mounted (CSS-hidden on `privacy`) so Fabric stays bound, and re-run icon canvas redraw on `activeTool` switch. | `npm run check:invariants` (`mount.*`) + CI |
| Export screenshots with `StaticCanvas`, avoid duplicate `exportCanvas.renderAll()` after `updateCanvas(..., 'export')`, and dispose inside `finally`. | `npm run check:invariants` (`export.*`) + CI |
| Keep `Info.plist` / `AndroidManifest.xml` identifiers separate from Chinese labels, escape XML special chars, and escape every hyphen before another hyphen (`-(?=-)`). | `npm run check:invariants` (`xml.*`) + CI |
| Flush debounced `localStorage` drafts synchronously on unmount without `mountedRef` guards that break under React 19 `<StrictMode>` (compare against `lastSaved*Ref`). | `npm run check:invariants` (`flush.*`) + CI |
| Keep `useHistory` safe under React 19 `<StrictMode>`, no-ops, `Object.is` bailouts, bounds, and `AltGr`. | `npm run check:invariants` (`.agents/skills/verify-use-history/scripts/check-use-history.mjs`) + CI |
| Use non-passive native wheel listeners when preventing scroll on canvas/icon previews. | Playwright E2E (`tests/mockup-app.spec.ts`) + CI |
| Follow React Hook rules and keep zero lint/type errors in `src/`. | `npx oxlint src/` and `npx tsc -p tsconfig.app.json --noEmit` |
| Check revision and commit assets and page references atomically. Keep image bytes out of text-only updates. | Playwright (`tests/project.spec.ts`) |
| Undo a batch import or removal as one operation across devices, pages and assets. | Playwright (`tests/screenshot-editor.spec.ts`) |
| Abort screenshot export when an asset fails to render. | Playwright (`tests/export.spec.ts`) |
| Only acknowledge successful icon and compliance writes. | Playwright (`tests/drafts.spec.ts`) |
| Reuse empty starter slots after applying templates, export physical pixels on high-DPI displays, and preserve current edits through backup and project switches. | Playwright (`tests/release.spec.ts`) |
| Keep incomplete documents in preview and flush the questionnaire before opening the project workbench. | Playwright (`tests/release.spec.ts`) |
| Preserve failed questionnaire writes for backup, retry partial saves, exclude mobile materials from web bundles and trap focus within visible controls. | Playwright (`tests/release.spec.ts`) |

## Commands

- Fast invariant checks (runs locally and in CI): `npm run check:invariants`
- Type check and build: `npm run build`
- Lint source: `npx oxlint src/`
- E2E suite: `npm run test:e2e`
