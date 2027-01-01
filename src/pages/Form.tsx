import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';

export interface Field { name: string; label: string; required?: boolean }

interface Props {
  fields: readonly Field[];
  initial?: object;
  onSave: (values: Record<string, string | null>) => Promise<void>;
  onCancel: () => void;
  children?: ReactNode;
}

export default function Form({ fields, initial, onSave, onCancel, children }: Props) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => { ref.current?.scrollIntoView({ block: 'start' }); }, []);
  const values = (initial ?? {}) as Record<string, unknown>;
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    setBusy(true);
    try {
      await onSave(Object.fromEntries(fields.map((f) => [f.name, String(data.get(f.name)).trim() || null])));
    } catch (err) {
      setError((err as { message?: string }).message ?? 'No se pudo guardar');
      setBusy(false);
    }
  }
  return (
    <form ref={ref} onSubmit={submit} className="card scroll-mt-20 grid gap-3 sm:grid-cols-2">
      {children}
      {fields.map((f) => (
        <label key={f.name} className="text-sm font-medium">
          {f.label}
          <input className="input" name={f.name} required={f.required} defaultValue={String(values[f.name] ?? '')} />
        </label>
      ))}
      {error && <p className="text-sm text-red-700 sm:col-span-2">{error}</p>}
      <div className="flex gap-2 sm:col-span-2">
        <button className="btn" disabled={busy}>Guardar</button>
        <button type="button" className="btn-2" onClick={onCancel}>Cancelar</button>
      </div>
    </form>
  );
}
