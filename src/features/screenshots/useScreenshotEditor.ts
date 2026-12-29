import {templates} from './templates';
import { useCallback, useEffect, useState } from 'react';
import { formatMessage, getMessages } from '../../i18n';
import type { DeviceInstance } from '../../utils/canvasManager';
import { useHistory } from '../../utils/useHistory';
import type { MockupPage } from './model';

const appMsg = getMessages().app;

const PANORAMIC_BG_FIELDS = new Set<keyof MockupPage>([
  'bgType',
  'bgColor',
  'bgGradient',
  'bgImageSrc',
  'bgImageScale',
  'bgBlur',
]);

let idSeq = 0;
function createUniqueId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${++idSeq}`;
}

interface EditorOptions {
  initialPages: MockupPage[];
  initialScreenshots: string[];
  activeDeviceIndex: number;
  enabled: boolean;
  showToast: (
    message: string,
    action?: { label: string; onClick: () => void },
    options?: { expectedPages?: MockupPage[] },
  ) => void;
}

function readScreenshot(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject();
    reader.onerror = reader.onabort = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export function useScreenshotEditor({
  initialPages, initialScreenshots, activeDeviceIndex, enabled, showToast,
}: EditorOptions) {
  const { state, set, undo, redo, canUndo, canRedo } = useHistory(
    { pages: initialPages, screenshots: initialScreenshots }, enabled,
  );
  const { pages, screenshots } = state;
  const [activePageIndex, setActivePageIndex] = useState(0);
  const setPages = useCallback((
    update: (pages: MockupPage[]) => MockupPage[],
    options?: { coalesceKey?: string },
  ) => {
    set(prev => {
      const pages = update(prev.pages);
      return pages === prev.pages ? prev : { ...prev, pages };
    }, options);
  }, [set]);

  // Safe index clamping: prevent out-of-bounds crash after undo/redo or page deletion
  const safePageIndex = Math.min(Math.max(0, activePageIndex), Math.max(0, pages.length - 1));
  useEffect(() => {
    if (activePageIndex !== safePageIndex) {
      setActivePageIndex(safePageIndex);
    }
  }, [activePageIndex, safePageIndex]);

  // Single source of truth: derive current values from the active page
  const activePage = pages[safePageIndex];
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

  const activeDevice = activePage.devices[activeDeviceIndex] ?? activePage.devices[0];
  const selectedScreenshotIndex = activeDevice?.screenshotSrc
    ? screenshots.indexOf(activeDevice.screenshotSrc) : -1;

  const handleSelectScreenshot = useCallback((index: number) => {
    const src = screenshots[index];
    if (!src || !activeDevice || activeDevice.screenshotSrc === src) return;
    setDevices(devices => devices.map(device =>
      device.id === activeDevice.id ? { ...device, screenshotSrc: src } : device));
  }, [screenshots, activeDevice, setDevices]);

  const handleDeleteScreenshot = useCallback((index: number) => {
    set(prev => {
      const removed = prev.screenshots[index];
      if (!removed) return prev;
      const screenshots = prev.screenshots.filter((_, i) => i !== index);
      return {
        screenshots,
        pages: screenshots.includes(removed) ? prev.pages : prev.pages.map(page => ({
          ...page,
          devices: page.devices.map(device =>
            device.screenshotSrc === removed ? { ...device, screenshotSrc: undefined } : device),
        })),
      };
    });
    showToast(appMsg.toasts.removedScreenshot);
  }, [set, showToast]);

  // File reads are asynchronous. Resolve the original page and device by ID at commit time.
  const importScreenshots = useCallback((sources: string[]) => {
    const [first, ...rest] = sources;
    if (!first) return;
    let imported = false;
    set(prev => {
      const base = prev.pages.find(page => page.id === activePageId);
      if (!base) return prev;
      const pages = prev.pages.map(page => page !== base ? page : {
        ...page,
        devices: page.devices.map(device =>
          device.id === activeDevice?.id ? { ...device, screenshotSrc: first } : device),
      });
      // Templates can rename the starter pages before the first upload.
      if (!prev.screenshots.length) {
        for (let i=prev.pages.indexOf(base)+1;i<pages.length&&rest.length;i++) {
          const page=pages[i];
          if (page.id === 'page-2' &&
              page.devices.length === 1 && !page.devices[0].screenshotSrc) {
            pages[i] = { ...page, devices: [{ ...page.devices[0], screenshotSrc: rest.shift() }] };
          }
        }
      }
      const template=templates.find(t=>t[2]===base.title && t[1]===base.bgColor);
      for (const src of rest) {
        pages.push({
          ...base,
          title: template ? template[pages.length+2] || '更多体验' : base.title,
          id: createUniqueId('page'),
          devices: base.devices.map((device, index) => ({
            ...device, id: createUniqueId('dev'),
            screenshotSrc: index === 0 ? src : device.screenshotSrc,
          })),
        });
      }
      imported = true;
      return { pages, screenshots: [...prev.screenshots, ...sources] };
    });
    if (!imported) showToast(appMsg.toasts.batchImportFailed);
    else if (sources.length > 1) {
      showToast(formatMessage(appMsg.toasts.batchImported, { total: sources.length, added: rest.length }));
    }
  }, [activeDevice?.id, activePageId, set, showToast]);

  const handleUploadScreenshots = useCallback((files: File[]) => {
    Promise.all(files.map(readScreenshot)).then(importScreenshots, () => showToast(appMsg.toasts.batchImportFailed));
  }, [importScreenshots, showToast]);

  const handleUploadScreenshot = useCallback((file: File) => handleUploadScreenshots([file]), [handleUploadScreenshots]);

  useEffect(() => {
    const target = window as Window & { __uploadScreenshot?: (src: string) => void };
    target.__uploadScreenshot = src => importScreenshots([src]);
    return () => { delete target.__uploadScreenshot; };
  }, [importScreenshots]);

  const handleAddPage = useCallback(() => {
    const newPage: MockupPage = {
      ...activePage,
      id: createUniqueId('page'),
      title: appMsg.defaults.newPageTitle,
      subtitle: appMsg.defaults.newPageSubtitle,
      devices: activePage.devices.map(device => ({ ...device, id: createUniqueId('dev') })),
      titleOffsetX: 0, titleOffsetY: 0, titleAngle: 0,
      subtitleOffsetX: 0, subtitleOffsetY: 0, subtitleAngle: 0,
    };
    setPages(prev => [...prev, newPage]);
    setActivePageIndex(pages.length);
  }, [activePage, pages.length, setPages]);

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
  }, [setPages, safePageIndex, undo, showToast]);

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
    showToast(appMsg.toasts.duplicatedPage);
  }, [safePageIndex, setPages, showToast]);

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

  return {
    pages, screenshots, activePage, safePageIndex, setActivePageIndex, selectedScreenshotIndex,
    setPages, undo, redo, canUndo, canRedo, updateActivePage, updatePageBackground, setDevices,
    handleSelectScreenshot, handleDeleteScreenshot, handleUploadScreenshot, handleUploadScreenshots,
    handleAddPage, handleDeletePage, handleDuplicatePage, handleReorderPages,
  };
}
