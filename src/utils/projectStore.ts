interface StoredProject {
  pages: unknown;
  screenshots: unknown;
}

export interface ProjectStorage {
  db: IDBDatabase;
  project?: StoredProject;
}

export function openProject(): Promise<ProjectStorage> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('mockup-app', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('project');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      const store = db.transaction('project').objectStore('project');
      const pages = store.get('pages');
      const screenshots = store.get('screenshots');
      store.transaction.onabort = () => reject(store.transaction.error);
      store.transaction.oncomplete = () => resolve({
        db,
        project: pages.result === undefined && screenshots.result === undefined
          ? undefined
          : { pages: pages.result, screenshots: screenshots.result },
      });
    };
  });
}

export function saveProject(db: IDBDatabase, project: StoredProject): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('project', 'readwrite');
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
    try {
      const store = tx.objectStore('project');
      store.put(project.pages, 'pages');
      store.put(project.screenshots, 'screenshots');
    } catch (error) {
      tx.abort();
      reject(error);
    }
  });
}
