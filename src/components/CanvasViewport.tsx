import React, { useEffect, useRef, useState } from 'react';
import { ZoomIn, ZoomOut, Maximize, Upload, AlertTriangle } from 'lucide-react';
import { getMessages, formatMessage } from '../i18n';
import { CANVAS_PREVIEW_SPECS } from '../utils/canvasManager';
import type { CanvasPreviewSpecId } from '../utils/canvasManager';

const m = getMessages().viewport;
const appMsg = getMessages().app;

const PREVIEW_SPEC_LABELS: Record<CanvasPreviewSpecId, string> = {
  standard: appMsg.canvasPreviewSpecs.standard,
  tall: appMsg.canvasPreviewSpecs.tall,
  tablet: appMsg.canvasPreviewSpecs.tablet,
};

export interface IconSizeWarning {
  width: number;
  height: number;
}

interface CanvasViewportProps {
  activeTool?: string;
  zoom: number;
  setZoom: (z: number) => void;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  canvasWidth?: number;
  canvasHeight?: number;
  previewSpecId?: CanvasPreviewSpecId;
  onChangePreviewSpec?: (specId: CanvasPreviewSpecId) => void;
  isCenterSnapped?: boolean;
  onFileDrop: (file: File) => void;
  // 可选：一次性导入多张截图 (拖入/多选文件时)，用于批量新建画幅。未提供时回退为
  // 逐个调用 onFileDrop，仅处理第一张，保持向后兼容。
  onFilesDrop?: (files: File[]) => void;
  hasScreenshots?: boolean;
  // 首个设备在画布坐标系下的矩形范围，用于将"导入应用截图"
  // 空状态提示精确定位在设备屏幕区域内，使其随缩放比例/设备拖拽缩放同步跟随
  deviceOverlayRect?: { left: number; top: number; width: number; height: number } | null;

  // Icon workspace mode
  iconCanvasRef?: React.RefObject<HTMLCanvasElement | null>;
  hasIconImage?: boolean;
  onIconFileDrop?: (file: File) => void;
  iconPlatformPreview?: 'ios' | 'android';
  setIconPlatformPreview?: (p: 'ios' | 'android') => void;
  iconWarning?: IconSizeWarning | null;
  iconPadding?: number;
  setIconPadding?: (p: number) => void;
  iconPaddingY?: number;
  setIconPaddingY?: (p: number) => void;
  iconOffsetX?: number;
  setIconOffsetX?: (v: number) => void;
  iconOffsetY?: number;
  setIconOffsetY?: (v: number) => void;
  resetPadding?: (n:number)=>void;
  iconLimit?:number;
  iconContentScale?: number;
  setIconContentScale?: (v: number | ((prev: number) => number)) => void;
}

const ICON_DISPLAY_SIZE = 300;

// 编辑画布的固定设计分辨率 (与 App.tsx 中 new Canvas({ width: 1242, height: 2208 }) 保持一致)
const EDITOR_CANVAS_WIDTH = 1242;
const EDITOR_CANVAS_HEIGHT = 2208;
// 画布外层留白 (对应下方 wrapper 的 padding: '40px 40px 100px 40px')
const VIEWPORT_PADDING_X = 80;
const VIEWPORT_PADDING_Y = 140;

/**
 * Curated Android adaptive-icon mask shapes, referencing the shape catalog
 * researched by NotWoods/maskable (the industry-standard maskable-icon
 * preview tool). Real OEM launchers (Pixel/AOSP, Samsung One UI, and other
 * skins) each apply a different mask to the same adaptive icon layers, so
 * previewing more than a single circle is necessary to catch content that
 * would be cropped on some devices but not others.
 *
 * `circle` matches Android's official Adaptive Icon safe zone (a 66dp
 * circle centered on the 108dp canvas, i.e. 66/108 ≈ 61% diameter / 17%
 * inset) — the one shape every icon is guaranteed to satisfy. The other
 * shapes are looser (larger visible area) illustrative references for how
 * more lenient OEM masks reveal extra content; they are not a replacement
 * for keeping key content inside the circle.
 */
type AndroidMaskShapeId = 'circle' | 'squircle' | 'drop' | 'square';

interface AndroidMaskShape {
  id: AndroidMaskShapeId;
  label: string;
  /** SVG path `d` in a 0-100 viewBox, used as the transparent cutout inside the dimming scrim. */
  path: string;
}

