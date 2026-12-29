import type { CanvasState } from '../../utils/canvasManager';

export interface MockupPage extends Omit<CanvasState, 'titleText' | 'subtitleText'> {
  id: string;
  title: string;
  subtitle: string;
}

const DEFAULT_BG_GRADIENT = ['#f5f5f4', '#e5e5e4'];

export function canvasState(page: MockupPage) {
  return {
    badge:page.badge,
    bgType: page.bgType,
    bgColor: page.bgColor,
    bgGradient: page.bgGradient || DEFAULT_BG_GRADIENT,
    bgImageSrc: page.bgImageSrc || '',
    bgImageScale: page.bgImageScale ?? 1,
    bgBlur: page.bgBlur,
    showFrostedGlass: page.showFrostedGlass,
    devices: page.devices,
    titleText: page.title,
    subtitleText: page.subtitle,
    titleFontSize: page.titleFontSize,
    subtitleFontSize: page.subtitleFontSize,
    titleFontFamily: page.titleFontFamily,
    subtitleFontFamily: page.subtitleFontFamily,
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
  } satisfies CanvasState;
}
