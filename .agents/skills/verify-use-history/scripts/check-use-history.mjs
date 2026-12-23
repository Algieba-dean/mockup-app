#!/usr/bin/env node
/**
 * Exhaustive bounded state-space checker for src/utils/useHistory.ts.
 *
 * Loads and executes the REAL src/utils/useHistory.ts source code (transpiled
 * in memory via the repository's bundled TypeScript compiler) inside a minimal
 * React hook runtime supporting both:
 *   - production mode (each setState updater runs once)
 *   - strict mode (each setState updater runs twice, matching <StrictMode> in src/main.tsx)
 *
 * Explores every sequence of actions up to MAX_DEPTH via BFS and reports the
 * shortest counterexample for each violated property.
 *
 * Usage:
 *   node .agents/skills/verify-use-history/scripts/check-use-history.mjs
 *   node .agents/skills/verify-use-history/scripts/check-use-history.mjs --file path/to/variant.ts
 *   node .agents/skills/verify-use-history/scripts/check-use-history.mjs --depth 5 --json
 */

import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../../../..');
const ts = require(path.join(repoRoot, 'node_modules/typescript'));

const DEFAULT_TARGET = path.join(repoRoot, 'src/utils/useHistory.ts');
const MAX_HISTORY = 30;
const COALESCE_WINDOW_MS = 600;

function parseArgs(argv) {
  const opts = { file: DEFAULT_TARGET, depth: 4, json: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--file' && argv[i + 1]) opts.file = path.resolve(argv[++i]);
    else if (argv[i] === '--depth' && argv[i + 1]) opts.depth = Number(argv[++i]);
    else if (argv[i] === '--json') opts.json = true;
    else {
      console.error(`Unknown argument: ${argv[i]}`);
      process.exit(2);
    }
  }
  if (!Number.isInteger(opts.depth) || opts.depth < 1 || opts.depth > 7) {
    console.error('--depth must be an integer between 1 and 7');
    process.exit(2);
  }
  return opts;
}

/**
 * Compile and load useHistory from the given .ts file with a controllable fake clock
 * and a faithful React hook runtime.
 */
