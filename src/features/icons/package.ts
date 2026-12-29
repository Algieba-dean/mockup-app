import { buildIconZip } from '../../utils/iconManager';
import type { IconDraft } from './iconStore';
import type JSZip from 'jszip';

export async function addIcons(
  zip: JSZip,
  icon: IconDraft,
  platforms: { ios: boolean; android: boolean },
  includeSvgContainer = false,
  onProgress?: (msg: string) => void,
) {
  if (!icon.sourceDataUrl) return;
  const img = new Image();
  img.src = icon.sourceDataUrl;
  await img.decode();
  const sourceCanvas = document.createElement('canvas');
  sourceCanvas.width = img.naturalWidth;
  sourceCanvas.height = img.naturalHeight;
  sourceCanvas.getContext('2d')!.drawImage(img, 0, 0);
  await buildIconZip(
    zip,
    { padding: 0.12, ...icon, sourceCanvas, platforms, includeSvgContainer },
    onProgress,
  );
}
