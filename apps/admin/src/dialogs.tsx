import { useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

export type DialogField = {
  name: string;
  label: string;
  type?: 'number' | 'text' | 'textarea' | 'date';
  required?: boolean;
  min?: number;
  max?: number;
  step?: number | string;
  value?: string;
  hint?: string;
  message?: string;
  show?: (values: Record<string, string>) => boolean;
};

/** A form in the page, used wherever a quick value is needed, instead of a browser pop-up box. */
export function FormDialog({ title, intro, fields, submitLabel = 'Save', onSubmit, onClose }: {
  title: string; intro?: string; fields: DialogField[]; submitLabel?: string;
  onSubmit: (values: Record<string, string>) => Promise<void>; onClose: () => void;
}) {
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(fields.map((f) => [f.name, f.value ?? ''])));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true); setError('');
    try { await onSubmit(values); onClose(); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not save'); }
    finally { setBusy(false); }
  };
  return createPortal(
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form className="product-modal dialog-small" onSubmit={submit}>
        <header><div><h2>{title}</h2></div><button type="button" onClick={onClose} aria-label="Close"><X /></button></header>
        <div className="dialog-body">
          {intro && <p className="muted">{intro}</p>}
          {error && <div className="alert" role="alert">{error}</div>}
          {fields.filter((f) => !f.show || f.show(values)).map((f, i) => (
            <label key={f.name}>{f.label}
              {f.type === 'textarea'
                ? <textarea value={values[f.name]} maxLength={300} onChange={(e) => setValues({ ...values, [f.name]: e.target.value })} />
                : <input autoFocus={i === 0} type={f.type ?? 'text'} required={f.required} min={f.min} max={f.max} step={f.step} data-msg={f.message} value={values[f.name]} onChange={(e) => setValues({ ...values, [f.name]: e.target.value })} />}
              {f.hint && <small className="muted">{f.hint}</small>}
            </label>
          ))}
        </div>
        <footer>
          <button type="button" className="button ghost" onClick={onClose}>Cancel</button>
          <button type="submit" className="button primary" disabled={busy}>{busy ? 'Saving…' : submitLabel}</button>
        </footer>
      </form>
    </div>,
    document.body,
  );
}

/** A yes or no question in the page, instead of a browser confirm box. */
export function ConfirmDialog({ title, message, confirmLabel = 'Continue', onConfirm, onClose }: {
  title: string; message: string; confirmLabel?: string; onConfirm: () => void | Promise<void>; onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  return createPortal(
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="product-modal dialog-small" role="alertdialog" aria-label={title}>
        <header><div><h2>{title}</h2></div><button type="button" onClick={onClose} aria-label="Close"><X /></button></header>
        <div className="dialog-body"><p>{message}</p></div>
        <footer>
          <button type="button" className="button ghost" onClick={onClose}>Cancel</button>
          <button type="button" className="button primary" disabled={busy} onClick={async () => { setBusy(true); try { await onConfirm(); } finally { setBusy(false); onClose(); } }}>{confirmLabel}</button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
