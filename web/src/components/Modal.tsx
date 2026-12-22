import { useEffect, useId, useRef, type ReactNode } from 'react';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  eyebrow?: string;
  children: ReactNode;
  size?: 'sm' | 'md' | 'lg';
}

/**
 * A native <dialog> modal: focus trapping, Escape-to-close, and the backdrop
 * come from the browser, while the visual treatment stays on the ledger theme.
 */
export function Modal({ open, onClose, title, eyebrow, children, size = 'md' }: ModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      if (!dialog.open) dialog.showModal();
      document.body.classList.add('modal-open');
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(
    () => () => {
      document.body.classList.remove('modal-open');
    },
    [],
  );

  return (
    <dialog
      ref={dialogRef}
      className={`modal modal--${size}`}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === dialogRef.current) onClose();
      }}
      onClose={() => {
        document.body.classList.remove('modal-open');
      }}
    >
      {open && (
        <div className="modal-card">
          <header className="modal-head">
            <div>
              {eyebrow && <p className="eyebrow">{eyebrow}</p>}
              <h2 id={titleId} className="modal-title">
                {title}
              </h2>
            </div>
            <button type="button" className="icon-btn" onClick={onClose} aria-label="Close dialog">
              ×
            </button>
          </header>
          <div className="modal-body">{children}</div>
        </div>
      )}
    </dialog>
  );
}
