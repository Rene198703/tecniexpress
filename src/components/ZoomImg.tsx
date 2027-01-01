import { useEffect, useRef, useState } from 'react';

/** Foto que al tocarla se abre completa a pantalla entera. */
export default function ZoomImg({ src, alt, className }: { src?: string; alt: string; className: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (open) ref.current?.showModal(); }, [open]);
  return (
    <>
      <button type="button" className={`block shrink-0 cursor-zoom-in ${className.includes('w-full') ? 'w-full' : ''}`} aria-label="Ampliar foto" disabled={!src} onClick={() => setOpen(true)}>
        <img src={src} alt={alt} loading="lazy" className={className} />
      </button>
      {open && (
        <dialog ref={ref} onClose={() => setOpen(false)} onClick={() => setOpen(false)}
          className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none cursor-zoom-out bg-black/95 p-3">
          <img src={src} alt={alt} className="h-full w-full object-contain" />
          <button type="button" className="btn-2 absolute top-3 right-3">Cerrar</button>
        </dialog>
      )}
    </>
  );
}
