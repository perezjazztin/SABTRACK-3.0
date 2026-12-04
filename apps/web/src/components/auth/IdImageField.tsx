import { useEffect, useRef, useState } from 'react';
import { Camera, CreditCard, Upload } from 'lucide-react';
import { authFocus, authSecondaryButton } from './AuthShell';

interface IdImageFieldProps {
  side: 'front' | 'back';
  file: File | null;
  disabled: boolean;
  onFileChange: (file: File | null) => void;
  onCameraOpen: () => void;
}

export default function IdImageField({ side, file, disabled, onFileChange, onCameraOpen }: IdImageFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<{ file: File; url: string } | null>(null);
  const isFront = side === 'front';
  const title = isFront ? 'Front of ID' : 'Back of ID';

  useEffect(() => {
    if (!file || typeof URL.createObjectURL !== 'function') {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview({ file, url });
    return () => URL.revokeObjectURL(url);
  }, [file]);

  return (
    <fieldset disabled={disabled} className="min-w-0 rounded-xl border border-slate-200 px-3.5 pb-3.5">
      <legend className="px-1.5 text-sm font-semibold text-slate-800">
        {title} <span className="ml-1 text-xs font-medium text-slate-600">{isFront ? 'Required' : 'Optional'}</span>
      </legend>
      <input
        ref={inputRef}
        type="file"
        aria-label={`Upload ${title.toLowerCase()}`}
        data-testid={isFront ? 'id-upload-input' : 'id-upload-back-input'}
        accept="image/jpeg,image/png,image/webp"
        onChange={(event) => {
          const nextFile = event.currentTarget.files?.[0];
          if (nextFile) onFileChange(nextFile);
          event.currentTarget.value = '';
        }}
        hidden
      />
      <div className="relative mt-1 flex min-h-16 items-center gap-3 rounded-lg bg-emerald-50/70 p-3 text-sm text-slate-700">
        {file && preview?.file === file ? (
          // eslint-disable-next-line @next/next/no-img-element -- The preview uses a temporary browser object URL.
          <img src={preview.url} alt={`${title} preview`} className="h-16 w-24 shrink-0 rounded-md bg-white object-contain" />
        ) : (
          <CreditCard className="h-5 w-5 shrink-0 text-emerald-800" aria-hidden="true" />
        )}
        <span className="min-w-0 break-words">
          {file ? file.name : isFront ? 'Include your name and portrait.' : 'Add the back if it contains additional details.'}
        </span>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1">
        <button type="button" onClick={() => inputRef.current?.click()} className={`${authSecondaryButton} px-3`}>
          <Upload className="h-4 w-4" aria-hidden="true" />
          {file ? 'Replace file' : isFront ? 'Choose ID file' : 'Choose back file'}
        </button>
        <button type="button" onClick={onCameraOpen} className={`inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-emerald-800 hover:bg-emerald-50 disabled:opacity-60 ${authFocus}`}>
          <Camera className="h-4 w-4" aria-hidden="true" />
          {isFront ? 'Scan with camera' : 'Take back photo'}
        </button>
        {file && (
          <button
            type="button"
            aria-label={isFront ? 'Delete ID image' : 'Delete back ID image'}
            onClick={() => onFileChange(null)}
            className={`min-h-11 rounded-lg px-2 text-sm font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-60 ${authFocus}`}
          >
            Remove
          </button>
        )}
      </div>
    </fieldset>
  );
}
