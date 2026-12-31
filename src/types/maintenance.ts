/**
 * App TecniExpress - contrato de tipos.
 * Espejo exacto de supabase/migrations/0001_schema.sql y 0002_checklist_seed.sql.
 */

/* ------------------------------------------------------------------ enums */

export const ORDER_TYPES = ['PREVENTIVE', 'CORRECTIVE', 'TUGGER_PREVENTIVE'] as const;
export type OrderType = (typeof ORDER_TYPES)[number];

export const ORDER_STATUSES = ['DRAFT', 'COMPLETED', 'VOIDED'] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

/** V = correcto, A = se ajusto, R = reparar, NA = no aplica. */
export const CHECKLIST_VALUES = ['V', 'A', 'R', 'NA'] as const;
export type ChecklistValue = (typeof CHECKLIST_VALUES)[number];

export const PHOTO_PHASES = ['BEFORE', 'AFTER', 'GENERAL'] as const;
export type PhotoPhase = (typeof PHOTO_PHASES)[number];

export const APP_ROLES = ['ADMIN', 'TECHNICIAN', 'VIEWER'] as const;
export type AppRole = (typeof APP_ROLES)[number];

/* ---------------------------------------------------------------- etiquetas */

export const CHECKLIST_LABEL: Readonly<Record<ChecklistValue, string>> = {
  V: 'V - CORRECTO',
  A: 'A - SE AJUSTÓ',
  R: 'R - REPARAR',
  NA: 'N/A',
};

/** Valor tal como venia de AppSheet -> enum. Lo usa el importador. */
export const LEGACY_CHECKLIST_MAP: Readonly<Record<string, ChecklistValue>> = {
  'V (CORRECTO)': 'V',
  'A (SE AJUSTO)': 'A',
  'R (REPARAR)': 'R',
  'N/A': 'NA',
};

export const ORDER_TYPE_LABEL: Readonly<Record<OrderType, string>> = {
  PREVENTIVE: 'Preventivo',
  CORRECTIVE: 'Correctivo',
  TUGGER_PREVENTIVE: 'Preventivo Tugger',
};

export const ORDER_STATUS_LABEL: Readonly<Record<OrderStatus, string>> = {
  DRAFT: 'Borrador',
  COMPLETED: 'Cerrada',
  VOIDED: 'Anulada',
};

/* ------------------------------------------------------------------ comunes */

export type Uuid = string;
/** timestamptz serializado por PostgREST. */
export type Timestamptz = string;

interface Auditable {
  readonly created_at: Timestamptz;
  readonly updated_at: Timestamptz;
  readonly deleted_at: Timestamptz | null;
}

/* ----------------------------------------------------------------- catalogo */

export interface ChecklistGroup {
  readonly id: Uuid;
  readonly code: string;
  readonly name: string;
  readonly sort_order: number;
  readonly active: boolean;
}

export interface ChecklistItem {
  readonly id: Uuid;
  readonly group_id: Uuid;
  readonly code: string;
  readonly name: string;
  /** Nombre literal de la columna en AppSheet. Solo para migracion. */
  readonly legacy_column: string | null;
  readonly sort_order: number;
  readonly applies_to: readonly OrderType[];
  readonly active: boolean;
}

export interface ChecklistGroupWithItems extends ChecklistGroup {
  readonly items: readonly ChecklistItem[];
}

export interface EquipmentTypeRef {
  readonly id: number;
  readonly code: string;
  readonly name: string;
  readonly sort_order: number;
}

/* ------------------------------------------------------------- checklist_data
 * Forma en jsonb:
 *   { "<group_code>": { "<item_code>": { value, comment? } } }
 */

export interface ChecklistEntry {
  value: ChecklistValue;
  comment?: string | null;
}

export type ChecklistSection = Record<string, ChecklistEntry>;
export type ChecklistData = Record<string, ChecklistSection>;

export interface OrderPhoto {
  phase: PhotoPhase;
  /** Ruta dentro del bucket order-photos, no URL firmada. */
  path: string;
  caption?: string | null;
  taken_at?: Timestamptz | null;
}

/* ------------------------------------------------------------------- tablas */

export interface Profile {
  readonly id: Uuid;
  full_name: string;
  email: string | null;
  phones: string[];
  role: AppRole;
  signature_url: string | null;
  active: boolean;
  readonly created_at: Timestamptz;
  readonly updated_at: Timestamptz;
}

export interface Client extends Auditable {
  readonly id: Uuid;
  legacy_id: string | null;
  name: string;
  tax_id: string | null;
  contact_name: string | null;
  contact_phone: string | null;
  address: string | null;
  geo_lat: number | null;
  geo_lng: number | null;
  logo_url: string | null;
  notes: string | null;
  active: boolean;
}

export interface Equipment extends Auditable {
  readonly id: Uuid;
  legacy_id: string | null;
  client_id: Uuid;
  alias: string | null;
  equipment_type_id: number | null;
  /** Texto original de AppSheet, se conserva sin normalizar. */
  equipment_type_raw: string | null;
  brand: string | null;
  model: string | null;
  serial_number: string | null;
  photo_url: string | null;
  location_text: string | null;
  geo_lat: number | null;
  geo_lng: number | null;
  notes: string | null;
  active: boolean;
}

