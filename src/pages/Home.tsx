import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '../lib/supabase';

const SHORTCUTS = [
  { to: '/clientes', title: 'Clientes', text: 'Empresas y equipos' },
  { to: '/ordenes/nueva/PREVENTIVE', title: 'Form. Preventivo', text: 'Lista de chequeo' },
  { to: '/ordenes/nueva/CORRECTIVE', title: 'Form. Correctivo', text: 'Falla, arreglo y fotos' },
  { to: '/ordenes/nueva/TUGGER_PREVENTIVE', title: 'Form. Preventivo Tugger', text: 'Lista de chequeo tugger' },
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
  const kpis = [
    ['Órdenes del mes', '/ordenes'], ['Borradores pendientes', '/ordenes?status=DRAFT'],
    ['Alertas R del mes', '/ordenes?repairs=1'], ['Clientes', '/clientes'], ['Equipos', '/clientes'],
  ] as const;
  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {SHORTCUTS.map((s) => (
          <Link key={s.to} to={s.to} className="rounded-2xl bg-lime-700 p-5 text-white shadow hover:bg-lime-800">
            <span className="block text-lg font-bold">{s.title}</span>
            <span className="text-sm text-lime-100">{s.text}</span>
          </Link>
        ))}
      </div>
      {error && <p className="text-red-700">{error.message}</p>}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {kpis.map(([label, to], i) => (
          <Link key={label} to={to} className="card">
            <span className={`block text-3xl font-bold ${i === 2 ? 'text-red-600' : ''}`}>{data?.[i] ?? '-'}</span>
            <span className="text-sm text-slate-500">{label}</span>
          </Link>
        ))}
      </div>
    </div>
  );
}
