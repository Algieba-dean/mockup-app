import { preferences, savePreferences } from './preferences';
import { scope } from '../../core/storage/scope';
import { openProject, saveProject } from '../../core/storage/projectStore';
import { openIcons, type IconDraft } from '../icons/iconStore';
import {
  isValidPages,
  isStringArray,
  isValidIconHistory,
  loadSavedState,
  sanitizeIconState,
} from '../../core/storage/validation';
import type { IconHistoryEntry } from '../../components/IconHistoryDrawer';
import type { MockupPage } from '../screenshots/model';
import { retryDrafts, loadToolkitState, loadMasterDraft, sanitizeMasterDraft } from './compliance';

export const emptyListing = {
  locale: 'zh-CN',
  version: '1.0',
  short: '',
  description: '',
  notes: '',
  policy: '',
  deletion: '',
  brand: '#36456a',
  headline: '',
};
export type Listing = typeof emptyListing;
function validListing(value: unknown): value is Listing {
  return (
    !!value &&
    typeof value === 'object' &&
    Object.keys(emptyListing).every((k) => typeof (value as Record<string, unknown>)[k] === 'string')
  );
}
const prefix = 'mockup_release';
const master = 'mockup_app_compliance_master_draft';
const toolkit = 'mockup_app_compliance_toolkit';
export function listing(suffix = scope) {
  return loadSavedState(prefix + suffix, emptyListing, validListing);
}
export function listProjects() {
  const ids = new Set(['', scope]);
  try {
    for (const key of Object.keys(localStorage)) {
      if (/^mockup_release:[a-f0-9-]{36}$/.test(key)) ids.add(key.slice(prefix.length));
    }
  } catch {
    /* Allow in-memory backups if browser storage is disabled. */
  }
  return [...ids].map((id) => {
    const draft = sanitizeMasterDraft(loadSavedState<unknown>(master + id, null));
    const info = listing(id);
    return { id, label: [draft.appName || '未命名应用', info.locale, info.version].join(' · ') };
  });
}
export function visit(id: string) {
  const url = new URL(location.href);
  if (id) url.searchParams.set('project', id.slice(1));
  else url.searchParams.delete('project');
  location.assign(url);
}
export interface Artwork {
  pages: MockupPage[];
  screenshots: string[];
  icon: IconDraft;
  history: IconHistoryEntry[];
}
export interface Backup extends Artwork {
  format: 'mockup-1';
  draft: ReturnType<typeof loadMasterDraft>;
  tools: ReturnType<typeof loadToolkitState>;
  settings: ReturnType<typeof preferences>;
  info: Listing;
}
function validate(data: Backup) {
  if (
    data?.format !== 'mockup-1' ||
    !isValidPages(data.pages) ||
    !isStringArray(data.screenshots) ||
    !isValidIconHistory(data.history) ||
    !validListing(data.info) ||
    !data.icon ||
    !data.draft ||
    !data.tools?.checked
  )
    throw new Error('无法识别项目文件');
  const images = [
    ...data.screenshots,
    data.icon.sourceDataUrl,
    ...data.history.flatMap((h) => [h.thumbnail, h.snapshot.sourceDataUrl]),
    ...data.pages.flatMap((p) => [p.badge, p.bgImageSrc, ...p.devices.map((d) => d.screenshotSrc)]),
  ];
  if (images.some((src) => src && (typeof src !== 'string' || !/^data:image\/[\w.+-]+;base64,/i.test(src))))
    throw new Error('项目包含非本地图片');
}
export async function createProject(data?: Backup) {
  const suffix = ':' + crypto.randomUUID();
  if (data) {
    validate(data);
    const storage = await openProject(suffix);
    await saveProject(storage, data.pages, data.screenshots);
    storage.db.close();
    const icons = await openIcons(suffix);
    const icon = sanitizeIconState(data.icon);
    await icons.save(
      'draft',
      Object.fromEntries(
        Object.entries(icon).filter(
          ([k, v]) => v !== null || ['originalWidth', 'originalHeight', 'sourceDataUrl'].includes(k),
        ),
      ) as IconDraft,
    );
    await icons.save('history', data.history);
    if (data.settings) savePreferences(data.settings, suffix);
    localStorage.setItem(master + suffix, JSON.stringify(sanitizeMasterDraft(data.draft)));
    localStorage.setItem(toolkit + suffix, JSON.stringify(data.tools));
  }
  localStorage.setItem(prefix + suffix, JSON.stringify(data?.info || emptyListing));
  visit(suffix);
}
export function saveDetails(info: Listing, draft: Backup['draft'], initial: Pick<Backup, 'info' | 'draft'>) {
  retryDrafts();
  const latest = loadMasterDraft();
  const changed = info !== initial.info;
  if (changed && JSON.stringify(listing()) !== JSON.stringify(initial.info)) throw new Error('conflict');
  for (const key of ['appName', 'platform'] as const) {
    if (draft[key] !== initial.draft[key] && latest[key] !== initial.draft[key]) throw new Error('conflict');
  }
  if (changed) {
    localStorage.setItem(prefix + scope, JSON.stringify(info));
    // The second write can fail independently. Retry against the committed listing.
    initial.info = info;
  }
  if (draft !== initial.draft)
    localStorage.setItem(
      master + scope,
      JSON.stringify({
        ...latest,
        appName: draft.appName === initial.draft.appName ? latest.appName : draft.appName,
        platform: draft.platform === initial.draft.platform ? latest.platform : draft.platform,
      }),
    );
}
