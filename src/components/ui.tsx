const PATHS = {
  home: 'M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10',
  orders: 'M8 4h8v3H8zM6 5H5v16h14V5h-1M8 12h8M8 16h5',
  clients: 'M4 21V5l8-2v18M12 9l8 2v10H3M7 8h2M7 12h2M7 16h2M15 14h2M15 18h2',
  users: 'M16 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2M9.5 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75',
  import: 'M12 3v12M7 10l5 5 5-5M4 21h16',
  out: 'M10 4H5v16h5M14 8l4 4-4 4M18 12H9',
  plus: 'M12 5v14M5 12h14',
} as const;

export const Icon = ({ name, className = 'size-5' }: { name: keyof typeof PATHS; className?: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <path d={PATHS[name]} />
  </svg>
);

export const Logo = ({ className = 'text-2xl' }: { className?: string }) => (
  <span className={`font-display font-bold tracking-tight ${className}`}>Tecni<span className="text-lime">Express</span></span>
);

const STATUS = { DRAFT: 'bg-amber-100 text-amber-900', COMPLETED: 'bg-green-100 text-green-900', VOIDED: 'bg-stone-200 text-stone-600' } as const;
const LABEL = { DRAFT: 'Borrador', COMPLETED: 'Cerrada', VOIDED: 'Anulada' } as const;

export const Status = ({ status, repair }: { status: keyof typeof STATUS; repair?: boolean }) => (
  <span className="inline-flex gap-1">
    <span className={`badge ${STATUS[status]}`}>{LABEL[status]}</span>
    {repair && <span className="badge bg-red-600 text-white">Reparar</span>}
  </span>
);
