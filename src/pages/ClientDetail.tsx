import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../lib/supabase';
import type { Client, Equipment } from '../types/maintenance';
import Form from './Form';
import ZoomImg from '../components/ZoomImg';
import EquipmentPhotoPicker from '../components/EquipmentPhotoPicker';
import { useMe } from '../lib/me';
import { compress, isLegacyPath, signedUrl, upload } from '../lib/data';

function EquipmentPhoto({ path }: { path: string }) {
  const { data } = useQuery({ queryKey: ['equipment-photo', path], staleTime: 50 * 60_000, queryFn: () => signedUrl('equipment-photos', path) });
  return data ? <ZoomImg src={data} alt="Foto del equipo" className="h-56 w-full rounded-md bg-stone-100 object-contain" /> : null;
}
import { CLIENT_FIELDS } from './Clients';

const EQUIPMENT_FIELDS = [
  { name: 'alias', label: 'Nombre o alias', required: true },
  { name: 'equipment_type_raw', label: 'Tipo' },
  { name: 'brand', label: 'Marca' },
  { name: 'model', label: 'Modelo' },
  { name: 'serial_number', label: 'Serie' },
  { name: 'location_text', label: 'Ubicación' },
  { name: 'notes', label: 'Observaciones' },
] as const;

export default function ClientDetail() {
  const { id = '' } = useParams();
  const [editing, setEditing] = useState<'client' | 'new' | Equipment | null>(null);
  const [photo, setPhoto] = useState<File | null>(null);
  const cache = useQueryClient();
  const me = useMe();
  const canEdit = (row: object) => me.role === 'ADMIN' || (row as { created_by?: string }).created_by === me.id;

  const { data, error, isPending } = useQuery({
    queryKey: ['client', id],
    queryFn: async () => {
      const { data, error } = await supabase.from('clients').select('*, equipment(*)').eq('id', id).single();
      if (error) throw error;
      return data as Client & { equipment: Equipment[] };
    },
  });

  async function done() {
    await cache.invalidateQueries({ queryKey: ['client', id] });
    await cache.invalidateQueries({ queryKey: ['clients'] });
    setEditing(null);
    setPhoto(null);
  }

  if (isPending) return <p>Cargando...</p>;
  if (error) return <p className="text-red-700">{error.message}</p>;

  return (
    <div className="space-y-3">
      <div className="card flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1>{data.name}</h1>
          <p className="text-sm text-stone-500">
            {[data.tax_id, data.contact_name, data.contact_phone, data.address].filter(Boolean).join(' · ')}
          </p>
        </div>
        <div className="flex gap-2">
          <Link className="btn-2" to={`/ordenes?client=${id}`}>Ver órdenes</Link>
          {canEdit(data) && <button className="btn-2" onClick={() => setEditing('client')}>Editar</button>}
        </div>
      </div>
      {editing === 'client' && (
        <Form fields={CLIENT_FIELDS} initial={data} onCancel={() => setEditing(null)} onSave={async (v) => {
          const { error } = await supabase.from('clients').update(v).eq('id', id);
          if (error) throw error;
          await done();
        }} />
      )}
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">Equipos ({data.equipment.length})</h2>
        <button className="btn" onClick={() => { setPhoto(null); setEditing('new'); }}>Nuevo equipo</button>
      </div>
      {editing && editing !== 'client' && (
        <Form key={editing === 'new' ? 'new' : editing.id} fields={EQUIPMENT_FIELDS}
          initial={editing === 'new' ? undefined : editing} onCancel={() => setEditing(null)} onSave={async (v) => {
            const equipmentId = editing === 'new' ? crypto.randomUUID() : editing.id;
            const row = photo
              ? { ...v, photo_url: await upload('equipment-photos', `${equipmentId}/foto-${Date.now()}.jpg`, await compress(photo)) }
              : v;
            const { error } = editing === 'new'
              ? await supabase.from('equipment').insert({ ...row, id: equipmentId, client_id: id })
              : await supabase.from('equipment').update(row).eq('id', equipmentId);
            if (error) throw error;
            await done();
          }}>
          {(editing === 'new' || !editing.photo_url || isLegacyPath(editing.photo_url)) && <EquipmentPhotoPicker file={photo} onPick={setPhoto} />}
        </Form>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        {data.equipment.filter((e) => !e.deleted_at).map((e) => (
          <div key={e.id} className="card space-y-2">
            {e.photo_url && !isLegacyPath(e.photo_url) && <EquipmentPhoto path={e.photo_url} />}
            <button type="button" className="block w-full text-left enabled:hover:text-brand" disabled={!canEdit(e)} onClick={() => { setPhoto(null); setEditing(e); }}>
              <span className="block font-semibold">{e.alias}</span>
              <span className="block text-sm">{[e.equipment_type_raw, e.brand, e.model].filter(Boolean).join(' · ')}</span>
              <span className="block text-sm text-stone-500">Serie: {e.serial_number ?? 'sin dato'}</span>
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
