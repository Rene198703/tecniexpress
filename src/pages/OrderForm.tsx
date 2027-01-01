import { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../lib/supabase';
import { compress, flagged, groupsFor, upload, useCatalog } from '../lib/data';
import Signature from '../components/Signature';
import Photos from '../components/Photos';
import { useMe, type Me } from '../lib/me';
import {
  CHECKLIST_LABEL, CHECKLIST_VALUES, ORDER_TYPE_LABEL,
  type ChecklistData, type ChecklistValue, type Equipment, type MaintenanceOrder, type OrderPhoto, type OrderType, type PhotoPhase,
} from '../types/maintenance';

const TECHNICIANS = ['ALEXANDER MONTOYA', 'JEISSON GIRALDO', 'JOHN OSORIO'];
const ACTIVE: Record<ChecklistValue, string> = { V: 'bg-brand text-white', A: 'bg-amber-500 text-white', R: 'bg-red-600 text-white', NA: 'bg-stone-500 text-white' };

interface State {
  client_id: string; equipment_id: string; performed_at: string; hour_meter: string;
  technician_name: string; technician_email: string; technician_phones: string; responsible_name: string;
  failure_description: string; corrective_action: string; observations: string;
  checklist_data: ChecklistData; photos: OrderPhoto[];
  signed_tech?: boolean; signed_client?: boolean;
}

const localNow = (d = new Date()) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
const remembered = (k: string, fallback = '') => { try { return localStorage.getItem(k) ?? fallback; } catch { return fallback; } };

const blank = (me: Me): State => ({
  client_id: '', equipment_id: '', performed_at: localNow(), hour_meter: '',
  technician_name: me.full_name, technician_email: me.email ?? '',
  technician_phones: remembered(`tech_phones:${me.id}`, me.phones.join(', ')), responsible_name: '',
  failure_description: '', corrective_action: '', observations: '', checklist_data: {}, photos: [],
});

const fromOrder = (o: MaintenanceOrder, me: Me): State => ({
  ...blank(me), client_id: o.client_id, equipment_id: o.equipment_id ?? '', performed_at: localNow(new Date(o.performed_at)),
  hour_meter: o.hour_meter?.toString() ?? '', technician_name: o.technician_name, technician_email: o.technician_email ?? '',
  technician_phones: o.technician_phones.join(', '), responsible_name: o.responsible_name ?? '',
  failure_description: o.failure_description ?? '', corrective_action: o.corrective_action ?? '',
  observations: o.observations ?? '', checklist_data: o.checklist_data, photos: o.photos,
  signed_tech: !!o.signature_tech_url, signed_client: !!o.signature_client_url,
});

export default function OrderForm() {
  const { type, id } = useParams();
  const [params] = useSearchParams();
  const source = id ?? params.get('from');
  const me = useMe();
  const { data, error, isPending } = useQuery({
    queryKey: ['order-source', source],
    enabled: !!source,
    gcTime: 0,
    queryFn: async () => {
      const { data, error } = await supabase.from('maintenance_orders').select('*').eq('id', source!).single();
      if (error) throw error;
      return data as MaintenanceOrder;
    },
  });
  if (source && isPending) return <p>Cargando...</p>;
  if (error) return <p className="text-red-700">{error.message}</p>;
  const orderType = data?.order_type ?? (type as OrderType);
  let initial: State | null = null;
  if (data) {
    initial = id ? fromOrder(data, me) : {
      ...fromOrder(data, me), technician_name: me.full_name, technician_email: me.email ?? '', performed_at: localNow(), photos: [], hour_meter: '', responsible_name: '', signed_tech: false, signed_client: false,
    };
  }
  return <Wizard key={source ?? orderType} orderType={orderType} id={id} initial={initial} closed={id && data?.status === 'COMPLETED' ? data.updated_at : undefined} />;
}

function Wizard({ orderType, id, initial, closed }: { orderType: OrderType; id?: string; initial: State | null; closed?: string }) {
  const corrective = orderType === 'CORRECTIVE';
  const [params] = useSearchParams();
  const me = useMe();
  // En una orden cerrada el autoguardado vale solo para la versión que se abrió.
  const draftKey = `draft:${me.id}:${id ?? params.get('from') ?? orderType}${closed ? `:${closed}` : ''}`;
  const [orderId] = useState(() => id ?? crypto.randomUUID());
  const [s, setS] = useState<State>(() => {
    const base = initial ?? blank(me);
    try { return { ...base, ...JSON.parse(localStorage.getItem(draftKey) ?? '{}') }; } catch { return base; }
  });
  const [step, setStep] = useState(0);
  const [group, setGroup] = useState(0);
  const [sigTech, setSigTech] = useState<Blob | null>(null);
  const [sigClient, setSigClient] = useState<Blob | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [created, setCreated] = useState(!!id);
  const navigate = useNavigate();
  const cache = useQueryClient();
  const catalog = useCatalog();
  const groups = groupsFor(catalog.data ?? [], orderType);
  const set = <K extends keyof State>(k: K, v: State[K]) => setS((old) => ({ ...old, [k]: v }));

  useEffect(() => {
    try { localStorage.setItem(draftKey, JSON.stringify(s)); } catch { /* sin espacio */ }
  }, [draftKey, s]);

  const clients = useQuery({
    queryKey: ['client-options'],
    queryFn: async () => {
      const { data, error } = await supabase.from('clients').select('id,name').is('deleted_at', null).order('name');
      if (error) throw error;
      return data;
    },
  });
  const equipment = useQuery({
    queryKey: ['equipment', s.client_id],
    enabled: !!s.client_id,
    queryFn: async () => {
      const { data, error } = await supabase.from('equipment').select('*').eq('client_id', s.client_id).is('deleted_at', null).order('alias');
      if (error) throw error;
      return data as Equipment[];
    },
  });
  const selected = equipment.data?.find((e) => e.id === s.equipment_id);

  const mark = (g: string, i: string, value: ChecklistValue) =>
    setS((o) => ({ ...o, checklist_data: { ...o.checklist_data, [g]: { ...o.checklist_data[g], [i]: { ...o.checklist_data[g]?.[i], value } } } }));
  const comment = (g: string, i: string, text: string) =>
    setS((o) => ({ ...o, checklist_data: { ...o.checklist_data, [g]: { ...o.checklist_data[g], [i]: { ...o.checklist_data[g]![i]!, comment: text } } } }));

  async function addPhotos(phase: PhotoPhase, files: FileList | null) {
    if (!files?.length) return;
    setBusy(true); setMessage('');
    try {
      for (const file of Array.from(files)) {
        const path = await upload('order-photos', `${orderId}/${crypto.randomUUID()}.jpg`, await compress(file));
        setS((o) => ({ ...o, photos: [...o.photos, { phase, path, caption: '' }] }));
      }
    } catch (e) { setMessage((e as Error).message); }
    setBusy(false);
  }

  const total = groups.reduce((n, g) => n + g.items.length, 0);
  const done = groups.reduce((n, g) => n + g.items.filter((i) => s.checklist_data[g.code]?.[i.code]).length, 0);

  async function save(close: boolean) {
    setMessage('');
    if (!s.client_id || !s.equipment_id) return setMessage('Elige cliente y equipo en el paso Datos.');
    if ((close || closed) && corrective && (!s.failure_description.trim() || !s.corrective_action.trim())) return setMessage('Falta la falla o el correctivo.');
    if (close && !closed && !corrective && done < total && !window.confirm(`Faltan ${total - done} ítems sin marcar. ¿Cerrar así?`)) return;
    if (close && !closed && !window.confirm('¿Cerrar la orden? Los cambios posteriores piden un motivo.')) return;
    const reason = closed ? window.prompt('Motivo del cambio')?.trim() : undefined;
    if (closed && !reason) return;
    setBusy(true);
    try {
      const { data: user } = await supabase.auth.getUser();
      const signatures: Record<string, string> = {};
      if (sigTech) signatures.signature_tech_url = await upload('signatures', `${orderId}/tech.png`, sigTech);
      if (sigClient) signatures.signature_client_url = await upload('signatures', `${orderId}/client.png`, sigClient);
      const row = {
        order_type: orderType, client_id: s.client_id, equipment_id: s.equipment_id,
        performed_at: new Date(s.performed_at).toISOString(), hour_meter: s.hour_meter ? Number(s.hour_meter) : null,
        technician_name: s.technician_name, technician_email: s.technician_email || null,
        technician_phones: s.technician_phones.split(',').map((p) => p.trim()).filter(Boolean),
        responsible_name: s.responsible_name || null,
        // La orden cerrada conserva marca, modelo y serie originales si no se cambia de equipo.
        ...(closed && s.equipment_id === initial?.equipment_id ? {} : {
          equipment_brand: selected?.brand ?? null, equipment_model: selected?.model ?? null, equipment_serial: selected?.serial_number ?? null,
        }),
        checklist_data: s.checklist_data, failure_description: s.failure_description || null,
        corrective_action: s.corrective_action || null, observations: s.observations || null,
        photos: s.photos, status: close ? 'COMPLETED' : 'DRAFT', ...signatures,
        ...(closed ? { edit_reason: reason, edited_at: new Date().toISOString(), pdf_url: null, pdf_generated_at: null } : {}),
      };
      const { error } = created
        ? await supabase.from('maintenance_orders').update(row).eq('id', orderId)
        : await supabase.from('maintenance_orders').insert({ ...row, id: orderId, technician_id: user.user?.id, created_by: user.user?.id });
      if (error) throw error;
      setCreated(true);
      try {
        localStorage.removeItem(draftKey);
        localStorage.setItem(`tech_phones:${me.id}`, s.technician_phones);
      } catch { /* sin almacenamiento */ }
      await cache.invalidateQueries();
      navigate(`/ordenes/${orderId}`);
    } catch (e) {
      setMessage((e as { message?: string }).message ?? 'No se pudo guardar');
      setBusy(false);
    }
  }

  const steps = ['Datos', corrective ? 'Trabajo' : `Chequeo ${done}/${total}`, 'Fotos y firma', 'Resumen'];
  const field = (label: string, k: 'performed_at' | 'hour_meter' | 'technician_email' | 'technician_phones' | 'responsible_name', inputType = 'text') => (
    <label className="text-sm font-medium">{label}
      <input className="input" type={inputType} value={s[k]} onChange={(e) => set(k, e.target.value)} />
    </label>
  );
  const area = (label: string, k: 'failure_description' | 'corrective_action' | 'observations') => (
    <label className="block text-sm font-medium">{label}
      <textarea className="input" rows={4} value={s[k]} onChange={(e) => set(k, e.target.value)} />
    </label>
  );
  const current = groups[group];
  const alerts = flagged(groups, s.checklist_data);

  return (
    <div className="space-y-3">
      <h1>{closed ? 'Editar · ' : ''}{ORDER_TYPE_LABEL[orderType]}</h1>
      <div className="grid grid-cols-4 gap-1">
        {steps.map((label, i) => (
          <button key={i} onClick={() => setStep(i)} className={`rounded-lg p-2 text-sm font-medium ${i === step ? 'bg-graphite text-white' : 'bg-white'}`}>{label}</button>
        ))}
      </div>

      {step === 0 && (
        <div className="card grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-medium">Cliente
            <select className="input" value={s.client_id} onChange={(e) => setS((o) => ({ ...o, client_id: e.target.value, equipment_id: '' }))}>
              <option value="">Elegir...</option>
              {clients.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <label className="text-sm font-medium">Equipo
            <select className="input" value={s.equipment_id} onChange={(e) => set('equipment_id', e.target.value)}>
              <option value="">Elegir...</option>
              {equipment.data?.map((e) => <option key={e.id} value={e.id}>{e.alias} {e.serial_number ? `(${e.serial_number})` : ''}</option>)}
            </select>
          </label>
          {selected && (
            <p className="rounded-lg bg-lime/15 p-3 text-sm sm:col-span-2">
              Marca: <b>{selected.brand ?? '-'}</b> · Modelo: <b>{selected.model ?? '-'}</b> · Serie: <b>{selected.serial_number ?? '-'}</b>
            </p>
          )}
          {field('Fecha y hora', 'performed_at', 'datetime-local')}
          {field('Horómetro', 'hour_meter', 'number')}
          <label className="text-sm font-medium">Técnico
            <input className="input" list="techs" value={s.technician_name} onChange={(e) => set('technician_name', e.target.value)} />
            <datalist id="techs">{TECHNICIANS.map((t) => <option key={t} value={t} />)}</datalist>
          </label>
          {field('Correo del técnico', 'technician_email', 'email')}
          {field('Teléfonos (separados por coma)', 'technician_phones')}
          {field('Responsable que recibe', 'responsible_name')}
        </div>
      )}

      {step === 1 && corrective && (
        <div className="card space-y-3">
          {area('Falla', 'failure_description')}
          {area('Correctivo', 'corrective_action')}
          {area('Observación general', 'observations')}
        </div>
      )}

      {step === 1 && !corrective && current && (
        <div className="space-y-3">
          <div className="flex gap-1 overflow-x-auto pb-1">
            {groups.map((g, i) => {
              const complete = g.items.every((it) => s.checklist_data[g.code]?.[it.code]);
              return (
                <button key={g.id} onClick={() => setGroup(i)}
                  className={`rounded-full px-3 py-1 text-xs whitespace-nowrap ${i === group ? 'bg-graphite text-white' : complete ? 'bg-lime/50' : 'bg-white'}`}>
                  {g.name}
                </button>
              );
            })}
          </div>
          <div className="card space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-semibold">{current.name}</h2>
              <button className="btn-2 text-sm" onClick={() => current.items.forEach((i) => { if (!s.checklist_data[current.code]?.[i.code]) mark(current.code, i.code, 'V'); })}>
                Marcar pendientes en V
              </button>
            </div>
            {current.items.map((item) => {
              const entry = s.checklist_data[current.code]?.[item.code];
              return (
                <div key={item.id} className="border-t border-stone-100 pt-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm">{item.name}</span>
                    <span className="flex gap-1">
                      {CHECKLIST_VALUES.map((v) => (
                        <button key={v} title={CHECKLIST_LABEL[v]} onClick={() => mark(current.code, item.code, v)}
                          className={`h-10 w-12 rounded-lg border text-sm font-bold ${entry?.value === v ? ACTIVE[v] : 'border-stone-300 bg-white'}`}>
                          {v === 'NA' ? 'N/A' : v}
                        </button>
                      ))}
                    </span>
                  </div>
                  {(entry?.value === 'R' || entry?.value === 'A') && (
                    <input className="input mt-1 text-sm" placeholder="Comentario" value={entry.comment ?? ''} onChange={(e) => comment(current.code, item.code, e.target.value)} />
                  )}
                </div>
              );
            })}
            <div className="flex justify-between">
              <button className="btn-2" disabled={group === 0} onClick={() => setGroup(group - 1)}>Grupo anterior</button>
              <button className="btn-2" disabled={group === groups.length - 1} onClick={() => setGroup(group + 1)}>Grupo siguiente</button>
            </div>
          </div>
          <div className="card">{area('Observación general', 'observations')}</div>
        </div>
      )}

      {step === 2 && (
        <div className="space-y-3">
          {(['BEFORE', 'AFTER'] as const).map((phase) => (
            <Photos key={phase} phase={phase} title={phase === 'BEFORE' ? 'Fotos antes' : 'Fotos después'}
              photos={s.photos} busy={busy} onAdd={addPhotos} onChange={(v) => set('photos', v)} />
          ))}
          <div className="card grid gap-3 sm:grid-cols-2">
            <Signature label="Firma del técnico" value={sigTech} saved={!!initial?.signed_tech} onChange={setSigTech} />
            <Signature label="Firma del cliente" value={sigClient} saved={!!initial?.signed_client} onChange={setSigClient} />
            <p className="text-xs text-stone-500 sm:col-span-2">Guarda la orden antes de salir: las firmas no quedan en el autoguardado.</p>
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="card space-y-2 text-sm">
          <p><b>Cliente:</b> {clients.data?.find((c) => c.id === s.client_id)?.name ?? 'sin elegir'}</p>
          <p><b>Equipo:</b> {selected?.alias ?? 'sin elegir'}</p>
          <p><b>Fotos:</b> {s.photos.length} · <b>Firmas nuevas:</b> {[sigTech, sigClient].filter(Boolean).length}</p>
          {!corrective && <p><b>Chequeo:</b> {done} de {total}</p>}
          {alerts.map((a) => (
            <p key={a.group + a.item} className={`rounded-lg p-2 ${a.value === 'R' ? 'bg-red-100' : 'bg-amber-100'}`}>
              <b>{CHECKLIST_LABEL[a.value]}</b> · {a.group} · {a.item} {a.comment}
            </p>
          ))}
        </div>
      )}

      {message && <p className="rounded-lg bg-red-100 p-3 text-sm text-red-800">{message}</p>}
      <div className="sticky bottom-16 flex justify-end gap-2 text-sm sm:text-base border-t border-stone-200 bg-concrete py-3 lg:bottom-0">
        {step < 3 && <button className="btn-2" onClick={() => setStep(step + 1)}>Siguiente</button>}
        {!closed && <button className="btn-2" disabled={busy} onClick={() => save(false)}>Guardar borrador</button>}
        <button className="btn" disabled={busy} onClick={() => save(true)}>{busy ? 'Guardando...' : closed ? 'Guardar cambios' : 'Cerrar orden'}</button>
      </div>
    </div>
  );
}
