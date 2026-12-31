import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { safeTerm, supabase } from '../lib/supabase';
import Form from './Form';

const PAGE = 20;
export const CLIENT_FIELDS = [
  { name: 'name', label: 'Nombre', required: true },
  { name: 'tax_id', label: 'NIT' },
  { name: 'contact_name', label: 'Contacto' },
  { name: 'contact_phone', label: 'Teléfono' },
  { name: 'address', label: 'Dirección' },
  { name: 'notes', label: 'Notas' },
] as const;

export default function Clients() {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [creating, setCreating] = useState(false);
  const navigate = useNavigate();
  const cache = useQueryClient();

  const { data, error, isPending } = useQuery({
    queryKey: ['clients', search, page],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      let q = supabase.from('clients').select('id,name,tax_id,contact_name,equipment(count)', { count: 'exact' })
        .is('deleted_at', null).order('name').range(page * PAGE, page * PAGE + PAGE - 1);
      const term = safeTerm(search);
      if (term) q = q.or(`name.ilike.%${term}%,tax_id.ilike.%${term}%,contact_name.ilike.%${term}%`);
      const { data, count, error } = await q;
      if (error) throw error;
      return { rows: data, total: count ?? 0 };
    },
  });

  const pages = Math.max(1, Math.ceil((data?.total ?? 0) / PAGE));

  return (
    <div className="space-y-3">
      <h1>Clientes</h1>
      <div className="flex gap-2">
        <input className="input" placeholder="Buscar cliente, NIT o contacto" value={search}
          onChange={(e) => { setSearch(e.target.value); setPage(0); }} />
        <button className="btn whitespace-nowrap" onClick={() => setCreating(true)}>Nuevo cliente</button>
      </div>
      {creating && (
        <Form fields={CLIENT_FIELDS} onCancel={() => setCreating(false)} onSave={async (v) => {
          const { data, error } = await supabase.from('clients').insert(v).select('id').single();
          if (error) throw error;
          await cache.invalidateQueries({ queryKey: ['clients'] });
          navigate(`/clientes/${data.id}`);
        }} />
      )}
      {error && <p className="text-red-700">{error.message}</p>}
      {isPending && <p>Cargando...</p>}
      {data?.rows.map((c) => (
        <Link key={c.id} to={`/clientes/${c.id}`} className="card flex items-center gap-4 py-3! hover:border-brand">
          <span className="grid size-11 shrink-0 place-items-center rounded-md bg-graphite font-display text-xl font-bold text-lime">{c.name.charAt(0)}</span>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">{c.name}</span>
            <span className="text-sm text-stone-500">{[c.tax_id, c.contact_name].filter(Boolean).join(' · ')}</span>
          </span>
          <span className="badge bg-stone-100 text-sm whitespace-nowrap">
            {(c.equipment as unknown as { count: number }[])[0]?.count ?? 0} equipos
          </span>
        </Link>
      ))}
      <div className="flex items-center justify-between text-sm">
        <button className="btn-2" disabled={page === 0} onClick={() => setPage(page - 1)}>Anterior</button>
        <span>Página {page + 1} de {pages} · {data?.total ?? 0} clientes</span>
        <button className="btn-2" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>Siguiente</button>
      </div>
    </div>
  );
}
