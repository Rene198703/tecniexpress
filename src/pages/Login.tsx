import { useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';
import { USER_DOMAIN } from '../lib/me';
import { Logo } from '../components/ui';

export default function Login() {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    const login = String(f.get('email')).trim().toLowerCase();
    const { error } = await supabase.auth.signInWithPassword({ email: login.includes('@') ? login : login + USER_DOMAIN, password: String(f.get('password')) });
    setError(error ? 'Usuario o contraseña incorrectos' : '');
    setBusy(false);
  }
  return (
    <div className="grid min-h-screen content-start lg:content-stretch lg:grid-cols-2">
      <section className="flex flex-col justify-between bg-graphite text-white">
        <div className="p-6 lg:p-10"><Logo className="text-3xl lg:text-4xl" /></div>
        <div className="hidden px-10 lg:block">
          <svg viewBox="0 0 320 200" fill="none" stroke="currentColor" strokeWidth="5" strokeLinejoin="round" strokeLinecap="round" className="w-full max-w-sm text-lime" aria-hidden="true">
            <path d="M40 150V95h45V45h70l20 55h25v50M85 95h90M95 45v50M215 20v145M230 20v145M230 165h70" />
            <circle cx="72" cy="160" r="22" /><circle cx="172" cy="163" r="19" />
          </svg>
          <p className="mt-8 max-w-sm font-display text-3xl font-bold">Mantenimiento de montacargas, orden por orden.</p>
        </div>
        <div className="stripe h-3 lg:mt-10" />
      </section>
      <section className="flex items-start justify-center p-6 lg:items-center">
        <form onSubmit={submit} className="w-full max-w-sm space-y-4">
          <h1>Ingresar</h1>
          <label className="block text-sm font-semibold">Correo o usuario
            <input className="input" name="email" autoCapitalize="none" autoComplete="username" required />
          </label>
          <label className="block text-sm font-semibold">Contraseña
            <input className="input" name="password" type="password" autoComplete="current-password" required />
          </label>
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          <button className="btn w-full" disabled={busy}>{busy ? 'Ingresando...' : 'Ingresar'}</button>
        </form>
      </section>
    </div>
  );
}
