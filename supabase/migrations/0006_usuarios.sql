-- Usuarios: cada quien ve lo suyo, el administrador ve todo.
-- Clientes y equipos sin dueno (historico) o creados por un admin son compartidos.
alter table public.profiles add column if not exists username text unique;
alter table public.clients add column if not exists created_by uuid references public.profiles (id) default auth.uid();
alter table public.equipment add column if not exists created_by uuid references public.profiles (id) default auth.uid();
-- Las filas que ya existian quedan sin dueno = compartidas.
update public.clients set created_by = null;
update public.equipment set created_by = null;
alter table public.maintenance_orders alter column created_by set default auth.uid();

create or replace function public.is_active_user()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select active from public.profiles where id = auth.uid()), false);
$$;
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select role = 'ADMIN' and active from public.profiles where id = auth.uid()), false);
$$;
create or replace function public.can_write()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select role in ('ADMIN', 'TECHNICIAN') and active from public.profiles where id = auth.uid()), false);
$$;
create or replace function public.shared_or_mine(owner uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_active_user() and (
    owner is null or owner = auth.uid()
    or exists (select 1 from public.profiles where id = owner and role = 'ADMIN'));
$$;
grant execute on function public.is_active_user(), public.shared_or_mine(uuid) to authenticated, service_role;

drop policy clients_select on public.clients;
drop policy clients_insert on public.clients;
drop policy clients_update on public.clients;
create policy clients_select on public.clients for select to authenticated
  using (public.is_admin() or (deleted_at is null and public.shared_or_mine(created_by)));
create policy clients_insert on public.clients for insert to authenticated
  with check (public.can_write() and (created_by = auth.uid() or public.is_admin()));
create policy clients_update on public.clients for update to authenticated
  using (public.is_admin() or (public.can_write() and created_by = auth.uid()))
  with check (public.is_admin() or (public.can_write() and created_by = auth.uid()));

drop policy equipment_select on public.equipment;
drop policy equipment_insert on public.equipment;
drop policy equipment_update on public.equipment;
create policy equipment_select on public.equipment for select to authenticated
  using (public.is_admin() or (deleted_at is null and public.shared_or_mine(created_by)));
create policy equipment_insert on public.equipment for insert to authenticated
  with check (public.can_write() and (created_by = auth.uid() or public.is_admin())
    and exists (select 1 from public.clients c where c.id = client_id));
create policy equipment_update on public.equipment for update to authenticated
  using (public.is_admin() or (public.can_write() and created_by = auth.uid()))
  with check (public.is_admin() or (public.can_write() and created_by = auth.uid()));

drop policy orders_select on public.maintenance_orders;
drop policy orders_insert on public.maintenance_orders;
drop policy orders_update on public.maintenance_orders;
create policy orders_select on public.maintenance_orders for select to authenticated
  using (public.is_admin() or (public.is_active_user() and deleted_at is null and created_by = auth.uid()));
create policy orders_insert on public.maintenance_orders for insert to authenticated
  with check (public.is_admin() or (public.can_write() and created_by = auth.uid() and technician_id = auth.uid()));
create policy orders_update on public.maintenance_orders for update to authenticated
  using (public.is_admin() or (public.can_write() and created_by = auth.uid() and status in ('DRAFT', 'COMPLETED')))
  with check (public.is_admin() or (public.can_write() and created_by = auth.uid()));

drop policy audit_select on public.order_audit;
create policy audit_select on public.order_audit for select to authenticated
  using (exists (select 1 from public.maintenance_orders o where o.id = order_id));

-- Fotos, firmas y PDF: solo quien los subio, el dueno de la orden o un admin.
create or replace function public.can_see_file(bucket text, file_name text, file_owner text)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_admin() or (public.is_active_user() and (
    bucket in ('client-logos', 'equipment-photos')
    or file_owner = auth.uid()::text
    or exists (select 1 from public.maintenance_orders o
               where o.created_by = auth.uid()
                 and o.id::text = split_part(split_part(file_name, '/', 1), '.', 1))));
$$;
grant execute on function public.can_see_file(text, text, text) to authenticated;

drop policy storage_read on storage.objects;
drop policy storage_update on storage.objects;
create policy storage_read on storage.objects for select to authenticated
  using (bucket_id in ('client-logos','equipment-photos','order-photos','signatures','reports')
    and public.can_see_file(bucket_id, name, owner_id));
create policy storage_update on storage.objects for update to authenticated
  using (public.can_write() and public.can_see_file(bucket_id, name, owner_id))
  with check (public.can_write() and public.can_see_file(bucket_id, name, owner_id));
