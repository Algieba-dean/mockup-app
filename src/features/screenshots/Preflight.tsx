import { useEffect, useState } from 'react';
import { StaticCanvas } from 'fabric';
import { issues } from './issues';
import { updateCanvas } from '../../utils/canvasManager';
import { canvasState, type MockupPage } from './model';
import { EXPORT_PRESETS } from './export';

function Preview({
  page,
  index,
  spec,
}: {
  page: MockupPage;
  index: number;
  spec: (typeof EXPORT_PRESETS)[number];
}) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    let cancelled = false;
    const canvas = new StaticCanvas(document.createElement('canvas'), {
      ...spec,
      renderOnAddRemove: false,
      enableRetinaScaling: false,
    });
    updateCanvas(canvas, canvasState(page), index, 'export')
      .then(() => {
        if (!cancelled) setSrc(canvas.getElement().toDataURL());
      })
      .catch(() => {
        if (!cancelled) setSrc('error');
      })
      .finally(() => canvas.dispose());
    return () => {
      cancelled = true;
    };
  }, [page, index, spec]);
  return !src ? (
    '正在渲染…'
  ) : src === 'error' ? (
    '渲染失败，请检查素材'
  ) : (
    <img style={{ maxWidth: '100%', maxHeight: 380, objectFit: 'contain' }} src={src} alt={spec.name} />
  );
}

export function Preflight({
  pages,
  selected,
  select,
  sizes,
  jump,
}: {
  pages: MockupPage[];
  selected: string[];
  select: (ids: string[]) => void;
  sizes: Record<string, boolean>;
  jump: (i: number) => void;
}) {
  const specs = EXPORT_PRESETS.filter((s) => sizes[s.id]);
  const [preview, setPreview] = useState('');
  return (
    <section className="preflight">
      <strong>
        {selected.length} 页 × {specs.length} 个规格 · 共 {selected.length * specs.length} 张图片
      </strong>
      <div>
        <button className="ds-btn" onClick={() => select(pages.map((p) => p.id))}>
          全选
        </button>
        <button className="ds-btn" onClick={() => select(pages.filter((p) => !issues(p)).map((p) => p.id))}>
          仅选已完成页面
        </button>
      </div>
      {pages.map((p, i) => (
        <div key={p.id}>
          <label>
            <input
              type="checkbox"
              checked={selected.includes(p.id)}
              onChange={(e) =>
                select(e.target.checked ? [...selected, p.id] : selected.filter((id) => id !== p.id))
              }
            />{' '}
            第 {i + 1} 页　{issues(p) || '已检查'}
          </label>
          <button className="ds-btn" onClick={() => jump(i)}>
            编辑
          </button>
        </div>
      ))}
      <select value={preview} onChange={(e) => setPreview(e.target.value)} aria-label="实际尺寸预览">
        <option value="">逐页预览 · 检查文字和裁切</option>
        {pages.map((p, i) =>
          specs.map((s) => (
            <option key={p.id + s.id} value={i + s.id}>
              第 {i + 1} 页 · {s.width} × {s.height} · {s.name}
            </option>
          )),
        )}
      </select>
      {pages.map((p, i) =>
        specs.map((s) => preview === i + s.id && <Preview key={preview} page={p} index={i} spec={s} />),
      )}
    </section>
  );
}
