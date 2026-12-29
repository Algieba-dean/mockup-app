import React, { useRef, useEffect } from 'react';

interface FocusTrapProps {
  children: React.ReactNode;
  onEscape?: () => void;
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function visibleControls(el: HTMLElement) {
  return Array.from(el.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(node =>
    node.tabIndex >= 0 && !node.matches(':disabled') && !node.closest('[inert]') &&
    node.getClientRects().length > 0 && getComputedStyle(node).visibility === 'visible'
  );
}

export const FocusTrap: React.FC<FocusTrapProps> = ({ children, onEscape }) => {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const first = visibleControls(el)[0];
    first?.focus();

    // Native undo can target a previously edited field behind the dialog.
    const guardHistory = (event: InputEvent) => {
      if (event.inputType !== 'historyUndo' && event.inputType !== 'historyRedo') return;
      if (event.target instanceof Node && !el.contains(event.target)) event.preventDefault();
    };
    document.addEventListener('beforeinput', guardHistory);
    return () => document.removeEventListener('beforeinput', guardHistory);
  }, []);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape' && onEscape) {
      onEscape();
      return;
    }
    if (e.key !== 'Tab') return;
    const el = ref.current;
    if (!el) return;
    const focusable = visibleControls(el);
    if (focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (e.shiftKey) {
      if (document.activeElement === first) {
        e.preventDefault();
        last.focus();
      }
    } else {
      if (document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  };

  return (
    <div ref={ref} onKeyDown={handleKeyDown}>
      {children}
    </div>
  );
};
