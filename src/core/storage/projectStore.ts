import { scope } from './scope';
import type { MockupPage } from '../../features/screenshots/model';

export interface ProjectStorage {
  db: IDBDatabase;
  revision: number;
  savedAt: number;
  ids: Map<string, string>;
  project?: { pages: unknown; screenshots: unknown };
}

export function openProject(suffix = scope): Promise<ProjectStorage> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('mockup-app' + suffix, 2);
    request.onupgradeneeded = event => {
      if (event.oldVersion === 0) request.result.createObjectStore('project');
      request.result.createObjectStore('assets');
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('Project upgrade blocked'));
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      const tx = db.transaction(['project', 'assets']);
      const store = tx.objectStore('project');
      const pages = store.get('pages');
      const screenshots = store.get('screenshots');
      const revision = store.get('revision');
      const savedAt = store.get('savedAt');
      const keys = tx.objectStore('assets').getAllKeys();
      const values = tx.objectStore('assets').getAll();
      tx.onabort = () => reject(tx.error);
      tx.oncomplete = () => {
        const ids = new Map<string, string>();
        for (const [index, key] of keys.result.entries()) {
          const value = values.result[index];
          if (typeof key !== 'string' || typeof value !== 'string') {
            db.close();
            reject(new Error('Invalid asset'));
            return;
          }
          ids.set(value, key);
        }
        resolve({
          db, ids, revision: revision.result ?? 0, savedAt: savedAt.result ?? 0,
          project: pages.result === undefined && screenshots.result === undefined
            ? undefined : { pages: pages.result, screenshots: screenshots.result },
        });
      };
    };
  });
}

function mapImages(pages: MockupPage[], transform: (src: string) => string) {
  return pages.map(page => ({
    ...page,
    badge:page.badge && transform(page.badge),
    bgImageSrc: page.bgImageSrc && transform(page.bgImageSrc),
    devices: page.devices.map(device => ({
      ...device,
      screenshotSrc: device.screenshotSrc && transform(device.screenshotSrc),
    })),
  }));
}

export function restoreProject(storage: ProjectStorage, pages: MockupPage[], screenshots: string[]) {
  const sources = new Map(Array.from(storage.ids, ([src, id]) => [id, src]));
  const resolve = (ref: string) => {
    if (!ref.startsWith('__asset__:')) return ref;
    const source = sources.get(ref);
    if (!source) throw new Error('Missing project asset');
    return source;
  };
  return { pages: mapImages(pages, resolve), screenshots: screenshots.map(resolve) };
}

export class ProjectConflict extends Error {}

export function saveProject(storage: ProjectStorage, pages: MockupPage[], screenshots: string[]): Promise<number> {
  return new Promise((resolve, reject) => {
    const tx = storage.db.transaction(['project', 'assets'], 'readwrite');
    const store = tx.objectStore('project');
    const assets = tx.objectStore('assets');
    const revision = store.get('revision');
    const next = new Map<string, string>();
    const savedAt = Date.now();
    tx.onabort = () => reject(tx.error);
    tx.oncomplete = () => {
      storage.ids = next;
      storage.revision++;
      storage.savedAt = savedAt;
      resolve(savedAt);
    };
    // IndexedDB serializes these transactions, including writes queued by this tab.
    revision.onsuccess = () => {
      if ((revision.result ?? 0) !== storage.revision) {
        reject(new ProjectConflict());
        tx.abort();
        return;
      }
      function reference(src: string) {
        const existing = next.get(src);
        if (existing) return existing;
        const id = storage.ids.get(src) ?? '__asset__:' + crypto.getRandomValues(new Uint32Array(4)).join('-');
        if (!storage.ids.has(src)) assets.put(src, id);
        next.set(src, id);
        return id;
      }
      try {
        store.put(mapImages(pages, reference), 'pages');
        store.put(screenshots.map(reference), 'screenshots');
        for (const [src, id] of storage.ids) {
          // Deleted assets are reclaimed in the same commit as the last reference.
          if (!next.has(src)) assets.delete(id);
        }
        store.put(storage.revision + 1, 'revision');
        store.put(savedAt, 'savedAt');
      } catch (error) {
        reject(error);
        try { tx.abort(); } catch { /* transaction already aborted */ }
      }
    };
  });
}
