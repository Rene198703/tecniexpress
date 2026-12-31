-- =====================================================================
-- Buckets privados. El acceso se hace siempre con URL firmada.
-- =====================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('client-logos',     'client-logos',     false,  2097152, array['image/png','image/jpeg','image/webp']),
  ('equipment-photos', 'equipment-photos', false, 10485760, array['image/png','image/jpeg','image/webp']),
  ('order-photos',     'order-photos',     false, 10485760, array['image/png','image/jpeg','image/webp']),
  ('signatures',       'signatures',       false,  1048576, array['image/png','image/webp']),
  ('reports',          'reports',          false, 20971520, array['application/pdf'])
on conflict (id) do nothing;

-- Rutas: order-photos/<order_id>/<phase>-<n>.jpg | signatures/<order_id>/tech.png | reports/<order_id>.pdf
create policy storage_read on storage.objects for select to authenticated
  using (bucket_id in ('client-logos','equipment-photos','order-photos','signatures','reports'));

create policy storage_write on storage.objects for insert to authenticated
  with check (
    bucket_id in ('client-logos','equipment-photos','order-photos','signatures','reports')
    and public.can_write()
  );

create policy storage_update on storage.objects for update to authenticated
  using (public.can_write()) with check (public.can_write());

create policy storage_delete on storage.objects for delete to authenticated
  using (public.is_admin());
