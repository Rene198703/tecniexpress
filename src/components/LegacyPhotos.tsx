import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '../lib/supabase';
import { compress, isLegacyPath, upload } from '../lib/data';
import type { OrderPhoto, OrderType } from '../types/maintenance';

interface Row { id: string; doc_number: string; photos: OrderPhoto[]; signature_tech_url: string | null; signature_client_url: string | null }
type Files = Map<string, () => Promise<Blob>>;

const SECTIONS: { title: string; folder: string; type?: OrderType }[] = [
  { title: 'Preventivo', folder: 'MAESTRA_Images', type: 'PREVENTIVE' },
  { title: 'Correctivo', folder: 'MAESTRA CORRECTIVA_Images', type: 'CORRECTIVE' },
  { title: 'Preventivo Tugger', folder: 'PREVENTIVO TUGGER_Images', type: 'TUGGER_PREVENTIVE' },
  { title: 'Clientes y equipos', folder: 'CLIENTES_Images' },
];

/** "MAESTRA_Images/a.FIRMA CLIENTE.1.png" -> "a.firma cliente.1.png" */
const baseName = (path: string) => path.split('/').pop()!.normalize('NFC').toLowerCase();
/** Storage no admite cualquier caracter en el nombre. */
const safeName = (name: string) => name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9._-]+/g, '-');
const mime = (name: string) => (name.endsWith('.png') ? 'image/png' : name.endsWith('.webp') ? 'image/webp' : 'image/jpeg');

/** Junta las imagenes sueltas y las que vienen dentro de los .zip (se descomprimen una a una). */
async function collect(list: File[]): Promise<Files> {
  const files: Files = new Map();
  for (const file of list) {
    if (!file.name.toLowerCase().endsWith('.zip')) {
      files.set(baseName(file.name), async () => file.slice(0, file.size, mime(baseName(file.name))));
      continue;
    }
    const { BlobReader, BlobWriter, ZipReader } = await import('@zip.js/zip.js');
    for (const entry of await new ZipReader(new BlobReader(file)).getEntries()) {
      if (entry.directory || entry.filename.startsWith('__MACOSX')) continue;
      const name = baseName(entry.filename);
      files.set(name, () => entry.getData!(new BlobWriter(mime(name))));
    }
  }
  return files;
}

/** Sube un archivo y devuelve su ruta en Storage. */
async function store(files: Files, path: string, bucket: 'order-photos' | 'signatures' | 'equipment-photos', id: string) {
  const blob = await files.get(baseName(path))!();
  const name = safeName(baseName(path));
  const photo = bucket !== 'signatures';
  const key = `${id}/${photo ? name.replace(/\.[a-z]+$/, '.jpg') : name}`;
  await upload(bucket, key, photo ? await compress(blob) : blob);
  return key;
}

async function orderPhotos(files: Files, type: OrderType, report: (s: string) => void) {
  const { data, error } = await supabase.from('maintenance_orders')
    .select('id,doc_number,photos,signature_tech_url,signature_client_url')
    .eq('order_type', type).not('legacy_id', 'is', null).order('doc_number');
  if (error) throw error;
  const rows = data as Row[];
  if (!rows.length) throw new Error('Primero importa el histórico (historico.json).');

  let saved = 0, missing = 0;
  const failed: string[] = [];
  for (const [n, row] of rows.entries()) {
    report(`Revisando ${n + 1} de ${rows.length}: ${saved} archivos subidos`);
    const move = async (path: string, bucket: 'order-photos' | 'signatures') => {
      if (!isLegacyPath(path)) return path;
      if (!files.has(baseName(path))) { missing++; return path; }
      try {
        const key = await store(files, path, bucket, row.id);
        saved++;
        return key;
      } catch (e) { failed.push(`${row.doc_number}: ${baseName(path)}: ${(e as Error).message}`); return path; }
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
  return [`Listo: ${saved} archivos subidos.`, `Faltan ${missing} que no están en lo que elegiste.`, ...failed];
}

/** AppSheet nombra la foto con el ID de la fila: "e7e2962b.REGISTRO FOTOGRAFICO.130452.jpg". */
async function equipmentPhotos(files: Files, report: (s: string) => void) {
  const { data, error } = await supabase.from('equipment').select('id,legacy_id,photo_url').not('legacy_id', 'is', null);
  if (error) throw error;
  const byLegacy = new Map(data.map((e) => [String(e.legacy_id).toLowerCase(), e]));
  let saved = 0, unknown = 0;
  const failed: string[] = [];
  for (const name of files.keys()) {
    const e = byLegacy.get(name.split('.')[0]!);
    if (!e) { unknown++; continue; }
    if (e.photo_url && !isLegacyPath(e.photo_url)) continue;
    report(`Subiendo fotos de equipos: ${saved}`);
    try {
      const key = await store(files, name, 'equipment-photos', e.id);
      const { error } = await supabase.from('equipment').update({ photo_url: key }).eq('id', e.id);
      if (error) throw error;
      saved++;
    } catch (err) { failed.push(`${name}: ${(err as Error).message}`); }
  }
  return [`Listo: ${saved} fotos de equipos.`, `Sin equipo: ${unknown}.`, ...failed];
}

/** Sube las fotos y firmas exportadas de AppSheet. Se puede repetir. */
export default function LegacyPhotos() {
  const cache = useQueryClient();
  const [logs, setLogs] = useState<Record<string, string[]>>({});
  const [busy, setBusy] = useState(false);

  async function run({ folder, type }: (typeof SECTIONS)[number], input: HTMLInputElement) {
    const list = Array.from(input.files ?? []);
    if (!list.length) return;
    const show = (lines: string[]) => setLogs((l) => ({ ...l, [folder]: lines }));
    const report = (s: string) => show([s]);
    setBusy(true); report('Abriendo archivos...');
    try {
      const files = await collect(list);
      show(type ? await orderPhotos(files, type, report) : await equipmentPhotos(files, report));
      await cache.invalidateQueries();
    } catch (e) { show([(e as Error).message]); }
    input.value = '';
    setBusy(false);
  }

  return (
    <div className="card space-y-4">
      <h2>Fotos de AppSheet</h2>
      <p className="text-sm">Sube el .zip de cada carpeta tal como baja de Drive. Puedes elegir varios a la vez.</p>
      {SECTIONS.map((s) => (
        <label key={s.folder} className="block border-t border-stone-200 pt-3">
          <span className="block font-semibold">{s.title}</span>
          <span className="block text-sm text-stone-500">{s.folder}</span>
          <input type="file" className="mt-1 text-sm" accept=".zip,image/*" multiple disabled={busy} onChange={(e) => run(s, e.target)} />
          {logs[s.folder]?.map((l, i) => <span key={i} className="block text-sm">{l}</span>)}
        </label>
      ))}
    </div>
  );
}