const ANDROID_MASK_SHAPES: AndroidMaskShape[] = [
  {
    id: 'circle',
    label: m.maskCircle,
    // r = 33, centered at (50,50) -> 17% inset, matches Android's 66dp/108dp safe zone
    path: 'M50,17 A33,33 0 1 0 50,83 A33,33 0 1 0 50,17 Z',
  },
  {
    id: 'squircle',
    label: m.maskSquircle,
    // Inset 12%, corner radius 22 (rounded-square, e.g. Samsung One UI style)
    path: 'M34,12 H66 A22,22 0 0 1 88,34 V66 A22,22 0 0 1 66,88 H34 A22,22 0 0 1 12,66 V34 A22,22 0 0 1 34,12 Z',
  },
  {
    id: 'drop',
    label: m.maskDrop,
    // Same bounds as squircle, but one sharp corner (bottom-right) — some OEM skins
    path: 'M34,12 H66 A22,22 0 0 1 88,34 V88 H34 A22,22 0 0 1 12,66 V34 A22,22 0 0 1 34,12 Z',
  },
  {
    id: 'square',
    label: m.maskSquare,
    // Inset 8%, minimal corner rounding — the most lenient common OEM mask
    path: 'M14,8 H86 A6,6 0 0 1 92,14 V86 A6,6 0 0 1 86,92 H14 A6,6 0 0 1 8,86 V14 A6,6 0 0 1 14,8 Z',
  },
];

