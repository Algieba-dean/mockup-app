import { addIcons } from '../icons/package';
import { addScreenshots, EXPORT_PRESETS } from '../screenshots/export';
import { addDocuments, missingFields } from './compliance';
import { downloadZip } from '../../utils/downloadZip';
import type { Backup } from './projects';
import { renderIconFrame } from '../../utils/iconManager';

export async function iconTile(icon: Backup['icon'], ios = false) {
  if (!icon.sourceDataUrl) throw new Error('缺少图标');
  const image = new Image();
  image.src = icon.sourceDataUrl;
  await image.decode();
  const tile = document.createElement('canvas');
  tile.width = tile.height = 252;
  renderIconFrame(tile.getContext('2d')!, {
    ...icon,
    image,
    size: 252,
    padding: (ios ? icon.paddingIos : icon.paddingAndroid) ?? 0.12,
    paddingY: ios ? icon.paddingYIos : icon.paddingYAndroid,
    offsetX: ios ? icon.offsetXIos : icon.offsetXAndroid,
    offsetY: ios ? icon.offsetYIos : icon.offsetYAndroid,
    contentScale: ios ? icon.contentScaleIos : icon.contentScaleAndroid,
  });
  return tile;
}

export async function graphic({ info, draft, icon }: Pick<Backup, 'draft' | 'icon' | 'info'>) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 500;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = info.brand;
  ctx.fillRect(0, 0, 1024, 500);
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
  ctx.fillStyle = r * 0.299 + g * 0.587 + b * 0.114 > 150 ? '#141414' : '#ffffff';
  ctx.font = 'bold 66px sans-serif';
  const width = icon.sourceDataUrl ? 585 : 875;
  ctx.fillText(draft.appName, 72, 238, width);
  ctx.font = '36px sans-serif';
  ctx.fillText(info.headline || info.short, 72, 318, width);
  if (icon.sourceDataUrl) {
    const tile = await iconTile(icon);
    ctx.beginPath();
    ctx.roundRect(706, 124, 252, 252, 52);
    ctx.clip();
    ctx.drawImage(tile, 706, 124);
  }
  return canvas.toDataURL();
}

export function filename({ draft, info }: Backup) {
  return [draft.appName || 'app', draft.platform, info.locale, info.version]
    .join('-')
    .replace(/[^\p{L}\d._-]/gu, '_');
}
export async function pack(data: Backup, progress: (msg: string) => void) {
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  const { draft, info, pages, icon, tools } = data;
  const ios = draft.platform === 'ios' || draft.platform === 'both';
  const android = draft.platform === 'android' || draft.platform === 'both';
  const sizes = EXPORT_PRESETS.filter((s) =>
    s.id.startsWith('android')
      ? android
      : ios &&
        (data.settings.platform === draft.platform && data.settings.sizes.some((id) => id.startsWith('ios'))
          ? data.settings.sizes.includes(s.id)
          : ['ios-6.9', 'ios-5.5'].includes(s.id)),
  );
  const ready = pages.filter((p) => p.devices.every((d) => d.screenshotSrc));
  if (ready.length && sizes.length)
    await addScreenshots(
      zip.folder('screenshots')!,
      pages,
      sizes,
      progress,
      ready.map((p) => p.id),
    );
  if (ios || android) await addIcons(zip.folder('icons')!, icon, { ios, android }, false, progress);
  if (android && draft.appName.trim())
    zip.file('feature-1024x500.png', (await graphic(data)).split(',')[1], { base64: true });
  if (!missingFields(draft)) addDocuments(zip.folder('legal')!, draft, tools);
  zip.file(
    'listing.txt',
    [
      draft.appName,
      info.locale,
      info.version,
      info.short,
      info.description,
      info.notes,
      info.policy,
      info.deletion,
    ].join('\n\n'),
  );
  downloadZip(await zip.generateAsync({ type: 'blob' }), filename(data) + '.zip');
}
