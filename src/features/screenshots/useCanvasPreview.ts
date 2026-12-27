import { useEffect, useState } from 'react';
import type { Canvas } from 'fabric';
import { cancelPendingCanvasRender, computeDeviceRect, updateCanvas, type CanvasPreviewSpecId } from '../../utils/canvasManager';
import { canvasState, type MockupPage } from './model';

export type CanvasTarget = { data?: { role?: string; deviceId?: string } };

export type AnnotatedCanvas = Canvas & {
  _lastTitleHeight?: number;
  _lastSubtitleHeight?: number;
  _renderedPageId?: string;
  _renderedSpecId?: CanvasPreviewSpecId;
  _renderPending?: boolean;
};

export function useCanvasPreview(
  fabricCanvas: Canvas | null,
  page: MockupPage,
  renderPageIndex: number,
  renderSpecId: CanvasPreviewSpecId,
) {
  const [deviceOverlayRect, setDeviceOverlayRect] = useState<{ left: number; top: number; width: number; height: number } | null>(null);
  useEffect(() => {
    if (!fabricCanvas) return;
    let cancelled = false;
    const annotated = fabricCanvas as AnnotatedCanvas;
    annotated._renderPending = true;
    const state = canvasState(page);
    const { devices: renderDevices, layout: renderLayout, titleFontFamily, subtitleFontFamily } = state;
    const renderPageId = page.id;
    const timer = setTimeout(async () => {
      if (document.fonts && document.fonts.load) {
        try {
          await Promise.all([
            document.fonts.load(`1em "${titleFontFamily}"`),
            document.fonts.load(`1em "${subtitleFontFamily}"`)
          ]);
        } catch (e) {
          console.warn('Failed to load fonts, falling back to system fonts:', e);
        }
      }
      if (cancelled) return;

      // Fabric clears the previous objects on redraw, including selections made during the debounce.
      const sameView = annotated._renderedPageId === renderPageId && annotated._renderedSpecId === renderSpecId;
      const selected = await updateCanvas(fabricCanvas, state, renderPageIndex);
      if (cancelled) return;

      annotated._renderedPageId = renderPageId;
      annotated._renderedSpecId = renderSpecId;
      annotated._renderPending = false;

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
        const lastTitleHeight = annotated._lastTitleHeight || 0;
        const lastSubtitleHeight = annotated._lastSubtitleHeight || 0;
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
      clearTimeout(timer);
    };
  }, [fabricCanvas, page, renderSpecId, renderPageIndex]);

  return deviceOverlayRect;
}