function loadUseHistory(filePath) {
  const source = fs.readFileSync(filePath, 'utf8');
  const { outputText, diagnostics } = ts.transpileModule(source, {
    fileName: filePath,
    reportDiagnostics: true,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
      isolatedModules: true,
    },
  });
  if (diagnostics && diagnostics.length > 0) {
    const msgs = diagnostics.map((d) => ts.flattenDiagnosticMessageText(d.messageText, '\n'));
    throw new Error(`TypeScript transpile errors in ${filePath}:\n${msgs.join('\n')}`);
  }

  let currentRuntime = null;
  let activeListeners = [];
  const fakeReact = {
    useState(initial) {
      return currentRuntime.useState(initial);
    },
    useRef(initial) {
      return currentRuntime.useRef(initial);
    },
    useCallback(fn) {
      return currentRuntime.useCallback(fn);
    },
    useEffect(fn) {
      return currentRuntime.useEffect(fn);
    },
  };

  let fakeNow = 1000;
  const FakeDate = class extends Date {
    constructor(...args) {
      super(...args);
    }
    static now() {
      return fakeNow;
    }
  };

  const mod = { exports: {} };
  const sandbox = {
    module: mod,
    exports: mod.exports,
    require: (id) => {
      if (id === 'react') return fakeReact;
      throw new Error(`Unexpected require inside useHistory: ${id}`);
    },
    Date: FakeDate,
    window: {
      addEventListener(type, fn) {
        if (type === 'keydown') activeListeners.push(fn);
      },
      removeEventListener(type, fn) {
        if (type === 'keydown') activeListeners = activeListeners.filter((l) => l !== fn);
      },
    },
    console,
  };
  vm.runInNewContext(outputText, sandbox, { filename: filePath });

  if (typeof mod.exports.useHistory !== 'function') {
    throw new Error(`${filePath} does not export function useHistory`);
  }

  function createSession({ strictMode = false, initial = 0, isEnabled = false } = {}) {
    const slots = [];
    let cursor = 0;
    let hookResult = null;
    const startTime = 1000;
    let clock = startTime;
    let batching = false;
    let queuedUpdates = [];
    let effects = [];
    let listeners = [];

    function flushQueue() {
      if (queuedUpdates.length === 0) return;
      const pending = queuedUpdates;
      queuedUpdates = [];
      let changed = false;
      for (const { slot, updater } of pending) {
        const prev = slot.value;
        const compute = () => (typeof updater === 'function' ? updater(prev) : updater);
        const next = strictMode ? (compute(), compute()) : compute();
        if (!Object.is(next, prev)) {
          slot.value = next;
          changed = true;
        }
      }
      if (changed) mountOrRender();
    }

    function mountOrRender() {
      fakeNow = clock;
      cursor = 0;
      effects = [];
      currentRuntime = runtime;
      try {
        hookResult = mod.exports.useHistory(initial, isEnabled);
      } finally {
        currentRuntime = null;
      }
      if (isEnabled) {
        listeners = [];
        activeListeners = listeners;
        for (const fn of effects) fn();
      }
      return hookResult;
    }

    const runtime = {
      useState(init) {
        const idx = cursor++;
        if (slots.length <= idx) {
          const initialValue = typeof init === 'function' ? init() : init;
          slots.push({ kind: 'state', value: initialValue });
        }
        const slot = slots[idx];
        const setState = (updater) => {
          fakeNow = clock;
          queuedUpdates.push({ slot, updater });
          if (!batching) flushQueue();
        };
        return [slot.value, setState];
      },
      useRef(init) {
        const idx = cursor++;
        if (slots.length <= idx) {
          slots.push({ kind: 'ref', ref: { current: init } });
        }
        return slots[idx].ref;
      },
      useCallback(fn) {
        const idx = cursor++;
        slots[idx] = { kind: 'cb', fn };
        return fn;
      },
      useEffect(fn) {
        effects.push(fn);
      },
    };

    mountOrRender();

    let nextVersion = initial + 1;
    function step(action) {
      fakeNow = clock;
      if (action === 'set') {
        const val = nextVersion++;
        hookResult.set(() => val);
      } else if (action === 'noop') {
        hookResult.set((prev) => prev);
      } else if (action === 'set:k1') {
        const val = nextVersion++;
        hookResult.set(() => val, { coalesceKey: 'titleFontSize' });
      } else if (action === 'set:k2') {
        const val = nextVersion++;
        hookResult.set(() => val, { coalesceKey: 'bgColor' });
      } else if (action === 'wait') {
        clock += COALESCE_WINDOW_MS;
      } else if (action === 'undo') {
        hookResult.undo();
      } else if (action === 'redo') {
        hookResult.redo();
      } else {
        throw new Error(`Unknown action: ${action}`);
      }
      return snapshot();
    }

    function snapshot() {
      return {
        state: hookResult.state,
        canUndo: hookResult.canUndo,
        canRedo: hookResult.canRedo,
        clockOffset: clock - startTime,
      };
    }

    function drainUndo() {
      const states = [hookResult.state];
      for (let i = 0; i < MAX_HISTORY + 15; i++) {
        if (!hookResult.canUndo) break;
        const prev = hookResult.state;
        hookResult.undo();
        if (hookResult.state === prev) break;
        states.push(hookResult.state);
      }
      return { states, canUndoAfter: hookResult.canUndo };
    }

    function forceRerender() {
      mountOrRender();
      return snapshot();
    }

    function setValue(val, options) {
      fakeNow = clock;
      hookResult.set(val, options);
      return snapshot();
    }

    function batch(fn) {
      batching = true;
      try {
        fn();
      } finally {
        batching = false;
        flushQueue();
      }
      return snapshot();
    }

    function dispatchKey(event) {
      let prevented = false;
      const ev = {
        ctrlKey: false,
        metaKey: false,
        shiftKey: false,
        altKey: false,
        target: { tagName: 'DIV', isContentEditable: false },
        preventDefault() {
          prevented = true;
        },
        ...event,
      };
      for (const listener of listeners) listener(ev);
      return { prevented, ...snapshot() };
    }

    return { step, snapshot, drainUndo, forceRerender, setValue, batch, dispatchKey };
  }

  return { createSession };
}

/**
 * Simple reference model of the expected undo/redo contract.
 * Tracks past stack, current state, future stack, last coalesce key/time.
 */
function refInit() {
  return { past: [], state: 0, future: [], nextVer: 1, clock: 0, lastKey: null, lastTime: null };
}

