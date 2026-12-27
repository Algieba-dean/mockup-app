import { useEffect, useMemo, useRef, useState } from 'react';
import { ProjectConflict, saveProject, type ProjectStorage } from '../../core/storage/projectStore';
import type { MockupPage } from './model';

export type SaveStatus = number | 'failed' | 'saving' | 'conflict';

export function useProjectSave(storage: ProjectStorage | null, pages: MockupPage[], screenshots: string[]): SaveStatus {
  const snapshot = useMemo(() => ({ pages, screenshots }), [pages, screenshots]);
  const initial = useRef(snapshot);
  const [written, setWritten] = useState<{ snapshot: typeof snapshot; result: SaveStatus }>();

  useEffect(() => {
    if (!storage || (initial.current === snapshot && storage.revision > 0)) return;
    let current = true;
    const report = (result: SaveStatus) => {
      if (current) setWritten({ snapshot, result });
    };
    saveProject(storage, snapshot.pages, snapshot.screenshots).then(report, error => {
      report(error instanceof ProjectConflict ? 'conflict' : 'failed');
    });
    return () => { current = false; };
  }, [storage, snapshot]);

  if (!storage) return 'failed';
  if (written?.snapshot === snapshot) return written.result;
  if (snapshot === initial.current && storage.revision > 0) return storage.savedAt;
  return 'saving';
}
