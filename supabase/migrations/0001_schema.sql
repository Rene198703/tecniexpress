-- =====================================================================
-- App TecniExpress - Fase 1: esquema base
-- Postgres / Supabase. Migracion desde AppSheet (TECNIEXPRESS.xlsx).
-- =====================================================================

create extension if not exists pg_trgm;

-- ---------------------------------------------------------------- enums
create type public.order_type      as enum ('PREVENTIVE', 'CORRECTIVE', 'TUGGER_PREVENTIVE');
create type public.order_status    as enum ('DRAFT', 'COMPLETED', 'VOIDED');
create type public.checklist_value as enum ('V', 'A', 'R', 'NA');
create type public.photo_phase     as enum ('BEFORE', 'AFTER', 'GENERAL');
create type public.app_role        as enum ('ADMIN', 'TECHNICIAN', 'VIEWER');

-- ------------------------------------------------------------ utilidades
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ------------------------------------------------------------- profiles
-- Un registro por usuario de auth. El tecnico por defecto del PDF sale de aqui.
create table public.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  full_name     text not null,
  email         text,
  phones        text[] not null default '{}',
  role          public.app_role not null default 'TECHNICIAN',
  signature_url text,
  active        boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create trigger trg_profiles_updated before update on public.profiles
  for each row execute function public.set_updated_at();

-- SECURITY DEFINER: evita recursion de RLS al consultar el rol desde otras politicas.
create or replace function public.current_role()
returns public.app_role
language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid();
$$;

create or replace function public.is_admin()
returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role = 'ADMIN' from public.profiles where id = auth.uid()), false);
$$;

create or replace function public.can_write()
returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role in ('ADMIN', 'TECHNICIAN') from public.profiles where id = auth.uid()), false);
$$;

-- -------------------------------------------------------------- clients
-- En AppSheet la hoja CLIENTES mezclaba cliente y equipo (1 fila = 1 equipo).
-- Aqui se separan: el cliente queda unico y sus equipos cuelgan de el.
create table public.clients (
  id             uuid primary key default gen_random_uuid(),
  legacy_id      text unique,                 -- ID_CLIENTES de referencia (primera fila del grupo)
  name           text not null,
  tax_id         text,                        -- NIT
  contact_name   text,
  contact_phone  text,
  address        text,
  geo_lat        numeric(10, 7),
  geo_lng        numeric(10, 7),
  logo_url       text,
  notes          text,
  active         boolean not null default true,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  deleted_at     timestamptz
);

create trigger trg_clients_updated before update on public.clients
  for each row execute function public.set_updated_at();

create index idx_clients_active   on public.clients (active) where deleted_at is null;
create index idx_clients_name_trgm on public.clients using gin (name gin_trgm_ops);
create index idx_clients_tax_id    on public.clients (tax_id) where tax_id is not null;

-- ------------------------------------------------------ equipment_types
-- Catalogo normalizado: la hoja original traia 42 variantes libres
-- ("Tugger"/"Togger", "Apilador electrico"/"Apilador eléctrico", etc.).
create table public.equipment_types (
  id         smallint generated always as identity primary key,
  code       text not null unique,
  name       text not null,
  sort_order smallint not null default 0
);

insert into public.equipment_types (code, name, sort_order) values
  ('pasillo_angosto',  'Pasillo angosto',        1),
  ('contrabalanceado', 'Contrabalanceado',       2),
  ('apilador',         'Apilador',               3),
  ('estibador',        'Estibador',              4),
  ('tugger',           'Tugger',                 5),
  ('elevador',         'Elevador / tijera',      6),
  ('tipo_ascensor',    'Tipo ascensor',          7),
  ('triciclo',         'Triciclo',               8),
  ('man_lift',         'Man lift',               9),
  ('otro',             'Otro',                  99);

-- ------------------------------------------------------------ equipment
create table public.equipment (
  id                 uuid primary key default gen_random_uuid(),
  legacy_id          text unique,              -- ID_CLIENTES original: las ordenes de AppSheet apuntan aqui
  client_id          uuid not null references public.clients (id) on delete restrict,
  alias              text,                     -- "mone 005", "Tugger #4"
  equipment_type_id  smallint references public.equipment_types (id),
  equipment_type_raw text,                     -- texto original, sin perder informacion
  brand              text,
  model              text,
  serial_number      text,
  photo_url          text,
  location_text      text,                     -- sede / ubicacion
  geo_lat            numeric(10, 7),
  geo_lng            numeric(10, 7),
  notes              text,
  active             boolean not null default true,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  deleted_at         timestamptz
);

