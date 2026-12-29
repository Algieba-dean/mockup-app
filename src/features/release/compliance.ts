import { scope } from '../../core/storage/scope';
import { getMessages } from '../../i18n';
import {
  DATA_TYPE_CATALOG,
  SERVICE_CATALOG,
  DEFAULT_MASTER_DRAFT,
  PLATFORM_LABELS,
  HIGH_RISK_TYPE_LABELS,
  buildPrivacyPolicySections,
  buildTermsOfUseSections,
  buildCustomEulaSections,
  buildAccountDeletionSections,
  buildNutritionLabelRows,
  renderNutritionLabelRowsToMarkdown,
  renderSectionsToHtml,
  buildDataSafetyRows,
  toDataSafetyCsv,
  buildPermissionMatrix,
  shouldShowAttPrompt,
  ATT_PROMPT_COPY,
  renderInfoPlistSnippet,
  renderAndroidPermissionSnippet,
} from '../../utils/legalDocManager';
import type { MasterDraft, PrivacyDraft, HighRiskType } from '../../utils/legalDocManager';
const m = getMessages().compliance;
type RowId = 'privacy' | 'terms' | 'eula' | 'att' | 'nutrition' | 'deletion' | 'csv';

const MASTER_STORAGE_KEY = 'mockup_app_compliance_master_draft' + scope;
const TOOLKIT_STORAGE_KEY = 'mockup_app_compliance_toolkit' + scope;

// Keep failed writes available to the editable backup until a retry succeeds.
const pending = new Map<string, { value: string; previous: string | null }>();
function readDraft(key: string) {
  return pending.get(key)?.value ?? localStorage.getItem(key);
}
function writeDraft(key: string, value: string) {
  const previous = localStorage.getItem(key);
  const last = pending.get(key);
  pending.set(key, { value, previous: last ? last.previous : previous });
  if (last && last.previous !== previous && value !== previous) throw new Error('conflict');
  localStorage.setItem(key, value);
  pending.delete(key);
}
function retryDrafts() {
  for (const [key, entry] of pending) writeDraft(key, entry.value);
}

const VALID_PLATFORMS = new Set<string>(Object.keys(PLATFORM_LABELS));
const VALID_OWNER_TYPES = new Set<string>(['individual', 'company']);
const VALID_APP_TYPES = new Set<string>(['free', 'open_source', 'freemium', 'ad_supported', 'commercial']);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function sanitizeMasterDraft(raw: unknown): MasterDraft {
  if (!isPlainObject(raw)) return DEFAULT_MASTER_DRAFT;
  const next: Record<string, unknown> = { ...DEFAULT_MASTER_DRAFT };
  for (const key of Object.keys(DEFAULT_MASTER_DRAFT) as Array<keyof MasterDraft>) {
    const defVal = DEFAULT_MASTER_DRAFT[key];
    const val = raw[key];
    if (key === 'dataTypes' || key === 'services') {
      if (Array.isArray(val) && val.every((item) => typeof item === 'string')) {
        next[key] = val;
      }
    } else if (key === 'customServices') {
      if (
        Array.isArray(val) &&
        val.every(
          (item) => isPlainObject(item) && typeof item.name === 'string' && typeof item.url === 'string',
        )
      ) {
        next[key] = val;
      }
    } else if (key === 'platform') {
      if (typeof val === 'string' && VALID_PLATFORMS.has(val)) next[key] = val;
    } else if (key === 'ownerType') {
      if (typeof val === 'string' && VALID_OWNER_TYPES.has(val)) next[key] = val;
    } else if (key === 'appType') {
      if (typeof val === 'string' && VALID_APP_TYPES.has(val)) next[key] = val;
    } else if (typeof val === typeof defVal) {
      next[key] = val;
    }
  }
  return next as unknown as MasterDraft;
}

function loadMasterDraft(): MasterDraft {
  try {
    const saved = readDraft(MASTER_STORAGE_KEY);
    if (!saved) return DEFAULT_MASTER_DRAFT;
    return sanitizeMasterDraft(JSON.parse(saved));
  } catch {
    return DEFAULT_MASTER_DRAFT;
  }
}

const isValidEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());

interface ToolkitState {
  highRiskType: HighRiskType;
  checked: Record<RowId, boolean>;
}

const DEFAULT_TOOLKIT_STATE: ToolkitState = {
  highRiskType: 'none',
  checked: {
    privacy: true,
    terms: false,
    eula: false,
    att: false,
    nutrition: false,
    deletion: false,
    csv: false,
  },
};

function loadToolkitState(): ToolkitState {
  try {
    const saved = readDraft(TOOLKIT_STORAGE_KEY);
    if (!saved) return DEFAULT_TOOLKIT_STATE;
    const parsed: unknown = JSON.parse(saved);
    if (!isPlainObject(parsed)) return DEFAULT_TOOLKIT_STATE;
    const rawChecked = isPlainObject(parsed.checked) ? parsed.checked : {};
    const checked: Record<RowId, boolean> = { ...DEFAULT_TOOLKIT_STATE.checked };
    for (const id of Object.keys(DEFAULT_TOOLKIT_STATE.checked) as RowId[]) {
      if (typeof rawChecked[id] === 'boolean') {
        checked[id] = rawChecked[id] as boolean;
      }
    }
    const highRiskType =
      typeof parsed.highRiskType === 'string' && Object.hasOwn(HIGH_RISK_TYPE_LABELS, parsed.highRiskType)
        ? (parsed.highRiskType as HighRiskType)
        : DEFAULT_TOOLKIT_STATE.highRiskType;
    return { highRiskType, checked };
  } catch {
    return DEFAULT_TOOLKIT_STATE;
  }
}

