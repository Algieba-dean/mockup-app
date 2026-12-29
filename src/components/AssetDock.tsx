import React, { useState } from 'react';
import { Plus, Trash2, Copy } from 'lucide-react';
import { getMessages, formatMessage } from '../i18n';

const m = getMessages().leftSidebar;

interface MockupPage {
  id: string;
  title: string;
  bgType?: 'solid' | 'gradient' | 'image' | 'panoramic';
  bgColor?: string;
  bgGradient?: string[];
  devices: { screenshotSrc?: string }[];
}

interface AssetDockProps {
  pages: MockupPage[];
  activePageIndex: number;
  setActivePageIndex: (index: number) => void;
  onAddPage: () => void;
  onDeletePage: (index: number) => void;
  onDuplicatePage?: (index: number) => void;
  onReorderPages?: (fromIndex: number, toIndex: number) => void;
}

export const AssetDock: React.FC<AssetDockProps> = React.memo(({
  pages,
  activePageIndex,
  setActivePageIndex,
  onAddPage,
  onDeletePage,
  onDuplicatePage,
  onReorderPages,
}) => {
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  return (
    <div className="asset-dock">
      <div className="asset-dock-scroll">
        {pages.map((page, index) => {
          const cardBg = page.bgType === 'gradient' && page.bgGradient && page.bgGradient.length >= 2
            ? `linear-gradient(180deg, ${page.bgGradient[0]}, ${page.bgGradient[1]})`
            : (page.bgColor || 'var(--bg-tertiary)');
          const isActive = activePageIndex === index;
          return (
            <div
              key={page.id}
              className="asset-card-wrapper"
              onClick={() => setActivePageIndex(index)}
              draggable={!!onReorderPages}
              onDragStart={(e) => {
                setDraggedIndex(index);
                e.dataTransfer.effectAllowed = 'move';
              }}
              onDragOver={(e) => {
                if (draggedIndex === null) return;
                e.preventDefault();
                if (dragOverIndex !== index) setDragOverIndex(index);
              }}
              onDragLeave={() => {
                if (dragOverIndex === index) setDragOverIndex(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (draggedIndex !== null && draggedIndex !== index) {
                  onReorderPages?.(draggedIndex, index);
                }
                setDraggedIndex(null);
                setDragOverIndex(null);
              }}
              onDragEnd={() => {
                setDraggedIndex(null);
                setDragOverIndex(null);
              }}
              title={m.dragToReorder}
              style={{
                position: 'relative',
                cursor: onReorderPages ? 'grab' : 'pointer',
                opacity: draggedIndex === index ? 0.4 : 1,
                outline: dragOverIndex === index && draggedIndex !== null && draggedIndex !== index ? '2px solid var(--accent)' : 'none',
                outlineOffset: '2px',
                borderRadius: 'var(--radius-md)',
                transition: 'opacity 0.15s ease',
              }}
            >
              <div
                className={`asset-item-card ${isActive ? 'is-active' : ''}`}
                style={{
                  width: '100%',
                  aspectRatio: '9 / 16',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '8px 6px 0 6px',
                  fontSize: '9px',
                  background: cardBg,
                  color: 'var(--ink-secondary)',
                }}
              >
                <div style={{
                  width: '100%',
                  fontSize: '9px',
                  fontWeight: 600,
                  textAlign: 'center',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  color: '#111827',
                  backgroundColor: 'rgba(255,255,255,0.78)',
                  padding: '2px 4px',
                  borderRadius: '4px',
                  flexShrink: 0,
                }}>
                  {page.title || m.emptyPage}
                </div>
                {page.devices[0]?.screenshotSrc ? (
                  <div style={{
                    width: '78%',
                    height: '72%',
                    borderWidth: '2px 2px 0', borderStyle: 'solid', borderColor: '#18181b',
                    borderTopLeftRadius: '7px',
                    borderTopRightRadius: '7px',
                    overflow: 'hidden',
                    backgroundColor: '#000',
                  }}>
                    <img src={page.devices[0].screenshotSrc} alt={formatMessage(m.pageBadge, { n: index + 1 })} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  </div>
                ) : (
                  <div style={{
                    width: '74%',
                    height: '68%',
                    borderWidth: '1px 1px 0', borderStyle: 'dashed', borderColor: 'rgba(120,120,120,0.45)',
                    borderTopLeftRadius: '7px',
                    borderTopRightRadius: '7px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    textAlign: 'center',
                    fontSize: '9px',
                    color: '#52525b',
                    backgroundColor: 'rgba(0,0,0,0.06)',
                  }}>
                    {m.emptyPage}
                  </div>
                )}
                <div style={{
                  position: 'absolute',
                  bottom: '5px',
                  left: '5px',
                  backgroundColor: isActive ? 'var(--accent)' : 'rgba(17,24,39,0.7)',
                  color: isActive ? 'var(--accent-ink)' : '#ffffff',
                  padding: '1px 6px',
                  borderRadius: 'var(--radius-full)',
                  fontSize: '9px',
                  fontWeight: 600,
                }}>
                  {formatMessage(m.pageBadge, { n: index + 1 })}
                </div>
              </div>

              {/* Hover-only quick actions */}
              {(onDuplicatePage || pages.length > 1) && (
                <div
                  className="asset-card-action"
                  style={{
                    position: 'absolute',
                    top: '6px',
                    right: '6px',
                    display: 'flex',
                    gap: '4px',
                    zIndex: 2,
                  }}
                >
                  {onDuplicatePage && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDuplicatePage(index);
                      }}
                      style={{
                        backgroundColor: 'var(--bg-secondary)',
                        color: 'var(--ink-primary)',
                        border: '1px solid var(--border-primary)',
                        borderRadius: 'var(--radius-sm)',
                        width: '22px',
                        height: '22px',
                        padding: 0,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer',
                        boxShadow: 'var(--shadow-sm)',
                      }}
                      title={m.duplicatePageTitle}
                      aria-label={m.duplicatePageTitle}
                    >
                      <Copy size={11} />
                    </button>
                  )}
                  {pages.length > 1 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeletePage(index);
                      }}
                      style={{
                        backgroundColor: 'var(--bg-secondary)',
                        color: 'var(--danger)',
                        border: '1px solid var(--border-primary)',
                        borderRadius: 'var(--radius-sm)',
                        width: '22px',
                        height: '22px',
                        padding: 0,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer',
                        boxShadow: 'var(--shadow-sm)',
                      }}
                      title={m.deletePageTitle}
                      aria-label={m.deletePageTitle}
                    >
                      <Trash2 size={11} />
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}

        {/* Single Add Page card */}
        <button
          type="button"
          className="asset-item-card asset-item-add"
          onClick={onAddPage}
          style={{ width: '100%', aspectRatio: '9 / 16' }}
          title={m.addNewPageTitle}
        >
          <Plus size={18} strokeWidth={1.75} />
          <span>{m.addPage}</span>
        </button>
      </div>
    </div>
  );
});
