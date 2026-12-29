import type { SaveStatus } from '../features/screenshots/useProjectSave';
import React, { useEffect, useState } from 'react';
import { Sun, Moon, Download, Layers, PanelLeftClose, PanelLeft, PanelRightClose, PanelRight, Undo2, Redo2, History, HelpCircle } from 'lucide-react';
import { getMessages, formatMessage } from '../i18n';

const m = getMessages().app;

interface AppHeaderProps {
  workbench:()=>void;
  activeTool: string;
  setActiveTool: (tool: string) => void;
  theme: 'dark' | 'light';
  toggleTheme: () => void;
  onExport: () => void;
  leftSidebarCollapsed: boolean;
  setLeftSidebarCollapsed: (collapsed: boolean) => void;
  rightSidebarCollapsed: boolean;
  setRightSidebarCollapsed: (collapsed: boolean) => void;
  onUndo: () => void;
  onRedo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onToggleHistory?: () => void;
  saveStatus: SaveStatus;
  onShowHelp?: () => void;
}

const SaveStatusIndicator: React.FC<{ lastSavedAt?: number | null }> = ({ lastSavedAt }) => {
  const [, forceTick] = useState(0);

  useEffect(() => {
    if (!lastSavedAt) return;
    const interval = setInterval(() => forceTick((n) => n + 1), 15000);
    return () => clearInterval(interval);
  }, [lastSavedAt]);

  if (!lastSavedAt) return null;

  const seconds = Math.max(0, Math.floor((Date.now() - lastSavedAt) / 1000));
  const relative = seconds < 5
    ? m.header.savedJustNow
    : seconds < 60
      ? formatMessage(m.header.savedSecondsAgo, { n: seconds })
      : formatMessage(m.header.savedMinutesAgo, { n: Math.floor(seconds / 60) });
  const absolute = new Date(lastSavedAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

  return (
    <span
      title={formatMessage(m.header.savedTooltip, { time: absolute })}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '5px',
        fontSize: '11px',
        color: 'var(--ink-tertiary)',
        marginLeft: '6px',
        whiteSpace: 'nowrap',
      }}
    >
      <span
        aria-hidden="true"
        style={{
          width: '6px',
          height: '6px',
          borderRadius: '50%',
          backgroundColor: 'var(--accent)',
          opacity: 0.75,
        }}
      />
      <span>{relative}</span>
    </span>
  );
};

export const AppHeader: React.FC<AppHeaderProps> = React.memo(({
  workbench,activeTool,
  setActiveTool,
  theme,
  toggleTheme,
  onExport,
  leftSidebarCollapsed,
  setLeftSidebarCollapsed,
  rightSidebarCollapsed,
  setRightSidebarCollapsed,
  onUndo,
  onRedo,
  canUndo,
  canRedo,
  onToggleHistory,
  saveStatus,
  onShowHelp,
}) => {
  return (
    <header className="app-header">
      <div className="app-logo">
        {activeTool !== 'privacy' && (
          <button
            className="ds-btn ds-btn-ghost ds-btn-icon-only"
            onClick={() => setLeftSidebarCollapsed(!leftSidebarCollapsed)}
            title={leftSidebarCollapsed ? m.header.expandLeftSidebar : m.header.collapseLeftSidebar}
            aria-label={leftSidebarCollapsed ? m.header.expandLeftSidebar : m.header.collapseLeftSidebar}
          >
            {leftSidebarCollapsed ? <PanelLeft size={16} /> : <PanelLeftClose size={16} />}
          </button>
        )}
        <Layers size={17} strokeWidth={1.75} style={{ color: 'var(--accent)', flexShrink: 0 }} />
        <h1>{m.brandName}</h1>
        <button className="ds-btn" onClick={workbench}>项目工作台</button>
        {activeTool === 'screenshots' && (
          saveStatus === 'conflict' ? <span role="alert">{m.header.saveConflict}</span>
            : saveStatus === 'failed' ? <span role="alert">{m.header.saveFailed}</span>
            : saveStatus === 'saving' ? <span role="status">{m.header.saving}</span>
            : <SaveStatusIndicator lastSavedAt={saveStatus} />
        )}
      </div>

      <nav className="app-nav" aria-label="工作区切换">
        <div className="ds-segmented" role="tablist">
          <button
            role="tab"
            aria-selected={activeTool === 'screenshots'}
            className={`ds-segmented-item ${activeTool === 'screenshots' ? 'is-active' : ''}`}
            onClick={() => setActiveTool('screenshots')}
          >
            {m.nav.screenshots}
          </button>
          <button
            role="tab"
            aria-selected={activeTool === 'icons'}
            className={`ds-segmented-item ${activeTool === 'icons' ? 'is-active' : ''}`}
            onClick={() => setActiveTool('icons')}
          >
            {m.nav.icons}
          </button>
          <button
            role="tab"
            aria-selected={activeTool === 'privacy'}
            className={`ds-segmented-item ${activeTool === 'privacy' ? 'is-active' : ''}`}
            onClick={() => setActiveTool('privacy')}
          >
            {m.nav.privacy}
          </button>
        </div>
      </nav>

      <div className="app-actions">
        {activeTool === 'screenshots' && (
          <>
            <button
              className="ds-btn ds-btn-ghost ds-btn-icon-only"
              onClick={onUndo}
              disabled={!canUndo}
              title={m.header.undoShortcut}
              aria-label={m.header.undo}
            >
              <Undo2 size={15} />
            </button>
            <button
              className="ds-btn ds-btn-ghost ds-btn-icon-only"
              onClick={onRedo}
              disabled={!canRedo}
              title={m.header.redoShortcut}
              aria-label={m.header.redo}
            >
              <Redo2 size={15} />
            </button>
          </>
        )}
        {activeTool === 'icons' && onToggleHistory && (
          <button
            className="ds-btn ds-btn-ghost ds-btn-icon-only"
            onClick={onToggleHistory}
            title={m.header.iconHistory}
            aria-label={m.header.iconHistory}
          >
            <History size={15} />
          </button>
        )}
        {onShowHelp && (
          <button
            className="ds-btn ds-btn-ghost ds-btn-icon-only"
            onClick={onShowHelp}
            title={m.header.help}
            aria-label={m.header.help}
          >
            <HelpCircle size={15} />
          </button>
        )}
        <button
          className="ds-btn ds-btn-ghost ds-btn-icon-only"
          onClick={toggleTheme}
          title={theme === 'dark' ? m.header.switchToLight : m.header.switchToDark}
          aria-label={theme === 'dark' ? m.header.switchToLight : m.header.switchToDark}
        >
          {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
        </button>
        {activeTool !== 'privacy' && (
          <button
            className="ds-btn ds-btn-primary"
            onClick={onExport}
            title={m.header.exportZipTitle}
            style={{ marginLeft: '4px', padding: '7px 14px' }}
          >
            <Download size={14} />
            <span>{m.header.exportZip}</span>
          </button>
        )}
        {activeTool !== 'privacy' && (
          <button
            className="ds-btn ds-btn-ghost ds-btn-icon-only"
            onClick={() => setRightSidebarCollapsed(!rightSidebarCollapsed)}
            title={rightSidebarCollapsed ? m.header.expandRightSidebar : m.header.collapseRightSidebar}
            aria-label={rightSidebarCollapsed ? m.header.expandRightSidebar : m.header.collapseRightSidebar}
          >
            {rightSidebarCollapsed ? <PanelRight size={16} /> : <PanelRightClose size={16} />}
          </button>
        )}
      </div>
    </header>
  );
});
