---
name: verify-use-history
description: Exhaustively checks undo/redo, coalescing, history bounds, and React 19 StrictMode invariants directly against the real src/utils/useHistory.ts hook. Use when changing src/utils/useHistory.ts, how src/App.tsx invokes setPages/undo/redo, or React StrictMode mounting in src/main.tsx.
---

# Verify `useHistory` (Undo/Redo State Machine)

This skill runs an exhaustive bounded state-space checker directly against the **real** [src/utils/useHistory.ts](../../../src/utils/useHistory.ts) module (no hand-translated model) using Node and the repository's bundled TypeScript compiler (`node_modules/typescript`).

## Coverage & Sync Record

- **Covered files & functions:**
  - `src/utils/useHistory.ts` (`useHistory`: `set`, `undo`, `redo`, `canUndo`, `canRedo`, `MAX_HISTORY`, `COALESCE_WINDOW_MS`)
  - Consumer context verified against: `src/App.tsx` (lines calling `useHistory` / `setPages` with functional updaters and `coalesceKey`), `src/main.tsx` (`<StrictMode>`)
- **Last confirmed sync commit:** `734d48f16a516cbbcb6eef7dab469ae313d38090`
- **When to run:** Run whenever a change touches `src/utils/useHistory.ts`, changes `MAX_HISTORY` or `COALESCE_WINDOW_MS`, adds or modifies how `src/App.tsx` calls `setPages`/`undo`/`redo`, or changes `<StrictMode>` mounting in `src/main.tsx`.
- **Sync rule:** Move the sync commit hash above forward **only** after confirming that the checker's actions, constants (`MAX_HISTORY`, `COALESCE_WINDOW_MS`), and properties still accurately describe the code at the new commit.

## Properties Checked

| ID | Plain-language promise | Harm if broken |
| --- | --- | --- |
| `P1_EditAfterUndoClearsFuture` | Any `set(...)` clears future history so `redo()` cannot overwrite the new edit. | Pressing Redo after Undo + a new edit silently discards the new edit and restores the old branch. |
| `P2_EditIsUndoable` | Every state-changing `set(...)` leaves `canUndo=true` and `undo()` restores the prior state (or the start of a coalesced burst). | Hitting Undo after an edit either does nothing or skips over the previous state, losing work. |
| `P3_UndoRedoRoundTrip` | Whenever `canUndo` is `true`, `undo()` changes state, sets `canRedo=true`, and `redo()` restores the exact prior state. | Undo followed by Redo leaves the document in a different state instead of canceling the Undo. |
| `P4_StrictModeParity` | Running under React 19 `<StrictMode>` (each `setState` updater invoked twice with the same `prev`) matches single-call production mode. | Development mode (where `src/main.tsx` wraps `<App />` in `<StrictMode>`) diverges from production by duplicating entries or dropping undo steps. |
| `P5_HistoryBounded` | After 40 distinct non-coalesced edits, undo stops after at most `MAX_HISTORY` (30) steps with `canUndo=false`. | Unbounded history retains arbitrary numbers of full page snapshots in memory. |
| `P6_NoOpPreservesHistory` | A no-op `set(prev => prev)` leaves state, `canUndo`, `canRedo`, undo/redo stacks, and coalescing untouched (including 29 real edits + 5 no-ops keeping state `0`). | No-op guards in `App.tsx` insert ghost undo steps, wipe redo history, evict real entries, or leave `canUndo`/`canRedo` stale after React's `Object.is` bailout. |
| `P7_EmptyUndoRedoPreservesCoalesce` | Calling `undo()` on an empty past stack or `redo()` on an empty future stack does not reset the active coalescing window. | An accidental empty `Ctrl+Shift+Z`/`Ctrl+Y` or `redo()` splits a single 600ms editing burst into separate undo steps. |
| `P8_FlagsMatchCommittedState` | Committed `canUndo`/`canRedo` match the real stacks even when state returns to its previous value (`coalesce 0 -> 1 -> 0 -> undo()`, or `batch(set(1), undo())`). | React bails out on `Object.is(next, prev)`, leaving Undo/Redo buttons stuck in the wrong enabled state. |
| `P9_KeyboardIgnoresAltGr` | `Ctrl+Alt+Z` (`AltGr+Z`) neither triggers `undo()` nor calls `preventDefault()`, while `Ctrl+Z` still undoes. | Typing characters with `AltGr+Z` unexpectedly undoes edits and swallows the keystroke. |

## How to Run

Run from the repository root:

