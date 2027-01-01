import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../lib/supabase';
import { useMe, type Me } from '../lib/me';

type Row = Me & { username: string | null };

async function call(body: Record<string, unknown>) {
  const { error } = await supabase.functions.invoke('admin-users', { body });
  if (!error) return;
  const detail = await (error.context as Response | undefined)?.json?.().catch(() => null);
  throw new Error(detail?.error ?? 'No se pudo conectar con la función de usuarios');
}

export default function Users() {
  const me = useMe();
  const cache = useQueryClient();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const { data, error } = useQuery({
    queryKey: ['users'],
    queryFn: async () => {
      const { data, error } = await supabase.from('profiles').select('*').order('full_name');
      if (error) throw error;
      return data as Row[];
    },
  });

  async function run(action: () => Promise<void>, done: string) {
    setBusy(true); setMessage('');
    try {
      await action();
      await cache.invalidateQueries({ queryKey: ['users'] });
      setMessage(done);
    } catch (e) { setMessage((e as Error).message); }
    setBusy(false);
  }

  async function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    await run(async () => { await call({ action: 'create', ...values }); form.reset(); }, 'Usuario creado');
  }

  const toggle = (u: Row) => run(async () => {
    const { error } = await supabase.from('profiles').update({ active: !u.active }).eq('id', u.id);
    if (error) throw error;
  }, u.active ? 'Usuario desactivado' : 'Usuario activado');

  const reset = (u: Row) => {
    const password = window.prompt(`Contraseña nueva para ${u.full_name} (mínimo 8)`);
    if (password) void run(() => call({ action: 'password', id: u.id, password }), 'Contraseña cambiada');
  };

  const editPhone = (u: Row) => {
    const phone = window.prompt(`Teléfono de ${u.full_name}`, u.phones.join(', '));
    if (phone === null) return;
    void run(async () => {
      const { error } = await supabase.from('profiles').update({ phones: phone.split(',').map((p) => p.trim()).filter(Boolean) }).eq('id', u.id);
      if (error) throw error;
      await cache.invalidateQueries({ queryKey: ['me'] });
    }, 'Teléfono guardado');
  };

  return (
    <div className="space-y-3">
      <h1>Usuarios</h1>
      <form onSubmit={create} className="card grid gap-3 sm:grid-cols-2">
        <label className="text-sm font-semibold">Nombre completo
          <input className="input" name="full_name" required />
        </label>
        <label className="text-sm font-semibold">Usuario (para ingresar)
          <input className="input" name="username" autoCapitalize="none" autoComplete="off" pattern="[A-Za-z0-9._\-]{3,30}" title="3 a 30 letras o números, sin espacios" required />
        </label>
        <label className="text-sm font-semibold">Teléfono
          <input className="input" name="phone" type="tel" autoComplete="off" />
        </label>
        <label className="text-sm font-semibold">Correo (opcional)
          <input className="input" name="email" type="email" autoComplete="off" />
        </label>
        <label className="text-sm font-semibold">Contraseña (mínimo 8)
          <input className="input" name="password" type="password" autoComplete="new-password" minLength={8} required />
        </label>
        <label className="text-sm font-semibold">Rol
          <select className="input" name="role">
            <option value="TECHNICIAN">Técnico</option>
            <option value="ADMIN">Administrador</option>
          </select>
        </label>
        <button className="btn sm:col-span-2" disabled={busy}>Crear usuario</button>
      </form>
      {message && <p role="status" className="card">{message}</p>}
      {error && <p className="text-red-700">{error.message}</p>}
      {data?.map((u) => (
        <div key={u.id} className="card flex flex-wrap items-center justify-between gap-3">
          <span>
            <span className="block font-semibold">{u.full_name}</span>
            <span className="text-sm text-stone-500">
              {[u.username ?? u.email, u.phones.join(' / '), u.role === 'ADMIN' ? 'administrador' : 'técnico', u.active ? '' : 'desactivado'].filter(Boolean).join(', ')}
            </span>
          </span>
          {(!u.is_system || u.id === me.id) && <span className="flex flex-wrap gap-2">
            <button className="btn-2" disabled={busy} onClick={() => editPhone(u)}>Teléfono</button>
            <button className="btn-2" disabled={busy} onClick={() => reset(u)}>Cambiar contraseña</button>
            {u.id !== me.id && <button className="btn-2" disabled={busy} onClick={() => toggle(u)}>{u.active ? 'Desactivar' : 'Activar'}</button>}
          </span>}
        </div>
      ))}
    </div>
  );
}