create trigger trg_equipment_updated before update on public.equipment
  for each row execute function public.set_updated_at();

create index idx_equipment_client on public.equipment (client_id) where deleted_at is null;
create index idx_equipment_serial on public.equipment (serial_number) where serial_number is not null;
create index idx_equipment_search on public.equipment using gin (
  (coalesce(alias, '') || ' ' || coalesce(brand, '') || ' ' || coalesce(model, '') || ' ' || coalesce(serial_number, ''))
  gin_trgm_ops
);
-- Serie unica por cliente cuando viene informada (hay series repetidas en el historico:
-- se valida solo a futuro, el import usa on conflict do nothing).
create unique index uq_equipment_client_serial on public.equipment (client_id, serial_number)
  where serial_number is not null and deleted_at is null;

-- --------------------------------------------------- catalogo checklist
create table public.checklist_groups (
  id         uuid primary key default gen_random_uuid(),
  code       text not null unique,
  name       text not null,
  sort_order smallint not null default 0,
  active     boolean not null default true
);

create table public.checklist_items (
  id            uuid primary key default gen_random_uuid(),
  group_id      uuid not null references public.checklist_groups (id) on delete cascade,
  code          text not null unique,
  name          text not null,
  legacy_column text,                          -- nombre exacto de la columna en AppSheet
  sort_order    smallint not null default 0,
  applies_to    public.order_type[] not null default '{PREVENTIVE}',
  active        boolean not null default true
);

create index idx_checklist_items_group on public.checklist_items (group_id, sort_order);
create index idx_checklist_items_types on public.checklist_items using gin (applies_to);

-- -------------------------------------------------------- consecutivos
create table public.doc_sequences (
  order_type    public.order_type primary key,
  prefix        text     not null,
  padding       smallint not null default 6,
  current_value bigint   not null default 0,
  updated_at    timestamptz not null default now()
);

-- Valores iniciales = ultimo consecutivo real del Excel.
insert into public.doc_sequences (order_type, prefix, padding, current_value) values
  ('PREVENTIVE',        'PRV N° - ',        6, 104),
  ('CORRECTIVE',        'CTV N° - ',        6, 277),
  ('TUGGER_PREVENTIVE', 'PRV TUGGER N° - ', 6, 1);

-- UPDATE ... RETURNING toma lock de fila: dos sesiones concurrentes se serializan
-- y nunca obtienen el mismo numero. Solo un rollback posterior dejaria hueco.
create or replace function public.next_doc_number(p_type public.order_type)
returns text
language plpgsql security definer set search_path = public as $$
declare
  v_prefix  text;
  v_padding smallint;
  v_value   bigint;
begin
  update public.doc_sequences
     set current_value = current_value + 1,
         updated_at    = now()
   where order_type = p_type
  returning prefix, padding, current_value into v_prefix, v_padding, v_value;

  if v_value is null then
    raise exception 'No hay secuencia configurada para el tipo %', p_type;
  end if;

  return v_prefix || lpad(v_value::text, v_padding, '0');
end;
$$;

