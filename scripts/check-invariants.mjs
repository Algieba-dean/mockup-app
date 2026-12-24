import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

const rootIdx = process.argv.indexOf('--root');
const ROOT = rootIdx !== -1 && process.argv[rootIdx + 1] ? path.resolve(process.argv[rootIdx + 1]) : process.cwd();

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const transpileCjs = (code) =>
  ts.transpileModule(code, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;

const failures = [];
const assert = (cond, name, detail) => {
  if (!cond) failures.push({ name, detail });
};

function checkXmlSnippets() {
  const src = read('src/utils/legalDocManager.ts');
  const mod = { exports: {} };
  new Function('exports', 'module', transpileCjs(src))(mod.exports, mod);
  const { buildPermissionMatrix, renderInfoPlistSnippet, renderAndroidPermissionSnippet } = mod.exports;

  const entries = buildPermissionMatrix({
    dataTypes: ['photos', 'contacts', 'precise_location', 'approximate_location', 'device_id'],
  });
  for (const e of entries) {
    if (e.iosKey !== undefined) {
      assert(/^[A-Za-z0-9_]+$/.test(e.iosKey), 'xml.rawIosKey', `Expected raw ASCII identifier, got: ${e.iosKey}`);
    }
    if (e.androidPermission !== undefined) {
      assert(
        /^[A-Za-z0-9_]+$/.test(e.androidPermission),
        'xml.rawAndroidPermission',
        `Expected raw ASCII identifier, got: ${e.androidPermission}`
      );
    }
  }

  const plist = renderInfoPlistSnippet([
    { dataTypeId: 'x', iosKey: 'NS<Test>&"Key', zh: `需要 <b>"权限"</b> & '访问'`, en: '' },
  ]);
  assert(
    plist === `<key>NS&lt;Test&gt;&amp;&quot;Key</key>\n<string>需要 &lt;b&gt;&quot;权限&quot;&lt;/b&gt; &amp; &apos;访问&apos;</string>`,
    'xml.escapePlist',
    `Unexpected plist output: ${plist}`
  );

  for (const text of ['a--b', 'a---b', 'a----b', 'ends with -', '---> <uses-permission android:name="EVIL"/> <!--']) {
    const out = renderAndroidPermissionSnippet([{ dataTypeId: 'x', androidPermission: 'A<B>&"C', zh: text, en: '' }]);
    const [commentLine, tagLine] = out.split('\n');
    const body = commentLine.slice(4, -3);
    assert(
      commentLine.startsWith('<!-- ') && commentLine.endsWith(' -->') && !body.includes('--') && !body.includes('-->'),
      'xml.escapeComment',
      `Invalid XML 1.0 comment for ${JSON.stringify(text)}: ${commentLine}`
    );
    assert(
      tagLine.includes('android.permission.A&lt;B&gt;&amp;&quot;C'),
      'xml.escapeAndroidAttr',
      `Unescaped android:name attribute: ${tagLine}`
    );
  }
}

function checkStorageValidation() {
  const ldmSrc = read('src/utils/legalDocManager.ts');
  const ldmMod = { exports: {} };
  new Function('exports', 'module', transpileCjs(ldmSrc))(ldmMod.exports, ldmMod);
  const { DEFAULT_MASTER_DRAFT, PLATFORM_LABELS, HIGH_RISK_TYPE_LABELS } = ldmMod.exports;

  const ctwSrc = read('src/components/ComplianceToolkitWorkspace.tsx');
  const s1 = ctwSrc.indexOf('const MASTER_STORAGE_KEY =');
  const e1 = ctwSrc.indexOf('const PERMISSION_ENTRY_LABELS:');
  assert(s1 !== -1 && e1 !== -1, 'storage.ctwSlice', 'Could not locate storage helpers in ComplianceToolkitWorkspace.tsx');
  if (s1 !== -1 && e1 !== -1) {
    const store = new Map();
    const fakeLs = {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, v),
    };
    const ctwMod = { exports: {} };
    const snippet = ctwSrc.slice(s1, e1) + '\nexport { MASTER_STORAGE_KEY, TOOLKIT_STORAGE_KEY, loadMasterDraft, loadToolkitState };';
    new Function('exports', 'module', 'localStorage', 'DEFAULT_MASTER_DRAFT', 'PLATFORM_LABELS', 'HIGH_RISK_TYPE_LABELS', transpileCjs(snippet))(
      ctwMod.exports,
      ctwMod,
      fakeLs,
      DEFAULT_MASTER_DRAFT,
      PLATFORM_LABELS,
      HIGH_RISK_TYPE_LABELS
    );

    const { MASTER_STORAGE_KEY, TOOLKIT_STORAGE_KEY, loadMasterDraft, loadToolkitState } = ctwMod.exports;
    for (const bad of ['{bad', 'null', '[]', '123']) {
      store.set(MASTER_STORAGE_KEY, bad);
      let draftOk = false;
      try {
        const d = loadMasterDraft();
        draftOk = Array.isArray(d.dataTypes) && Array.isArray(d.services) && Array.isArray(d.customServices);
      } catch {
        draftOk = false;
      }
      assert(draftOk, 'storage.loadMasterDraftFallback', `Failed on input: ${bad}`);

      store.set(TOOLKIT_STORAGE_KEY, bad);
      let tkOk = false;
      try {
        const t = loadToolkitState();
        tkOk = t.highRiskType === 'none' && typeof t.checked === 'object' && t.checked !== null;
      } catch {
        tkOk = false;
      }
      assert(tkOk, 'storage.loadToolkitStateFallback', `Failed on input: ${bad}`);
    }

    for (const protoKey of ['toString', 'constructor', '__proto__']) {
      store.set(TOOLKIT_STORAGE_KEY, JSON.stringify({ highRiskType: protoKey, checked: { eula: true } }));
      const t = loadToolkitState();
      assert(t.highRiskType === 'none', 'storage.noPrototypeKey', `Accepted prototype key ${protoKey}: ${t.highRiskType}`);
    }

    store.set(TOOLKIT_STORAGE_KEY, JSON.stringify({ highRiskType: 'ugc_community', checked: { eula: true } }));
    assert(loadToolkitState().highRiskType === 'ugc_community', 'storage.validHighRiskType', 'Rejected valid ugc_community');
  }

  assert(!/parsed\.\w+\s+in\s+HIGH_RISK_TYPE_LABELS/.test(ctwSrc), 'storage.noInOperatorEnum', 'Use Object.hasOwn or Set.has instead of `in`');

  const appSrc = read('src/App.tsx');
  assert(!/const\s+iconInitialState\s*=\s*loadSavedState\(/.test(appSrc), 'storage.lazyIconState', 'iconInitialState must use lazy useState(() => ...)');
  assert(!/useHistory<[^>]+>\(\s*hydratePagesFromStorage\(loadSavedState\(/.test(appSrc), 'storage.lazyPagesState', 'pages must be loaded via lazy useState(() => ...)');

  const startIdx = appSrc.indexOf('function isPlainObject(');
  const endIdx = appSrc.indexOf('interface HelpEntry {');
  assert(startIdx !== -1 && endIdx !== -1, 'storage.appValidatorsSlice', 'Could not locate isValidPages/isValidIconHistory in src/App.tsx');
  if (startIdx !== -1 && endIdx !== -1) {
    const appMod = { exports: {} };
    new Function('exports', 'module', transpileCjs(appSrc.slice(startIdx, endIdx) + '\nexport { isValidPages, isValidIconHistory };'))(
      appMod.exports,
      appMod
    );
    const { isValidPages, isValidIconHistory } = appMod.exports;

    const badPages = [
      [{ id: 'p1', devices: [{ id: 'd1' }], bgType: 'gradient', bgGradient: 'red', title: 123, bgColor: 456 }],
      [{ id: 'p1', title: 't', subtitle: 's', bgType: 'solid', bgColor: '#fff', devices: [{}] }],
      [{ id: 'p1', title: 't', subtitle: 's', bgType: 'solid', bgColor: '#fff', titleFontSize: 'bad', devices: [{ id: 'd1', deviceModel: 'm', angle: 0, skewX: 0, scale: 1, offsetX: 0, offsetY: 0 }] }],
      [{ id: 'p1', title: 't', subtitle: 's', bgType: 'solid', bgColor: '#fff', devices: [{ id: 'd1', deviceModel: 'm', angle: 0, skewX: 0, scale: 1, offsetX: 0, offsetY: 0, screenshotOffsetY: 'bad' }] }],
    ];
    for (let i = 0; i < badPages.length; i++) {
      assert(!isValidPages(badPages[i]), 'storage.isValidPages', `Accepted malformed pages fixture #${i + 1}`);
    }

    const badHist = [
      [{ id: 'h1', name: 'n', createdAt: 'd', thumbnail: 't', snapshot: { sourceDataUrl: null, bgColor: '#000', bgMode: 'solid' } }],
      [{ id: 'h1', name: undefined, createdAt: null, thumbnail: 123, snapshot: { sourceDataUrl: null, padding: 0.12, offsetX: 0, offsetY: 0, contentScale: 1, foregroundScale: 0.8, hasAlpha: false, bgColor: '#000', bgMode: 'solid', bgGradient: ['#000', '#111'] } }],
      [{ id: 'h1', name: 'n', createdAt: 'd', thumbnail: 't', snapshot: { sourceDataUrl: null, padding: 0.12, offsetX: 0, offsetY: 0, contentScale: 1, foregroundScale: 0.8, hasAlpha: false, bgColor: '#000', bgMode: 'solid', bgGradient: ['#000', '#111'], contentScaleIos: {} } }],
    ];
    for (let i = 0; i < badHist.length; i++) {
      assert(!isValidIconHistory(badHist[i]), 'storage.isValidIconHistory', `Accepted malformed iconHistory fixture #${i + 1}`);
    }
  }
}

function checkExportAndMount() {
  const appSrc = read('src/App.tsx');
  const exportStart = appSrc.indexOf('const runZipExport = async');
  const exportEnd = appSrc.indexOf('return (', exportStart);
  assert(exportStart !== -1 && exportEnd !== -1, 'export.locateFn', 'Could not locate runZipExport in src/App.tsx');
  if (exportStart !== -1 && exportEnd !== -1) {
    const fn = appSrc.slice(exportStart, exportEnd);
    assert(fn.includes('new StaticCanvas('), 'export.usesStaticCanvas', 'runZipExport must use StaticCanvas');
    assert(!fn.includes('new Canvas('), 'export.noInteractiveCanvas', 'runZipExport must not instantiate interactive Canvas');
    assert(!fn.includes('exportCanvas.renderAll()'), 'export.noDuplicateRenderAll', 'Remove duplicate exportCanvas.renderAll(); updateCanvas renders synchronously when exporting');
    assert(/finally\s*\{[\s\S]*?exportCanvas\?\.dispose\(\)/.test(fn), 'export.disposeInFinally', 'exportCanvas?.dispose() must run in finally');
  }

  assert(
    /className="viewport-container"\s+style=\{\{\s*display:\s*activeTool\s*===\s*'privacy'\s*\?\s*'none'\s*:\s*undefined/.test(appSrc),
    'mount.keepCanvasViewportMounted',
    'viewport-container must stay mounted and CSS-hidden when activeTool === "privacy"'
  );

  const iconEffectMatch = appSrc.match(/const iconDrawTimerRef[\s\S]*?\n\s*\}, \[([\s\S]*?)\]\);/);
  assert(
    !!iconEffectMatch && iconEffectMatch[1].includes('activeTool'),
    'mount.iconRedrawOnSwitch',
    'iconDrawTimerRef effect must include activeTool in its dependency array'
  );
}

function checkComplianceFlush() {
  const ctwSrc = read('src/components/ComplianceToolkitWorkspace.tsx');
  assert(!/draftMountedRef|toolkitMountedRef/.test(ctwSrc), 'flush.noMountedRefGuard', 'Do not use mountedRef guards under React 19 StrictMode; compare against lastSavedRef');
  assert(
    ctwSrc.includes('lastSavedDraftRef') && ctwSrc.includes('lastSavedStateRef'),
    'flush.lastSavedRefCompare',
    'ComplianceToolkitWorkspace must compare against lastSavedDraftRef/lastSavedStateRef'
  );
  assert(
    /useEffect\(\(\) => \{\s*return \(\) => \{[\s\S]*?latestDraftRef\.current !== lastSavedDraftRef\.current[\s\S]*?latestStateRef\.current !== lastSavedStateRef\.current[\s\S]*?\};?\s*\}, \[\]\);/.test(ctwSrc),
    'flush.unmountCleanup',
    'ComplianceToolkitWorkspace must synchronously flush unsaved draft and state in unmount cleanup'
  );
}

checkXmlSnippets();
checkStorageValidation();
checkExportAndMount();
checkComplianceFlush();

if (failures.length > 0) {
  console.error(`FAIL: ${failures.length} invariant check(s) failed under ${ROOT}:`);
  for (const f of failures) {
    console.error(`  - [${f.name}] ${f.detail}`);
  }
  process.exit(1);
}

console.log(`PASS: All Session 1 invariants held under ${ROOT}.`);
