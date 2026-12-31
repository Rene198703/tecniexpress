import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter, Link, NavLink, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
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
import './index.css';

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
  return (
    <HashRouter>
      <header className="flex flex-wrap items-center gap-x-5 gap-y-2 bg-slate-900 px-4 py-3 text-white">
        <Link to="/" className="mr-auto text-lg font-bold">Tecni<span className="text-lime-400">Express</span></Link>
        {[['/', 'Inicio'], ['/ordenes', 'Órdenes'], ['/clientes', 'Clientes'], ['/importar', 'Importar']].map(([to, label]) => (
          <NavLink key={to} to={to!} end={to === '/'} className={({ isActive }) => `text-sm ${isActive ? 'text-lime-400' : ''}`}>{label}</NavLink>
        ))}
        <button onClick={() => supabase.auth.signOut()} className="text-sm underline">Salir</button>
      </header>
      <main className="mx-auto max-w-6xl p-4">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/clientes" element={<Clients />} />
          <Route path="/clientes/:id" element={<ClientDetail />} />
          <Route path="/ordenes" element={<Orders />} />
          <Route path="/ordenes/nueva/:type" element={<OrderForm />} />
          <Route path="/ordenes/:id" element={<OrderDetail />} />
          <Route path="/ordenes/:id/editar" element={<OrderForm />} />
          <Route path="/importar" element={<Import />} />
        </Routes>
      </main>
    </HashRouter>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode><QueryClientProvider client={queryClient}><App /></QueryClientProvider></StrictMode>,
);