export const CanvasViewport: React.FC<CanvasViewportProps> = React.memo(({
  activeTool = 'screenshots',
  zoom,
  setZoom,
  canvasRef,
  canvasWidth = EDITOR_CANVAS_WIDTH,
  canvasHeight = EDITOR_CANVAS_HEIGHT,
  previewSpecId = 'standard',
  onChangePreviewSpec,
  isCenterSnapped = false,
  onFileDrop,
  onFilesDrop,
  hasScreenshots = false,
  deviceOverlayRect = null,
  iconCanvasRef,
  hasIconImage = false,
  onIconFileDrop,
  iconPlatformPreview = 'ios',
  setIconPlatformPreview,
  iconWarning = null,
  setIconPadding,
  setIconPaddingY,
  iconOffsetX = 0,
  setIconOffsetX,
  iconOffsetY = 0,
  setIconOffsetY,
  resetPadding, iconLimit=2, iconContentScale = 1,
  setIconContentScale,
}) => {
  const [isDragging, setIsDragging] = useState(false);
  const [androidMaskShapeId, setAndroidMaskShapeId] = useState<AndroidMaskShapeId>('circle');
  const emptyStateFileRef = useRef<HTMLInputElement>(null);
  const iconFileRef = useRef<HTMLInputElement>(null);
  const iconFileEmptyRef = useRef<HTMLInputElement>(null);
  const iconPreviewRef = useRef<HTMLDivElement>(null);

  const screenshotScrollRef = useRef<HTMLDivElement>(null);
  const userAdjustedZoomRef = useRef(false);

  useEffect(() => {
    const container = screenshotScrollRef.current;
    if (!container || activeTool !== 'screenshots') return;

    const recalcFit = () => {
      if (userAdjustedZoomRef.current) return;
      const availableWidth = container.clientWidth - VIEWPORT_PADDING_X;
      const availableHeight = container.clientHeight - VIEWPORT_PADDING_Y;
      if (availableWidth <= 0 || availableHeight <= 0) return;
      const fitRatio = Math.min(availableWidth / canvasWidth, availableHeight / canvasHeight);
      const fitPercent = Math.max(10, Math.min(200, Math.floor(fitRatio * 100)));
      setZoom(fitPercent);
    };

    recalcFit();
    const observer = new ResizeObserver(recalcFit);
    observer.observe(container);
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTool, canvasWidth, canvasHeight]);

  const markZoomAdjustedByUser = () => {
    userAdjustedZoomRef.current = true;
  };

  // Drag and zoom interaction tracking
  const [isPointerDown, setIsPointerDown] = useState(false);
  const pointerStartRef = useRef({ x: 0, y: 0 });
  const offsetStartRef = useRef({ x: 0, y: 0 });
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const initialDistanceRef = useRef<number | null>(null);
  const initialScaleRef = useRef<number>(1);

  const handleZoomIn = () => { markZoomAdjustedByUser(); setZoom(Math.min(zoom + 10, 200)); };
  const handleZoomOut = () => { markZoomAdjustedByUser(); setZoom(Math.max(zoom - 10, 10)); };
  const handleZoomReset = () => { markZoomAdjustedByUser(); setZoom(100); };

  // Ctrl/Cmd + 滚轮缩放画布 (浏览器会将触控板双指缩放手势合成为携带 ctrlKey 的 wheel 事件，
  // 因此同一处理逻辑同时覆盖了「按住 Ctrl 滚轮」与「触控板手势缩放」两种输入方式)。
  // 不按修饰键时保留默认滚动行为，用于在放大后平移画布。
  // 用原生 addEventListener 而非 React 的 onWheel 挂载：React 17+ 默认以 passive
  // 监听器绑定 wheel 事件，其中调用 preventDefault() 只会抛出警告而不会真正生效，
  // 导致缩放的同时画布还会跟着滚动。这里显式传 { passive: false } 才能真正拦截默认滚动。
  const zoomRef = useRef(zoom);
  useEffect(() => { zoomRef.current = zoom; }, [zoom]);

  useEffect(() => {
    const container = screenshotScrollRef.current;
    if (!container) return;
    const onWheelZoom = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      userAdjustedZoomRef.current = true;
      const step = Math.round(e.deltaY * -0.15) || (e.deltaY < 0 ? 2 : -2);
      setZoom(Math.min(200, Math.max(10, zoomRef.current + step)));
    };
    container.addEventListener('wheel', onWheelZoom, { passive: false });
    return () => container.removeEventListener('wheel', onWheelZoom);
  }, [setZoom]);

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const imageFiles = Array.from(e.dataTransfer.files || []).filter((f) => f.type.startsWith('image/'));
    if (imageFiles.length === 0) return;
    if (onFilesDrop) {
      onFilesDrop(imageFiles);
    } else {
      onFileDrop(imageFiles[0]);
    }
  };

  // Icon handlers defined globally in the component
  const handleIconDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith('image/')) {
      onIconFileDrop?.(file);
    }
  };

  const handleIconZoomIn = () => {
    setIconContentScale?.((prev) => Math.min(iconLimit, Math.round((prev + 0.1) * 100) / 100));
  };
  const handleIconZoomOut = () => {
    setIconContentScale?.((prev) => Math.max(0.5, Math.round((prev - 0.1) * 100) / 100));
  };
  const handleIconZoomReset = () => {
    setIconPadding?.(0.12);
    setIconPaddingY?.(0.12);
    setIconOffsetX?.(0);
    setIconOffsetY?.(0);
    setIconContentScale?.(1);
  };
  const zoomPercent = Math.round(iconContentScale * 100);
  const activeAndroidMaskShape = ANDROID_MASK_SHAPES.find((s) => s.id === androidMaskShapeId) ?? ANDROID_MASK_SHAPES[0];

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointersRef.current.size === 1) {
      setIsPointerDown(true);
      pointerStartRef.current = { x: e.clientX, y: e.clientY };
      offsetStartRef.current = { x: iconOffsetX, y: iconOffsetY };
    } else if (activePointersRef.current.size === 2) {
      const pointers = Array.from(activePointersRef.current.values());
      const dx = pointers[0].x - pointers[1].x;
      const dy = pointers[0].y - pointers[1].y;
      initialDistanceRef.current = Math.sqrt(dx * dx + dy * dy);
      initialScaleRef.current = iconContentScale;
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointersRef.current.size === 1 && isPointerDown) {
      const dx = e.clientX - pointerStartRef.current.x;
      const dy = e.clientY - pointerStartRef.current.y;
      const scaleFactor = 512 / ICON_DISPLAY_SIZE;
      setIconOffsetX?.(offsetStartRef.current.x + (dx * scaleFactor) / 512);
      setIconOffsetY?.(offsetStartRef.current.y + (dy * scaleFactor) / 512);
    } else if (activePointersRef.current.size === 2 && initialDistanceRef.current !== null) {
      const pointers = Array.from(activePointersRef.current.values());
      const dx = pointers[0].x - pointers[1].x;
      const dy = pointers[0].y - pointers[1].y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const ratio = dist / initialDistanceRef.current;
      const nextScale = Math.min(iconLimit, Math.max(0.5, initialScaleRef.current * ratio));
      setIconContentScale?.(nextScale);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size === 0) {
      setIsPointerDown(false);
      initialDistanceRef.current = null;
    }
  };

  useEffect(() => {
    const el = iconPreviewRef.current;
    if (!el) return;
    const onIconWheel = (e: WheelEvent) => {
      e.preventDefault();
      const zoomStep = 0.05;
      const dir = e.deltaY < 0 ? 1 : -1;
      setIconContentScale?.((prev) => Math.min(iconLimit, Math.max(0.5, prev + dir * zoomStep)));
    };
    el.addEventListener('wheel', onIconWheel, { passive: false });
    return () => el.removeEventListener('wheel', onIconWheel);
  }, [hasIconImage, setIconContentScale, iconLimit]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const nudgeAmount = 0.01;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setIconOffsetX?.(iconOffsetX - nudgeAmount);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      setIconOffsetX?.(iconOffsetX + nudgeAmount);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setIconOffsetY?.(iconOffsetY - nudgeAmount);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setIconOffsetY?.(iconOffsetY + nudgeAmount);
    }
  };

  return (
    <div
      className={`viewport ${isDragging ? 'drag-active' : ''}`}
      onDragOver={activeTool === 'icons' ? undefined : handleDragOver}
      onDragLeave={activeTool === 'icons' ? undefined : handleDragLeave}
      onDrop={activeTool === 'icons' ? undefined : handleDrop}
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        flex: 1,
        position: 'relative',
      }}
    >
      <input
        ref={emptyStateFileRef}
        type="file"
        accept="image/*"
        multiple
        style={{ display: 'none' }}
        onChange={(e) => {
          const files = Array.from(e.target.files || []);
          e.target.value = '';
          if (files.length === 0) return;
          if (onFilesDrop) onFilesDrop(files);
          else onFileDrop(files[0]);
        }}
      />
      {/* 1. SCREENSHOTS WORKSPACE PANEL */}
      <div
        className="viewport-canvas-wrapper"
        style={{
          display: activeTool === 'screenshots' ? 'flex' : 'none',
          flex: 1,
          position: 'relative',
          // 注意：此处始终使用固定的中性工作区背景色 (与画布本身的填充解耦)，
          // 不再镶嵌 bgColor/bgGradient。此前该容器会把画布填充样式复制到整个视口面板，
          // 导致视觉上分不清"画布边界"在哪，看起来像是纯色/渐变溢出/超出了画布范围。
          // 真正的画布内容填充完全由 canvasManager.ts 在 <canvas> 内部绘制，
          // 视口容器只负责提供一个稳定的中性画布衬底，便于用户分辨画布边缘。
          backgroundColor: isDragging ? 'var(--bg-tertiary)' : 'var(--bg-secondary)',
          transition: 'background-color 0.3s ease',
          overflow: 'hidden',
          height: '100%',
        }}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        <div
          ref={screenshotScrollRef}
          style={{
            position: 'absolute',
            inset: 0,
            overflow: 'auto',
            display: 'flex',
            padding: '40px 40px 100px 40px',
          }}
        >
          {/* 注意：不要用 alignItems/justifyContent: 'center' 做居中——当画布放大后
              尺寸超出滚动容器时，flex 居中会把内容推到滚动原点 (0,0) 的负方向，
              而 overflow:auto 无法滚动到负偏移，导致顶部/左侧被裁切到不可见区域
              (视觉上表现为被顶部工具栏遮挡)。改用子元素 margin:auto：内容小于容器
              时依旧居中，一旦超出容器则自动退化为贴靠起始边、可完整滚动查看全部内容。 */}
          <div style={{
            width: `${canvasWidth * (zoom / 100)}px`,
            height: `${canvasHeight * (zoom / 100)}px`,
            position: 'relative',
            flexShrink: 0,
            margin: 'auto',
          }}>
            <div style={{
              width: `${canvasWidth}px`,
              height: `${canvasHeight}px`,
              position: 'absolute',
              left: '50%',
              top: '50%',
              transform: `translate(-50%, -50%) scale(${zoom / 100})`,
              transformOrigin: 'center center',
              boxShadow: '0 8px 32px var(--shadow-color)',
              transition: 'transform 0.15s cubic-bezier(0.16, 1, 0.3, 1)',
            }}>
              <canvas ref={canvasRef} aria-label="应用商店截图实时预览，呈现您配置的设备外壳及主副标题排版" role="img" />

              {/* 中心磁吸辅助线 (当拖拽元素吸附到水平中心时显示) */}
              {isCenterSnapped && (
                <div
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    top: 0,
                    bottom: 0,
                    left: '50%',
                    width: '2px',
                    transform: 'translateX(-50%)',
                    backgroundColor: '#121212',
                    borderLeft: '2px dashed #ffffff',
                    pointerEvents: 'none',
                    zIndex: 10,
                  }}
                />
              )}

              {/* 空状态提示：直接叠加在设备屏幕矩形范围内 (画布设计坐标)，随该容器的
                  zoom 缩放同步缩放/跟随设备拖拽位置，而不是固定悬浮在视口中央——
                  避免小缩放比例下显得比设备本身还大、与画面比例脱节的"突兀"感。 */}
              {!hasScreenshots && !isDragging && deviceOverlayRect && (() => {
                // 该提示框位于随 zoom 整体缩放的容器内部，尺寸/字号若仅按 deviceOverlayRect
                // (画布设计坐标，未缩放) 的比例计算，会在常见的自适应缩放比例 (如 25%-35%)
                // 下缩成几像素高、完全无法阅读的文字 (根本原因)。这里换算出屏幕实际可视宽度，
                // 再对图标/字号设定"实际 CSS 像素"下限 (用 /zoomFactor 换算回设计坐标)，
                // 确保无论当前缩放多小，提示文字始终清晰可读；缩放较大时则保留原比例上限。
                const zoomFactor = Math.max(zoom, 1) / 100;
                const screenWidthCss = deviceOverlayRect.width * zoomFactor;
                const toDesignPx = (cssPx: number) => cssPx / zoomFactor;

                const iconSizeCss = Math.min(48, Math.max(22, screenWidthCss * 0.09));
                const titleFontCss = Math.min(22, Math.max(14, screenWidthCss * 0.052));
                const subtitleFontCss = Math.min(15, Math.max(12, screenWidthCss * 0.034));
                const btnFontCss = Math.min(15, Math.max(12, screenWidthCss * 0.034));
                const gapCss = Math.max(6, screenWidthCss * 0.015);
                const btnPaddingCss = Math.max(6, screenWidthCss * 0.022);

                return (
                <div style={{
                  position: 'absolute',
                  left: `${deviceOverlayRect.left}px`,
                  top: `${deviceOverlayRect.top}px`,
                  width: `${deviceOverlayRect.width}px`,
                  height: `${deviceOverlayRect.height}px`,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '18px',
                  border: '3px dashed rgba(255,255,255,0.38)',
                  borderRadius: `${Math.min(deviceOverlayRect.width, deviceOverlayRect.height) * 0.08}px`,
                  backgroundColor: 'rgba(255,255,255,0.06)',
                  pointerEvents: 'auto',
                  textAlign: 'center',
                  boxSizing: 'border-box',
                  padding: '5%',
                }}>
                  <Upload size={toDesignPx(iconSizeCss)} strokeWidth={1.2} style={{ color: 'rgba(255,255,255,0.85)' }} />
                  <div style={{ display: 'flex', flexDirection: 'column', gap: `${toDesignPx(gapCss)}px` }}>
                    <span style={{ fontSize: `${toDesignPx(titleFontCss)}px`, fontWeight: 600, color: 'rgba(255,255,255,0.92)', lineHeight: 1.3 }}>
                      导入应用截图
                    </span>
                    <span style={{ fontSize: `${toDesignPx(subtitleFontCss)}px`, color: 'rgba(255,255,255,0.62)', lineHeight: 1.4 }}>
                      拖拽图片到画布，或点击下方按钮
                    </span>
                  </div>

                  <button
                    className="ds-btn"
                    style={{
                      fontSize: `${toDesignPx(btnFontCss)}px`,
                      width: '70%',
                      padding: `${toDesignPx(btnPaddingCss)}px 0`,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '4px',
                    }}
                    onClick={() => emptyStateFileRef.current?.click()}
                  >
                    <span style={{fontSize:"inherit"}}>选择图片文件</span>
                  </button>
                </div>
                );
              })()}
            </div>
          </div>
        </div>

        {/* 兜底空状态：首次渲染完成前 deviceOverlayRect 尚未算出时短暂显示，
            或页面完全没有设备实例时的通用提示 */}
        {!hasScreenshots && !isDragging && !deviceOverlayRect && (
          <div style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 'var(--z-sticky)',
            pointerEvents: 'none',
          }}>
            <div style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '10px',
              padding: '28px 32px',
              border: '1px solid var(--border-primary)',
              borderRadius: 'var(--radius-lg)',
              backgroundColor: 'var(--bg-secondary)',
              boxShadow: 'var(--shadow-lg)',
              pointerEvents: 'auto',
              width: '280px',
              textAlign: 'center',
              transition: 'border-color var(--transition-speed) ease',
            }}>
              <Upload size={22} strokeWidth={1.5} style={{ color: 'var(--accent)', marginBottom: '2px' }} />
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <span style={{ fontSize: '14px', fontWeight: 600, color: 'var(--ink-primary)' }}>
                  导入应用截图
                </span>
                <span style={{ fontSize: '12px', color: 'var(--ink-secondary)' }}>
                  拖拽图片到画布，或点击下方按钮
                </span>
              </div>

              <button
                className="ds-btn ds-btn-primary"
                style={{
                  marginTop: '6px',
                  fontSize: '12px',
                  width: '100%',
                  padding: '8px 0',
                }}
                onClick={() => emptyStateFileRef.current?.click()}
              >
                <span>选择图片文件</span>
              </button>
            </div>
          </div>
        )}

        {isDragging && (
          <div style={{
            position: 'absolute',
            inset: '20px',
            border: '2px dashed var(--accent)',
            borderRadius: 'var(--radius-lg)',
            backgroundColor: 'var(--overlay-bg-heavy)',
            color: 'var(--overlay-text)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '12px',
            zIndex: 'var(--z-overlay)',
            pointerEvents: 'none',
          }}>
            <Upload size={32} />
            <span style={{ fontSize: '14px', fontWeight: 500 }}>释放鼠标以导入应用截图</span>
          </div>
        )}

        <div className="viewport-zoom-bar">
          {onChangePreviewSpec && (
            <>
              <select
                className="ds-select"
                aria-label={appMsg.canvasPreviewSpecs.label}
                title={appMsg.canvasPreviewSpecs.label}
                value={previewSpecId}
                onChange={(e) => {
                  userAdjustedZoomRef.current = false;
                  onChangePreviewSpec(e.target.value as CanvasPreviewSpecId);
                }}
                style={{ width: 'auto', minWidth: '150px', height: '28px', padding: '2px 26px 2px 8px', fontSize: '11px' }}
              >
                {CANVAS_PREVIEW_SPECS.map((spec) => (
                  <option key={spec.id} value={spec.id}>{PREVIEW_SPEC_LABELS[spec.id]}</option>
                ))}
              </select>
              <div style={{ width: '1px', height: '16px', backgroundColor: 'var(--border-primary)' }} />
            </>
          )}
          <button className="ds-btn ds-btn-icon-only" onClick={handleZoomOut} title={m.zoomOut} aria-label={m.zoomOut}>
            <ZoomOut size={14} />
          </button>
          <span className="viewport-zoom-value" title="按住 Ctrl/Cmd 滚轮或触控板双指缩放手势也可直接缩放画布">{zoom}%</span>
          <button className="ds-btn ds-btn-icon-only" onClick={handleZoomIn} title={m.zoomIn} aria-label={m.zoomIn}>
            <ZoomIn size={14} />
          </button>
          <button className="ds-btn ds-btn-icon-only" onClick={handleZoomReset} title={m.zoomReset} aria-label="重置缩放比例">
            <Maximize size={14} />
          </button>
        </div>
      </div>

      {/* 2. ICON WORKSPACE PANEL */}
      <div
        className="viewport-canvas-wrapper"
        style={{
          display: activeTool === 'icons' ? 'flex' : 'none',
          flex: 1,
          position: 'relative',
          backgroundColor: isDragging ? 'var(--bg-tertiary)' : 'var(--bg-primary)',
          transition: 'background-color 0.3s ease',
          overflow: 'hidden',
          height: '100%',
        }}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleIconDrop}
      >
        <div style={{
          position: 'absolute',
          inset: 0,
          overflow: 'auto',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: hasIconImage ? 'flex-start' : 'center',
          gap: '20px',
          padding: hasIconImage ? '40px 40px 100px 40px' : '40px',
        }}>
          {hasIconImage ? (
            <>
              {/* 平台切换分段控件 */}
              <div className="ds-segmented" style={{ flexShrink: 0, width: '220px' }} role="tablist" aria-label={m.platformSwitchAria}>
                <button
                  role="tab"
                  aria-selected={iconPlatformPreview === 'ios'}
                  className={`ds-segmented-item platform-tab-btn ${iconPlatformPreview === 'ios' ? 'is-active' : ''}`}
                  onClick={() => setIconPlatformPreview?.('ios')}
                >
                  {m.iosPlatform}
                </button>
                <button
                  role="tab"
                  aria-selected={iconPlatformPreview === 'android'}
                  className={`ds-segmented-item platform-tab-btn ${iconPlatformPreview === 'android' ? 'is-active' : ''}`}
                  onClick={() => setIconPlatformPreview?.('android')}
                >
                  {m.androidPlatform}
                </button>
              </div>

              {/* 尺寸/比例警告条 */}
              {iconWarning && (
                <div style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  gap: '10px',
                  padding: '10px 14px',
                  border: '1px solid var(--border-primary)',
                  borderRadius: 'var(--radius-md)',
                  backgroundColor: 'var(--bg-secondary)',
                  fontSize: '12px',
                  color: 'var(--ink-secondary)',
                  width: 'min(420px, 100%)',
                  flexShrink: 0,
                }}>
                  <AlertTriangle size={15} strokeWidth={1.75} aria-hidden="true" style={{ flexShrink: 0, color: 'var(--accent)' }} />
                  <span style={{ flex: 1 }}>
                    {formatMessage(m.iconSizeWarning, { w: iconWarning.width, h: iconWarning.height })}
                  </span>
                  <input
                    ref={iconFileRef}
                    type="file"
                    accept="image/*"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (file) onIconFileDrop?.(file);
                    }}
                  />
                  <button
                    className="ds-btn"
                    style={{ fontSize: '11px', padding: '5px 10px', flexShrink: 0 }}
                    onClick={() => iconFileRef.current?.click()}
                  >
                    {m.reupload}
                  </button>
                </div>
              )}

              {/* 图标画布 + 遮罩预览层 */}
              <div
                ref={iconPreviewRef}
                tabIndex={0}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                onKeyDown={handleKeyDown}
                aria-label={m.iconCanvasAria}
                style={{
                  width: `${ICON_DISPLAY_SIZE}px`,
                  height: `${ICON_DISPLAY_SIZE}px`,
                  position: 'relative',
                  flexShrink: 0,
                  boxShadow: '0 8px 32px var(--shadow-color)',
                  cursor: isPointerDown ? 'grabbing' : 'grab',
                  outline: 'none',
                }}
              >
                <canvas ref={iconCanvasRef} width={512} height={512} style={{ width: '100%', height: '100%', display: 'block' }} />
                {iconPlatformPreview === 'ios' ? (
                  <div
                    aria-hidden="true"
                    style={{
                      position: 'absolute',
                      inset: 0,
                      borderRadius: '22%',
                      border: '2px dashed var(--border-focus)',
                      boxSizing: 'border-box',
                      pointerEvents: 'none',
                    }}
                  />
                ) : (
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 100 100"
                    preserveAspectRatio="none"
                    style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
                  >
                    <defs>
                      <mask id="android-mask-cutout">
                        <rect width="100" height="100" fill="white" />
                        <path d={activeAndroidMaskShape.path} fill="black" />
                      </mask>
                    </defs>
                    <rect width="100" height="100" fill="rgba(0,0,0,0.5)" mask="url(#android-mask-cutout)" />
                    <circle cx="50" cy="50" r="30.55" stroke="white" strokeDasharray="1 1" fill="none" />
                    <path d={activeAndroidMaskShape.path} fill="none" stroke="var(--border-focus)" strokeWidth="1" strokeDasharray="2,1.5" vectorEffect="non-scaling-stroke" />
                  </svg>
                )}
              </div>

              <div style={{display:'flex',gap:6}}>
                {['完整显示','填充画布','居中','恢复原图'].map((label,i) =>
                  <button key={label} className="ds-btn" onClick={()=>{
                    setIconOffsetX?.(0); setIconOffsetY?.(0);
                    if (i!==2) {
                      const w=iconWarning?.width || 1, h=iconWarning?.height || 1;
                      setIconContentScale?.(i===1 ? Math.max(w/h,h/w) : 1);
                      resetPadding?.(i===3 ? .12 : 0);
                    }
                  }}>{label}</button>)}
              </div>
              {iconPlatformPreview === 'android' && (
                <div className="ds-segmented" role="tablist" aria-label={m.androidMaskShapesAria} style={{ flexShrink: 0, maxWidth: '100%' }}>
                  {ANDROID_MASK_SHAPES.map((shape) => (
                    <button
                      key={shape.id}
                      role="tab"
                      aria-selected={androidMaskShapeId === shape.id}
                      className={`ds-segmented-item ${androidMaskShapeId === shape.id ? 'is-active' : ''}`}
                      style={{ padding: '5px 12px' }}
                      onClick={() => setAndroidMaskShapeId(shape.id)}
                    >
                      {shape.label}
                    </button>
                  ))}
                </div>
              )}

              <span style={{ fontSize: '12px', color: 'var(--ink-tertiary)', flexShrink: 0, maxWidth: '420px', textAlign: 'center' }}>
                {iconPlatformPreview === 'ios' ? m.iosMaskHint : m.androidMaskHint}
              </span>
            </>
          ) : (
            <div style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '14px',
              padding: '44px 48px',
              border: '1px dashed var(--border-secondary)',
              borderRadius: 'var(--radius-lg)',
              backgroundColor: 'var(--bg-secondary)',
              maxWidth: '380px',
            }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px' }} aria-hidden="true">
                {Array.from({ length: 8 }).map((_, i) => (
                  <div key={i} style={{
                    width: i % 4 === 0 ? '32px' : '22px',
                    height: i % 4 === 0 ? '32px' : '22px',
                    border: '1px solid var(--border-secondary)',
                    borderRadius: i % 2 === 0 ? '24%' : '50%',
                    alignSelf: 'center',
                    opacity: 0.55,
                  }} />
                ))}
              </div>
              <span style={{ fontSize: '15px', fontWeight: 600, color: 'var(--ink-primary)' }}>
                {m.uploadIconEmptyTitle}
              </span>
              <span style={{ fontSize: '12px', color: 'var(--ink-secondary)', textAlign: 'center', lineHeight: 1.5 }}>
                {m.uploadIconEmptySubtitle}
              </span>
              <span style={{ fontSize: '11px', color: 'var(--ink-tertiary)', borderTop: '1px solid var(--border-primary)', paddingTop: '10px', width: '100%', textAlign: 'center' }}>
                {appMsg.modals.localProcessNotice}
              </span>
              <input
                ref={iconFileEmptyRef}
                type="file"
                accept="image/*"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) onIconFileDrop?.(file);
                }}
              />
              <button
                className="ds-btn ds-btn-primary"
                style={{ marginTop: '4px', padding: '8px 18px' }}
                onClick={() => iconFileEmptyRef.current?.click()}
              >
                <Upload size={14} />
                <span>{m.chooseFileUpload}</span>
              </button>
            </div>
          )}
        </div>

        {hasIconImage && (
          <div className="viewport-zoom-bar">
            <button className="ds-btn ds-btn-icon-only" onClick={handleIconZoomOut} title={m.zoomOutImage} aria-label={m.zoomOutImage}>
              <ZoomOut size={14} />
            </button>
            <input
              type="range"
              min={50}
              max={Math.ceil(iconLimit*100)}
              step={1}
              value={zoomPercent}
              onChange={(e) => {
                setIconContentScale?.(parseInt(e.target.value, 10) / 100);
              }}
              aria-label="图像缩放滑动条"
              style={{ width: '100px' }}
            />
            <span className="viewport-zoom-value">{zoomPercent}%</span>
            <button className="ds-btn ds-btn-icon-only" onClick={handleIconZoomIn} title={m.zoomInImage} aria-label={m.zoomInImage}>
              <ZoomIn size={14} />
            </button>
            <button className="ds-btn ds-btn-icon-only" onClick={handleIconZoomReset} title={m.resetImageTransform} aria-label={m.resetImageTransform}>
              <Maximize size={14} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
});
