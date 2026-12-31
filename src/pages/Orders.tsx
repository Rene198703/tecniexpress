import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { safeTerm, supabase } from '../lib/supabase';
import { fmtDate } from '../lib/data';
import { Status } from '../components/ui';
import { ORDER_STATUS_LABEL, ORDER_TYPE_LABEL, type OrderListRow } from '../types/maintenance';

const PAGE = 25;

export default function Orders() {
  const [params, setParams] = useSearchParams();
  const [page, setPage] = useState(0);
  const f = (k: string) => params.get(k) ?? '';
  const set = (k: string, v: string) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v); else next.delete(k);
    setParams(next, { replace: true }); setPage(0);
  };

  const clients = useQuery({
    queryKey: ['client-options'],
    queryFn: async () => {
      const { data, error } = await supabase.from('clients').select('id,name').is('deleted_at', null).order('name');
      if (error) throw error;
      return data;
    },
  });

  const { data, error } = useQuery({
    queryKey: ['orders', params.toString(), page],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      let q = supabase.from('maintenance_orders')
        .select('id,doc_number,order_type,status,performed_at,technician_name,has_repair_items,has_adjusted_items,client:clients(id,name),equipment(id,alias,brand,model,serial_number)', { count: 'exact' })
        .is('deleted_at', null).order('performed_at', { ascending: false }).range(page * PAGE, page * PAGE + PAGE - 1);
      if (safeTerm(f('q'))) q = q.ilike('doc_number', `%${safeTerm(f('q'))}%`);
      if (f('type')) q = q.eq('order_type', f('type'));
      if (f('status')) q = q.eq('status', f('status'));
      if (f('client')) q = q.eq('client_id', f('client'));
      if (f('from')) q = q.gte('performed_at', `${f('from')}T00:00:00-05:00`);
      if (f('to')) q = q.lte('performed_at', `${f('to')}T23:59:59-05:00`);
      if (f('repairs')) q = q.eq('has_repair_items', true);
      const { data, count, error } = await q;
      if (error) throw error;
      return { rows: data as unknown as OrderListRow[], total: count ?? 0 };
    },
  });
  const pages = Math.max(1, Math.ceil((data?.total ?? 0) / PAGE));

  return (
    <div className="space-y-3">
      <h1>Órdenes</h1>
      <div className="card grid gap-2 sm:grid-cols-3">
        <input className="input" placeholder="Buscar consecutivo" value={f('q')} onChange={(e) => set('q', e.target.value)} />
        <select className="input" value={f('client')} onChange={(e) => set('client', e.target.value)}>
          <option value="">Todos los clientes</option>
          {clients.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <select className="input" value={f('type')} onChange={(e) => set('type', e.target.value)}>
          <option value="">Todos los tipos</option>
          {Object.entries(ORDER_TYPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <select className="input" value={f('status')} onChange={(e) => set('status', e.target.value)}>
          <option value="">Todos los estados</option>
          {Object.entries(ORDER_STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <input className="input" type="date" aria-label="Desde" value={f('from')} onChange={(e) => set('from', e.target.value)} />
        <input className="input" type="date" aria-label="Hasta" value={f('to')} onChange={(e) => set('to', e.target.value)} />
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={!!f('repairs')} onChange={(e) => set('repairs', e.target.checked ? '1' : '')} />
          Solo con R (REPARAR)
        </label>
      </div>
      {error && <p className="text-red-700">{error.message}</p>}
      <div className="space-y-2">
        {data?.rows.map((o) => (
          <article key={o.id} className="card grid gap-2 md:grid-cols-[11rem_1fr_auto_auto] md:items-center md:gap-4">
            <div>
              <span className="block font-display text-lg font-bold">{o.doc_number ?? 'Borrador'}</span>
              <span className="text-sm text-stone-500">{fmtDate(o.performed_at)}</span>
            </div>
            <div>
              <span className="block font-semibold">{o.client?.name} <span className="font-normal text-stone-500">{o.equipment?.alias}</span></span>
              <span className="text-sm text-stone-500">{ORDER_TYPE_LABEL[o.order_type]}, {o.technician_name}</span>
            </div>
            <Status status={o.status} repair={o.has_repair_items} />
            <div className="flex gap-2">
              <Link className="btn-2 flex-1 text-sm whitespace-nowrap" to={`/ordenes/${o.id}`}>Ver / PDF</Link>
              <Link className="btn-2 flex-1 text-sm whitespace-nowrap" to={`/ordenes/nueva/${o.order_type}?from=${o.id}`}>Duplicar</Link>
            </div>
          </article>
        ))}
        {data && !data.rows.length && <p className="card text-stone-500">No hay órdenes con estos filtros.</p>}
      </div>
      <div className="flex items-center justify-between text-sm">
        <button className="btn-2" disabled={page === 0} onClick={() => setPage(page - 1)}>Anterior</button>
        <span>Página {page + 1} de {pages} · {data?.total ?? 0} órdenes</span>
        <button className="btn-2" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>Siguiente</button>
      </div>
    </div>
  );
}
