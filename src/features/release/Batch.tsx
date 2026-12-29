import { useState } from 'react';
import type { MockupPage } from '../screenshots/model';

import { templates } from '../screenshots/templates';
type Props = {
  pages: MockupPage[];
  current: MockupPage;
  apply: () => void;
  set: (pages: MockupPage[]) => void;
  brand: string;
  badge?: string;
};
export function Batch({ pages: draft, current, apply, brand, badge, set }: Props) {
  const [locked, lock] = useState<string[]>([]);
  function change(fn: (page: MockupPage, index: number) => MockupPage) {
    set(draft.map((p, i) => (locked.includes(p.id) ? p : fn(p, i))));
  }
  return (
    <>
      <h3>整套模板</h3>
      <p>模板替换未锁定页的标题、配色和布局。更改实时保存，可在画布撤销。</p>
      <div className="line">
        {templates.map(([name, color, ...titles], n) => (
          <button
            className="ds-btn"
            key={name}
            style={{ background: color, color: [1, 3, 6].includes(n) ? 'white' : '#181818' }}
            onClick={() =>
              change((p, i) => ({
                ...p,
                bgType: 'solid',
                bgColor: color,
                customTextColor: [1, 3, 6].includes(n) ? '#ffffff' : '#181818',
                title: titles[i] || '更多体验',
                subtitle: '',
                layout: i % 2 ? 'text-bottom' : 'text-top',
                titleFontFamily: n === 4 ? 'Lora' : 'Inter',
              }))
            }
          >
            {name}
          </button>
        ))}
      </div>
      <h3>同步当前画幅样式</h3>
      <div className="line">
        <button className="ds-btn" onClick={() => change((p) => ({ ...p, bgType: 'solid', bgColor: brand }))}>
          品牌色背景
        </button>
        {badge && (
          <button className="ds-btn" onClick={() => change((p) => ({ ...p, badge }))}>
            插入应用图标
          </button>
        )}
        <button className="ds-btn" onClick={() => change((p) => ({ ...p, badge: undefined }))}>
          移除应用图标
        </button>
        <button
          className="ds-btn"
          onClick={() =>
            change((p) => ({
              ...p,
              bgType: current.bgType,
              bgColor: current.bgColor,
              bgGradient: current.bgGradient,
              bgBlur: current.bgBlur,
              bgImageScale: current.bgImageScale,
              bgImageSrc: current.bgImageSrc,
            }))
          }
        >
          背景
        </button>
        <button
          className="ds-btn"
          onClick={() =>
            change((p) => ({
              ...p,
              titleFontFamily: current.titleFontFamily,
              subtitleFontFamily: current.subtitleFontFamily,
              titleFontSize: current.titleFontSize,
              subtitleFontSize: current.subtitleFontSize,
              customTextColor: current.customTextColor,
              textAlign: current.textAlign,
            }))
          }
        >
          字体、字号与颜色
        </button>
        <button
          className="ds-btn"
          onClick={() =>
            change((p) => ({
              ...p,
              devices: p.devices.map((d, i) => {
                const model = current.devices[i];
                return model
                  ? {
                      ...d,
                      deviceModel: model.deviceModel,
                      angle: model.angle,
                      skewX: model.skewX,
                      offsetX: model.offsetX,
                      offsetY: model.offsetY,
                      scale: model.scale,
                    }
                  : d;
              }),
            }))
          }
        >
          设备外框与位置
        </button>
      </div>
      {draft.map((p, i) => (
        <div className="line" key={p.id}>
          <label>
            <input
              type="checkbox"
              checked={locked.includes(p.id)}
              onChange={(e) =>
                lock(e.target.checked ? [...locked, p.id] : locked.filter((id) => id !== p.id))
              }
            />{' '}
            锁定 {i + 1}
          </label>
          {(['title', 'subtitle'] as const).map((k, j) => (
            <input
              aria-label={`第${i + 1}页${j ? '副' : '主'}标题`}
              key={k}
              value={p[k]}
              onChange={(e) => set(draft.map((row) => (row === p ? { ...p, [k]: e.target.value } : row)))}
            />
          ))}
        </div>
      ))}
      <button className="ds-btn ds-btn-primary" onClick={apply}>
        查看整套设计
      </button>
    </>
  );
}
