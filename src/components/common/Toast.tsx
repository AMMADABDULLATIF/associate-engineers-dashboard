import React from 'react';
import { useApp } from '../../context/AppContext';

export const Toast: React.FC = () => {
  const { toastMessage, toastVisible } = useApp();

  return (
    <div
      id="toast"
      className={`fixed bottom-5 right-5 z-50 bg-[var(--ae-ink)] text-[var(--ae-ink-text)] px-4 py-3 rounded-full shadow-2xl font-semibold text-xs items-center gap-2.5 border border-[var(--ae-border-strong)] transition-all duration-200 ${
        toastVisible ? 'flex' : 'hidden'
      }`}
      role="status"
      aria-live="polite"
    >
      <span className="w-5 h-5 rounded-full bg-[var(--ae-coral)] text-white flex items-center justify-center shrink-0">
        <i className="fa-solid fa-check text-[10px]" />
      </span>
      <span id="toast-msg">{toastMessage}</span>
    </div>
  );
};
