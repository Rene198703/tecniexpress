-- Permisos explicitos para la Data API (Supabase ya no expone tablas nuevas por defecto)
-- y dos cierres de seguridad.
grant usage on schema public to authenticated, service_role;

grant select, insert, update on
  public.profiles, public.clients, public.equipment, public.maintenance_orders
  to authenticated;
grant select, insert on public.order_audit to authenticated;
grant select, update on public.doc_sequences to authenticated;
grant select, insert, update, delete on
  public.equipment_types, public.checklist_groups, public.checklist_items
  to authenticated;
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;
grant execute on function public.current_role(), public.is_admin(), public.can_write()
  to authenticated, service_role;

-- 1) Nadie puede cambiarse su propio rol: solo un admin (o el SQL Editor).
create or replace function public.profiles_guard_role()
returns trigger language plpgsql set search_path = public as $$
begin
  if (new.role, new.active) is distinct from (old.role, old.active)
     and auth.uid() is not null and not public.is_admin() then
    raise exception 'Solo un administrador puede cambiar rol o estado';
  end if;
  return new;
end;
$$;

create trigger trg_profiles_guard_role before update on public.profiles
  for each row execute function public.profiles_guard_role();

-- 2) El consecutivo solo lo asigna el trigger, no se puede llamar por API.
alter function public.orders_before_write() security definer set search_path = public;
revoke execute on function public.next_doc_number(public.order_type) from public, anon, authenticated;