-- --------------------------------------------------- maintenance_orders
create table public.maintenance_orders (
  id                   uuid primary key default gen_random_uuid(),
  legacy_id            text unique,            -- ID_MAESTRA
  doc_number           text unique,            -- null mientras es DRAFT
  order_type           public.order_type   not null,
  status               public.order_status not null default 'DRAFT',

  client_id            uuid not null references public.clients (id)   on delete restrict,
  equipment_id         uuid          references public.equipment (id) on delete restrict,

  technician_id        uuid references public.profiles (id),
  technician_name      text not null,
  technician_email     text,
  technician_phones    text[] not null default '{}',
  responsible_name     text,                   -- RESPONSABLE: quien firma por el cliente

  performed_at         timestamptz not null default now(),
  hour_meter           numeric(12, 1),         -- HORAS DE TRABAJO EQUIPO

  -- Snapshot del equipo al momento del servicio (el equipo puede cambiar despues).
  equipment_brand      text,
  equipment_model      text,
  equipment_serial     text,

  checklist_data       jsonb not null default '{}'::jsonb,
  failure_description  text,                   -- FALLA
  corrective_action    text,                   -- CORRECTIVO
  observations         text,                   -- OBSERVACION GENERAL

  photos               jsonb not null default '[]'::jsonb,
  signature_tech_url   text,
  signature_client_url text,
  pdf_url              text,
  pdf_generated_at     timestamptz,

  has_repair_items     boolean not null default false,  -- algun R (REPARAR)
  has_adjusted_items   boolean not null default false,  -- algun A (SE AJUSTO)
  trace_hash           text,                            -- ID de trazabilidad del pie de pagina

  voided_reason        text,
  voided_at            timestamptz,
  voided_by            uuid references public.profiles (id),

  created_by           uuid references public.profiles (id),
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  deleted_at           timestamptz,

  constraint chk_corrective_fields check (
    order_type <> 'CORRECTIVE' or status <> 'COMPLETED'
    or (failure_description is not null and corrective_action is not null)
  ),
  constraint chk_completed_doc check (status <> 'COMPLETED' or doc_number is not null),
  constraint chk_voided_reason check (status <> 'VOIDED' or voided_reason is not null),
  constraint chk_photos_array  check (jsonb_typeof(photos) = 'array'),
  constraint chk_checklist_obj check (jsonb_typeof(checklist_data) = 'object')
);

create trigger trg_orders_updated before update on public.maintenance_orders
  for each row execute function public.set_updated_at();

create index idx_orders_performed  on public.maintenance_orders (performed_at desc) where deleted_at is null;
create index idx_orders_client     on public.maintenance_orders (client_id, performed_at desc) where deleted_at is null;
create index idx_orders_equipment  on public.maintenance_orders (equipment_id, performed_at desc) where deleted_at is null;
create index idx_orders_type_status on public.maintenance_orders (order_type, status, performed_at desc) where deleted_at is null;
create index idx_orders_repair     on public.maintenance_orders (performed_at desc) where has_repair_items and deleted_at is null;
create index idx_orders_technician on public.maintenance_orders (technician_id, performed_at desc) where deleted_at is null;
create index idx_orders_checklist  on public.maintenance_orders using gin (checklist_data jsonb_path_ops);
create index idx_orders_doc_trgm   on public.maintenance_orders using gin (doc_number gin_trgm_ops);

-- Banderas R/A y hash de trazabilidad, calculados en el servidor.
create or replace function public.orders_before_write()
returns trigger language plpgsql as $$
declare v_values text[];
begin
  select coalesce(array_agg(item.value ->> 'value'), '{}')
    into v_values
    from jsonb_each(new.checklist_data) as grp(key, value),
         jsonb_each(grp.value)          as item(key, value)
   where jsonb_typeof(grp.value) = 'object';

  new.has_repair_items   := 'R' = any (v_values);
  new.has_adjusted_items := 'A' = any (v_values);

  if new.status = 'COMPLETED' and new.doc_number is null then
    new.doc_number := public.next_doc_number(new.order_type);
  end if;

  -- El id ya es aleatorio: sirve de folio de trazabilidad sin extensiones extra.
  if new.trace_hash is null then
    new.trace_hash := upper(substring(replace(new.id::text, '-', '') for 12));
  end if;

  return new;
end;
$$;

create trigger trg_orders_before_write before insert or update on public.maintenance_orders
  for each row execute function public.orders_before_write();

-- --------------------------------------------------------- order_audit
create table public.order_audit (
  id         bigint generated always as identity primary key,
  order_id   uuid not null references public.maintenance_orders (id) on delete cascade,
  action     text not null,                    -- CREATED | UPDATED | COMPLETED | VOIDED | PDF_GENERATED
  reason     text,
  changed_by uuid references public.profiles (id),
  diff       jsonb,
  created_at timestamptz not null default now()
);

create index idx_order_audit_order on public.order_audit (order_id, created_at desc);

