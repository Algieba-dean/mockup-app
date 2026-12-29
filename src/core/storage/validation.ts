import type { MockupPage } from '../../features/screenshots/model';
import type { IconBgMode } from '../../utils/iconManager';
import type { IconHistoryEntry } from '../../components/IconHistoryDrawer';

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isStringArray(value: unknown): value is string[] {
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

export function isValidPages(value: unknown): value is MockupPage[] {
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
      !isOptionalString(page.badge) ||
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

export function isValidIconHistory(value: unknown): value is IconHistoryEntry[] {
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

export const DEFAULT_ICON_STATE = {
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

export function sanitizeIconState(raw: unknown): typeof DEFAULT_ICON_STATE {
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

export function loadSavedState<T>(key: string, fallback: T, validate?: (value: unknown) => value is T): T {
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