function refStep(r, action) {
  const past = r.past.slice();
  const future = r.future.slice();
  let { state, nextVer, clock, lastKey, lastTime } = r;

  if (action === 'set' || action === 'set:k1' || action === 'set:k2') {
    const key = action === 'set' ? null : action === 'set:k1' ? 'titleFontSize' : 'bgColor';
    const next = nextVer++;
    const shouldCoalesce =
      key !== null &&
      key === lastKey &&
      lastTime !== null &&
      clock - lastTime < COALESCE_WINDOW_MS &&
      past.length > 0;
    if (!shouldCoalesce) {
      past.push(state);
      if (past.length > MAX_HISTORY) past.shift();
    }
    return { past, state: next, future: [], nextVer, clock, lastKey: key, lastTime: clock };
  }
  if (action === 'noop') {
    return { past, state, future, nextVer, clock, lastKey, lastTime };
  }
  if (action === 'wait') {
    return { past, state, future, nextVer, clock: clock + COALESCE_WINDOW_MS, lastKey, lastTime };
  }
  if (action === 'undo') {
    if (past.length === 0) return { past, state, future, nextVer, clock, lastKey, lastTime };
    const prev = past.pop();
    future.push(state);
    return { past, state: prev, future, nextVer, clock, lastKey: null, lastTime: null };
  }
  if (action === 'redo') {
    if (future.length === 0) return { past, state, future, nextVer, clock, lastKey, lastTime };
    const next = future.pop();
    past.push(state);
    return { past, state: next, future, nextVer, clock, lastKey: null, lastTime: null };
  }
  throw new Error(`Unknown action: ${action}`);
}

const ACTIONS = ['set', 'noop', 'set:k1', 'set:k2', 'wait', 'undo', 'redo'];

function replay(createSession, trace, strictMode) {
  const s = createSession({ strictMode, initial: 0 });
  const states = [s.snapshot()];
  for (const a of trace) {
    states.push(s.step(a));
  }
  return { session: s, states };
}

function formatTrace(trace) {
  const label = {
    set: 'set(v)',
    noop: 'set(prev => prev)',
    'set:k1': "set(v, { coalesceKey: 'titleFontSize' })",
    'set:k2': "set(v, { coalesceKey: 'bgColor' })",
    wait: 'advanceClock(600ms)',
    undo: 'undo()',
    redo: 'redo()',
  };
  return trace.map((a) => label[a] || a).join(' -> ');
}

