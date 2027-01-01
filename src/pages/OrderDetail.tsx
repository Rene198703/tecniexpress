import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../lib/supabase';
import { flagged, fmtDate, groupsFor, isLegacyPath, signedUrl, upload, useCatalog } from '../lib/data';
import ZoomImg from '../components/ZoomImg';
import { CHECKLIST_LABEL, ORDER_STATUS_LABEL, ORDER_TYPE_LABEL, type MaintenanceOrder } from '../types/maintenance';

type Full = MaintenanceOrder & { client: { name: string }; equipment: { alias: string | null } | null };

const dataUrl = async (bucket: string, path: string) => {
  const blob = await (await fetch(await signedUrl(bucket, path))).blob();
  return new Promise<string>((ok) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.readAsDataURL(blob); });
};

export default function OrderDetail() {
  const { id = '' } = useParams();
  const cache = useQueryClient();
  const catalog = useCatalog();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [preview, setPreview] = useState('');

  const { data: o, error, isPending } = useQuery({
    queryKey: ['order', id],
    queryFn: async () => {
      const { data, error } = await supabase.from('maintenance_orders')
        .select('*, client:clients(name), equipment(alias)').eq('id', id).single();
      if (error) throw error;
      return data as unknown as Full;
    },
  });
  const images = useQuery({
    queryKey: ['order-images', id, o?.photos],
    enabled: !!o,
    queryFn: async () => Promise.all(o!.photos.filter((p) => !isLegacyPath(p.path)).map(async (p) => ({ ...p, url: await signedUrl('order-photos', p.path) }))),
  });

  if (isPending) return <p>Cargando...</p>;
  if (error) return <p className="text-red-700">{error.message}</p>;
  const groups = groupsFor(catalog.data ?? [], o.order_type);
  const legacyCount = o.photos.filter((p) => isLegacyPath(p.path)).length;

  async function makePdf(mode: 'view' | 'download' | 'save') {
    setBusy(true); setMessage('');
    try {
      const { buildPdf } = await import('../pdf/report');
      const sig = async (p: string | null) => (p && !isLegacyPath(p) ? dataUrl('signatures', p) : undefined);
      const blob = await buildPdf({
        order: o!, client: o!.client.name, equipment: o!.equipment?.alias ?? '-', catalog: catalog.data!,
        photos: await Promise.all(o!.photos.filter((p) => !isLegacyPath(p.path)).map(async (p) => ({ src: await dataUrl('order-photos', p.path), phase: p.phase, caption: p.caption ?? '' }))),
        signatures: { tech: await sig(o!.signature_tech_url), client: await sig(o!.signature_client_url) },
      });
      if (mode === 'view') setPreview(URL.createObjectURL(blob));
      if (mode === 'download') {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `${(o!.doc_number ?? 'borrador').replace(/[^\w-]+/g, '_')}.pdf`;
        a.click();
      }
      if (mode === 'save') {
        const path = await upload('reports', `${id}.pdf`, blob);
        const { error } = await supabase.from('maintenance_orders').update({ pdf_url: path, pdf_generated_at: new Date().toISOString() }).eq('id', id);
        if (error) throw error;
        await cache.invalidateQueries({ queryKey: ['order', id] });
        setMessage('PDF guardado en la nube.');
      }
    } catch (e) { setMessage((e as { message?: string }).message ?? 'No se pudo generar el PDF'); }
    setBusy(false);
  }

  async function voidOrder() {
    const reason = window.prompt('Motivo de la anulación');
    if (!reason?.trim()) return;
    const { data: user } = await supabase.auth.getUser();
    const { error } = await supabase.from('maintenance_orders')
      .update({ status: 'VOIDED', voided_reason: reason.trim(), voided_at: new Date().toISOString(), voided_by: user.user?.id }).eq('id', id);
    if (error) return setMessage(error.message);
    await cache.invalidateQueries();
  }

  return (
    <div className="space-y-3">
      <div className="card">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h1>{o.doc_number ?? 'Borrador'}</h1>
            <p className="text-sm text-stone-500">{ORDER_TYPE_LABEL[o.order_type]} · {fmtDate(o.performed_at)}</p>
          </div>
          <span className="badge bg-stone-100">{ORDER_STATUS_LABEL[o.status]}</span>
        </div>
        <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
          {[['Cliente', o.client.name], ['Equipo', o.equipment?.alias], ['Marca', o.equipment_brand], ['Modelo', o.equipment_model],
            ['Serie', o.equipment_serial], ['Horómetro', o.hour_meter], ['Técnico', o.technician_name], ['Responsable', o.responsible_name],
          ].map(([k, v]) => <div key={k}><dt className="text-stone-500">{k}</dt><dd className="font-medium">{v ?? '-'}</dd></div>)}
        </dl>
        {o.voided_reason && <p className="mt-2 text-sm text-red-700">Anulada: {o.voided_reason}</p>}
      </div>
      <div className="flex flex-wrap gap-2">
        <button className="btn" disabled={busy || !catalog.data} onClick={() => makePdf('view')}>Vista previa PDF</button>
        <button className="btn-2" disabled={busy || !catalog.data} onClick={() => makePdf('download')}>Descargar</button>
        <button className="btn-2" disabled={busy || !catalog.data} onClick={() => makePdf('save')}>Guardar en la nube</button>
        {o.status !== 'VOIDED' && <Link className="btn-2" to={`/ordenes/${id}/editar`}>Editar</Link>}
        <Link className="btn-2" to={`/ordenes/nueva/${o.order_type}?from=${id}`}>Duplicar</Link>
        {o.status !== 'VOIDED' && <button className="btn-2 text-red-700" onClick={voidOrder}>Anular</button>}
      </div>
      {message && <p className="text-sm">{message}</p>}
      {preview && (
        <div className="space-y-1">
          <a className="underline" href={preview} target="_blank" rel="noreferrer">Abrir en otra pestaña</a>
          <iframe title="PDF" src={preview} className="h-[80vh] w-full rounded-lg border" />
        </div>
      )}
      {[['Falla', o.failure_description], ['Correctivo', o.corrective_action], ['Observaciones', o.observations]].map(([t, v]) => v && (
        <div key={t} className="card"><h2 className="font-semibold">{t}</h2><p className="text-sm whitespace-pre-wrap">{v}</p></div>
      ))}
      {o.order_type !== 'CORRECTIVE' && (
        <div className="card space-y-1 text-sm">
          <h2 className="font-semibold">Alertas del chequeo</h2>
          {flagged(groups, o.checklist_data).map((a) => (
            <p key={a.group + a.item} className={`rounded p-2 ${a.value === 'R' ? 'bg-red-100' : 'bg-amber-100'}`}>
              <b>{CHECKLIST_LABEL[a.value]}</b> · {a.group} · {a.item} {a.comment}
            </p>
          ))}
          {!flagged(groups, o.checklist_data).length && <p className="text-stone-500">Sin ítems A ni R.</p>}
        </div>
      )}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {images.data?.map((p) => <figure key={p.path}><ZoomImg src={p.url} alt={p.caption ?? 'Foto'} className="aspect-square w-full rounded-lg bg-stone-200 object-contain" /><figcaption className="text-xs">{p.caption}</figcaption></figure>)}
      </div>
      {legacyCount > 0 && <p className="text-sm text-stone-500">{legacyCount} fotos de AppSheet pendientes de migrar.</p>}
    </div>
  );
}
