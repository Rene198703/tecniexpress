-- Editar ordenes cerradas: se permite con motivo; la version anterior queda en order_audit.
alter table public.maintenance_orders
  add column if not exists edit_reason text,
  add column if not exists edited_at timestamptz;

create or replace function public.orders_guard_completed()
returns trigger language plpgsql as $$
declare
  v_edit boolean := new.edited_at is distinct from old.edited_at and coalesce(trim(new.edit_reason), '') <> '';
begin
  if old.status = 'COMPLETED' and new.status = 'DRAFT' then
    raise exception 'Una orden cerrada no vuelve a borrador';
  end if;

  if old.status = 'COMPLETED' and new.status = 'COMPLETED' then
    if new.doc_number is distinct from old.doc_number or new.order_type is distinct from old.order_type then
      raise exception 'El consecutivo y el tipo de una orden cerrada no cambian';
    end if;
    if not v_edit and
       (new.checklist_data, new.failure_description, new.corrective_action, new.observations,
        new.performed_at, new.client_id, new.equipment_id, new.hour_meter, new.technician_name, new.responsible_name)
       is distinct from
       (old.checklist_data, old.failure_description, old.corrective_action, old.observations,
        old.performed_at, old.client_id, old.equipment_id, old.hour_meter, old.technician_name, old.responsible_name)
    then
      raise exception 'Orden % cerrada: escriba el motivo del cambio', old.doc_number;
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
    case when v_edit then trim(new.edit_reason) else new.voided_reason end,
    auth.uid(),
    jsonb_build_object('from', old.status, 'to', new.status)
      || case when v_edit then jsonb_build_object('before', to_jsonb(old)) else '{}'::jsonb end
  );

  return new;
end;
$$;

notify pgrst, 'reload schema';
