import type { IconStorage } from './features/icons/iconStore';
import { downloadZip } from './utils/downloadZip';
import { lazy, Suspense, useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { type ProjectStorage, saveProject } from './utils/projectStore';
import { Canvas, StaticCanvas } from 'fabric';
import { Info, Search } from 'lucide-react';
import { AppHeader } from './components/AppHeader';
import { LeftSidebar } from './components/LeftSidebar';
import type { CustomPreset } from './components/LeftSidebar';
import { RightPropertiesPanel } from './components/RightPropertiesPanel';
import { CanvasViewport } from './components/CanvasViewport';
import { FocusTrap } from './components/FocusTrap';
import { updateCanvas, cancelPendingCanvasRender, computeDeviceTransformUpdate, computeTextTransformUpdate, computeDeviceRect, CANVAS_PREVIEW_SPECS } from './utils/canvasManager';
import type { DeviceInstance, ObjectTransformSnapshot, CanvasPreviewSpecId } from './utils/canvasManager';
import { useHistory, shouldIgnoreGlobalShortcut } from './utils/useHistory';
import { cropImageToSquare, detectAlphaChannel, detectEdgeColor, renderIconFrame, buildIconZip, ICON_MASTER_SIZE, ICON_SIZE_PREVIEW_SPECS } from './utils/iconManager';
import type { IconBgMode } from './utils/iconManager';
import { IconHistoryDrawer } from './components/IconHistoryDrawer';
import type { IconHistoryEntry } from './components/IconHistoryDrawer';
import { getMessages, formatMessage } from './i18n';

const PrivacyToolWorkspace = lazy(async () => ({
  default: (await import('./components/PrivacyToolWorkspace')).PrivacyToolWorkspace,
}));

const appMsg = getMessages().app;

interface MockupPage {
  id: string;
  title: string;
  subtitle: string;
  bgType: 'solid' | 'gradient' | 'image' | 'panoramic';
  bgColor: string;
  bgGradient?: string[];
  bgImageSrc?: string;
  bgImageScale?: number;
  bgBlur: number;
  showFrostedGlass: boolean;
  devices: DeviceInstance[];
  titleFontFamily: string;
  subtitleFontFamily: string;
  titleFontSize: number;
  subtitleFontSize: number;
  textAlign?: 'left' | 'center' | 'right';
  customTextColor?: string;
  textOnTop?: boolean;
  layout?: 'text-top' | 'text-bottom' | 'full-device';
  showGlassReflection?: boolean;
  showStatusBar?: boolean;
  shadowPreset?: 'none' | 'soft' | 'premium';
  // 画布上通过拖拽手柄操作标题/副标题后写入的位移/旋转增量，默认 0
  titleOffsetX?: number;
  titleOffsetY?: number;
  titleAngle?: number;
  subtitleOffsetX?: number;
  subtitleOffsetY?: number;
  subtitleAngle?: number;
}

const EXPORT_PRESETS = [
  { id: 'ios-6.9', name: appMsg.exportPresets.ios69, width: 1290, height: 2796, folder: 'ios/iphone_6.9' },
  { id: 'ios-6.5', name: appMsg.exportPresets.ios65, width: 1242, height: 2688, folder: 'ios/iphone_6.5' },
  { id: 'ios-5.5', name: appMsg.exportPresets.ios55, width: 1242, height: 2208, folder: 'ios/iphone_5.5' },
  { id: 'ios-ipad', name: appMsg.exportPresets.iosIpad, width: 2048, height: 2732, folder: 'ios/ipad_12.9' },
  { id: 'android-phone', name: appMsg.exportPresets.androidPhone, width: 1242, height: 2208, folder: 'android/phone' },
];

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

// 导出失败时，优先展示具体的失败原因 (若能识别为常见场景则给出人话提示)，
// 只有在完全无法判断原因时才回退到"查看控制台日志"的兜底文案。
function describeExportError(error: unknown): string {
  if (error instanceof DOMException && error.name === 'QuotaExceededError') {
    return appMsg.toasts.quotaExceededExport;
  }
  if (error instanceof Error && error.message) {
    return formatMessage(appMsg.toasts.exportFailedWithMsg, { msg: error.message });
  }
  return appMsg.toasts.exportFailedFallback;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

const VALID_BG_TYPES = new Set(['solid', 'gradient', 'image', 'panoramic']);
const VALID_LAYOUTS = new Set(['text-top', 'text-bottom', 'full-device']);
const VALID_TEXT_ALIGNS = new Set(['left', 'center', 'right']);
const VALID_SHADOW_PRESETS = new Set(['none', 'soft', 'premium']);

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isValidGradientTuple(value: unknown): value is [string, string] {
  return Array.isArray(value) && value.length === 2 && typeof value[0] === 'string' && typeof value[1] === 'string';
}

function isOptionalFiniteNumber(value: unknown): boolean {
  return value === undefined || isFiniteNumber(value);
}

function isNullableOptionalFiniteNumber(value: unknown): boolean {
  return value === null || value === undefined || isFiniteNumber(value);
}

function isOptionalString(value: unknown): boolean {
  return value === undefined || typeof value === 'string';
}

function isOptionalBoolean(value: unknown): boolean {
  return value === undefined || typeof value === 'boolean';
}

function isValidGradientList(value: unknown): value is string[] {
  return Array.isArray(value) && value.length >= 2 && value.every((c) => typeof c === 'string');
}

function isValidDevice(dev: unknown): boolean {
  return (
    isPlainObject(dev) &&
    typeof dev.id === 'string' &&
    typeof dev.deviceModel === 'string' &&
    isFiniteNumber(dev.angle) &&
    isFiniteNumber(dev.skewX) &&
    isFiniteNumber(dev.scale) &&
    isFiniteNumber(dev.offsetX) &&
    isFiniteNumber(dev.offsetY) &&
    isOptionalFiniteNumber(dev.screenshotScale) &&
    isOptionalFiniteNumber(dev.screenshotOffsetY) &&
    (dev.screenshotSrc === undefined || typeof dev.screenshotSrc === 'string')
  );
}

function isValidPages(value: unknown): value is MockupPage[] {
  if (!Array.isArray(value) || value.length === 0) return false;
  const seenIds = new Set<string>();
  return value.every((page) => {
    if (
      !isPlainObject(page) ||
      typeof page.id !== 'string' ||
      seenIds.has(page.id) ||
      typeof page.title !== 'string' ||
      typeof page.subtitle !== 'string' ||
      typeof page.bgType !== 'string' ||
      !VALID_BG_TYPES.has(page.bgType) ||
      typeof page.bgColor !== 'string' ||
      (page.bgType === 'gradient' ? !isValidGradientList(page.bgGradient) : page.bgGradient !== undefined && !isValidGradientList(page.bgGradient)) ||
      !isOptionalString(page.bgImageSrc) ||
      !isOptionalFiniteNumber(page.bgImageScale) ||
      !isFiniteNumber(page.bgBlur) ||
      !isOptionalBoolean(page.showFrostedGlass) ||
      typeof page.titleFontFamily !== 'string' ||
      typeof page.subtitleFontFamily !== 'string' ||
      !isFiniteNumber(page.titleFontSize) ||
      !isFiniteNumber(page.subtitleFontSize) ||
      (page.textAlign !== undefined && (typeof page.textAlign !== 'string' || !VALID_TEXT_ALIGNS.has(page.textAlign))) ||
      !isOptionalString(page.customTextColor) ||
      !isOptionalBoolean(page.textOnTop) ||
      (page.layout !== undefined && (typeof page.layout !== 'string' || !VALID_LAYOUTS.has(page.layout))) ||
      !isOptionalBoolean(page.showGlassReflection) ||
      !isOptionalBoolean(page.showStatusBar) ||
      (page.shadowPreset !== undefined && (typeof page.shadowPreset !== 'string' || !VALID_SHADOW_PRESETS.has(page.shadowPreset))) ||
      !isOptionalFiniteNumber(page.titleOffsetX) ||
      !isOptionalFiniteNumber(page.titleOffsetY) ||
      !isOptionalFiniteNumber(page.titleAngle) ||
      !isOptionalFiniteNumber(page.subtitleOffsetX) ||
      !isOptionalFiniteNumber(page.subtitleOffsetY) ||
      !isOptionalFiniteNumber(page.subtitleAngle) ||
      !Array.isArray(page.devices) ||
      !page.devices.every(isValidDevice)
    ) {
      return false;
    }
    seenIds.add(page.id);
    return true;
  });
}

function isValidIconHistory(value: unknown): value is IconHistoryEntry[] {
  return (
    Array.isArray(value) &&
    value.every((entry) => {
      if (
        !isPlainObject(entry) ||
        typeof entry.id !== 'string' ||
        typeof entry.name !== 'string' ||
        typeof entry.createdAt !== 'string' ||
        typeof entry.thumbnail !== 'string' ||
        !isPlainObject(entry.snapshot)
      ) {
        return false;
      }
      const s = entry.snapshot;
      return (
        (s.sourceDataUrl === null || typeof s.sourceDataUrl === 'string') &&
        isNullableOptionalFiniteNumber(s.originalWidth) &&
        isNullableOptionalFiniteNumber(s.originalHeight) &&
        typeof s.bgColor === 'string' &&
        (s.bgMode === 'solid' || s.bgMode === 'gradient') &&
        isValidGradientTuple(s.bgGradient) &&
        isFiniteNumber(s.padding) &&
        isOptionalFiniteNumber(s.paddingY) &&
        isFiniteNumber(s.offsetX) &&
        isFiniteNumber(s.offsetY) &&
        isFiniteNumber(s.contentScale) &&
        isFiniteNumber(s.foregroundScale) &&
        typeof s.hasAlpha === 'boolean' &&
        isOptionalFiniteNumber(s.paddingIos) &&
        isOptionalFiniteNumber(s.paddingYIos) &&
        isOptionalFiniteNumber(s.offsetXIos) &&
        isOptionalFiniteNumber(s.offsetYIos) &&
        isOptionalFiniteNumber(s.contentScaleIos) &&
        isOptionalFiniteNumber(s.paddingAndroid) &&
        isOptionalFiniteNumber(s.paddingYAndroid) &&
        isOptionalFiniteNumber(s.offsetXAndroid) &&
        isOptionalFiniteNumber(s.offsetYAndroid) &&
        isOptionalFiniteNumber(s.contentScaleAndroid)
      );
    })
  );
}

const DEFAULT_ICON_STATE = {
  sourceDataUrl: null as string | null,
  originalWidth: null as number | null,
  originalHeight: null as number | null,
  padding: 0.12,
  paddingY: 0.12,
  bgColor: '#f5f5f4',
  hasAlpha: false,
  foregroundScale: 0.8,
  offsetX: 0,
  offsetY: 0,
  contentScale: 1,
  bgMode: 'solid' as IconBgMode,
  bgGradient: ['#f5f5f4', '#e5e5e4'] as [string, string],
  paddingIos: null as number | null,
  paddingYIos: null as number | null,
  offsetXIos: null as number | null,
  offsetYIos: null as number | null,
  contentScaleIos: null as number | null,
  paddingAndroid: null as number | null,
  paddingYAndroid: null as number | null,
  offsetXAndroid: null as number | null,
  offsetYAndroid: null as number | null,
  contentScaleAndroid: null as number | null,
};

function sanitizeIconState(raw: unknown): typeof DEFAULT_ICON_STATE {
  if (!isPlainObject(raw)) return DEFAULT_ICON_STATE;
  const optNum = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  const reqNum = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
  const bgGradient: [string, string] = isValidGradientTuple(raw.bgGradient)
    ? [raw.bgGradient[0], raw.bgGradient[1]]
    : DEFAULT_ICON_STATE.bgGradient;
  return {
    sourceDataUrl: typeof raw.sourceDataUrl === 'string' ? raw.sourceDataUrl : null,
    originalWidth: optNum(raw.originalWidth),
    originalHeight: optNum(raw.originalHeight),
    padding: reqNum(raw.padding, DEFAULT_ICON_STATE.padding),
    paddingY: reqNum(raw.paddingY, DEFAULT_ICON_STATE.paddingY),
    bgColor: typeof raw.bgColor === 'string' ? raw.bgColor : DEFAULT_ICON_STATE.bgColor,
    hasAlpha: typeof raw.hasAlpha === 'boolean' ? raw.hasAlpha : DEFAULT_ICON_STATE.hasAlpha,
    foregroundScale: reqNum(raw.foregroundScale, DEFAULT_ICON_STATE.foregroundScale),
    offsetX: reqNum(raw.offsetX, DEFAULT_ICON_STATE.offsetX),
    offsetY: reqNum(raw.offsetY, DEFAULT_ICON_STATE.offsetY),
    contentScale: reqNum(raw.contentScale, DEFAULT_ICON_STATE.contentScale),
    bgMode: raw.bgMode === 'solid' || raw.bgMode === 'gradient' ? raw.bgMode : DEFAULT_ICON_STATE.bgMode,
    bgGradient,
    paddingIos: optNum(raw.paddingIos),
    paddingYIos: optNum(raw.paddingYIos),
    offsetXIos: optNum(raw.offsetXIos),
    offsetYIos: optNum(raw.offsetYIos),
    contentScaleIos: optNum(raw.contentScaleIos),
    paddingAndroid: optNum(raw.paddingAndroid),
    paddingYAndroid: optNum(raw.paddingYAndroid),
    offsetXAndroid: optNum(raw.offsetXAndroid),
    offsetYAndroid: optNum(raw.offsetYAndroid),
    contentScaleAndroid: optNum(raw.contentScaleAndroid),
  };
}

function loadSavedState<T>(key: string, fallback: T, validate?: (value: unknown) => value is T): T {
  try {
    const saved = localStorage.getItem(key);
    if (!saved) return fallback;
    const parsed: unknown = JSON.parse(saved);
    if (parsed === null || parsed === undefined) return fallback;
    if (validate && !validate(parsed)) return fallback;
    return parsed as T;
  } catch {
    return fallback;
  }
}

interface HelpEntry {
  category: string;
  keys?: string;
  desc: string;
}

const HELP_ENTRIES: HelpEntry[] = [
  { category: '商店截图 · 快捷键', keys: 'Ctrl + Z', desc: '撤销上一步操作' },
  { category: '商店截图 · 快捷键', keys: 'Ctrl + Shift + Z', desc: '重做' },
  { category: '商店截图 · 快捷键', keys: 'Ctrl + D', desc: '复制当前画幅' },
  { category: '商店截图 · 快捷键', keys: 'Ctrl + 滚轮 / 双指手势', desc: '缩放画布' },
  { category: '商店截图 · 快捷键', keys: 'Ctrl + ＋ / －', desc: '缩放画布' },
  { category: '商店截图 · 使用提示', desc: '拖拽左侧画幅缩略图可调整先后顺序，双击任意滑块可快速归零默认值' },
  { category: '商店截图 · 使用提示', desc: '一次选择或拖入多张截图，除第一张外都会自动新建一个画幅' },
  { category: '商店截图 · 使用提示', desc: '画布底部缩放栏可随时切换 9:16 标准屏、6.9 寸全面屏与 4:3 平板预览比例' },
  { category: '商店截图 · 使用提示', desc: '在画布上拖拽设备或文字靠近中心线时会自动磁吸居中对齐' },
  { category: '商店截图 · 使用提示', desc: '所有编辑都会实时自动保存在当前浏览器本地，关闭标签页也不会丢失' },
  { category: '商店截图 · 使用提示', desc: '删除画幅或设备是可撤销操作，误删后点击提示中的“撤销”即可恢复' },
  { category: '图标生成 · 使用提示', desc: '上传正方形原始图标图，可分别设置苹果与安卓平台的内边距、偏移、缩放与渐变背景' },
  { category: '图标生成 · 使用提示', desc: '“智能提取色彩一键渐变配色”会从图标或截图中提取主色，生成和谐的 135° 渐变背景' },
  { category: '图标生成 · 使用提示', desc: '每次修改都可在“历史方案”抽屉里保存为具名方案，方便对比与回滚' },
  { category: '图标生成 · 使用提示', desc: '导出前可选择只导出苹果、只导出安卓或两者都导出，一次性打包下载' },
  { category: '隐私与条款 · 使用提示', desc: '先在清单中勾选需要生成的合规文档（隐私政策、使用条款、许可协议、权限话术、隐私标签、注销页等），共享同一份问卷' },
  { category: '隐私与条款 · 使用提示', desc: '填写完成后可分别下载单个文档的网页或文档格式，或一次性打包下载' },
];

function dehydratePagesForStorage(pages: MockupPage[], screenshots: string[]): MockupPage[] {
  const indexBySrc = new Map<string, number>();
  screenshots.forEach((src, idx) => indexBySrc.set(src, idx));
  return pages.map((page) => ({
    ...page,
    devices: page.devices.map((dev) => {
      if (dev.screenshotSrc && indexBySrc.has(dev.screenshotSrc)) {
        return { ...dev, screenshotSrc: `__ss_ref__:${indexBySrc.get(dev.screenshotSrc)}` };
      }
      return dev;
    }),
  }));
}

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

const PANORAMIC_BG_FIELDS = new Set<keyof MockupPage>([
  'bgType',
  'bgColor',
  'bgGradient',
  'bgImageSrc',
  'bgImageScale',
  'bgBlur',
]);

type CanvasTarget = { data?: { role?: string; deviceId?: string } };

type AnnotatedCanvas = Canvas & {
  _lastTitleHeight?: number;
  _lastSubtitleHeight?: number;
  _renderedPageId?: string;
  _renderedSpecId?: CanvasPreviewSpecId;
  _renderPending?: boolean;
};

let idSeq = 0;
function createUniqueId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${++idSeq}`;
}

const DEFAULT_BG_GRADIENT = ['#f5f5f4', '#e5e5e4'];

function initialProject(storage: ProjectStorage | null) {
  const snapshot = storage?.project;
  if (snapshot && isValidPages(snapshot.pages) && isStringArray(snapshot.screenshots)) {
    return { db: storage.db, pages: snapshot.pages, screenshots: snapshot.screenshots };
  }
  // Never overwrite an unreadable project with defaults.
  return {
    db: snapshot ? null : storage?.db,
    pages: loadSavedState('mockup_app_pages', DEFAULT_PAGES, isValidPages),
    screenshots: loadSavedState('mockup_app_screenshots', [], isStringArray),
  };
}

function App({ storage, icons }: { storage: ProjectStorage | null; icons: IconStorage | null }) {
  const [project] = useState(() => initialProject(storage));
  // App Routing & Theme State
  const [activeTool, setActiveTool] = useState<string>('screenshots');
  const [theme, setTheme] = useState<'dark' | 'light'>(() =>
    loadSavedState<'dark' | 'light'>('mockup_app_theme', 'dark', (v): v is 'dark' | 'light' => v === 'dark' || v === 'light')
  );

  // Sidebar Toggles
  const [leftSidebarCollapsed, setLeftSidebarCollapsed] = useState<boolean>(false);
  const [rightSidebarCollapsed, setRightSidebarCollapsed] = useState<boolean>(false);
  const [activeDeviceIndex, setActiveDeviceIndex] = useState<number>(0);
  const [inspectorTab, setInspectorTab] = useState<'canvas' | 'device' | 'text'>('canvas');

  // Export States
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [exportProgress, setExportProgress] = useState<string>('');
  const [showExportModal, setShowExportModal] = useState<boolean>(false);
  const [exportSizes, setExportSizes] = useState<Record<string, boolean>>({
    'ios-6.9': true,
    'ios-6.5': false,
    'ios-5.5': true,
    'ios-ipad': false,
    'android-phone': true,
  });

  // Asset Library
  const [screenshots, setScreenshots] = useState<string[]>(
    project.screenshots
  );
  const [selectedScreenshotIndex, setSelectedScreenshotIndex] = useState<number>(-1);

  // Multi-page slides list (with undo/redo)
  const [initialPages] = useState<MockupPage[]>(() =>
    hydratePagesFromStorage(project.pages, screenshots)
  );
  const { state: pages, set: setPages, undo, redo, canUndo, canRedo } = useHistory<MockupPage[]>(
    initialPages,
    activeTool === 'screenshots' && !isExporting
  );
  const [activePageIndex, setActivePageIndex] = useState<number>(0);

  const screenshotsRef = useRef<string[]>(screenshots);
  screenshotsRef.current = screenshots;

  // Toast notification (replaces alert())。可选携带一个操作按钮 (如"撤销")，
  // 用于把原本需要二次确认弹窗拦截的可逆操作，改为"直接执行 + 事后可撤销"的轻量模式。
  const [toast, setToast] = useState<{ message: string; actionLabel?: string; onAction?: () => void } | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const toastExpectedPagesRef = useRef<MockupPage[] | null>(null);
  const showToast = (
    msg: string,
    action?: { label: string; onClick: () => void },
    options?: { expectedPages?: MockupPage[] }
  ) => {
    toastExpectedPagesRef.current = options?.expectedPages ?? null;
    setToast({ message: msg, actionLabel: action?.label, onAction: action?.onClick });
    clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      toastExpectedPagesRef.current = null;
      setToast(null);
    }, action ? 5000 : 3500);
  };

  useEffect(() => {
    if (toastExpectedPagesRef.current && pages !== toastExpectedPagesRef.current) {
      toastExpectedPagesRef.current = null;
      clearTimeout(toastTimerRef.current);
      setToast(null);
    }
  }, [pages]);

  const [customPresets, setCustomPresets] = useState<CustomPreset[]>(() => {
    try {
      const saved = localStorage.getItem('mockup_app_custom_presets');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  // Icon Generator state
  const [iconInitialState] = useState(() =>
    sanitizeIconState(icons?.draft ?? loadSavedState<unknown>('mockup_app_icon_state', DEFAULT_ICON_STATE))
  );
  const [iconSourceDataUrl, setIconSourceDataUrl] = useState<string | null>(iconInitialState.sourceDataUrl);
  const [iconOriginalWidth, setIconOriginalWidth] = useState<number | null>(iconInitialState.originalWidth);
  const [iconOriginalHeight, setIconOriginalHeight] = useState<number | null>(iconInitialState.originalHeight);

  // iOS-specific states
  const [iconPaddingIos, setIconPaddingIos] = useState<number>(iconInitialState.paddingIos ?? iconInitialState.padding ?? 0.12);
  const [iconPaddingYIos, setIconPaddingYIos] = useState<number>(iconInitialState.paddingYIos ?? iconInitialState.paddingY ?? iconInitialState.padding ?? 0.12);
  const [iconOffsetXIos, setIconOffsetXIos] = useState<number>(iconInitialState.offsetXIos ?? iconInitialState.offsetX ?? 0);
  const [iconOffsetYIos, setIconOffsetYIos] = useState<number>(iconInitialState.offsetYIos ?? iconInitialState.offsetY ?? 0);
  const [iconContentScaleIos, setIconContentScaleIos] = useState<number>(iconInitialState.contentScaleIos ?? iconInitialState.contentScale ?? 1);

  // Android-specific states
  const [iconPaddingAndroid, setIconPaddingAndroid] = useState<number>(iconInitialState.paddingAndroid ?? iconInitialState.padding ?? 0.12);
  const [iconPaddingYAndroid, setIconPaddingYAndroid] = useState<number>(iconInitialState.paddingYAndroid ?? iconInitialState.paddingY ?? iconInitialState.padding ?? 0.12);
  const [iconOffsetXAndroid, setIconOffsetXAndroid] = useState<number>(iconInitialState.offsetXAndroid ?? iconInitialState.offsetX ?? 0);
  const [iconOffsetYAndroid, setIconOffsetYAndroid] = useState<number>(iconInitialState.offsetYAndroid ?? iconInitialState.offsetY ?? 0);
  const [iconContentScaleAndroid, setIconContentScaleAndroid] = useState<number>(iconInitialState.contentScaleAndroid ?? iconInitialState.contentScale ?? 1);

  const [iconBgColor, setIconBgColor] = useState<string>(iconInitialState.bgColor);
  const [iconHasAlpha, setIconHasAlpha] = useState<boolean>(iconInitialState.hasAlpha);
  const [iconForegroundScale, setIconForegroundScale] = useState<number>(iconInitialState.foregroundScale);

  const [iconBgMode, setIconBgMode] = useState<IconBgMode>(iconInitialState.bgMode ?? 'solid');
  const [iconBgGradient, setIconBgGradient] = useState<[string, string]>(iconInitialState.bgGradient ?? ['#f5f5f4', '#e5e5e4']);
  const [iconPlatformPreview, setIconPlatformPreview] = useState<'ios' | 'android'>('ios');

  // Derive active platform values dynamically
  const iconPadding = iconPlatformPreview === 'ios' ? iconPaddingIos : iconPaddingAndroid;
  const setIconPadding = iconPlatformPreview === 'ios' ? setIconPaddingIos : setIconPaddingAndroid;

  const iconPaddingY = iconPlatformPreview === 'ios' ? iconPaddingYIos : iconPaddingYAndroid;
  const setIconPaddingY = iconPlatformPreview === 'ios' ? setIconPaddingYIos : setIconPaddingYAndroid;

  const iconOffsetX = iconPlatformPreview === 'ios' ? iconOffsetXIos : iconOffsetXAndroid;
  const setIconOffsetX = iconPlatformPreview === 'ios' ? setIconOffsetXIos : setIconOffsetXAndroid;

  const iconOffsetY = iconPlatformPreview === 'ios' ? iconOffsetYIos : iconOffsetYAndroid;
  const setIconOffsetY = iconPlatformPreview === 'ios' ? setIconOffsetYIos : setIconOffsetYAndroid;

  const iconContentScale = iconPlatformPreview === 'ios' ? iconContentScaleIos : iconContentScaleAndroid;
  const setIconContentScale = iconPlatformPreview === 'ios' ? setIconContentScaleIos : setIconContentScaleAndroid;
  const [iconSizePreviews, setIconSizePreviews] = useState<Array<{ size: number; dataUrl: string }>>([]);
  const iconCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [showIconExportModal, setShowIconExportModal] = useState<boolean>(false);
  const [iconExportPlatforms, setIconExportPlatforms] = useState<{ ios: boolean; android: boolean }>({ ios: true, android: true });
  const [includeSvgContainer, setIncludeSvgContainer] = useState<boolean>(false);
  const [iconExportDone, setIconExportDone] = useState<boolean>(false);

  // Icon history (named snapshots), independent of the current working state
  const [iconHistory, setIconHistory] = useState<IconHistoryEntry[]>(
    () => icons?.history === undefined
      ? loadSavedState<IconHistoryEntry[]>('mockup_app_icon_history', [], isValidIconHistory)
      : isValidIconHistory(icons.history) ? icons.history : []
  );
  const [showIconHistoryDrawer, setShowIconHistoryDrawer] = useState<boolean>(false);
  const [showHelpModal, setShowHelpModal] = useState<boolean>(false);
  const [helpSearchQuery, setHelpSearchQuery] = useState('');
  // 保存方案命名对话框 (替代原生 prompt()，与 LeftSidebar 预设命名弹窗保持一致的交互模式)
  const [showIconHistoryNameInput, setShowIconHistoryNameInput] = useState<boolean>(false);
  const [iconHistoryNameValue, setIconHistoryNameValue] = useState('');

  const historyQueue = useRef(Promise.resolve(iconHistory));
  const changeIconHistory = (change: (items: IconHistoryEntry[]) => IconHistoryEntry[], success?: string) => {
    historyQueue.current = historyQueue.current.then(async (previous) => {
      const next = change(previous);
      try {
        if (!icons) throw new Error('Icon storage unavailable');
        await icons.save('history', next);
        setIconHistory(next);
        if (success) showToast(success);
        return next;
      } catch {
        showToast(appMsg.toasts.iconHistoryFailed);
        return previous;
      }
    });
  };

  const handleSaveIconHistory = (name: string) => {
    if (!iconSourceDataUrl) return;
    const thumbnail = iconCanvasRef.current?.toDataURL('image/png') || iconSourceDataUrl;
    const entry: IconHistoryEntry = {
      id: `icon-history-${Date.now()}`,
      name: name.trim() || `方案 ${iconHistory.length + 1}`,
      createdAt: new Date().toLocaleString(),
      thumbnail,
      snapshot: {
        sourceDataUrl: iconSourceDataUrl,
        originalWidth: iconOriginalWidth,
        originalHeight: iconOriginalHeight,
        padding: iconPadding,
        paddingY: iconPaddingY,
        bgColor: iconBgColor,
        hasAlpha: iconHasAlpha,
        foregroundScale: iconForegroundScale,
        offsetX: iconOffsetX,
        offsetY: iconOffsetY,
        contentScale: iconContentScale,
        bgMode: iconBgMode,
        bgGradient: iconBgGradient,

        // Dual-platform overrides
        paddingIos: iconPaddingIos,
        paddingYIos: iconPaddingYIos,
        offsetXIos: iconOffsetXIos,
        offsetYIos: iconOffsetYIos,
        contentScaleIos: iconContentScaleIos,
        paddingAndroid: iconPaddingAndroid,
        paddingYAndroid: iconPaddingYAndroid,
        offsetXAndroid: iconOffsetXAndroid,
        offsetYAndroid: iconOffsetYAndroid,
        contentScaleAndroid: iconContentScaleAndroid,
      },
    };
    changeIconHistory((prev) => [entry, ...prev], appMsg.toasts.savedToHistory);
  };

  const handleRestoreIconHistory = useCallback((id: string) => {
    const entry = iconHistory.find((h) => h.id === id);
    if (entry) {
      const s = entry.snapshot;
      setIconSourceDataUrl(s.sourceDataUrl);
      setIconOriginalWidth(s.originalWidth);
      setIconOriginalHeight(s.originalHeight);

      setIconPaddingIos(s.paddingIos ?? s.padding ?? 0.12);
      setIconPaddingYIos(s.paddingYIos ?? s.paddingY ?? s.padding ?? 0.12);
      setIconOffsetXIos(s.offsetXIos ?? s.offsetX ?? 0);
      setIconOffsetYIos(s.offsetYIos ?? s.offsetY ?? 0);
      setIconContentScaleIos(s.contentScaleIos ?? s.contentScale ?? 1);

      setIconPaddingAndroid(s.paddingAndroid ?? s.padding ?? 0.12);
      setIconPaddingYAndroid(s.paddingYAndroid ?? s.paddingY ?? s.padding ?? 0.12);
      setIconOffsetXAndroid(s.offsetXAndroid ?? s.offsetX ?? 0);
      setIconOffsetYAndroid(s.offsetYAndroid ?? s.offsetY ?? 0);
      setIconContentScaleAndroid(s.contentScaleAndroid ?? s.contentScale ?? 1);

      setIconBgColor(s.bgColor);
      setIconHasAlpha(s.hasAlpha);
      setIconForegroundScale(s.foregroundScale);
      setIconBgMode(s.bgMode);
      setIconBgGradient(s.bgGradient);
    }
    setShowIconHistoryDrawer(false);
  }, [iconHistory]);

  const handleRenameIconHistory = (id: string, name: string) => {
    changeIconHistory((prev) => prev.map((h) => (h.id === id ? { ...h, name } : h)));
  };

  const handleDeleteIconHistory = (id: string) => {
    changeIconHistory((prev) => prev.filter((h) => h.id !== id));
  };

  const iconWarning = useMemo(() => (
    iconSourceDataUrl && iconOriginalWidth && iconOriginalHeight &&
    (iconOriginalWidth !== iconOriginalHeight || Math.min(iconOriginalWidth, iconOriginalHeight) < 1024)
      ? { width: iconOriginalWidth, height: iconOriginalHeight }
      : null
  ), [iconSourceDataUrl, iconOriginalWidth, iconOriginalHeight]);

  const handleUploadIcon = useCallback((file: File) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      if (!e.target?.result || typeof e.target.result !== 'string') return;
      const img = new window.Image();
      img.onload = () => {
        const squareCanvas = cropImageToSquare(img);
        const hasAlpha = detectAlphaChannel(squareCanvas);
        setIconOriginalWidth(img.naturalWidth);
        setIconOriginalHeight(img.naturalHeight);
        setIconHasAlpha(hasAlpha);
        if (hasAlpha) {
          setIconBgColor(detectEdgeColor(squareCanvas));
        }
        setIconSourceDataUrl(squareCanvas.toDataURL('image/png'));
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  }, []);

  const iconDraft = useMemo(() => ({
    sourceDataUrl: iconSourceDataUrl,
    originalWidth: iconOriginalWidth,
    originalHeight: iconOriginalHeight,
    paddingIos: iconPaddingIos,
    paddingYIos: iconPaddingYIos,
    offsetXIos: iconOffsetXIos,
    offsetYIos: iconOffsetYIos,
    contentScaleIos: iconContentScaleIos,
    paddingAndroid: iconPaddingAndroid,
    paddingYAndroid: iconPaddingYAndroid,
    offsetXAndroid: iconOffsetXAndroid,
    offsetYAndroid: iconOffsetYAndroid,
    contentScaleAndroid: iconContentScaleAndroid,
    bgColor: iconBgColor,
    hasAlpha: iconHasAlpha,
    foregroundScale: iconForegroundScale,
    bgMode: iconBgMode,
    bgGradient: iconBgGradient,
  }), [
    iconSourceDataUrl, iconOriginalWidth, iconOriginalHeight,
    iconPaddingIos, iconPaddingYIos, iconOffsetXIos, iconOffsetYIos, iconContentScaleIos,
    iconPaddingAndroid, iconPaddingYAndroid, iconOffsetXAndroid, iconOffsetYAndroid, iconContentScaleAndroid,
    iconBgColor, iconHasAlpha, iconForegroundScale, iconBgMode, iconBgGradient
  ]);
  const previousDraft = useRef(iconDraft);
  const [iconSaveFailed, setIconSaveFailed] = useState(false);
  useEffect(() => {
    if (previousDraft.current === iconDraft) return;
    previousDraft.current = iconDraft;
    if (!icons) {
      setIconSaveFailed(true);
      return;
    }
    icons.save('draft', iconDraft).then(
      () => setIconSaveFailed(false),
      () => setIconSaveFailed(true),
    );
  }, [icons, iconDraft]);

  // Debounced icon canvas render
  const iconDrawTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => {
    if (!iconSourceDataUrl) {
      setIconSizePreviews([]);
      return;
    }
    if (activeTool !== 'icons') return;
    clearTimeout(iconDrawTimerRef.current);
    iconDrawTimerRef.current = setTimeout(() => {
      const canvas = iconCanvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const img = new window.Image();
      img.onload = () => {
        const isAndroidAdaptive = iconPlatformPreview === 'android' && iconHasAlpha;
        const adaptiveExtraInset = isAndroidAdaptive ? (1 - iconForegroundScale) * 0.5 : 0;
        renderIconFrame(ctx, {
          image: img,
          size: ICON_MASTER_SIZE,
          padding: iconPadding + adaptiveExtraInset,
          paddingY: iconPaddingY + adaptiveExtraInset,
          bgColor: iconBgColor,
          offsetX: iconOffsetX,
          offsetY: iconOffsetY,
          contentScale: iconContentScale,
          bgMode: iconBgMode,
          bgGradient: iconBgGradient,
        });

        // Real per-size, per-platform renders for the "导出尺寸预览" sidebar
        // grid — each size is actually rendered at its target pixel
        // dimensions using that platform's own padding/offset/scale, instead
        // of reusing a single master image scaled by CSS (which made every
        // thumbnail look identical regardless of the labeled size).
        const sizePreviews = ICON_SIZE_PREVIEW_SPECS.map(({ size, platform }) => {
          const previewCanvas = document.createElement('canvas');
          previewCanvas.width = size;
          previewCanvas.height = size;
          const previewCtx = previewCanvas.getContext('2d')!;
          renderIconFrame(previewCtx, {
            image: img,
            size,
            padding: platform === 'ios' ? iconPaddingIos : iconPaddingAndroid,
            paddingY: platform === 'ios' ? iconPaddingYIos : iconPaddingYAndroid,
            bgColor: iconBgColor,
            offsetX: platform === 'ios' ? iconOffsetXIos : iconOffsetXAndroid,
            offsetY: platform === 'ios' ? iconOffsetYIos : iconOffsetYAndroid,
            contentScale: platform === 'ios' ? iconContentScaleIos : iconContentScaleAndroid,
            bgMode: iconBgMode,
            bgGradient: iconBgGradient,
          });
          return { size, dataUrl: previewCanvas.toDataURL('image/png') };
        });
        setIconSizePreviews(sizePreviews);
      };
      img.src = iconSourceDataUrl;
    }, 150);
    return () => clearTimeout(iconDrawTimerRef.current);
  }, [
    activeTool,
    iconSourceDataUrl, iconPadding, iconPaddingY, iconBgColor, iconHasAlpha, iconPlatformPreview,
    iconForegroundScale, iconOffsetX, iconOffsetY, iconContentScale, iconBgMode, iconBgGradient,
    iconPaddingIos, iconPaddingYIos, iconOffsetXIos, iconOffsetYIos, iconContentScaleIos,
    iconPaddingAndroid, iconPaddingYAndroid, iconOffsetXAndroid, iconOffsetYAndroid, iconContentScaleAndroid,
  ]);

  const runIconZipExport = async () => {
    if (!iconExportPlatforms.ios && !iconExportPlatforms.android) {
      showToast('请至少勾选一个平台！');
      return;
    }
    if (!iconSourceDataUrl) return;

    setShowIconExportModal(false);
    setIsExporting(true);
    setExportProgress('准备图标画布环境...');
    setIconExportDone(false);

    try {
      const img = new window.Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('图标加载失败'));
        img.src = iconSourceDataUrl;
      });
      const sourceCanvas = document.createElement('canvas');
      sourceCanvas.width = img.naturalWidth;
      sourceCanvas.height = img.naturalHeight;
      sourceCanvas.getContext('2d')!.drawImage(img, 0, 0);

      const { default: JSZip } = await import('jszip');
      const zip = new JSZip();
      await buildIconZip(zip, {
        sourceCanvas,
        padding: iconPadding,
        paddingY: iconPaddingY,
        bgColor: iconBgColor,
        hasAlpha: iconHasAlpha,
        foregroundScale: iconForegroundScale,
        platforms: iconExportPlatforms,
        offsetX: iconOffsetX,
        offsetY: iconOffsetY,
        contentScale: iconContentScale,
        bgMode: iconBgMode,
        bgGradient: iconBgGradient,
        includeSvgContainer,

        // Per-platform overrides: without these, the exported ZIP would use
        // whichever platform tab happened to be active for BOTH iOS and
        // Android assets, silently discarding the other platform's tuning.
        paddingIos: iconPaddingIos,
        paddingYIos: iconPaddingYIos,
        offsetXIos: iconOffsetXIos,
        offsetYIos: iconOffsetYIos,
        contentScaleIos: iconContentScaleIos,
        paddingAndroid: iconPaddingAndroid,
        paddingYAndroid: iconPaddingYAndroid,
        offsetXAndroid: iconOffsetXAndroid,
        offsetYAndroid: iconOffsetYAndroid,
        contentScaleAndroid: iconContentScaleAndroid,
      }, (msg) => setExportProgress(msg));

      setExportProgress('正在生成压缩包，请稍候...');
      const zipBlob = await zip.generateAsync({ type: 'blob' });

      downloadZip(zipBlob, 'mockup_app_icons.zip');
      setIconExportDone(true);
    } catch (error) {
      console.error('Error generating icon ZIP export:', error);
      showToast(describeExportError(error));
      setIsExporting(false);
      setExportProgress('');
    }
  };

  const handleSavePreset = (name: string) => {
    const newPreset: CustomPreset = {
      id: `preset-${Date.now()}`,
      name: name || `自定义风格预设 ${customPresets.length + 1}`,
      createdAt: new Date().toLocaleString(),
      state: {
        bgType,
        bgColor,
        bgGradient,
        bgImageSrc,
        bgImageScale,
        bgBlur,
        showFrostedGlass,
        titleText,
        subtitleText,
        titleFontSize,
        subtitleFontSize,
        titleFontFamily,
        subtitleFontFamily,
        textAlign,
        customTextColor,
        textOnTop,
        layout,
        showGlassReflection,
        showStatusBar,
        shadowPreset,
        titleOffsetX,
        titleOffsetY,
        titleAngle,
        subtitleOffsetX,
        subtitleOffsetY,
        subtitleAngle,
        devices: devices.map(({ id, deviceModel, angle, skewX, scale, offsetX, offsetY, screenshotScale, screenshotOffsetY }) => ({
          id,
          deviceModel,
          angle,
          skewX,
          scale,
          offsetX,
          offsetY,
          screenshotScale,
          screenshotOffsetY
        }))
      }
    };
    const updated = [...customPresets, newPreset];
    setCustomPresets(updated);
    try {
      localStorage.setItem('mockup_app_custom_presets', JSON.stringify(updated));
    } catch {
      showToast('本地存储空间已满，预设仅在当前会话生效');
    }
  };

  const handleDeletePreset = (id: string) => {
    const updated = customPresets.filter(p => p.id !== id);
    setCustomPresets(updated);
    try {
      localStorage.setItem('mockup_app_custom_presets', JSON.stringify(updated));
    } catch { /* ignore */ }
  };

  const handleApplyPreset = (preset: CustomPreset) => {
    updateActivePage({
      bgType: preset.state.bgType,
      bgColor: preset.state.bgColor,
      bgGradient: preset.state.bgGradient,
      bgImageSrc: preset.state.bgImageSrc,
      bgImageScale: preset.state.bgImageScale ?? 1,
      bgBlur: preset.state.bgBlur,
      showFrostedGlass: preset.state.showFrostedGlass,
      title: preset.state.titleText,
      subtitle: preset.state.subtitleText,
      titleFontSize: preset.state.titleFontSize,
      subtitleFontSize: preset.state.subtitleFontSize,
      titleFontFamily: preset.state.titleFontFamily,
      subtitleFontFamily: preset.state.subtitleFontFamily,
      textAlign: preset.state.textAlign || 'center',
      customTextColor: preset.state.customTextColor,
      textOnTop: preset.state.textOnTop !== false,
      layout: preset.state.layout || 'text-top',
      showGlassReflection: preset.state.showGlassReflection !== false,
      showStatusBar: preset.state.showStatusBar !== false,
      shadowPreset: preset.state.shadowPreset || 'premium',
      titleOffsetX: preset.state.titleOffsetX || 0,
      titleOffsetY: preset.state.titleOffsetY || 0,
      titleAngle: preset.state.titleAngle || 0,
      subtitleOffsetX: preset.state.subtitleOffsetX || 0,
      subtitleOffsetY: preset.state.subtitleOffsetY || 0,
      subtitleAngle: preset.state.subtitleAngle || 0,
      devices: preset.state.devices.map((presetDev, index) => {
        const currentDev = activePage.devices[index];
        return {
          ...presetDev,
          screenshotSrc: currentDev ? currentDev.screenshotSrc : undefined
        };
      }),
    });
  };

  // Safe index clamping: prevent out-of-bounds crash after undo/redo or page deletion
  const safePageIndex = Math.min(Math.max(0, activePageIndex), Math.max(0, pages.length - 1));
  useEffect(() => {
    if (activePageIndex !== safePageIndex) {
      setActivePageIndex(safePageIndex);
    }
  }, [activePageIndex, safePageIndex]);

  // Single source of truth: derive current values from the active page
  const activePage = pages[safePageIndex] || pages[0] || DEFAULT_PAGES[0];
  const activePageId = activePage.id;

  const updateActivePage = useCallback((fields: Partial<MockupPage>, options?: { coalesceKey?: string }) => {
    const targetPageId = activePageId;
    const coalescedOptions = options?.coalesceKey
      ? { coalesceKey: `${targetPageId}:${options.coalesceKey}` }
      : options;
    setPages((prev) => prev.map((p) => (p.id === targetPageId ? { ...p, ...fields } : p)), coalescedOptions);
  }, [setPages, activePageId]);

  const updatePageBackground = useCallback((fields: Partial<MockupPage>, options?: { coalesceKey?: string }) => {
    const targetPageId = activePageId;
    const coalescedOptions = options?.coalesceKey
      ? { coalesceKey: `${targetPageId}:${options.coalesceKey}` }
      : options;
    setPages((prev) => {
      const targetPage = prev.find((p) => p.id === targetPageId);
      if (!targetPage) return prev;
      const shouldSyncPanoramic =
        (targetPage.bgType === 'panoramic' || fields.bgType === 'panoramic') &&
        Object.keys(fields).some((k) => PANORAMIC_BG_FIELDS.has(k as keyof MockupPage));
      let panoramicFields: Partial<MockupPage> | null = null;
      if (shouldSyncPanoramic) {
        panoramicFields = {};
        for (const key of Object.keys(fields) as Array<keyof MockupPage>) {
          if (PANORAMIC_BG_FIELDS.has(key)) {
            (panoramicFields as Record<string, unknown>)[key] = fields[key];
          }
        }
      }
      return prev.map((p) => {
        if (p.id === targetPageId) return { ...p, ...fields };
        if (panoramicFields) return { ...p, ...panoramicFields };
        return p;
      });
    }, coalescedOptions);
  }, [setPages, activePageId]);

  // Convenience aliases for the active page's fields
  const bgType = activePage.bgType;
  const bgColor = activePage.bgColor;
  const bgGradient = activePage.bgGradient || DEFAULT_BG_GRADIENT;
  const bgImageSrc = activePage.bgImageSrc || '';
  const bgImageScale = activePage.bgImageScale ?? 1;
  const bgBlur = activePage.bgBlur;
  const showFrostedGlass = activePage.showFrostedGlass;
  const devices = activePage.devices;
  const titleText = activePage.title;
  const subtitleText = activePage.subtitle;
  const titleFontSize = activePage.titleFontSize;
  const subtitleFontSize = activePage.subtitleFontSize;
  const titleFontFamily = activePage.titleFontFamily;
  const subtitleFontFamily = activePage.subtitleFontFamily;
  const textAlign = activePage.textAlign || 'center';
  const customTextColor = activePage.customTextColor;
  const textOnTop = activePage.textOnTop !== false;
  const layout = activePage.layout || 'text-top';
  const showGlassReflection = activePage.showGlassReflection !== false;
  const showStatusBar = activePage.showStatusBar !== false;
  const shadowPreset = activePage.shadowPreset || 'premium';
  const titleOffsetX = activePage.titleOffsetX || 0;
  const titleOffsetY = activePage.titleOffsetY || 0;
  const titleAngle = activePage.titleAngle || 0;
  const subtitleOffsetX = activePage.subtitleOffsetX || 0;
  const subtitleOffsetY = activePage.subtitleOffsetY || 0;
  const subtitleAngle = activePage.subtitleAngle || 0;
  const hasTextTransform = !!(titleOffsetX || titleOffsetY || titleAngle || subtitleOffsetX || subtitleOffsetY || subtitleAngle);

  const handleResetTextTransform = useCallback(() => {
    updateActivePage({
      titleOffsetX: 0,
      titleOffsetY: 0,
      titleAngle: 0,
      subtitleOffsetX: 0,
      subtitleOffsetY: 0,
      subtitleAngle: 0,
    });
  }, [updateActivePage]);

  // Ensure activeDeviceIndex stays in bounds when switching pages or deleting devices
  useEffect(() => {
    if (activeDeviceIndex >= devices.length && devices.length > 0) {
      setActiveDeviceIndex(Math.max(0, devices.length - 1));
    }
  }, [activeDeviceIndex, devices.length]);

  const setBgType = (v: 'solid' | 'gradient' | 'image' | 'panoramic') => updatePageBackground({ bgType: v });
  const setBgColor = (v: string) => updatePageBackground({ bgColor: v }, { coalesceKey: 'bgColor' });
  const setBgGradient = (v: string[]) => updatePageBackground({ bgGradient: v }, { coalesceKey: 'bgGradient' });
  const setBgImageSrc = (v: string) => updatePageBackground({ bgImageSrc: v });
  const setBgImageScale = (v: number) => updatePageBackground({ bgImageScale: v }, { coalesceKey: 'bgImageScale' });
  const setBgBlur = (v: number) => updatePageBackground({ bgBlur: v }, { coalesceKey: 'bgBlur' });
  const setShowFrostedGlass = (v: boolean) => updateActivePage({ showFrostedGlass: v });
  const setLayout = (v: 'text-top' | 'text-bottom' | 'full-device') => updateActivePage({ layout: v });
  const setShowGlassReflection = (v: boolean) => updateActivePage({ showGlassReflection: v });
  const setShowStatusBar = (v: boolean) => updateActivePage({ showStatusBar: v });
  const setShadowPreset = (v: 'none' | 'soft' | 'premium') => updateActivePage({ shadowPreset: v });
  const setDevices = useCallback((v: DeviceInstance[] | ((prev: DeviceInstance[]) => DeviceInstance[]), options?: { coalesceKey?: string }) => {
    if (typeof v === 'function') {
      const targetPageId = activePageId;
      const coalescedOptions = options?.coalesceKey
        ? { coalesceKey: `${targetPageId}:${options.coalesceKey}` }
        : options;
      setPages(prev => prev.map((p) => p.id === targetPageId ? { ...p, devices: v(p.devices) } : p), coalescedOptions);
    } else {
      updateActivePage({ devices: v }, options);
    }
  }, [setPages, activePageId, updateActivePage]);
  const setTitleText = (v: string) => updateActivePage({ title: v }, { coalesceKey: 'title' });
  const setSubtitleText = (v: string) => updateActivePage({ subtitle: v }, { coalesceKey: 'subtitle' });
  const setTitleFontSize = (v: number) => updateActivePage({ titleFontSize: v }, { coalesceKey: 'titleFontSize' });
  const setSubtitleFontSize = (v: number) => updateActivePage({ subtitleFontSize: v }, { coalesceKey: 'subtitleFontSize' });
  const setTitleFontFamily = (v: string) => updateActivePage({ titleFontFamily: v });
  const setSubtitleFontFamily = (v: string) => updateActivePage({ subtitleFontFamily: v });
  const setTextAlign = (v: 'left' | 'center' | 'right') => updateActivePage({ textAlign: v });
  const setCustomTextColor = (v: string | undefined) => updateActivePage({ customTextColor: v }, { coalesceKey: 'customTextColor' });
  const setTextOnTop = (v: boolean) => updateActivePage({ textOnTop: v });

  // Viewport Zoom & Preview Aspect Ratio Spec
  const [zoom, setZoom] = useState<number>(30);
  const [previewSpecId, setPreviewSpecId] = useState<CanvasPreviewSpecId>('standard');
  const [isCenterSnapped, setIsCenterSnapped] = useState<boolean>(false);
  const activePreviewSpec = useMemo(
    () => CANVAS_PREVIEW_SPECS.find((s) => s.id === previewSpecId) ?? CANVAS_PREVIEW_SPECS[0],
    [previewSpecId]
  );

  // Canvas References
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [fabricCanvas, setFabricCanvas] = useState<Canvas | null>(null);
  const [deviceOverlayRect, setDeviceOverlayRect] = useState<{ left: number; top: number; width: number; height: number } | null>(null);

  // Sync state between global theme and DOM element class
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.remove('light');
    } else {
      root.classList.add('light');
    }
    try {
      localStorage.setItem('mockup_app_theme', JSON.stringify(theme));
    } catch { /* ignore */ }
  }, [theme]);

  // Initialize Fabric.js Canvas instance
  useEffect(() => {
    if (canvasRef.current) {
      const canvas = new Canvas(canvasRef.current, {
        width: 1242,
        height: 2208,
        backgroundColor: '#f5f5f4',
      });
      setFabricCanvas(canvas);
      (window as any).__canvas = canvas;

      return () => {
        canvas.dispose();
        setFabricCanvas(null);
        if ((window as any).__canvas === canvas) {
          delete (window as any).__canvas;
        }
      };
    }
  }, []);

  // Update Fabric.js Canvas dimensions when preview aspect-ratio spec changes
  useEffect(() => {
    if (!fabricCanvas) return;
    fabricCanvas.setDimensions({ width: activePreviewSpec.width, height: activePreviewSpec.height });
  }, [fabricCanvas, activePreviewSpec]);

  // 画布上直接拖拽/缩放/旋转标题、副标题与机型的手柄交互：
  // updateCanvas 每次都会 canvas.clear() 后整体重建，所以不能在事件回调里直接
  // 闭包读取 devices/layout 等值 (会拿到挂载时的旧值)。这里用一个 ref 始终持有
  // "最新" 的可编辑状态与 setter，事件处理函数只在 fabricCanvas 变化时绑定一次，
  // 但读取的永远是最新数据 —— 这是 React 里处理"稳定回调 + 易变数据"的标准写法。
  const latestEditableStateRef = useRef({
    pageId: activePageId,
    specId: activePreviewSpec.id,
    devices,
    layout,
    titleFontSize,
    subtitleFontSize,
    updateActivePage,
    setDevices,
  });
  latestEditableStateRef.current = {
    pageId: activePageId,
    specId: activePreviewSpec.id,
    devices,
    layout,
    titleFontSize,
    subtitleFontSize,
    updateActivePage,
    setDevices,
  };

  useEffect(() => {
    if (!fabricCanvas) return;
    const annotatedCanvas = fabricCanvas as AnnotatedCanvas;
    const isCanvasInSync = () => {
      const { pageId, specId } = latestEditableStateRef.current;
      return !annotatedCanvas._renderPending && annotatedCanvas._renderedPageId === pageId && annotatedCanvas._renderedSpecId === specId;
    };

    const handleObjectSelected = (e: { selected?: unknown[] }) => {
      if (!isCanvasInSync()) return;
      const target = e.selected?.[0] as CanvasTarget | undefined;
      if (target?.data?.role === 'device' && target.data.deviceId) {
        const { devices: curDevices } = latestEditableStateRef.current;
        const idx = curDevices.findIndex((d) => d.id === target.data?.deviceId);
        if (idx !== -1) {
          setActiveDeviceIndex(idx);
        }
        setInspectorTab('device');
      } else if (target?.data?.role === 'title' || target?.data?.role === 'subtitle') {
        setInspectorTab('text');
      }
    };

    const handleSelectionCleared = () => {
      setInspectorTab('canvas');
    };

    const handleTextEditingExited = (e: { target?: unknown }) => {
      if (!isCanvasInSync()) return;
      const target = e.target as { text?: string; data?: { role?: string } } | undefined;
      if (!target?.data?.role || typeof target.text !== 'string') return;
      const { updateActivePage: curUpdateActivePage } = latestEditableStateRef.current;
      if (target.data.role === 'title') {
        curUpdateActivePage({ title: target.text });
      } else if (target.data.role === 'subtitle') {
        curUpdateActivePage({ subtitle: target.text });
      }
    };

    const handleObjectMoving = (e: { target?: unknown }) => {
      const target = e.target as {
        left?: number;
        width?: number;
        scaleX?: number;
        originX?: string;
        set?: (props: Record<string, unknown>) => void;
        data?: { role?: string };
      } | undefined;
      if (!target || !target.data?.role || typeof target.left !== 'number') return;

      const canvasCenterX = fabricCanvas.getWidth() / 2;
      const SNAP_THRESHOLD = 18;
      if (target.data.role === 'device') {
        if (Math.abs(target.left - canvasCenterX) < SNAP_THRESHOLD) {
          target.set?.({ left: canvasCenterX });
          setIsCenterSnapped(true);
        } else {
          setIsCenterSnapped(false);
        }
      } else if (target.data.role === 'title' || target.data.role === 'subtitle') {
        const objWidth = (target.width || 0) * (target.scaleX || 1);
        const objCenterX = target.left + objWidth / 2;
        if (Math.abs(objCenterX - canvasCenterX) < SNAP_THRESHOLD) {
          target.set?.({ left: canvasCenterX - objWidth / 2 });
          setIsCenterSnapped(true);
        } else {
          setIsCenterSnapped(false);
        }
      }
    };

    const handleObjectModified = (e: { target?: unknown }) => {
      setIsCenterSnapped(false);
      if (!isCanvasInSync()) return;
      const target = e.target as (Record<string, unknown> & {
        left: number; top: number; scaleX: number; scaleY: number; angle: number;
        data?: { role?: string; deviceId?: string };
      }) | undefined;
      const data = target?.data;
      if (!target || !data?.role) return;

      const {
        devices: curDevices,
        layout: curLayout,
        titleFontSize: curTitleFontSize,
        subtitleFontSize: curSubtitleFontSize,
        updateActivePage: curUpdateActivePage,
        setDevices: curSetDevices,
      } = latestEditableStateRef.current;

      const canvasWidth = fabricCanvas.getWidth();
      const canvasHeight = fabricCanvas.getHeight();
      const snapshot: ObjectTransformSnapshot = {
        left: target.left,
        top: target.top,
        scaleX: target.scaleX,
        scaleY: target.scaleY,
        angle: target.angle,
      };

      const lastTitleHeight = (fabricCanvas as unknown as { _lastTitleHeight?: number })._lastTitleHeight || 0;
      const lastSubtitleHeight = (fabricCanvas as unknown as { _lastSubtitleHeight?: number })._lastSubtitleHeight || 0;

      if (data.role === 'device' && data.deviceId) {
        const idx = curDevices.findIndex((d) => d.id === data.deviceId);
        if (idx === -1) return;
        setActiveDeviceIndex(idx);
        const updates = computeDeviceTransformUpdate(snapshot, curDevices[idx], curLayout, canvasWidth, canvasHeight, lastTitleHeight, lastSubtitleHeight);
        curSetDevices(curDevices.map((d, i) => (i === idx ? { ...d, ...updates } : d)));
      } else if (data.role === 'title') {
        const result = computeTextTransformUpdate(snapshot, 'title', curLayout, canvasHeight, curTitleFontSize, lastTitleHeight, curDevices, canvasWidth);
        curUpdateActivePage({
          titleOffsetX: result.offsetX,
          titleOffsetY: result.offsetY,
          titleAngle: result.angle,
          titleFontSize: result.fontSize,
        });
      } else if (data.role === 'subtitle') {
        const result = computeTextTransformUpdate(snapshot, 'subtitle', curLayout, canvasHeight, curSubtitleFontSize, lastTitleHeight, curDevices, canvasWidth);
        curUpdateActivePage({
          subtitleOffsetX: result.offsetX,
          subtitleOffsetY: result.offsetY,
          subtitleAngle: result.angle,
          subtitleFontSize: result.fontSize,
        });
      }
    };

    const clearSnap = () => setIsCenterSnapped(false);
    fabricCanvas.on('object:moving', handleObjectMoving);
    fabricCanvas.on('object:modified', handleObjectModified);
    fabricCanvas.on('mouse:up', clearSnap);
    fabricCanvas.on('selection:created', handleObjectSelected);
    fabricCanvas.on('selection:updated', handleObjectSelected);
    fabricCanvas.on('selection:cleared', handleSelectionCleared);
    fabricCanvas.on('text:editing:exited', handleTextEditingExited);
    return () => {
      fabricCanvas.off('object:moving', handleObjectMoving);
      fabricCanvas.off('object:modified', handleObjectModified);
      fabricCanvas.off('mouse:up', clearSnap);
      fabricCanvas.off('selection:created', handleObjectSelected);
      fabricCanvas.off('selection:updated', handleObjectSelected);
      fabricCanvas.off('selection:cleared', handleSelectionCleared);
      fabricCanvas.off('text:editing:exited', handleTextEditingExited);
    };
  }, [fabricCanvas]);

  // No more bidirectional sync effects needed — pages[activePageIndex] is the
  // single source of truth and the setter functions above update it directly.

  const [lastWrite, setLastWrite] = useState<{
    pages: MockupPage[];
    screenshots: string[];
    result: number | 'failed';
  }>();
  const saveStatus = !project.db ? 'failed'
    : lastWrite?.pages === pages && lastWrite.screenshots === screenshots ? lastWrite.result : 'saving';
  useEffect(() => {
    if (!project.db) return;
    let current = true;
    saveProject(project.db, { pages: dehydratePagesForStorage(pages, screenshots), screenshots }).then(
      () => { if (current) setLastWrite({ pages, screenshots, result: Date.now() }); },
      () => { if (current) setLastWrite({ pages, screenshots, result: 'failed' }); },
    );
    return () => { current = false; };
  }, [project.db, pages, screenshots]);

  // Draw and render the FabricJS canvas when state changes (debounced)
  const drawTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => {
    if (!fabricCanvas) return;
    let cancelled = false;
    const annotated = fabricCanvas as AnnotatedCanvas;
    annotated._renderPending = true;
    const renderPageId = activePageId;
    const renderSpecId = activePreviewSpec.id;
    const renderPageIndex = safePageIndex;
    const renderDevices = devices;
    const renderLayout = layout;
    clearTimeout(drawTimerRef.current);
    drawTimerRef.current = setTimeout(async () => {
      if (cancelled) return;
      if (document.fonts && document.fonts.load) {
        try {
          await Promise.all([
            document.fonts.load(`1em "${titleFontFamily}"`),
            document.fonts.load(`1em "${subtitleFontFamily}"`)
          ]);
        } catch (e) {
          console.warn('Failed to load Google Fonts, falling back to system fonts:', e);
        }
      }
      if (cancelled) return;

      // Fabric clears the previous objects on redraw, including selections made during the debounce.
      const sameView = annotated._renderedPageId === renderPageId && annotated._renderedSpecId === renderSpecId;
      const selected = await updateCanvas(
        fabricCanvas,
        {
          bgType,
          bgColor,
          bgGradient,
          bgImageSrc,
          bgImageScale,
          bgBlur,
          showFrostedGlass,
          devices: renderDevices,
          titleText,
          subtitleText,
          titleFontSize,
          subtitleFontSize,
          titleFontFamily,
          subtitleFontFamily,
          textAlign,
          customTextColor,
          textOnTop,
          layout: renderLayout,
          showGlassReflection,
          showStatusBar,
          shadowPreset,
          titleOffsetX,
          titleOffsetY,
          titleAngle,
          subtitleOffsetX,
          subtitleOffsetY,
          subtitleAngle,
        },
        renderPageIndex
      );
      if (cancelled) return;

      const annotatedCanvas = fabricCanvas as AnnotatedCanvas;
      annotatedCanvas._renderedPageId = renderPageId;
      annotatedCanvas._renderedSpecId = renderSpecId;
      annotatedCanvas._renderPending = false;

      const selection = sameView ? (selected as CanvasTarget | undefined)?.data : undefined;
      if (selection?.role && !fabricCanvas.getActiveObject()) {
        const replacement = fabricCanvas.getObjects().find((object) => {
          const data = (object as CanvasTarget).data;
          return data?.role === selection.role && data?.deviceId === selection.deviceId;
        });
        if (replacement) {
          fabricCanvas.setActiveObject(replacement);
          fabricCanvas.requestRenderAll();
        }
      }

      if (renderDevices.length > 0) {
        const lastTitleHeight = annotatedCanvas._lastTitleHeight || 0;
        const lastSubtitleHeight = annotatedCanvas._lastSubtitleHeight || 0;
        const rect = computeDeviceRect(
          renderDevices[0],
          renderLayout,
          fabricCanvas.getWidth(),
          fabricCanvas.getHeight(),
          lastTitleHeight,
          lastSubtitleHeight
        );
        setDeviceOverlayRect({
          left: rect.centerX - rect.width / 2,
          top: rect.centerY - rect.height / 2,
          width: rect.width,
          height: rect.height,
        });
      } else {
        setDeviceOverlayRect(null);
      }
    }, 150);
    return () => {
      cancelled = true;
      annotated._renderPending = true;
      cancelPendingCanvasRender();
      clearTimeout(drawTimerRef.current);
    };
  }, [
    fabricCanvas,
    activePageId,
    activePreviewSpec,
    safePageIndex,
    bgType,
    bgColor,
    bgGradient,
    bgImageSrc,
    bgImageScale,
    bgBlur,
    showFrostedGlass,
    devices,
    titleText,
    subtitleText,
    titleFontSize,
    subtitleFontSize,
    titleFontFamily,
    subtitleFontFamily,
    textAlign,
    customTextColor,
    textOnTop,
    layout,
    showGlassReflection,
    showStatusBar,
    shadowPreset,
    titleOffsetX,
    titleOffsetY,
    titleAngle,
    subtitleOffsetX,
    subtitleOffsetY,
    subtitleAngle,
  ]);

  // Select screenshot from LeftSidebar -> also bind it to the currently active device
  const handleSelectScreenshot = useCallback((index: number) => {
    setSelectedScreenshotIndex(index);
    const src = screenshots[index];
    if (!src) return;
    setDevices((prevDevs) => {
      const targetIdx = prevDevs[activeDeviceIndex] ? activeDeviceIndex : 0;
      return prevDevs.map((d, i) => (i === targetIdx ? { ...d, screenshotSrc: src } : d));
    });
  }, [screenshots, activeDeviceIndex, setDevices]);

  // Delete screenshot from LeftSidebar asset library
  const handleDeleteScreenshot = useCallback((index: number) => {
    const removedSrc = screenshotsRef.current[index];
    const nextScreenshots = screenshotsRef.current.filter((_, i) => i !== index);
    screenshotsRef.current = nextScreenshots;
    setScreenshots(nextScreenshots);
    setSelectedScreenshotIndex((prevIdx) => (prevIdx === index ? -1 : prevIdx > index ? prevIdx - 1 : prevIdx));
    if (removedSrc) {
      setPages((prevPages) =>
        prevPages.map((p) => ({
          ...p,
          devices: p.devices.map((d) => (d.screenshotSrc === removedSrc ? { ...d, screenshotSrc: undefined } : d)),
        }))
      );
    }
    showToast('已移除截图素材');
  }, [setPages]);

  // Handle uploading screenshots
  const handleUploadScreenshot = useCallback((file: File) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      if (e.target?.result && typeof e.target.result === 'string') {
        const newSrc = e.target.result;
        const nextScreenshots = [...screenshotsRef.current, newSrc];
        screenshotsRef.current = nextScreenshots;
        setScreenshots(nextScreenshots);
        setSelectedScreenshotIndex(nextScreenshots.length - 1);
        
        // Auto bind uploaded screen to the active selected device
        setDevices((prevDevs) => {
          const targetIdx = prevDevs[activeDeviceIndex] ? activeDeviceIndex : 0;
          return prevDevs.map((d, i) => i === targetIdx ? { ...d, screenshotSrc: newSrc } : d);
        });
      }
    };
    reader.readAsDataURL(file);
  }, [setDevices, activeDeviceIndex]);

  // 批量导入截图：第一张沿用原有行为绑定到当前激活画幅的设备0，其余每张各自
  // 新建一个画幅 (复用当前画幅的背景/设备/文案设置)，方便一次性铺好一整套多画幅商店截图。
  const handleUploadScreenshots = useCallback((files: File[]) => {
    if (files.length === 0) return;
    Promise.all(
      files.map(
        (file) =>
          new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = (e) => {
              if (e.target?.result && typeof e.target.result === 'string') resolve(e.target.result);
              else reject(new Error('文件读取失败'));
            };
            reader.onerror = () => reject(new Error('文件读取失败'));
            reader.readAsDataURL(file);
          })
      )
    )
      .then((dataUrls) => {
        const [first, ...rest] = dataUrls;
        const startIndex = screenshotsRef.current.length;
        const nextScreenshots = [...screenshotsRef.current, ...dataUrls];
        screenshotsRef.current = nextScreenshots;
        setScreenshots(nextScreenshots);
        setSelectedScreenshotIndex(startIndex);
        setDevices((prevDevs) => {
          const targetIdx = prevDevs[activeDeviceIndex] ? activeDeviceIndex : 0;
          return prevDevs.map((d, i) => (i === targetIdx ? { ...d, screenshotSrc: first } : d));
        });

        if (rest.length > 0) {
          setPages((prevPages) => {
            const basePage = prevPages[safePageIndex] ?? prevPages[0];
            const newPages: MockupPage[] = rest.map((src) => ({
              ...basePage,
              id: createUniqueId('page'),
              devices: basePage.devices.map((d, di) =>
                di === 0
                  ? { ...d, id: createUniqueId('dev'), screenshotSrc: src }
                  : { ...d, id: createUniqueId('dev') }
              ),
            }));
            return [...prevPages, ...newPages];
          });
          showToast(`已导入 ${dataUrls.length} 张截图，新增 ${rest.length} 个画幅`);
        }
      })
      .catch((error) => {
        console.error('Batch screenshot upload failed', error);
        showToast('部分截图导入失败，请重试');
      });
  }, [safePageIndex, activeDeviceIndex, setPages, setDevices]);

  useEffect(() => {
    (window as any).__uploadScreenshot = (dataUrl: string) => {
      const nextScreenshots = [...screenshotsRef.current, dataUrl];
      screenshotsRef.current = nextScreenshots;
      setScreenshots(nextScreenshots);
      setSelectedScreenshotIndex(nextScreenshots.length - 1);
      setDevices((prevDevs) =>
        prevDevs.map((d, i) => i === 0 ? { ...d, screenshotSrc: dataUrl } : d)
      );
    };
  }, [setDevices]);

  // Manage slides
  const handleAddPage = () => {
    const newId = createUniqueId('page');
    const newPage: MockupPage = {
      id: newId,
      title: appMsg.defaults.newPageTitle,
      subtitle: appMsg.defaults.newPageSubtitle,
      bgType: bgType,
      bgColor: bgColor,
      bgGradient: bgGradient,
      bgImageSrc: bgImageSrc,
      bgImageScale: bgImageScale,
      bgBlur: bgBlur,
      showFrostedGlass: showFrostedGlass,
      devices: devices.map(d => ({ ...d, id: createUniqueId('dev') })),
      titleFontFamily: titleFontFamily,
      subtitleFontFamily: subtitleFontFamily,
      titleFontSize: titleFontSize,
      subtitleFontSize: subtitleFontSize,
      textAlign: textAlign,
      customTextColor: customTextColor,
      textOnTop: textOnTop,
      layout: layout,
      showGlassReflection: showGlassReflection,
      showStatusBar: showStatusBar,
      shadowPreset: shadowPreset,
    };
    setPages((prev) => [...prev, newPage]);
    setActivePageIndex(pages.length);
  };

  // 删除画幅是可逆操作 (全局 undo/redo 已覆盖)，因此不再用阻塞式确认弹窗拦截，
  // 而是直接执行 + 附带"撤销"操作的 toast，减少一次多余的点击确认。
  const handleDeletePage = useCallback((index: number) => {
    let deleted = false;
    let blocked = false;
    let nextSnapshot: MockupPage[] | null = null;
    setPages((prev) => {
      if (prev.length <= 1) {
        blocked = true;
        return prev;
      }
      if (index < 0 || index >= prev.length) return prev;
      deleted = true;
      nextSnapshot = prev.filter((_, i) => i !== index);
      return nextSnapshot;
    });
    if (blocked) {
      showToast(appMsg.toasts.keepAtLeastOnePage);
      return;
    }
    if (!deleted || !nextSnapshot) return;
    const previousActiveIndex = safePageIndex;
    setActivePageIndex((prevIdx) => {
      if (prevIdx > index) return prevIdx - 1;
      if (prevIdx === index) return Math.max(0, index - 1);
      return prevIdx;
    });
    showToast(formatMessage(appMsg.toasts.deletedPage, { n: index + 1 }), {
      label: appMsg.header.undo,
      onClick: () => {
        undo();
        setActivePageIndex(previousActiveIndex);
      },
    }, { expectedPages: nextSnapshot });
  }, [setPages, safePageIndex, undo]);

  // 复制当前画幅：克隆完整状态 (背景/设备/文案) 插入到紧随其后的位置并激活，
  // 支持点击 AssetDock 上的复制按钮，也支持 Ctrl/Cmd+D 快捷键。
  const handleDuplicatePage = useCallback((index?: number) => {
    const sourceIndex = index ?? safePageIndex;
    setPages((prev) => {
      const source = prev[sourceIndex];
      if (!source) return prev;
      const clone: MockupPage = {
        ...source,
        id: createUniqueId('page'),
        devices: source.devices.map((d) => ({ ...d, id: createUniqueId('dev') })),
      };
      const next = [...prev];
      next.splice(sourceIndex + 1, 0, clone);
      return next;
    });
    setActivePageIndex(sourceIndex + 1);
    showToast('已复制画幅');
  }, [safePageIndex, setPages]);

  // 全局快捷键：Ctrl/Cmd+D 复制当前画幅，Ctrl/Cmd + +/- 缩放画布。
  // +/- 会被浏览器默认拦截为整页缩放，这里主动 preventDefault 改为缩放画布本身；
  // 输入框内输入 +/- 字符时跳过，避免打断正常打字。
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (activeTool !== 'screenshots' || isExporting) return;
      const isCtrlOrCmd = e.ctrlKey || e.metaKey;
      if (!isCtrlOrCmd) return;
      if (shouldIgnoreGlobalShortcut(e)) return;

      if (e.key.toLowerCase() === 'd') {
        e.preventDefault();
        handleDuplicatePage();
      } else if (e.key === '=' || e.key === '+') {
        e.preventDefault();
        setZoom((z) => Math.min(200, z + 10));
      } else if (e.key === '-') {
        e.preventDefault();
        setZoom((z) => Math.max(10, z - 10));
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [activeTool, isExporting, handleDuplicatePage]);

  // 拖拽调整画幅顺序：把 fromIndex 处的画幅移动到 toIndex，并让当前激活页跟随同一张画幅
  // 一起移动 (而不是跟随原来的下标)，避免拖拽后用户正在编辑的画幅意外切换成别的内容。
  const handleReorderPages = useCallback((fromIndex: number, toIndex: number) => {
    if (fromIndex === toIndex) return;
    setPages((prev) => {
      if (fromIndex < 0 || fromIndex >= prev.length || toIndex < 0 || toIndex >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      return next;
    });
    setActivePageIndex((prevActive) => {
      if (prevActive === fromIndex) return toIndex;
      if (fromIndex < prevActive && toIndex >= prevActive) return prevActive - 1;
      if (fromIndex > prevActive && toIndex <= prevActive) return prevActive + 1;
      return prevActive;
    });
  }, [setPages]);

  // Trigger size modal config
  const handleExport = () => {
    if (activeTool === 'icons') {
      if (!iconSourceDataUrl) {
        showToast('请先上传图标原图');
        return;
      }
      setShowIconExportModal(true);
      return;
    }
    setShowExportModal(true);
  };

  // Run the ZIP export sequentially
  const runZipExport = async () => {
    const selectedPresets = EXPORT_PRESETS.filter(p => exportSizes[p.id]);
    if (selectedPresets.length === 0) {
      showToast('请至少勾选一个导出尺寸规格！');
      return;
    }

    setShowExportModal(false);
    setIsExporting(true);
    setExportProgress('准备画布环境...');

    let exportCanvas: StaticCanvas | null = null;
    try {
      const { default: JSZip } = await import('jszip');
      const zip = new JSZip();

      // 创建离线静态 canvas 元素 (StaticCanvas 无需绑定 mouse/touch 交互层，导出重采样更快)
      const exportEl = document.createElement('canvas');
      exportCanvas = new StaticCanvas(exportEl, { renderOnAddRemove: false });

      for (const preset of selectedPresets) {
        // 重置物理像素大小以重采样
        exportCanvas.setDimensions({ width: preset.width, height: preset.height });

        for (let i = 0; i < pages.length; i++) {
          const page = pages[i];
          setExportProgress(`正在渲染 [${preset.name}] 第 ${i + 1}/${pages.length} 页...`);

          await updateCanvas(
            exportCanvas,
            {
              bgType: page.bgType || 'solid',
              bgColor: page.bgColor,
              bgGradient: page.bgGradient,
              bgImageSrc: page.bgImageSrc,
              bgImageScale: page.bgImageScale ?? 1,
              bgBlur: page.bgBlur !== undefined ? page.bgBlur : 0,
              showFrostedGlass: !!page.showFrostedGlass,
              devices: page.devices || [],
              titleText: page.title,
              subtitleText: page.subtitle,
              titleFontSize: page.titleFontSize || 92,
              subtitleFontSize: page.subtitleFontSize || 44,
              titleFontFamily: page.titleFontFamily || 'Playfair Display',
              subtitleFontFamily: page.subtitleFontFamily || 'Geist',
              textAlign: page.textAlign || 'center',
              customTextColor: page.customTextColor,
              textOnTop: page.textOnTop !== false,
              layout: page.layout || 'text-top',
              showGlassReflection: page.showGlassReflection !== false,
              showStatusBar: page.showStatusBar !== false,
              shadowPreset: page.shadowPreset || 'premium',
              titleOffsetX: page.titleOffsetX || 0,
              titleOffsetY: page.titleOffsetY || 0,
              titleAngle: page.titleAngle || 0,
              subtitleOffsetX: page.subtitleOffsetX || 0,
              subtitleOffsetY: page.subtitleOffsetY || 0,
              subtitleAngle: page.subtitleAngle || 0,
            },
            i,
            true
          );

          // 导出 PNG：直接写入 base64 到 JSZip，省去 6 次大尺寸 PNG 重复编码/解码与 Blob 分配
          const dataUrl = exportCanvas.getElement().toDataURL('image/png');
          zip.file(`${preset.folder}/page_${i + 1}.png`, dataUrl.split(',')[1], { base64: true });
        }
      }

      setExportProgress('正在生成压缩包，请稍候...');
      const zipBlob = await zip.generateAsync({ type: 'blob', compression: 'STORE' });

      // 下载
      const downloadUrl = URL.createObjectURL(zipBlob);
      const downloadLink = document.createElement('a');
      downloadLink.href = downloadUrl;
      downloadLink.download = 'mockup_app_screenshots.zip';
      document.body.appendChild(downloadLink);
      downloadLink.click();
      document.body.removeChild(downloadLink);
      setTimeout(() => URL.revokeObjectURL(downloadUrl), 10000);
    } catch (error) {
      console.error('Error generating mockup ZIP export:', error);
      showToast(describeExportError(error));
    } finally {
      exportCanvas?.dispose();
      setIsExporting(false);
      setExportProgress('');
    }
  };

  return (
    <div className="app-shell">
      {/* 头部栏 */}
      <AppHeader
        activeTool={activeTool}
        setActiveTool={setActiveTool}
        theme={theme}
        toggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        onExport={handleExport}
        leftSidebarCollapsed={leftSidebarCollapsed}
        setLeftSidebarCollapsed={setLeftSidebarCollapsed}
        rightSidebarCollapsed={rightSidebarCollapsed}
        setRightSidebarCollapsed={setRightSidebarCollapsed}
        onUndo={undo}
        onRedo={redo}
        canUndo={canUndo}
        canRedo={canRedo}
        onToggleHistory={() => setShowIconHistoryDrawer(!showIconHistoryDrawer)}
        saveStatus={saveStatus}
        onShowHelp={() => { setHelpSearchQuery(''); setShowHelpModal(true); }}
      />

      {/* 主工作区 */}
      {activeTool === 'icons' && iconSaveFailed && <div role="alert">{appMsg.toasts.iconDraftFailed}</div>}
      <div className={`app-main ${activeTool === 'privacy' ? 'full-bleed' : leftSidebarCollapsed && rightSidebarCollapsed ? 'both-collapsed' : leftSidebarCollapsed ? 'left-collapsed' : rightSidebarCollapsed ? 'right-collapsed' : ''}`}>
        {activeTool === 'privacy' && (
          <main className="privacy-tool-container">
            <Suspense fallback={<span role="status">{appMsg.loading}</span>}>
              <PrivacyToolWorkspace onToast={showToast} />
            </Suspense>
          </main>
        )}
        {activeTool !== 'privacy' && (
        <LeftSidebar
          activeTool={activeTool}
          screenshots={screenshots}
          onUploadScreenshot={handleUploadScreenshot}
          onUploadScreenshots={handleUploadScreenshots}
          onSelectScreenshot={handleSelectScreenshot}
          onDeleteScreenshot={handleDeleteScreenshot}
          selectedScreenshotIndex={selectedScreenshotIndex}
          customPresets={customPresets}
          onSavePreset={handleSavePreset}
          onDeletePreset={handleDeletePreset}
          onApplyPreset={handleApplyPreset}
          collapsed={leftSidebarCollapsed}
          hasIconImage={!!iconSourceDataUrl}
          iconSizePreviews={iconSizePreviews}
          onUploadIcon={handleUploadIcon}
          pages={pages}
          activePageIndex={safePageIndex}
          setActivePageIndex={setActivePageIndex}
          onAddPage={handleAddPage}
          onDeletePage={handleDeletePage}
          onDuplicatePage={handleDuplicatePage}
          onReorderPages={handleReorderPages}
        />
        )}

        <main
          className="viewport-container"
          style={{ display: activeTool === 'privacy' ? 'none' : undefined }}
          aria-hidden={activeTool === 'privacy' || undefined}
        >
          <CanvasViewport
            activeTool={activeTool === 'icons' ? 'icons' : 'screenshots'}
            zoom={zoom}
            setZoom={setZoom}
            canvasRef={canvasRef}
            canvasWidth={activePreviewSpec.width}
            canvasHeight={activePreviewSpec.height}
            previewSpecId={previewSpecId}
            onChangePreviewSpec={setPreviewSpecId}
            isCenterSnapped={isCenterSnapped}
            onFileDrop={handleUploadScreenshot}
            onFilesDrop={handleUploadScreenshots}
            hasScreenshots={devices.some(d => d.screenshotSrc)}
            deviceOverlayRect={deviceOverlayRect}
            iconCanvasRef={iconCanvasRef}
            hasIconImage={!!iconSourceDataUrl}
            onIconFileDrop={handleUploadIcon}
            iconPlatformPreview={iconPlatformPreview}
            setIconPlatformPreview={setIconPlatformPreview}
            iconWarning={iconWarning}
            iconPadding={iconPadding}
            setIconPadding={setIconPadding}
            iconPaddingY={iconPaddingY}
            setIconPaddingY={setIconPaddingY}
            iconOffsetX={iconOffsetX}
            setIconOffsetX={setIconOffsetX}
            iconOffsetY={iconOffsetY}
            setIconOffsetY={setIconOffsetY}
            iconContentScale={iconContentScale}
            setIconContentScale={setIconContentScale}
          />
        </main>

        {/* 右侧属性控制面板 */}
        {activeTool !== 'privacy' && (
        <RightPropertiesPanel
          activeTool={activeTool}
          inspectorTab={inspectorTab}
          setInspectorTab={setInspectorTab}
          updatePageBackground={updatePageBackground}
          bgType={bgType}
          setBgType={setBgType}
          bgColor={bgColor}
          setBgColor={setBgColor}
          setBgGradient={setBgGradient}
          bgImageSrc={bgImageSrc}
          setBgImageSrc={setBgImageSrc}
          bgImageScale={bgImageScale}
          setBgImageScale={setBgImageScale}
          bgBlur={bgBlur}
          setBgBlur={setBgBlur}
          showFrostedGlass={showFrostedGlass}
          setShowFrostedGlass={setShowFrostedGlass}
          devices={devices}
          setDevices={setDevices}
          screenshots={screenshots}
          activeDeviceIndex={activeDeviceIndex}
          setActiveDeviceIndex={setActiveDeviceIndex}
          titleText={titleText}
          setTitleText={setTitleText}
          subtitleText={subtitleText}
          setSubtitleText={setSubtitleText}
          titleFontSize={titleFontSize}
          setTitleFontSize={setTitleFontSize}
          subtitleFontSize={subtitleFontSize}
          setSubtitleFontSize={setSubtitleFontSize}
          titleFontFamily={titleFontFamily}
          setTitleFontFamily={setTitleFontFamily}
          subtitleFontFamily={subtitleFontFamily}
          setSubtitleFontFamily={setSubtitleFontFamily}
          textAlign={textAlign}
          setTextAlign={setTextAlign}
          customTextColor={customTextColor}
          setCustomTextColor={setCustomTextColor}
          textOnTop={textOnTop}
          setTextOnTop={setTextOnTop}
          hasTextTransform={hasTextTransform}
          onResetTextTransform={handleResetTextTransform}
          layout={layout}
          setLayout={setLayout}
          showGlassReflection={showGlassReflection}
          setShowGlassReflection={setShowGlassReflection}
          showStatusBar={showStatusBar}
          setShowStatusBar={setShowStatusBar}
          shadowPreset={shadowPreset}
          setShadowPreset={setShadowPreset}
          showToast={showToast}
          onUndoLastAction={undo}
          collapsed={rightSidebarCollapsed}
          hasIconImage={!!iconSourceDataUrl}
          iconSourceDataUrl={iconSourceDataUrl}
          iconPadding={iconPadding}
          setIconPadding={setIconPadding}
          iconPaddingY={iconPaddingY}
          setIconPaddingY={setIconPaddingY}
          iconBgColor={iconBgColor}
          setIconBgColor={setIconBgColor}
          iconHasAlpha={iconHasAlpha}
          iconForegroundScale={iconForegroundScale}
          setIconForegroundScale={setIconForegroundScale}
          iconContentScale={iconContentScale}
          setIconContentScale={setIconContentScale}
          iconBgMode={iconBgMode}
          setIconBgMode={setIconBgMode}
          iconBgGradient={iconBgGradient}
          setIconBgGradient={setIconBgGradient}
          onSaveIconHistory={() => {
            setIconHistoryNameValue(`方案 ${iconHistory.length + 1}`);
            setShowIconHistoryNameInput(true);
          }}
        />
        )}
      </div>

      {/* 保存图标方案命名对话框 (替代原生 prompt()) */}
      {showIconHistoryNameInput && (
        <div
          role="dialog"
          aria-modal="true"
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'var(--overlay-bg)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 'var(--z-modal)',
          }}
          onClick={() => setShowIconHistoryNameInput(false)}
        >
          <FocusTrap onEscape={() => setShowIconHistoryNameInput(false)}>
            <div className="ds-panel" style={{
              width: '320px',
              display: 'flex',
              flexDirection: 'column',
              gap: '14px',
              boxShadow: 'var(--shadow-lg)',
            }} onClick={(e) => e.stopPropagation()}>
              <label className="ds-label" htmlFor="icon-history-name-input">方案名称</label>
              <input
                id="icon-history-name-input"
                type="text"
                className="ds-input"
                value={iconHistoryNameValue}
                autoFocus
                onChange={(e) => setIconHistoryNameValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    handleSaveIconHistory(iconHistoryNameValue);
                    setShowIconHistoryNameInput(false);
                  }
                }}
                placeholder="请输入方案名称"
              />
              <div style={{ display: 'flex', gap: '8px' }}>
                <button className="ds-btn" style={{ flex: 1 }} onClick={() => setShowIconHistoryNameInput(false)}>取消</button>
                <button
                  className="ds-btn ds-btn-primary"
                  style={{ flex: 1 }}
                  onClick={() => {
                    handleSaveIconHistory(iconHistoryNameValue);
                    setShowIconHistoryNameInput(false);
                  }}
                >
                  保存方案
                </button>
              </div>
            </div>
          </FocusTrap>
        </div>
      )}

      {/* 帮助与快捷键面板 */}
      {showHelpModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="help-modal-title"
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'var(--overlay-bg)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 'var(--z-modal)',
          }}
          onClick={() => setShowHelpModal(false)}
        >
          <FocusTrap onEscape={() => setShowHelpModal(false)}>
            <div className="ds-panel" style={{
              width: '440px',
              maxHeight: '80vh',
              display: 'flex',
              flexDirection: 'column',
              gap: '14px',
              boxShadow: 'var(--shadow-lg)',
            }} onClick={(e) => e.stopPropagation()}>
              <span id="help-modal-title" style={{ fontSize: '15px', fontWeight: 600, color: 'var(--ink-primary)' }}>
                帮助与快捷键
              </span>

              <div style={{ position: 'relative', flexShrink: 0 }}>
                <Search size={13} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--ink-tertiary)' }} />
                <input
                  type="text"
                  className="ds-input"
                  style={{ paddingLeft: '30px', width: '100%' }}
                  placeholder="搜索快捷键或使用提示…"
                  value={helpSearchQuery}
                  onChange={(e) => setHelpSearchQuery(e.target.value)}
                  autoFocus
                />
              </div>

              <div style={{ overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: '16px' }}>
                {(() => {
                  const q = helpSearchQuery.trim().toLowerCase();
                  const filtered = q
                    ? HELP_ENTRIES.filter((e) =>
                        e.desc.toLowerCase().includes(q) ||
                        e.category.toLowerCase().includes(q) ||
                        (e.keys && e.keys.toLowerCase().includes(q))
                      )
                    : HELP_ENTRIES;

                  if (filtered.length === 0) {
                    return (
                      <p style={{ fontSize: '13px', color: 'var(--ink-tertiary)', textAlign: 'center', padding: '20px 0' }}>
                        未找到匹配"{helpSearchQuery}"的内容
                      </p>
                    );
                  }

                  const categories = Array.from(new Set(filtered.map((e) => e.category)));
                  return categories.map((category) => (
                    <div key={category}>
                      <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--ink-secondary)', marginBottom: '8px' }}>
                        {category}
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                        {filtered.filter((e) => e.category === category).map((entry, i) => (
                          entry.keys ? (
                            <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', fontSize: '13px' }}>
                              <span style={{ color: 'var(--ink-secondary)' }}>{entry.desc}</span>
                              <kbd style={{
                                fontSize: '11px',
                                fontFamily: 'inherit',
                                padding: '3px 8px',
                                backgroundColor: 'var(--bg-tertiary)',
                                border: '1px solid var(--border-primary)',
                                borderRadius: 'var(--radius-sm)',
                                color: 'var(--ink-primary)',
                                whiteSpace: 'nowrap',
                                flexShrink: 0,
                              }}>
                                {entry.keys}
                              </kbd>
                            </div>
                          ) : (
                            <div key={i} style={{ display: 'flex', gap: '8px', fontSize: '13px', color: 'var(--ink-secondary)', lineHeight: 1.5 }}>
                              <Info size={13} strokeWidth={2} style={{ flexShrink: 0, marginTop: '3px', color: 'var(--ink-tertiary)' }} />
                              <span>{entry.desc}</span>
                            </div>
                          )
                        ))}
                      </div>
                    </div>
                  ));
                })()}
              </div>

              <button className="ds-btn ds-btn-primary" style={{ width: '100%', flexShrink: 0 }} onClick={() => setShowHelpModal(false)}>
                知道了
              </button>
            </div>
          </FocusTrap>
        </div>
      )}

      {/* 图标导出平台选择模态弹窗 */}
      {showIconExportModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="icon-export-modal-title"
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'var(--overlay-bg)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 'var(--z-modal)',
          }}
          onClick={() => setShowIconExportModal(false)}
        >
          <FocusTrap onEscape={() => setShowIconExportModal(false)}>
          <div className="ds-panel" style={{
            width: '380px',
            backgroundColor: 'var(--bg-secondary)',
            border: '1px solid var(--border-primary)',
            padding: '24px',
            display: 'flex',
            flexDirection: 'column',
            gap: '20px',
            boxShadow: 'var(--shadow-lg)',
          }} onClick={(e) => e.stopPropagation()}>
            <h3 id="icon-export-modal-title" style={{ fontSize: '16px', margin: 0, color: 'var(--ink-primary)' }}>
              导出应用图标包
            </h3>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <span className="ds-label">{appMsg.modals.iconExportLabel}</span>
              <label className="legal-checkbox-row" style={{ padding: '10px 12px' }}>
                <span style={{ color: 'var(--ink-primary)' }}>{appMsg.modals.iconExportIos}</span>
                <input
                  type="checkbox"
                  checked={iconExportPlatforms.ios}
                  onChange={(e) => setIconExportPlatforms({ ...iconExportPlatforms, ios: e.target.checked })}
                  style={{ width: '16px', height: '16px', cursor: 'pointer', accentColor: 'var(--accent)', flexShrink: 0 }}
                />
              </label>
              <label className="legal-checkbox-row" style={{ padding: '10px 12px' }}>
                <span style={{ color: 'var(--ink-primary)' }}>{appMsg.modals.iconExportAndroid}</span>
                <input
                  type="checkbox"
                  checked={iconExportPlatforms.android}
                  onChange={(e) => setIconExportPlatforms({ ...iconExportPlatforms, android: e.target.checked })}
                  style={{ width: '16px', height: '16px', cursor: 'pointer', accentColor: 'var(--accent)', flexShrink: 0 }}
                />
              </label>
              <label className="legal-checkbox-row" style={{ padding: '10px 12px' }}>
                <span style={{ color: 'var(--ink-primary)' }}>{appMsg.modals.iconExportSvg}</span>
                <input
                  type="checkbox"
                  checked={includeSvgContainer}
                  onChange={(e) => setIncludeSvgContainer(e.target.checked)}
                  style={{ width: '16px', height: '16px', cursor: 'pointer', accentColor: 'var(--accent)', flexShrink: 0 }}
                />
              </label>
            </div>

            <div style={{ fontSize: '12px', color: 'var(--ink-tertiary)', textAlign: 'center', borderTop: '1px solid var(--border-primary)', paddingTop: '10px' }}>
              {appMsg.modals.localProcessNotice}
            </div>

            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                className="ds-btn"
                style={{ flex: 1 }}
                onClick={() => setShowIconExportModal(false)}
              >
                {appMsg.modals.cancel}
              </button>
              <button
                className="ds-btn ds-btn-primary"
                style={{ flex: 1 }}
                onClick={runIconZipExport}
              >
                {appMsg.modals.generateAndDownload}
              </button>
            </div>
          </div>
          </FocusTrap>
        </div>
      )}

      {/* 导出多尺寸配置模态弹窗 */}
      {showExportModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="export-modal-title"
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'var(--overlay-bg)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 'var(--z-modal)',
          }}
          onClick={() => setShowExportModal(false)}
        >
          <FocusTrap onEscape={() => setShowExportModal(false)}>
          <div className="ds-panel" style={{
            width: '440px',
            backgroundColor: 'var(--bg-secondary)',
            border: '1px solid var(--border-primary)',
            padding: '24px',
            display: 'flex',
            flexDirection: 'column',
            gap: '20px',
            boxShadow: 'var(--shadow-lg)',
          }} onClick={(e) => e.stopPropagation()}>
            <h3 id="export-modal-title" style={{ fontSize: '16px', margin: 0, color: 'var(--ink-primary)' }}>
              {appMsg.modals.screenshotExportTitle}
            </h3>
            
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <span className="ds-label">{appMsg.modals.screenshotExportLabel}</span>
              {EXPORT_PRESETS.map(preset => (
                <label
                  key={preset.id}
                  className="legal-checkbox-row"
                  style={{ padding: '10px 12px' }}
                >
                  <span style={{ color: 'var(--ink-primary)' }}>{preset.name}</span>
                  <input
                    type="checkbox"
                    checked={exportSizes[preset.id] || false}
                    onChange={(e) => setExportSizes({ ...exportSizes, [preset.id]: e.target.checked })}
                    style={{ width: '16px', height: '16px', cursor: 'pointer', accentColor: 'var(--accent)', flexShrink: 0 }}
                  />
                </label>
              ))}
            </div>

            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                className="ds-btn"
                style={{ flex: 1 }}
                onClick={() => setShowExportModal(false)}
              >
                {appMsg.modals.cancel}
              </button>
              <button
                className="ds-btn ds-btn-primary"
                style={{ flex: 1 }}
                onClick={runZipExport}
              >
                {appMsg.modals.startGenerateAndPack}
              </button>
            </div>
          </div>
          </FocusTrap>
        </div>
      )}

      {/* 导出打包的加载指示器 & 落地指引 */}
      {isExporting && (
        <div style={{
          position: 'fixed',
          inset: 0,
          backgroundColor: 'var(--overlay-bg-heavy)',
          color: 'var(--overlay-text)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '20px',
          zIndex: 'var(--z-toast)',
        }}>
          {iconExportDone ? (
            <div
              className="ds-panel"
              style={{
                width: '400px',
                backgroundColor: 'var(--bg-secondary)',
                border: '1px solid var(--border-primary)',
                padding: '24px',
                display: 'flex',
                flexDirection: 'column',
                gap: '16px',
                color: 'var(--ink-primary)',
                boxShadow: 'var(--shadow-lg)',
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <h3 style={{ fontSize: '16px', margin: 0 }}>
                {appMsg.modals.iconExportSuccessTitle}
              </h3>
              
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', fontSize: '13px', textAlign: 'left', lineHeight: 1.5 }}>
                <div style={{ borderBottom: '1px solid var(--border-primary)', paddingBottom: '8px' }}>
                  <strong style={{ display: 'block', marginBottom: '4px' }}>{appMsg.modals.iosGuideTitle}</strong>
                  <span style={{ color: 'var(--ink-secondary)' }}>
                    {appMsg.modals.iosGuideBody}
                  </span>
                </div>
                <div>
                  <strong style={{ display: 'block', marginBottom: '4px' }}>{appMsg.modals.androidGuideTitle}</strong>
                  <span style={{ color: 'var(--ink-secondary)' }}>
                    {appMsg.modals.androidGuideBody}
                  </span>
                </div>
              </div>

              <button
                className="ds-btn ds-btn-primary"
                style={{ width: '100%', height: '36px', marginTop: '4px' }}
                onClick={() => {
                  setIsExporting(false);
                  setExportProgress('');
                  setIconExportDone(false);
                }}
              >
                {appMsg.modals.closeGuide}
              </button>
            </div>
          ) : (
            <>
              <div style={{
                width: '36px',
                height: '36px',
                border: '2px solid rgba(255, 255, 255, 0.25)',
                borderTopColor: 'var(--accent)',
                borderRadius: '50%',
                animation: 'spin 0.8s linear infinite',
              }} />
              <style>{`
                @keyframes spin {
                  0% { transform: rotate(0deg); }
                  100% { transform: rotate(360deg); }
                }
              `}</style>
              <span style={{ fontSize: '13px', letterSpacing: '0.02em' }}>{exportProgress}</span>
            </>
          )}
        </div>
      )}

      {/* 历史方案抽屉 */}
      <IconHistoryDrawer
        isOpen={showIconHistoryDrawer}
        onClose={() => setShowIconHistoryDrawer(false)}
        history={iconHistory}
        onRestore={handleRestoreIconHistory}
        onRename={handleRenameIconHistory}
        onDelete={handleDeleteIconHistory}
        currentState={{
          sourceDataUrl: iconSourceDataUrl,
          padding: iconPadding,
          bgColor: iconBgColor,
          offsetX: iconOffsetX,
          offsetY: iconOffsetY,
          contentScale: iconContentScale,
          bgMode: iconBgMode,
          bgGradient: iconBgGradient,

          // Dual-platform parameters
          paddingIos: iconPaddingIos,
          paddingYIos: iconPaddingYIos,
          offsetXIos: iconOffsetXIos,
          offsetYIos: iconOffsetYIos,
          contentScaleIos: iconContentScaleIos,
          paddingAndroid: iconPaddingAndroid,
          paddingYAndroid: iconPaddingYAndroid,
          offsetXAndroid: iconOffsetXAndroid,
          offsetYAndroid: iconOffsetYAndroid,
          contentScaleAndroid: iconContentScaleAndroid,
        }}
      />

      {/* Toast notification */}
      {toast && (
        <div
          role="alert"
          style={{
            position: 'fixed',
            bottom: '24px',
            left: '50%',
            transform: 'translateX(-50%)',
            backgroundColor: 'var(--bg-secondary)',
            color: 'var(--ink-primary)',
            border: '1px solid var(--border-primary)',
            borderRadius: 'var(--radius-full)',
            padding: '10px 14px 10px 20px',
            fontSize: '13px',
            zIndex: 'var(--z-toast)',
            boxShadow: 'var(--shadow-lg)',
            display: 'flex',
            alignItems: 'center',
            gap: '12px',
          }}
        >
          <span>{toast.message}</span>
          {toast.actionLabel && toast.onAction && (
            <button
              className="ds-btn ds-btn-active"
              style={{ padding: '4px 10px', fontSize: '12px', borderRadius: 'var(--radius-full)', flexShrink: 0 }}
              onClick={() => {
                toast.onAction?.();
                toastExpectedPagesRef.current = null;
                setToast(null);
                clearTimeout(toastTimerRef.current);
              }}
            >
              {toast.actionLabel}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export default App;