```bash
node .agents/skills/verify-use-history/scripts/check-use-history.mjs
```

Optional flags:

- `--depth <1..7>` (default `4`): maximum action sequence length for exhaustive BFS over `[set, noop, set:k1, set:k2, wait, undo, redo]`. Use `--depth 5` for a deeper sweep.
- `--file <path>`: verify an alternate `.ts` file exporting `useHistory` (useful for testing a fix or a broken variant before editing `src/utils/useHistory.ts`).
- `--json`: emit structured JSON output.

Exit code `0` means all checked properties held within the stated scope; exit code `1` means at least one property was violated and the shortest counterexample was printed.

## Why This Tool

No standalone model checker or SMT verifier (Java/TLC, Z3, Lean) is installed in this repo or required by developers. This Node-based explicit-state BFS checker:

- Requires zero extra installs (uses Node + `node_modules/typescript`).
- Executes the real `src/utils/useHistory.ts` source directly instead of a hand-maintained model that could drift.
- Checks every action order up to the bound (not just hand-picked examples).

## Scope & Honest Limitations

- **Verified:** All sequences of length ≤ `--depth` (default 4: 2,800 sequences) over single-key non-coalesced `set`, no-op `set(prev => prev)`, two distinct `coalesceKey` values (`titleFontSize`, `bgColor`), a `600ms` clock step crossing `COALESCE_WINDOW_MS`, `undo`, and `redo` (with React `Object.is` bailout and batching simulated in `setState`), plus a 40-edit bound test (`P5`), a 29-edit + 5-no-op eviction test (`P6`), coalesced/batched `canUndo`/`canRedo` flag parity (`P8`), and `Ctrl+Alt+Z` vs `Ctrl+Z` keyboard shortcut checks (`P9`).
- **Not verified:**
  - DOM keyboard shortcut filtering (`INPUT` / `TEXTAREA` / `SELECT` / `isContentEditable` in `useEffect`).
  - Arbitrary multi-call React render batching sequences beyond the targeted `batch(set(1), undo())` case in `P8`.
  - Deep object reference mutations or memory usage of `MockupPage[]` snapshots.
  - Sequences longer than `--depth` (use `--depth 5` or higher if a suspected bug needs longer chains).
  - Non-functional `set(directValue)` calls (though `src/App.tsx` uses functional updaters everywhere).

## Reading a Failure: Real Bug vs. Modeling Error

1. Replay the printed `Shortest counterexample` by hand against `src/utils/useHistory.ts` (read `commit`, `set`, `undo`, `redo`, and `stateRef` / `pastRef` / `futureRef`).
2. Check whether `src/utils/useHistory.ts` changed how it uses React hooks (`useState`, `useRef`, `useCallback`, `useEffect`), `Date.now()`, or its constants (`MAX_HISTORY`, `COALESCE_WINDOW_MS`). If so, update the minimal hook runtime or constants in `scripts/check-use-history.mjs` first so the harness stays true to the code.
3. If the counterexample genuinely reproduces in the code's own logic (or under `<StrictMode>`), treat it as a **real finding**. Do not weaken the property or harness to make it pass.
4. When intentionally changing `useHistory`'s contract (for example, changing `MAX_HISTORY` or `COALESCE_WINDOW_MS`), update both `scripts/check-use-history.mjs` and the tables above, rerun the checker, and only then update the sync commit hash. Keep non-monotonic return-to-prior-value cases (`P8`) when editing the generator, because monotonic `nextVer` sequences cannot trigger `Object.is` bailouts on `undo()`. Keep the `e.altKey` check (`P9`) whenever changing keyboard shortcut conditions.

## Resolved Findings (fixed in `734d48f16a516cbbcb6eef7dab469ae313d38090`)

At commit `eb23f392d3f7fe4136fe4a6c6eb34d47113cd1af`, `src/utils/useHistory.ts` failed `P1`–`P4`, `P6`–`P9` (specifically `skipRecordRef` leaking from `undo()`/`redo()` into `set()`, ref mutations inside `setState` updaters under React 19 `<StrictMode>`, missing `Object.is(next, prev)` guard on no-op `set()`, resetting coalesce refs before empty-stack returns, deriving `canUndo`/`canRedo` from refs across `Object.is` bailouts, and handling `Ctrl+Alt+Z`).

At sync commit `734d48f16a516cbbcb6eef7dab469ae313d38090`, all 9 properties (`P1`–`P9`) pass at `--depth 4` (2,800 sequences + bound, no-op eviction, coalesced/batched flag parity, and `AltGr` keyboard checks).
