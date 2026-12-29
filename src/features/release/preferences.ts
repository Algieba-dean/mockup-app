import { loadSavedState } from '../../core/storage/validation';
import { scope } from '../../core/storage/scope';
import { EXPORT_PRESETS } from '../screenshots/export';
import { loadMasterDraft } from './compliance';

const key = 'mockup_export';
export function preferences() {
  const { platform } = loadMasterDraft();
  const fallback = {
    platform,
    ios: platform !== 'android',
    android: platform !== 'ios',
    sizes: EXPORT_PRESETS.filter((p) =>
      p.id.startsWith('android')
        ? platform !== 'ios'
        : platform !== 'android' && ['ios-6.9', 'ios-5.5'].includes(p.id),
    ).map((p) => p.id),
  };
  return loadSavedState(key + scope, fallback, (raw): raw is typeof fallback => {
    if (!raw || typeof raw !== 'object') return false;
    const v = raw as typeof fallback;
    return (
      v.platform === platform &&
      typeof v.ios === 'boolean' &&
      typeof v.android === 'boolean' &&
      Array.isArray(v.sizes) &&
      v.sizes.length > 0 &&
      v.sizes.every((id) => EXPORT_PRESETS.some((p) => p.id === id))
    );
  });
}
export function savePreferences(value: ReturnType<typeof preferences>, suffix = scope) {
  localStorage.setItem(key + suffix, JSON.stringify(value));
}
