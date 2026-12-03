import { useEffect, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { ImageOff, X } from 'lucide-react';
import { message, photos } from './api';
import { statuses } from './domain';
import type { Status } from './domain';

export const textField = (form: FormData, name: string) => String(form.get(name) ?? '').trim();
export const optional = (form: FormData, name: string) => textField(form, name) || null;

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label>{label}{children}</label>;
}

export function Choice({ label, name, items, value, empty = 'Sin asignar', onChange, required = false }: {
  label: string; name: string; items: { id: string; name: string }[]; value?: string | null;
  empty?: string; onChange?: (id: string) => void; required?: boolean;
}) {
  const options = <><option value="">{empty}</option>{items.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</>;
  return <Field label={label}>{onChange
    ? <select aria-label={label} required={required} name={name} value={value ?? ''} onChange={event => onChange(event.target.value)}>{options}</select>
    : <select aria-label={label} required={required} name={name} defaultValue={value ?? ''}>{options}</select>}</Field>;
}

export const StatusSelect = ({ value, name = 'status', onChange }: { value?: Status; name?: string; onChange?: (status: Status) => void }) =>
  <Choice label="Estado" name={name} items={Object.entries(statuses).map(([id, name]) => ({ id, name }))} empty="Todos" value={value} required={!onChange}
    onChange={onChange ? value => { if (value) onChange(value as Status); } : undefined} />;

export function Dialog({ title, children, close }: { title: string; children: ReactNode; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => { element?.close(); };
  }, []);
  return <dialog ref={dialog} onCancel={event => { event.preventDefault(); close(); }} aria-label={title}>
    <div className="dialog-head"><h2>{title}</h2><button className="icon-btn" type="button" aria-label="Cerrar" onClick={close}><X size={21}/></button></div>
    {children}
  </dialog>;
}

export function AsyncForm({ action, children, label = 'Guardar', className = 'stack' }: {
  action: (form: FormData) => Promise<void>; children: ReactNode; label?: string; className?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try { await action(new FormData(event.currentTarget)); } catch (reason) { setError(message(reason)); } finally { setBusy(false); }
  }
  return <form className={className} onSubmit={submit}><fieldset disabled={busy} className="stack">
    {children}
    {error && <p className="error" role="alert">{error}</p>}
    <button className="primary" type="submit">{busy ? 'Guardando…' : label}</button>
  </fieldset></form>;
}

export function PrivateImage({ path, name, className = '' }: { path?: string; name: string; className?: string }) {
  const [source, setSource] = useState('');
  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    let object = '';
    const request = new AbortController();
    setSource('');
    async function refresh() {
      if (!path) return;
      try {
        const { data } = await photos().createSignedUrl(path, 120);
        if (!active || !data?.signedUrl) return;
        const response = await fetch(data.signedUrl, { cache: 'no-store', referrerPolicy: 'no-referrer', signal: request.signal });
        if (!active || !response.ok) return;
        const blob = await response.blob();
        if (!active) return;
        const next = URL.createObjectURL(blob);
        if (object) URL.revokeObjectURL(object);
        object = next;
        setSource(next);
      } catch { /* The placeholder remains visible. */ }
      finally { if (active) timer = setTimeout(refresh, 105000); }
    }
    void refresh();
    return () => { active = false; request.abort(); clearTimeout(timer); if (object) URL.revokeObjectURL(object); };
  }, [path]);
  return source ? <img className={'product-image ' + className} alt={name} src={source} /> : <div className={'image-placeholder ' + className} aria-hidden="true"><ImageOff size={20} /></div>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="empty">{children}</p>;
}
