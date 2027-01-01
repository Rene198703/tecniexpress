import { useQuery } from '@tanstack/react-query';
import { supabase } from './supabase';
import type { ChecklistData, ChecklistGroup, ChecklistItem, OrderType } from '../types/maintenance';

export type Group = ChecklistGroup & { items: ChecklistItem[] };

export function useCatalog() {
  return useQuery({
    queryKey: ['catalog'],
    staleTime: Infinity,
    queryFn: async () => {
      const { data, error } = await supabase.from('checklist_groups').select('*, items:checklist_items(*)').order('sort_order');
      if (error) throw error;
      return (data as Group[]).map((g) => ({ ...g, items: [...g.items].sort((a, b) => a.sort_order - b.sort_order) }));
    },
  });
}

export const groupsFor = (catalog: Group[], type: OrderType) =>
  catalog.map((g) => ({ ...g, items: g.items.filter((i) => i.applies_to.includes(type)) })).filter((g) => g.items.length);

export const flagged = (groups: Group[], data: ChecklistData) =>
  groups.flatMap((g) => g.items.flatMap((i) => {
    const value = data[g.code]?.[i.code]?.value;
    return value === 'R' || value === 'A' ? [{ group: g.name, item: i.name, value, comment: data[g.code]![i.code]!.comment }] : [];
  }));

export const fmtDate = (iso: string) =>
  new Date(iso).toLocaleString('es-CO', { timeZone: 'America/Bogota', dateStyle: 'medium', timeStyle: 'short' });

/** Rutas heredadas de AppSheet: la imagen aun no esta en Storage. */
export const isLegacyPath = (p: string) => p.includes('_Images/');

export async function signedUrl(bucket: string, path: string) {
  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, 3600);
  if (error) throw error;
  return data.signedUrl;
}

export async function upload(bucket: string, path: string, blob: Blob) {
  const { error } = await supabase.storage.from(bucket).upload(path, blob, { upsert: true, contentType: blob.type });
  if (error) throw error;
  return path;
}

/** Reduce la foto de la camara a JPEG de maximo 1600 px. */
export async function compress(file: Blob): Promise<Blob> {
  const img = await createImageBitmap(file);
  const k = Math.min(1, 1600 / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = img.width * k; c.height = img.height * k;
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('No se pudo leer la foto'))), 'image/jpeg', 0.82));
}