-- Las ordenes COMPLETED solo admiten anulacion o adjuntar el PDF; nunca borrado.
create or replace function public.orders_guard_completed()
returns trigger language plpgsql as $$
begin
  if old.status = 'COMPLETED' and new.status = 'COMPLETED' then
    if (new.checklist_data, new.failure_description, new.corrective_action,
        new.performed_at, new.client_id, new.equipment_id, new.doc_number, new.hour_meter)
       is distinct from
       (old.checklist_data, old.failure_description, old.corrective_action,
        old.performed_at, old.client_id, old.equipment_id, old.doc_number, old.hour_meter)
    then
      raise exception 'Orden % cerrada: anule (VOIDED) y cree una nueva en lugar de editar', old.doc_number;
    end if;
  end if;

  if old.status = 'VOIDED' and new.status <> 'VOIDED' then
    raise exception 'Una orden anulada no se puede reabrir';
  end if;

  insert into public.order_audit (order_id, action, reason, changed_by, diff)
  values (
    new.id,
    case
      when new.status = 'VOIDED'    and old.status <> 'VOIDED'    then 'VOIDED'
      when new.status = 'COMPLETED' and old.status <> 'COMPLETED' then 'COMPLETED'
      when new.pdf_url is distinct from old.pdf_url and new.pdf_url is not null then 'PDF_GENERATED'
      else 'UPDATED'
    end,
    new.voided_reason,
    auth.uid(),
    jsonb_build_object('from', old.status, 'to', new.status)
  );

  return new;
end;
$$;

create trigger trg_orders_guard after update on public.maintenance_orders
  for each row execute function public.orders_guard_completed();

-- =====================================================================
-- RLS
-- =====================================================================
alter table public.profiles           enable row level security;
alter table public.clients            enable row level security;
alter table public.equipment          enable row level security;
alter table public.equipment_types    enable row level security;
alter table public.checklist_groups   enable row level security;
alter table public.checklist_items    enable row level security;
alter table public.doc_sequences      enable row level security;
alter table public.maintenance_orders enable row level security;
alter table public.order_audit        enable row level security;

-- profiles: cada quien ve y edita el suyo; admin ve y edita todos.
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_admin());
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid() or public.is_admin())
  with check (id = auth.uid() or public.is_admin());
create policy profiles_insert on public.profiles for insert to authenticated
  with check (public.is_admin());

-- catalogos: lectura para todos; escritura solo admin.
create policy types_select on public.equipment_types for select to authenticated using (true);
create policy types_write  on public.equipment_types for all    to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy cgroups_select on public.checklist_groups for select to authenticated using (active);
create policy cgroups_write  on public.checklist_groups for all    to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy citems_select on public.checklist_items for select to authenticated using (active);
create policy citems_write  on public.checklist_items for all    to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- doc_sequences: nadie la toca directo, solo next_doc_number (security definer).
create policy seq_select on public.doc_sequences for select to authenticated using (public.is_admin());
create policy seq_write  on public.doc_sequences for all    to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- clients / equipment: lectura para autenticados, escritura tecnico y admin, sin delete.
create policy clients_select on public.clients for select to authenticated using (deleted_at is null or public.is_admin());
create policy clients_insert on public.clients for insert to authenticated with check (public.can_write());
create policy clients_update on public.clients for update to authenticated
  using (public.can_write()) with check (public.can_write());

create policy equipment_select on public.equipment for select to authenticated using (deleted_at is null or public.is_admin());
create policy equipment_insert on public.equipment for insert to authenticated with check (public.can_write());
create policy equipment_update on public.equipment for update to authenticated
  using (public.can_write()) with check (public.can_write());

-- ordenes: todos leen el historico; el tecnico escribe sus borradores; admin todo.
create policy orders_select on public.maintenance_orders for select to authenticated
  using (deleted_at is null or public.is_admin());

create policy orders_insert on public.maintenance_orders for insert to authenticated
  with check (public.can_write() and (technician_id = auth.uid() or public.is_admin()));

create policy orders_update on public.maintenance_orders for update to authenticated
  using (
    public.is_admin()
    or (public.can_write() and technician_id = auth.uid() and status in ('DRAFT', 'COMPLETED'))
  )
  with check (
    public.is_admin()
    or (public.can_write() and technician_id = auth.uid())
  );

create policy audit_select on public.order_audit for select to authenticated using (true);
create policy audit_insert on public.order_audit for insert to authenticated with check (public.can_write());
