-- Administrador de sistemas: unico que ve Importar y que puede tocar su propio perfil.
alter table public.profiles add column if not exists is_system boolean not null default false;
update public.profiles set is_system = true
 where id = (select id from auth.users where email = 'programadorappsheet@gmail.com');

create or replace function public.profiles_guard_role()
returns trigger language plpgsql set search_path = public as $$
begin
  if auth.uid() is not null then
    if new.is_system is distinct from old.is_system then
      raise exception 'El administrador de sistemas solo se cambia desde Supabase';
    end if;
    if old.is_system and old.id <> auth.uid() then
      raise exception 'No puedes modificar al administrador de sistemas';
    end if;
    if (new.role, new.active) is distinct from (old.role, old.active) and not public.is_admin() then
      raise exception 'Solo un administrador puede cambiar rol o estado';
    end if;
  end if;
  return new;
end;
$$;

drop policy profiles_insert on public.profiles;
create policy profiles_insert on public.profiles for insert to authenticated
  with check (public.is_admin() and not is_system);
