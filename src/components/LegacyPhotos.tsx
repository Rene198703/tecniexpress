import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '../lib/supabase';
import { compress, isLegacyPath, upload } from '../lib/data';
import type { OrderPhoto } from '../types/maintenance';

interface Row { id: string; doc_number: string; photos: OrderPhoto[]; signature_tech_url: string | null; signature_client_url: string | null }

/** "MAESTRA_Images/a.FIRMA CLIENTE.1.png" -> "a.firma cliente.1.png" */
const baseName = (path: string) => path.split('/').pop()!.normalize('NFC').toLowerCase();
/** Storage no admite cualquier caracter en el nombre. */
const safeName = (name: string) => name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9._-]+/g, '-');

/** Sube las fotos y firmas exportadas de AppSheet y las enlaza a su orden. Se puede repetir. */
export default function LegacyPhotos() {
  const cache = useQueryClient();
  const [log, setLog] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  async function run(list: FileList | null) {
    if (!list?.length) return;
    setBusy(true); setLog(['Buscando órdenes...']);
    try {
      const files = new Map(Array.from(list, (f) => [baseName(f.name), f]));
      const { data, error } = await supabase.from('maintenance_orders')
        .select('id,doc_number,photos,signature_tech_url,signature_client_url').not('legacy_id', 'is', null).order('doc_number');
      if (error) throw error;
      const rows = data as Row[];
      if (!rows.length) throw new Error('Primero importa el histórico (historico.json).');

      let saved = 0, missing = 0;
      const failed: string[] = [];
      for (const [n, row] of rows.entries()) {
        setLog([`Revisando ${n + 1} de ${rows.length}: ${saved} archivos subidos`]);
        const move = async (path: string, bucket: 'order-photos' | 'signatures') => {
          if (!isLegacyPath(path)) return path;
          const file = files.get(baseName(path));
          if (!file) { missing++; return path; }
          try {
            const photo = bucket === 'order-photos';
            const name = safeName(baseName(path));
            const key = `${row.id}/${photo ? name.replace(/\.[a-z]+$/, '.jpg') : name}`;
            await upload(bucket, key, photo ? await compress(file) : file);
            saved++;
            return key;
          } catch (e) { failed.push(`${row.doc_number}: ${file.name}: ${(e as Error).message}`); return path; }
        };
        const photos: OrderPhoto[] = [];
        for (const p of row.photos) photos.push({ ...p, path: await move(p.path, 'order-photos') });
        const tech = row.signature_tech_url && await move(row.signature_tech_url, 'signatures');
        const client = row.signature_client_url && await move(row.signature_client_url, 'signatures');
        const changed = tech !== row.signature_tech_url || client !== row.signature_client_url
          || photos.some((p, i) => p.path !== row.photos[i]!.path);
        if (!changed) continue;
        const { error } = await supabase.from('maintenance_orders')
          .update({ photos, signature_tech_url: tech, signature_client_url: client }).eq('id', row.id);
        if (error) throw error;
      }
      setLog([`Listo: ${saved} archivos subidos.`, `Faltan ${missing} que no están en lo que elegiste.`, ...failed]);
      await cache.invalidateQueries();
    } catch (e) { setLog([(e as Error).message]); }
    setBusy(false);
  }

  return (
    <div className="card space-y-3">
      <h2>Fotos y firmas de AppSheet</h2>
      <p className="text-sm">Elige la carpeta descargada de Drive. Se puede repetir.</p>
      <input type="file" disabled={busy} {...{ webkitdirectory: '' }} onChange={(e) => run(e.target.files)} />
      {log.map((l, i) => <p key={i} className="text-sm">{l}</p>)}
    </div>
  );
}
