import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '../lib/supabase';
import { useCatalog } from '../lib/data';
import LegacyPhotos from '../components/LegacyPhotos';
import { LEGACY_CHECKLIST_MAP, type ChecklistData, type OrderType } from '../types/maintenance';

interface Row {
  legacy_id: string; order_type: OrderType; doc_number: string; equipment_legacy_id: string; performed_at: string;
  brand: string | null; model: string | null; serial: string | null; hours: string | null;
  failure: string | null; action: string | null; observations: string | null; technician: string | null; responsible: string | null;
  checklist: Record<string, string>; photos: string[]; sig_tech: string | null; sig_client: string | null;
}

export default function Import() {
  const catalog = useCatalog();
  const cache = useQueryClient();
  const [log, setLog] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  async function run(file: File | undefined) {
    if (!file || !catalog.data) return;
    setBusy(true); setLog(['Leyendo archivo...']);
    try {
      const rows = JSON.parse(await file.text()) as Row[];
      const { data: eq, error } = await supabase.from('equipment').select('id,client_id,legacy_id').not('legacy_id', 'is', null);
      if (error) throw error;
      const equipment = new Map(eq.map((e) => [e.legacy_id as string, e]));
      const columns = new Map(catalog.data.flatMap((g) => g.items.map((i) => [i.legacy_column, { g: g.code, i: i.code }] as const)));
      const skipped: string[] = [];
      const ready = rows.flatMap((r) => {
        const e = equipment.get(r.equipment_legacy_id);
        if (!e) { skipped.push(`${r.doc_number}: equipo ${r.equipment_legacy_id} no existe`); return []; }
        const checklist: ChecklistData = {};
        const extra: string[] = [];
        for (const [column, raw] of Object.entries(r.checklist)) {
          const key = columns.get(column);
          const value = LEGACY_CHECKLIST_MAP[raw];
          if (key && value) (checklist[key.g] ??= {})[key.i] = { value };
          else {
            extra.push(`${column}: ${raw}`);
            skipped.push(`${r.doc_number}: "${column}" se guardó en observaciones`);
          }
        }
        const corrective = r.order_type === 'CORRECTIVE';
        const hours = r.hours && !Number.isNaN(Number(r.hours)) ? Number(r.hours) : null;
        if (r.hours && hours === null) extra.push(`Horómetro: ${r.hours}`);
        return [{
          legacy_id: r.legacy_id, order_type: r.order_type, doc_number: r.doc_number, status: 'COMPLETED',
          client_id: e.client_id, equipment_id: e.id, performed_at: r.performed_at, hour_meter: hours,
          technician_name: r.technician ?? '', responsible_name: r.responsible,
          equipment_brand: r.brand, equipment_model: r.model, equipment_serial: r.serial, checklist_data: checklist,
          failure_description: corrective ? r.failure ?? '' : r.failure, corrective_action: corrective ? r.action ?? '' : r.action,
          observations: [r.observations, ...extra].filter(Boolean).join('\n') || null, photos: r.photos.map((path) => ({ phase: 'GENERAL', path })),
          signature_tech_url: r.sig_tech, signature_client_url: r.sig_client,
        }];
      });
      let saved = 0;
      for (let i = 0; i < ready.length; i += 50) {
        const { error, count } = await supabase.from('maintenance_orders')
          .upsert(ready.slice(i, i + 50), { onConflict: 'legacy_id', ignoreDuplicates: true, count: 'exact' });
        if (error) throw new Error(`Lote ${i / 50 + 1}: ${error.message}`);
        saved += count ?? 0;
        setLog([`Cargando ${Math.min(i + 50, ready.length)} de ${ready.length}...`]);
      }
      setLog([`Listo: ${saved} órdenes nuevas de ${rows.length} en el archivo.`, `Avisos: ${skipped.length}`, ...skipped]);
      await cache.invalidateQueries();
    } catch (e) { setLog([(e as Error).message]); }
    setBusy(false);
  }

  return (
    <div className="space-y-3">
    <div className="card space-y-3">
      <h1>Importar histórico de AppSheet</h1>
      <p className="text-sm">Elige el archivo historico.json. Se puede repetir: no duplica órdenes.</p>
      <input type="file" accept="application/json" disabled={busy || !catalog.data} onChange={(e) => run(e.target.files?.[0])} />
      {log.map((l, i) => <p key={i} className="text-sm">{l}</p>)}
    </div>
    <LegacyPhotos />
    </div>
  );
}
