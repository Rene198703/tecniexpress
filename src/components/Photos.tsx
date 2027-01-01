import { useQuery } from '@tanstack/react-query';
import { isLegacyPath, signedUrl } from '../lib/data';
import type { OrderPhoto, PhotoPhase } from '../types/maintenance';
import ZoomImg from './ZoomImg';

interface Props {
  phase: PhotoPhase;
  title: string;
  photos: OrderPhoto[];
  busy: boolean;
  onAdd: (phase: PhotoPhase, files: FileList | null) => void;
  onChange: (photos: OrderPhoto[]) => void;
}

function Thumb({ path }: { path: string }) {
  const { data } = useQuery({ queryKey: ['thumb', path], enabled: !isLegacyPath(path), queryFn: () => signedUrl('order-photos', path) });
  return <ZoomImg src={data} alt="Foto" className="size-20 rounded-md bg-stone-200 object-cover" />;
}

export default function Photos({ phase, title, photos, busy, onAdd, onChange }: Props) {
  const picker = (label: string, className: string, camera: boolean) => (
    <label className={`${className} cursor-pointer text-center`}>
      {label}
      <input type="file" accept="image/*" capture={camera ? 'environment' : undefined} multiple={!camera} disabled={busy} className="sr-only"
        onChange={(e) => { onAdd(phase, e.target.files); e.target.value = ''; }} />
    </label>
  );
  return (
    <div className="card space-y-3">
      <h2>{title}</h2>
      <div className="grid grid-cols-2 gap-2">
        {picker('Tomar foto', 'btn', true)}
        {picker('Galería', 'btn-2', false)}
      </div>
      {busy && <p className="text-sm text-stone-500">Subiendo...</p>}
      {photos.map((p, i) => p.phase === phase && (
        <div key={p.path} className="flex gap-3">
          <Thumb path={p.path} />
          <div className="min-w-0 flex-1 space-y-1">
            <input className="input text-sm" placeholder="Pie de foto" value={p.caption ?? ''}
              onChange={(e) => onChange(photos.map((x, j) => (j === i ? { ...x, caption: e.target.value } : x)))} />
            <button type="button" className="text-sm font-semibold text-red-700" onClick={() => onChange(photos.filter((_, j) => j !== i))}>Quitar</button>
          </div>
        </div>
      ))}
    </div>
  );
}
