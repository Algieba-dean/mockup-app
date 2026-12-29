import { scope } from '../../core/storage/scope';
import type { MockupPage } from './model';
import { getMessages } from '../../i18n';
import { type ProjectStorage, restoreProject } from '../../core/storage/projectStore';
import { isValidPages, isStringArray, loadSavedState } from '../../core/storage/validation';

const appMsg = getMessages().app;

const DEFAULT_PAGES: MockupPage[] = [
  {
    id: 'page-1',
    title: appMsg.defaults.page1Title,
    subtitle: appMsg.defaults.page1Subtitle,
    bgType: 'solid',
    bgColor: '#f5f5f4',
    bgGradient: ['#f5f5f4', '#e5e5e4'],
    bgImageSrc: '',
    bgBlur: 0,
    showFrostedGlass: false,
    devices: [
      { id: 'dev-page-1-1', deviceModel: 'iphone_16_pro_light', screenshotSrc: undefined, angle: 0, skewX: 0, scale: 1.28, offsetX: 0, offsetY: 0, screenshotScale: 1.05, screenshotOffsetY: 25 }
    ],
    titleFontFamily: 'Playfair Display',
    subtitleFontFamily: 'Geist',
    titleFontSize: 92,
    subtitleFontSize: 44,
    textOnTop: true,
    layout: 'text-top',
    showGlassReflection: true,
    showStatusBar: true,
    shadowPreset: 'premium',
  },
  {
    id: 'page-2',
    title: appMsg.defaults.page2Title,
    subtitle: appMsg.defaults.page2Subtitle,
    bgType: 'solid',
    bgColor: '#e5e5e4',
    bgGradient: ['#ffffff', '#d4d4d8'],
    bgImageSrc: '',
    bgBlur: 0,
    showFrostedGlass: false,
    devices: [
      { id: 'dev-page-2-1', deviceModel: 'iphone_16_pro_light', screenshotSrc: undefined, angle: 0, skewX: 0, scale: 1.28, offsetX: 0, offsetY: 0, screenshotScale: 1.05, screenshotOffsetY: 25 }
    ],
    titleFontFamily: 'Playfair Display',
    subtitleFontFamily: 'Geist',
    titleFontSize: 92,
    subtitleFontSize: 44,
    textOnTop: true,
    layout: 'text-top',
    showGlassReflection: true,
    showStatusBar: true,
    shadowPreset: 'premium',
  },
];

function hydratePagesFromStorage(pages: MockupPage[], screenshots: string[]): MockupPage[] {
  return pages.map((page) => ({
    ...page,
    devices: page.devices.map((dev) => {
      if (dev.screenshotSrc && dev.screenshotSrc.startsWith('__ss_ref__:')) {
        const refIdx = parseInt(dev.screenshotSrc.slice('__ss_ref__:'.length), 10);
        return { ...dev, screenshotSrc: screenshots[refIdx] };
      }
      return dev;
    }),
  }));
}

export function initialProject(storage: ProjectStorage | null) {
  const snapshot = storage?.project;
  if (snapshot) {
    if (isValidPages(snapshot.pages) && isStringArray(snapshot.screenshots)) {
      if (!storage.revision) {
        return { storage, pages: hydratePagesFromStorage(snapshot.pages, snapshot.screenshots), screenshots: snapshot.screenshots };
      }
      try {
        return { storage, ...restoreProject(storage, snapshot.pages, snapshot.screenshots) };
      } catch {
        // Keep the damaged snapshot intact for recovery.
      }
    }
    return { storage: null, pages: DEFAULT_PAGES, screenshots: [] };
  }
  const screenshots = loadSavedState('mockup_app_screenshots' + scope, [], isStringArray);
  const pages = loadSavedState('mockup_app_pages' + scope, DEFAULT_PAGES, isValidPages);
  return { storage, pages: hydratePagesFromStorage(pages, screenshots), screenshots };
}
