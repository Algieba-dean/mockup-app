import { getMessages } from '../../i18n';
import type { MockupPage } from './model';
const defaults = Object.values(getMessages().app.defaults);
export function issues(page: MockupPage) {
  return [
    page.devices.some((d) => !d.screenshotSrc) && '设备缺少截图',
    page.layout !== 'full-device' &&
      (defaults.includes(page.title) || defaults.includes(page.subtitle)) &&
      '示例文案',
  ]
    .filter(Boolean)
    .join(' · ');
}
