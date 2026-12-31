import { useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';

export default function Login() {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    const { error } = await supabase.auth.signInWithPassword({ email: String(f.get('email')), password: String(f.get('password')) });
    setError(error ? 'Correo o contraseña incorrectos' : '');
    setBusy(false);
  }
  return (
    <form onSubmit={submit} className="card mx-auto mt-20 max-w-sm space-y-3">
      <h1 className="text-xl font-bold">TecniExpress</h1>
      <input className="input" name="email" type="email" placeholder="Correo" autoComplete="username" required />
      <input className="input" name="password" type="password" placeholder="Contraseña" autoComplete="current-password" required />
      {error && <p className="text-sm text-red-700">{error}</p>}
      <button className="btn w-full" disabled={busy}>Ingresar</button>
    </form>
  );
}
