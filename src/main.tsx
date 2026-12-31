import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter, Link, NavLink, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './lib/supabase';
import Login from './pages/Login';
import Clients from './pages/Clients';
import ClientDetail from './pages/ClientDetail';
import Home from './pages/Home';
import Orders from './pages/Orders';
import OrderForm from './pages/OrderForm';
import OrderDetail from './pages/OrderDetail';
import Import from './pages/Import';
import Users from './pages/Users';
import { MeContext, type Me } from './lib/me';
import { Icon, Logo } from './components/ui';
import './index.css';

const NAV = [
  ['/', 'Inicio', 'home'], ['/ordenes', 'Órdenes', 'orders'], ['/clientes', 'Clientes', 'clients'],
] as const;
const ADMIN_NAV = [...NAV, ['/usuarios', 'Usuarios', 'users']] as const;
const SYSTEM_NAV = [...ADMIN_NAV, ['/importar', 'Importar', 'import']] as const;

const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 60_000 } } });

function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s);
      if (event === 'SIGNED_OUT') queryClient.clear();
    });
    return () => data.subscription.unsubscribe();
  }, []);

  if (session === undefined) return null;
  if (!session) return <Login />;
  return <Shell key={session.user.id} userId={session.user.id} />;
}

function Shell({ userId }: { userId: string }) {
  const { data: me, isPending } = useQuery({
    queryKey: ['me', userId],
    queryFn: async () => {
      const { data, error } = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle();
      if (error) throw error;
      return data as Me | null;
    },
  });
  if (isPending) return null;
  if (!me?.active) {
    return (
      <div className="p-8 space-y-3">
        <p>Tu usuario no está activo. Habla con el administrador.</p>
        <button className="btn" onClick={() => supabase.auth.signOut()}>Salir</button>
      </div>
    );
  }
  const admin = me.role === 'ADMIN';
  const system = admin && !!me.is_system;
  const nav = system ? SYSTEM_NAV : admin ? ADMIN_NAV : NAV;
  return (
    <MeContext.Provider value={me}>
    <HashRouter>
      <aside className="fixed inset-y-0 left-0 hidden w-60 flex-col bg-graphite text-white lg:flex">
        <div className="stripe h-2" />
        <Link to="/" className="px-6 py-6"><Logo /></Link>
        <nav className="flex-1 space-y-1 px-3">
          {nav.map(([to, label, icon]) => (
            <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) =>
              `flex items-center gap-3 rounded-md px-3 py-2.5 font-medium ${isActive ? 'bg-lime text-graphite' : 'text-stone-300 hover:bg-white/10'}`}>
              <Icon name={icon} />{label}
            </NavLink>
          ))}
        </nav>
        <button onClick={() => supabase.auth.signOut()} className="m-3 flex items-center gap-3 rounded-md px-3 py-2.5 text-stone-300 hover:bg-white/10">
          <Icon name="out" />Cerrar sesión
        </button>
      </aside>
      <header className="flex items-center justify-between bg-graphite px-4 py-3 text-white lg:hidden">
        <Link to="/"><Logo /></Link>
        <button onClick={() => supabase.auth.signOut()} aria-label="Cerrar sesión" className="p-2"><Icon name="out" /></button>
      </header>
      <nav className="fixed inset-x-0 bottom-0 z-20 grid h-16 auto-cols-fr grid-flow-col border-t border-stone-200 bg-white lg:hidden">
        {nav.map(([to, label, icon]) => (
          <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) =>
            `flex flex-col items-center justify-center gap-1 text-xs font-semibold ${isActive ? 'bg-lime/30 text-brand' : 'text-stone-500'}`}>
            <Icon name={icon} />{label}
          </NavLink>
        ))}
      </nav>
      <main className="p-4 pb-24 lg:ml-60 lg:p-8">
        <div className="mx-auto max-w-5xl">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/clientes" element={<Clients />} />
          <Route path="/clientes/:id" element={<ClientDetail />} />
          <Route path="/ordenes" element={<Orders />} />
          <Route path="/ordenes/nueva/:type" element={<OrderForm />} />
          <Route path="/ordenes/:id" element={<OrderDetail />} />
          <Route path="/ordenes/:id/editar" element={<OrderForm />} />
          {system && <Route path="/importar" element={<Import />} />}
          {admin && <Route path="/usuarios" element={<Users />} />}
        </Routes>
        </div>
      </main>
    </HashRouter>
    </MeContext.Provider>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode><QueryClientProvider client={queryClient}><App /></QueryClientProvider></StrictMode>,
);