const PERMISSION_ENTRY_LABELS: Record<string, string> = {
  ...Object.fromEntries(DATA_TYPE_CATALOG.map((d) => [d.id, d.label])),
  camera: '相机拍摄权限',
};

export { writeDraft, retryDrafts, loadMasterDraft, loadToolkitState, sanitizeMasterDraft };

export function missingFields(draft: MasterDraft) {
  return [
    !draft.appName.trim() && '应用名',
    !(draft.ownerType === 'individual' ? draft.developerName : draft.companyName).trim() &&
      '开发者或公司名称',
    !isValidEmail(draft.contactEmail) && '有效邮箱',
    !draft.effectiveDate && '生效日期',
    draft.requiresAccount && !draft.hasUserAccounts && '要求注册与账号设置不一致',
    draft.isLocationTracked &&
      !draft.dataTypes.some((id) => ['precise_location', 'approximate_location'].includes(id)) &&
      '定位追踪与位置数据申报不一致',
    SERVICE_CATALOG.find((g) => g.category === '崩溃异常与性能监控')?.services.some((s) =>
      draft.services.includes(s.id),
    ) &&
      !draft.dataTypes.includes('usage_data') &&
      '崩溃分析与诊断日志勾选不一致',
    draft.customServices.some((s) => !s.name.trim() || !/^https?:\/\/[^\s]+$/i.test(s.url)) &&
      '第三方服务名称及政策网址',
  ]
    .filter(Boolean)
    .join('、');
}

export function addDocuments(zip: import('jszip'), draft: MasterDraft, state: ToolkitState) {
  if (missingFields(draft)) throw new Error(missingFields(draft));
  const privacySections = buildPrivacyPolicySections(draft);
  const termsSections = buildTermsOfUseSections(draft);
  const eulaSections = buildCustomEulaSections(draft, state.highRiskType);
  if (state.checked.privacy)
    zip.file(
      'privacy-policy.html',
      renderSectionsToHtml(m.rows.privacyTitle, draft.effectiveDate, privacySections),
    );
  if (state.checked.terms)
    zip.file(
      'terms-of-use.html',
      renderSectionsToHtml(m.rows.termsTitle, draft.effectiveDate, termsSections),
    );
  if (state.checked.eula)
    zip.file('custom-eula.html', renderSectionsToHtml(m.rows.eulaTitle, draft.effectiveDate, eulaSections));
  if (state.checked.att) zip.file('permission-matrix.md', buildPermissionMatrixMarkdown(draft));
  if (state.checked.nutrition)
    zip.file(
      'nutrition-label-cheatsheet.md',
      renderNutritionLabelRowsToMarkdown(buildNutritionLabelRows(draft)),
    );
  if (state.checked.deletion)
    zip.file(
      'account-deletion.html',
      renderSectionsToHtml(m.rows.deletionTitle, draft.effectiveDate, buildAccountDeletionSections(draft)),
    );
  if (state.checked.csv) zip.file('data-safety.csv', toDataSafetyCsv(buildDataSafetyRows(draft)));
}

function formatPermissionDisplay(key?: string, label?: string, empty = '—'): string {
  if (!key) return empty;
  return label ? `${label} (${key})` : key;
}

function buildPermissionMatrixMarkdown(privacyDraft: PrivacyDraft): string {
  const entries = buildPermissionMatrix(privacyDraft);
  const parts = ['# 追踪授权与系统权限话术配置表', ''];
  if (shouldShowAttPrompt(privacyDraft)) {
    parts.push('## 跨应用追踪授权弹窗文案', '', `推荐说明话术：${ATT_PROMPT_COPY.zh}`, '');
  }
  parts.push(
    '## 系统权限说明矩阵',
    '',
    '| 数据类型 | 苹果权限标识 | 安卓权限标识 | 推荐合规话术 |',
    '| --- | --- | --- | --- |',
  );
  for (const e of entries) {
    parts.push(
      `| ${PERMISSION_ENTRY_LABELS[e.dataTypeId] ?? e.dataTypeId} | ${formatPermissionDisplay(e.iosKey, e.iosKeyLabel, '-')} | ${formatPermissionDisplay(e.androidPermission, e.androidPermissionLabel, '-')} | ${e.zh} |`,
    );
  }
  parts.push('', '## 苹果权限配置片段', '', '```xml', renderInfoPlistSnippet(entries), '```');
  parts.push('', '## 安卓权限配置片段', '', '```xml', renderAndroidPermissionSnippet(entries), '```');
  return parts.join('\n');
}

export {
  MASTER_STORAGE_KEY,
  TOOLKIT_STORAGE_KEY,
  isValidEmail,
  PERMISSION_ENTRY_LABELS,
  formatPermissionDisplay,
  buildPermissionMatrixMarkdown,
};
export type { RowId, ToolkitState };
