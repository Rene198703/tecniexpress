import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '../lib/supabase';
import { fmtDate } from '../lib/data';
import { Icon, Status } from '../components/ui';
import type { OrderListRow } from '../types/maintenance';

const FORMS = [
  { to: '/ordenes/nueva/PREVENTIVE', title: 'Preventivo', text: 'Lista de chequeo' },
  { to: '/ordenes/nueva/CORRECTIVE', title: 'Correctivo', text: 'Falla, arreglo y fotos' },
  { to: '/ordenes/nueva/TUGGER_PREVENTIVE', title: 'Preventivo Tugger', text: 'Chequeo de tugger' },
];

export default function Home() {
  const { data, error } = useQuery({
    queryKey: ['kpis'],
    queryFn: async () => {
      const now = new Date();
      const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01T00:00:00-05:00`;
      const orders = () => supabase.from('maintenance_orders').select('id', { count: 'exact', head: true }).is('deleted_at', null);
      const results = await Promise.all([
        orders().gte('performed_at', month).neq('status', 'VOIDED'),
        orders().eq('status', 'DRAFT'),
        orders().gte('performed_at', month).eq('has_repair_items', true).neq('status', 'VOIDED'),
        supabase.from('clients').select('id', { count: 'exact', head: true }).is('deleted_at', null),
        supabase.from('equipment').select('id', { count: 'exact', head: true }).is('deleted_at', null),
      ]);
      const failed = results.find((r) => r.error);
      if (failed?.error) throw failed.error;
      return results.map((r) => r.count ?? 0);
    },
  });
  const recent = useQuery({
    queryKey: ['recent-orders'],
    queryFn: async () => {
      const { data, error } = await supabase.from('maintenance_orders')
        .select('id,doc_number,status,performed_at,has_repair_items,client:clients(name),equipment(alias)')
        .is('deleted_at', null).order('performed_at', { ascending: false }).limit(6);
      if (error) throw error;
      return data as unknown as OrderListRow[];
    },
  });
  const kpis = [
    ['Órdenes este mes', '/ordenes'], ['Borradores', '/ordenes?status=DRAFT'],
    ['Por reparar este mes', '/ordenes?repairs=1'], ['Clientes', '/clientes'], ['Equipos', '/clientes'],
  ] as const;
  return (
    <div className="space-y-6">
      <section>
        <h1>Nueva orden</h1>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          {FORMS.map((f) => (
            <Link key={f.to} to={f.to} className="group flex items-center gap-4 rounded-lg bg-graphite p-4 text-white sm:flex-col sm:items-start sm:p-5">
              <span className="rounded-md bg-lime p-2 text-graphite"><Icon name="plus" className="size-6" /></span>
              <span>
                <span className="block font-display text-xl font-bold group-hover:text-lime">{f.title}</span>
                <span className="text-sm text-stone-400">{f.text}</span>
              </span>
            </Link>
          ))}
        </div>
      </section>
      {error && <p className="text-red-700">{error.message}</p>}
      <section className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-stone-200 bg-stone-200 lg:grid-cols-5">
        {kpis.map(([label, to], i) => (
          <Link key={label} to={to} className="bg-white p-4 last:col-span-2 hover:bg-lime/10 lg:last:col-span-1">
            <span className={`block font-display text-4xl font-bold tabular-nums ${i === 2 && data?.[i] ? 'text-red-600' : ''}`}>{data?.[i] ?? '-'}</span>
            <span className="text-sm text-stone-500">{label}</span>
          </Link>
        ))}
      </section>
      <section>
        <div className="flex items-baseline justify-between">
          <h2>Últimas órdenes</h2>
          <Link to="/ordenes" className="font-semibold text-brand underline">Ver todas</Link>
        </div>
        <div className="card mt-2 divide-y divide-stone-100 py-1!">
          {recent.data?.map((o) => (
            <Link key={o.id} to={`/ordenes/${o.id}`} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <span>
                <span className="block font-semibold">{o.client?.name} <span className="font-normal text-stone-500">{o.equipment?.alias}</span></span>
                <span className="text-sm text-stone-500">{o.doc_number ?? 'Sin consecutivo'}, {fmtDate(o.performed_at)}</span>
              </span>
              <Status status={o.status} repair={o.has_repair_items} />
            </Link>
          ))}
          {recent.data && !recent.data.length && <p className="py-6 text-center text-stone-500">Aún no hay órdenes. Crea una o importa el histórico.</p>}
        </div>
      </section>
    </div>
  );
}
