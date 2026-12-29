import { StaticCanvas } from 'fabric';
import { formatMessage, getMessages } from '../../i18n';
import { CanvasAssetError, updateCanvas } from '../../utils/canvasManager';
import { canvasState, type MockupPage } from './model';

const appMsg = getMessages().app;

export const EXPORT_PRESETS = [
  { id: 'ios-6.9', name: appMsg.exportPresets.ios69, width: 1290, height: 2796, folder: 'ios/iphone_6.9' },
  { id: 'ios-6.5', name: appMsg.exportPresets.ios65, width: 1242, height: 2688, folder: 'ios/iphone_6.5' },
  { id: 'ios-5.5', name: appMsg.exportPresets.ios55, width: 1242, height: 2208, folder: 'ios/iphone_5.5' },
  { id: 'ios-ipad', name: appMsg.exportPresets.iosIpad, width: 2048, height: 2732, folder: 'ios/ipad_12.9' },
  {
    id: 'android-phone',
    name: appMsg.exportPresets.androidPhone,
    width: 1242,
    height: 2208,
    folder: 'android/phone',
  },
];

export async function buildScreenshotZip(
  pages: readonly MockupPage[],
  presets: typeof EXPORT_PRESETS,
  reportProgress: (message: string) => void,
  selected?: string[],
): Promise<Blob> {
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  await addScreenshots(zip, pages, presets, reportProgress, selected);
  return zip.generateAsync({ type: 'blob', compression: 'STORE' });
}

export async function addScreenshots(
  zip: import('jszip'),
  pages: readonly MockupPage[],
  presets: typeof EXPORT_PRESETS,
  reportProgress: (msg: string) => void,
  selected?: string[],
) {
  const exportCanvas = new StaticCanvas(document.createElement('canvas'), {
    renderOnAddRemove: false,
    enableRetinaScaling: false,
  });
  try {
    for (const preset of presets) {
      exportCanvas.setDimensions({ width: preset.width, height: preset.height });
      for (const [index, page] of pages.entries()) {
        if (selected && !selected.includes(page.id)) continue;
        reportProgress(
          formatMessage(appMsg.modals.renderingPageProgress, {
            name: preset.name,
            current: index + 1,
            total: pages.length,
          }),
        );
        try {
          await updateCanvas(exportCanvas, canvasState(page), index, 'export');
        } catch (error) {
          if (!(error instanceof CanvasAssetError)) throw error;
          const message = formatMessage(appMsg.exportAssets[error.asset], {
            page: index + 1,
            device: (error.deviceIndex ?? 0) + 1,
          });
          throw new Error(message, { cause: error });
        }
        const png = exportCanvas.getElement().toDataURL('image/png');
        zip.file(`${preset.folder}/page_${index + 1}.png`, png.split(',')[1], { base64: true });
      }
    }
  } finally {
    await exportCanvas.dispose();
  }
  reportProgress(appMsg.modals.packingZip);
}
