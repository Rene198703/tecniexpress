import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { safeTerm, supabase } from '../lib/supabase';
import { fmtDate } from '../lib/data';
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
      <div className="card overflow-x-auto p-0">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="bg-slate-100">
            <tr>{['Consecutivo', 'Fecha', 'Cliente', 'Equipo', 'Técnico', 'Estado', ''].map((h) => <th key={h} className="p-3">{h}</th>)}</tr>
          </thead>
          <tbody>
            {data?.rows.map((o) => (
              <tr key={o.id} className="border-t border-slate-200 hover:bg-lime-50">
                <td className="p-3 font-semibold whitespace-nowrap">{o.doc_number ?? 'Borrador'}</td>
                <td className="p-3">{fmtDate(o.performed_at)}</td>
                <td className="p-3">{o.client?.name}</td>
                <td className="p-3">{o.equipment?.alias}</td>
                <td className="p-3">{o.technician_name}</td>
                <td className="p-3">
                  <span className="badge bg-slate-100">{ORDER_STATUS_LABEL[o.status]}</span>
                  {o.has_repair_items && <span className="badge ml-1 bg-red-100 text-red-800">R</span>}
                </td>
                <td className="p-3 whitespace-nowrap">
                  <Link className="underline" to={`/ordenes/${o.id}`}>Ver / PDF</Link>
                  <Link className="ml-3 underline" to={`/ordenes/nueva/${o.order_type}?from=${o.id}`}>Duplicar</Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {data && !data.rows.length && <p className="p-4 text-slate-500">No hay órdenes con estos filtros.</p>}
      </div>
      <div className="flex items-center justify-between text-sm">
        <button className="btn-2" disabled={page === 0} onClick={() => setPage(page - 1)}>Anterior</button>
        <span>Página {page + 1} de {pages} · {data?.total ?? 0} órdenes</span>
        <button className="btn-2" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>Siguiente</button>
      </div>
    </div>
  );
}
