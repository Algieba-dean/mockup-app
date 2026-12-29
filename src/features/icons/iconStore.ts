import { scope } from '../../core/storage/scope';
import type { IconHistoryEntry } from '../../components/IconHistoryDrawer';

export type IconDraft = Omit<IconHistoryEntry['snapshot'], 'padding' | 'offsetX' | 'offsetY' | 'contentScale'>;
type IconData = { draft: IconDraft; history: IconHistoryEntry[] };

export interface IconStorage {
  draft: unknown;
  history: unknown;
  save<K extends keyof IconData>(key: K, data: IconData[K]): Promise<void>;
}

export function openIcons(suffix = scope): Promise<IconStorage> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('mockup-icons' + suffix, 1);
    request.onupgradeneeded = () => request.result.createObjectStore('icons');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      const store = db.transaction('icons').objectStore('icons');
      const draft = store.get('draft');
      const history = store.get('history');
      const draftVersion = store.get('draftVersion');
      const historyVersion = store.get('historyVersion');
      store.transaction.onabort = () => reject(store.transaction.error);
      store.transaction.oncomplete = () => {
        const versions = { draft: draftVersion.result ?? 0, history: historyVersion.result ?? 0 };
        resolve({
          draft: draft.result,
          history: history.result,
          save(key, data) {
            // Compare inside the write transaction so a stale tab cannot erase a newer draft.
            return new Promise<void>((done, fail) => {
              const tx = db.transaction('icons', 'readwrite');
              const icons = tx.objectStore('icons');
              const versionKey = key + 'Version';
              const current = icons.get(versionKey);
              current.onsuccess = () => {
                if ((current.result ?? 0) !== versions[key]) {
                  tx.abort();
                  return;
                }
                icons.put(versions[key] + 1, versionKey);
                icons.put(data, key);
              };
              tx.onabort = () => fail(tx.error);
              tx.oncomplete = () => {
                versions[key]++;
                done();
              };
            });
          },
        });
      };
    };
  });
}
