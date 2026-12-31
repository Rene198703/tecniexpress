import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';

interface Props { label: string; value: Blob | null; saved?: boolean; onChange: (b: Blob | null) => void }

export default function Signature({ label, value, saved, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const preview = useMemo(() => (value ? URL.createObjectURL(value) : ''), [value]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  return (
    <div>
      <span className="text-sm font-semibold">{label}</span>
      <button type="button" onClick={() => setOpen(true)}
        className="mt-1 grid h-28 w-full place-items-center rounded-md border-2 border-dashed border-stone-300 bg-white">
        {preview ? <img src={preview} alt={label} className="h-24 object-contain" />
          : <span className="font-semibold text-brand">{saved ? 'Firmada. Tocar para cambiar' : 'Tocar para firmar'}</span>}
      </button>
      {open && <Pad label={label} onClose={() => setOpen(false)} onAccept={(b) => { onChange(b); setOpen(false); }} />}
    </div>
  );
}

/** Pantalla completa para firmar con el dedo. */
function Pad({ label, onClose, onAccept }: { label: string; onClose: () => void; onAccept: (b: Blob | null) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const [signed, setSigned] = useState(false);
  useEffect(() => {
    const c = ref.current!;
    c.width = c.clientWidth * 2; c.height = c.clientHeight * 2;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = ''; };
  }, []);
  const point = (e: PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return [(e.clientX - r.left) * (e.currentTarget.width / r.width), (e.clientY - r.top) * (e.currentTarget.height / r.height)] as const;
  };
  /** Guarda solo la zona dibujada, para que la firma se vea grande en el PDF. */
  const accept = () => {
    const c = ref.current!;
    const { data } = c.getContext('2d')!.getImageData(0, 0, c.width, c.height);
    let x0 = c.width, y0 = c.height, x1 = 0, y1 = 0;
    for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
      if (data[(y * c.width + x) * 4 + 3]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    }
    const out = document.createElement('canvas');
    out.width = x1 - x0 + 21; out.height = y1 - y0 + 21;
    out.getContext('2d')!.drawImage(c, x0, y0, x1 - x0 + 1, y1 - y0 + 1, 10, 10, x1 - x0 + 1, y1 - y0 + 1);
    out.toBlob(onAccept, 'image/png');
  };
  const clear = () => { const c = ref.current!; c.getContext('2d')!.clearRect(0, 0, c.width, c.height); setSigned(false); };
  return (
    <div role="dialog" aria-label={label} className="fixed inset-0 z-50 flex flex-col gap-3 bg-concrete p-3">
      <div className="flex items-center justify-between">
        <h2>{label}</h2>
        <button type="button" className="btn-2" onClick={onClose}>Cancelar</button>
      </div>
      <canvas ref={ref} className="min-h-0 w-full flex-1 touch-none rounded-lg border border-stone-300 bg-white"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId); drawing.current = true;
          const x = e.currentTarget.getContext('2d')!; x.lineWidth = 5; x.lineCap = 'round'; x.lineJoin = 'round';
          x.beginPath(); x.moveTo(...point(e));
        }}
        onPointerMove={(e) => {
          if (!drawing.current) return;
          const x = e.currentTarget.getContext('2d')!; x.lineTo(...point(e)); x.stroke(); setSigned(true);
        }}
        onPointerUp={() => { drawing.current = false; }}
        onPointerCancel={() => { drawing.current = false; }} />
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className="btn-2" onClick={clear}>Borrar</button>
        <button type="button" className="btn" disabled={!signed} onClick={accept}>Aceptar firma</button>
      </div>
    </div>
  );
}
