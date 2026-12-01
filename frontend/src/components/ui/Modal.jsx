import { useEffect } from 'react';
import Button from './Button';

export default function Modal({ open, title, onClose, children }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="ui-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div className="ui-modal">
        <div className="ui-card-title">
          <span>{title}</span>
          <Button variant="secondary" size="sm" onClick={onClose} aria-label="Close modal">
            ×
          </Button>
        </div>
        {children}
      </div>
    </div>
  );
}
