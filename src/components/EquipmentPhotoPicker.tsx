import { useEffect, useState } from 'react';

/** Tomar la foto con el celular o subir una ya tomada. Se guarda al pulsar Guardar. */
export default function EquipmentPhotoPicker({ file, onPick }: { file: File | null; onPick: (f: File | null) => void }) {
  const [preview, setPreview] = useState('');
  useEffect(() => {
    if (!file) return setPreview('');
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  const picker = (label: string, className: string, camera: boolean) => (
    <label className={`${className} cursor-pointer text-center`}>
      {label}
      <input type="file" accept="image/*" capture={camera ? 'environment' : undefined} className="sr-only"
        onChange={(e) => { onPick(e.target.files?.[0] ?? null); e.target.value = ''; }} />
    </label>
  );
  return (
    <div className="space-y-2 sm:col-span-2">
      <p className="text-sm font-medium">Foto del equipo</p>
      {preview && <img src={preview} alt="Foto elegida" className="h-56 w-full rounded-md bg-stone-100 object-contain" />}
      <div className="grid grid-cols-2 gap-2">
        {picker('Tomar foto', 'btn', true)}
        {picker('Subir foto', 'btn-2', false)}
      </div>
    </div>
  );
}