function runVerification({ file, depth }) {
  const { createSession } = loadUseHistory(file);
  const findings = {};

  function record(id, description, harm, trace, detail) {
    if (!findings[id]) {
      findings[id] = { id, description, harm, trace, formattedTrace: formatTrace(trace), detail };
    }
  }

  // BFS over all action sequences up to `depth`.
  // Wait is omitted when it would be the first or last redundant action only for pruning identical histories?
  // No — keep it fully exhaustive for depth <= 5 (6^5 = 7776 max leaves, finishes in < 1s).
  let sequencesChecked = 0;
  const queue = [[]];

  while (queue.length > 0) {
    const trace = queue.shift();
    if (trace.length > 0) {
      sequencesChecked++;
      const last = trace[trace.length - 1];
      const refBefore = trace.slice(0, -1).reduce(refStep, refInit());
      const refAfter = refStep(refBefore, last);

      const prod = replay(createSession, trace, false);
      const prodBefore = prod.states[prod.states.length - 2];
      const prodAfter = prod.states[prod.states.length - 1];

      // P1: EditAfterUndoClearsFuture (any set clears redo stack and redo is a no-op)
      if (!findings.P1 && last.startsWith('set')) {
        const afterRedo = prod.session.step('redo');
        if (prodAfter.canRedo || afterRedo.state !== prodAfter.state) {
          record(
            'P1_EditAfterUndoClearsFuture',
            'Any set(...) clears future history so redo() cannot overwrite the new edit.',
            'Pressing Redo after an Undo + new edit silently discards the new edit and restores the old branch.',
            trace,
            `after ${last}: state=${prodAfter.state}, canRedo=${prodAfter.canRedo}; calling redo() produced state=${afterRedo.state} (expected ${prodAfter.state}, canRedo=false)`
          );
          findings.P1 = findings.P1_EditAfterUndoClearsFuture;
        }
      }

      // P2: EditIsUndoable (after any set that changed state, undo restores reference undo target)
      if (!findings.P2 && last.startsWith('set')) {
        const expectedUndoTarget = refAfter.past[refAfter.past.length - 1];
        const prodCheck = replay(createSession, trace, false);
        const beforeUndo = prodCheck.states[prodCheck.states.length - 1];
        const afterUndo = prodCheck.session.step('undo');
        if (!beforeUndo.canUndo || afterUndo.state !== expectedUndoTarget) {
          record(
            'P2_EditIsUndoable',
            'Every state-changing set(...) leaves canUndo=true and undo() restores the state before that edit (or coalesced burst).',
            'Hitting Undo after an edit either does nothing or skips over the previous state, losing work from history.',
            trace,
            `after ${last}: state=${beforeUndo.state}, canUndo=${beforeUndo.canUndo}; undo() produced state=${afterUndo.state} (expected ${expectedUndoTarget})`
          );
          findings.P2 = findings.P2_EditIsUndoable;
        }
      }

      // P3: UndoRedoRoundTrip (whenever canUndo is true, undo() then redo() returns exact state)
      if (!findings.P3 && prodAfter.canUndo) {
        const check = replay(createSession, trace, false);
        const s0 = check.states[check.states.length - 1].state;
        const s1 = check.session.step('undo');
        const s2 = check.session.step('redo');
        if (s1.state === s0 || !s1.canRedo || s2.state !== s0) {
          record(
            'P3_UndoRedoRoundTrip',
            'When canUndo is true, undo() changes state, sets canRedo=true, and redo() restores the exact prior state.',
            'Undo followed by Redo leaves the document in a different state instead of canceling the Undo.',
            trace,
            `starting at state=${s0} (canUndo=true): undo() -> state=${s1.state}, canRedo=${s1.canRedo}; redo() -> state=${s2.state} (expected ${s0})`
          );
          findings.P3 = findings.P3_UndoRedoRoundTrip;
        }
      }

      // P4: StrictModeParity (React 19 <StrictMode> double-updater invocation matches production)
      if (!findings.P4) {
        const strict = replay(createSession, trace, true);
        const strictAfter = strict.states[strict.states.length - 1];
        const prodDrain = replay(createSession, trace, false).session.drainUndo();
        const strictDrain = strict.session.drainUndo();
        const mismatch =
          strictAfter.state !== prodAfter.state ||
          strictAfter.canUndo !== prodAfter.canUndo ||
          strictAfter.canRedo !== prodAfter.canRedo ||
          prodDrain.states.join(',') !== strictDrain.states.join(',');
        if (mismatch) {
          record(
            'P4_StrictModeParity',
            'React 19 <StrictMode> double-invocation of setState updaters produces identical state and undo history to single-call production mode.',
            'In dev mode (src/main.tsx wraps <App /> in <StrictMode>), edits/undo/redo diverge from production (e.g., duplicate entries or skipped states).',
            trace,
            `prod: state=${prodAfter.state}, canUndo=${prodAfter.canUndo}, canRedo=${prodAfter.canRedo}, undoChain=[${prodDrain.states.join(',')}]; strict: state=${strictAfter.state}, canUndo=${strictAfter.canUndo}, canRedo=${strictAfter.canRedo}, undoChain=[${strictDrain.states.join(',')}]`
          );
          findings.P4 = findings.P4_StrictModeParity;
        }
      }

      // P6: NoOpPreservesHistory (set(prev => prev) leaves observable state, flags, undo/redo stacks, and coalescing unchanged)
      if (!findings.P6 && last === 'noop') {
        const afterRerender = prod.session.forceRerender();
        const prodExpected = refAfter;
        const mismatch =
          afterRerender.state !== prodBefore.state ||
          afterRerender.canUndo !== (prodExpected.past.length > 0) ||
          afterRerender.canRedo !== (prodExpected.future.length > 0);
        if (mismatch) {
          record(
            'P6_NoOpPreservesHistory',
            'A no-op set(prev => prev) leaves state, canUndo, canRedo, undo/redo stacks, and coalescing untouched.',
            'No-op updates (such as returning prev in duplicate/reorder guards) insert ghost undo steps, wipe redo history, evict real entries, or leave canUndo/canRedo stale until the next render.',
            trace,
            `before=${JSON.stringify(prodBefore)}, afterRerender=${JSON.stringify(afterRerender)}, expectedCanUndo=${prodExpected.past.length > 0}, expectedCanRedo=${prodExpected.future.length > 0}`
          );
          findings.P6 = findings.P6_NoOpPreservesHistory;
        }
      }

      // P7: EmptyUndoRedoPreservesCoalesce (an empty undo/redo must not break an active coalescing window)
      if (!findings.P7 && (last === 'redo' || last === 'undo')) {
        const wasEmpty = last === 'redo' ? !prodBefore.canRedo : !prodBefore.canUndo;
        const withinWindow =
          refAfter.lastTime !== null &&
          refAfter.clock - refAfter.lastTime < COALESCE_WINDOW_MS;
        if (wasEmpty && refBefore.lastKey !== null && refAfter.lastKey === refBefore.lastKey && withinWindow) {
          const check = replay(createSession, trace, false);
          const beforeBurst = refAfter.past[refAfter.past.length - 1];
          const followAction = refAfter.lastKey === 'titleFontSize' ? 'set:k1' : 'set:k2';
          check.session.step(followAction);
          const afterUndo = check.session.step('undo');
          if (afterUndo.state !== beforeBurst) {
            record(
              'P7_EmptyUndoRedoPreservesCoalesce',
              'Calling undo() on an empty past stack or redo() on an empty future stack does not reset the active coalescing window.',
              'An accidental empty Ctrl+Shift+Z/Ctrl+Y or redo() splits a single 600ms editing burst into separate undo steps.',
              [...trace, followAction, 'undo'],
              `after ${formatTrace(trace)} -> ${followAction} -> undo(): state=${afterUndo.state} (expected ${beforeBurst})`
            );
            findings.P7 = findings.P7_EmptyUndoRedoPreservesCoalesce;
          }
        }
      }

      // Keep internal unused-var guard clean
      void prodBefore;
    }

    if (trace.length < depth) {
      for (const a of ACTIONS) {
        queue.push([...trace, a]);
      }
    }
  }

  // P5: BoundedHistory (MAX_HISTORY = 30 cap holds after 40 distinct non-coalesced edits)
  const boundSession = createSession({ strictMode: false, initial: 0 });
  for (let i = 0; i < MAX_HISTORY + 10; i++) boundSession.step('set');
  const drained = boundSession.drainUndo();
  const undoStepsTaken = drained.states.length - 1;
  if (undoStepsTaken > MAX_HISTORY || drained.canUndoAfter) {
    record(
      'P5_HistoryBounded',
      `After ${MAX_HISTORY + 10} distinct edits, undo stops after at most MAX_HISTORY (${MAX_HISTORY}) steps with canUndo=false.`,
      'Unbounded history retains arbitrary numbers of full page snapshots in memory.',
      Array(MAX_HISTORY + 10).fill('set'),
      `undo took ${undoStepsTaken} steps (max ${MAX_HISTORY}), canUndoAfter=${drained.canUndoAfter}`
    );
    findings.P5 = findings.P5_HistoryBounded;
  }

  // P6 (eviction variant): 29 real edits followed by 5 no-op set(prev => prev) must still preserve state 0.
  if (!findings.P6) {
    const evictSession = createSession({ strictMode: false, initial: 0 });
    for (let i = 0; i < MAX_HISTORY - 1; i++) evictSession.step('set');
    for (let i = 0; i < 5; i++) evictSession.step('noop');
    const evictDrained = evictSession.drainUndo();
    const oldest = evictDrained.states[evictDrained.states.length - 1];
    if (oldest !== 0) {
      record(
        'P6_NoOpPreservesHistory',
        'A no-op set(prev => prev) leaves state, canUndo, canRedo, undo/redo stacks, and coalescing untouched.',
        'No-op updates evict real history entries past MAX_HISTORY.',
        [...Array(MAX_HISTORY - 1).fill('set'), ...Array(5).fill('noop')],
        `oldest reachable state after undo drain=${oldest} (expected 0)`
      );
      findings.P6 = findings.P6_NoOpPreservesHistory;
    }
  }

  // P8: FlagsMatchCommittedState (canUndo/canRedo stay accurate even when Object.is(next, prev) bails out on state value)
  if (!findings.P8) {
    const c = createSession({ strictMode: false, initial: 0 });
    c.setValue(1, { coalesceKey: 'titleFontSize' });
    c.step('set:k1');
    c.setValue(0, { coalesceKey: 'titleFontSize' });
    const afterUndo = c.step('undo');
    const afterRerender = c.forceRerender();
    if (afterUndo.canUndo !== false || afterUndo.canRedo !== true || afterRerender.canUndo !== false || afterRerender.canRedo !== true) {
      record(
        'P8_FlagsMatchCommittedState',
        'Committed canUndo/canRedo match the real undo/redo stacks even when state returns to a previous value.',
        'After dragging a coalesced control away and back to its initial value then pressing Undo (or batching set + undo), React bails out on Object.is and leaves Undo/Redo buttons stuck in the wrong enabled state.',
        ['set:k1', 'set:k1', 'undo'],
        `coalesce 0->1->0 then undo(): committed={state:${afterUndo.state},canUndo:${afterUndo.canUndo},canRedo:${afterUndo.canRedo}}, afterRerender={state:${afterRerender.state},canUndo:${afterRerender.canUndo},canRedo:${afterRerender.canRedo}} (expected canUndo=false, canRedo=true)`
      );
      findings.P8 = findings.P8_FlagsMatchCommittedState;
    }
  }
  if (!findings.P8) {
    const b = createSession({ strictMode: false, initial: 0 });
    const afterBatch = b.batch(() => {
      b.setValue(1);
      b.step('undo');
    });
    if (afterBatch.state !== 0 || afterBatch.canUndo !== false || afterBatch.canRedo !== true) {
      record(
        'P8_FlagsMatchCommittedState',
        'Committed canUndo/canRedo match the real undo/redo stacks even when state returns to a previous value.',
        'Batching set() + undo() in one React tick leaves canRedo=false while redo() still restores the undone edit.',
        ['set', 'undo'],
        `batch(set(1), undo()): committed={state:${afterBatch.state},canUndo:${afterBatch.canUndo},canRedo:${afterBatch.canRedo}} (expected state=0, canUndo=false, canRedo=true)`
      );
      findings.P8 = findings.P8_FlagsMatchCommittedState;
    }
  }

  // P9: KeyboardIgnoresAltGr (Ctrl+Alt+Z must not trigger undo or call preventDefault)
  if (!findings.P9) {
    const k = createSession({ strictMode: false, initial: 0, isEnabled: true });
    k.setValue(1);
    const altResult = k.dispatchKey({ ctrlKey: true, altKey: true, key: 'z' });
    const ctrlResult = k.dispatchKey({ ctrlKey: true, key: 'z' });
    if (altResult.state !== 1 || altResult.prevented !== false || ctrlResult.state !== 0 || ctrlResult.prevented !== true) {
      record(
        'P9_KeyboardIgnoresAltGr',
        'Ctrl+Alt+Z (AltGr+Z) does not trigger undo or call preventDefault(), while Ctrl+Z still undoes.',
        'Typing characters via AltGr+Z unexpectedly undoes work and swallows the keystroke.',
        ['set', 'Ctrl+Alt+Z', 'Ctrl+Z'],
        `Ctrl+Alt+Z -> state=${altResult.state}, prevented=${altResult.prevented} (expected 1, false); Ctrl+Z -> state=${ctrlResult.state}, prevented=${ctrlResult.prevented} (expected 0, true)`
      );
      findings.P9 = findings.P9_KeyboardIgnoresAltGr;
    }
  }

  // Deduplicate alias keys (P1..P9)
  const uniqueFindings = Object.values(findings).filter((v, i, arr) => arr.indexOf(v) === i);
  return {
    target: path.relative(repoRoot, file),
    depth,
    actions: ACTIONS,
    sequencesChecked,
    passed: uniqueFindings.length === 0,
    propertiesChecked: [
      'P1_EditAfterUndoClearsFuture',
      'P2_EditIsUndoable',
      'P3_UndoRedoRoundTrip',
      'P4_StrictModeParity',
      'P5_HistoryBounded',
      'P6_NoOpPreservesHistory',
      'P7_EmptyUndoRedoPreservesCoalesce',
      'P8_FlagsMatchCommittedState',
      'P9_KeyboardIgnoresAltGr',
    ],
    findings: uniqueFindings,
  };
}

const opts = parseArgs(process.argv.slice(2));
const result = runVerification(opts);

if (opts.json) {
  console.log(JSON.stringify(result, null, 2));
} else {
  console.log(`Target: ${result.target}`);
  console.log(`Scope: exhaustive BFS over [${result.actions.join(', ')}] up to depth ${result.depth} (${result.sequencesChecked} sequences) + bounded-history check (40 edits)`);
  console.log(`Properties: ${result.propertiesChecked.join(', ')}`);
  console.log('');
  if (result.passed) {
    console.log('PASS: All checked properties held across the bounded state space.');
  } else {
    console.log(`FAIL: ${result.findings.length} property violation(s) found.`);
    for (const f of result.findings) {
      console.log('');
      console.log(`[${f.id}] ${f.description}`);
      console.log(`  Harm: ${f.harm}`);
      console.log(`  Shortest counterexample: ${f.formattedTrace}`);
      console.log(`  Observed: ${f.detail}`);
    }
  }
}

process.exit(result.passed ? 0 : 1);
