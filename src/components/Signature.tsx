import { useRef, type PointerEvent } from 'react';

export default function Signature({ label, onChange }: { label: string; onChange: (b: Blob | null) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const point = (e: PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return [(e.clientX - r.left) * (e.currentTarget.width / r.width), (e.clientY - r.top) * (e.currentTarget.height / r.height)] as const;
  };
  return (
    <div>
      <div className="flex justify-between text-sm font-medium">
        <span>{label}</span>
        <button type="button" className="underline" onClick={() => {
          const c = ref.current!; c.getContext('2d')!.clearRect(0, 0, c.width, c.height); onChange(null);
        }}>Borrar</button>
      </div>
      <canvas ref={ref} width={600} height={200} className="w-full touch-none rounded-lg border border-stone-300 bg-white"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId); drawing.current = true;
          const x = e.currentTarget.getContext('2d')!; x.lineWidth = 3; x.lineCap = 'round'; x.beginPath(); x.moveTo(...point(e));
        }}
        onPointerMove={(e) => {
          if (!drawing.current) return;
          const x = e.currentTarget.getContext('2d')!; x.lineTo(...point(e)); x.stroke();
        }}
        onPointerUp={(e) => { drawing.current = false; e.currentTarget.toBlob(onChange, 'image/png'); }} />
    </div>
  );
}