export interface MaintenanceOrder extends Auditable {
  readonly id: Uuid;
  legacy_id: string | null;
  /** Null mientras status = DRAFT. Lo asigna Postgres al cerrar. */
  readonly doc_number: string | null;
  order_type: OrderType;
  status: OrderStatus;

  client_id: Uuid;
  equipment_id: Uuid | null;

  technician_id: Uuid | null;
  technician_name: string;
  technician_email: string | null;
  technician_phones: string[];
  /** Quien recibe y firma por el cliente (columna RESPONSABLE). */
  responsible_name: string | null;

  performed_at: Timestamptz;
  hour_meter: number | null;

  equipment_brand: string | null;
  equipment_model: string | null;
  equipment_serial: string | null;

  checklist_data: ChecklistData;
  failure_description: string | null;
  corrective_action: string | null;
  observations: string | null;

  photos: OrderPhoto[];
  signature_tech_url: string | null;
  signature_client_url: string | null;
  pdf_url: string | null;
  pdf_generated_at: Timestamptz | null;

  readonly has_repair_items: boolean;
  readonly has_adjusted_items: boolean;
  readonly trace_hash: string | null;

  voided_reason: string | null;
  voided_at: Timestamptz | null;
  voided_by: Uuid | null;

  created_by: Uuid | null;
}

export type OrderAuditAction =
  | 'CREATED'
  | 'UPDATED'
  | 'COMPLETED'
  | 'VOIDED'
  | 'PDF_GENERATED';

export interface OrderAudit {
  readonly id: number;
  readonly order_id: Uuid;
  readonly action: OrderAuditAction;
  readonly reason: string | null;
  readonly changed_by: Uuid | null;
  readonly diff: Record<string, unknown> | null;
  readonly created_at: Timestamptz;
}

/* ------------------------------------------------------- insert / update */

/** Columnas que calcula la base de datos y nunca se mandan desde el cliente. */
type ServerManaged =
  | 'id'
  | 'doc_number'
  | 'has_repair_items'
  | 'has_adjusted_items'
  | 'trace_hash'
  | 'created_at'
  | 'updated_at'
  | 'deleted_at';

export type ClientInsert = Omit<Client, ServerManaged> & { id?: Uuid };
export type ClientUpdate = Partial<ClientInsert>;

export type EquipmentInsert = Omit<Equipment, ServerManaged> & { id?: Uuid };
export type EquipmentUpdate = Partial<EquipmentInsert>;

export type MaintenanceOrderInsert = Omit<MaintenanceOrder, ServerManaged> & { id?: Uuid };
export type MaintenanceOrderUpdate = Partial<MaintenanceOrderInsert>;

/* --------------------------------------------------------- vistas / consultas */

export interface OrderListRow {
  readonly id: Uuid;
  readonly doc_number: string | null;
  readonly order_type: OrderType;
  readonly status: OrderStatus;
  readonly performed_at: Timestamptz;
  readonly technician_name: string;
  readonly has_repair_items: boolean;
  readonly has_adjusted_items: boolean;
  readonly pdf_url: string | null;
  readonly client: Pick<Client, 'id' | 'name'>;
  readonly equipment: Pick<Equipment, 'id' | 'alias' | 'brand' | 'model' | 'serial_number'> | null;
}

export interface OrderFilters {
  search?: string;
  client_id?: Uuid;
  equipment_id?: Uuid;
  order_type?: OrderType;
  status?: OrderStatus;
  technician_id?: Uuid;
  from?: string;
  to?: string;
  only_repairs?: boolean;
}

export interface Page<T> {
  readonly rows: readonly T[];
  readonly total: number;
  readonly page: number;
  readonly pageSize: number;
}

export interface DashboardKpis {
  readonly orders_this_month: number;
  readonly drafts: number;
  readonly repair_alerts: number;
  readonly clients_active: number;
  readonly equipment_active: number;
}

/* ------------------------------------------------------------- borradores */

/** Autoguardado local antes de existir en Supabase. */
export interface OrderDraft {
  readonly local_id: string;
  order: MaintenanceOrderUpdate;
  readonly saved_at: Timestamptz;
  /** Pendiente de sincronizar por falta de señal. */
  readonly dirty: boolean;
}

/* ------------------------------------------------------------- utilidades */

export const isRepair = (e: ChecklistEntry): boolean => e.value === 'R';
export const isAdjusted = (e: ChecklistEntry): boolean => e.value === 'A';

export function flaggedItems(data: ChecklistData): Array<{
  group: string;
  item: string;
  entry: ChecklistEntry;
}> {
  const out: Array<{ group: string; item: string; entry: ChecklistEntry }> = [];
  for (const [group, section] of Object.entries(data)) {
    for (const [item, entry] of Object.entries(section)) {
      if (entry.value === 'R' || entry.value === 'A') out.push({ group, item, entry });
    }
  }
  return out;
}
