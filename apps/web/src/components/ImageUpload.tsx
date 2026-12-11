'use client';

import React, { useState, useRef, useEffect } from 'react';
import { Camera, Upload, CheckCircle2, ShieldCheck } from 'lucide-react';
import { ApiClientError, uploadEvidencePhoto, resolveImageUrl } from '@/lib/api-client';
import { InlineSystemNotice } from '@/components/ui/SystemStates';

interface ImageUploadProps {
  value?: string;
  onChange: (url: string) => void;
  onUploadingChange?: (uploading: boolean) => void;
  label?: string;
  helperText?: string;
  disabled?: boolean;
  maxSizeMb?: number;
}

// Drag-and-drop file upload component validating file types and invoking the sanitized upload API.
export const ImageUpload: React.FC<ImageUploadProps> = ({
  value,
  onChange,
  onUploadingChange,
  label = 'Evidence Photo',
  maxSizeMb = 30,
  helperText,
  disabled = false,
}) => {
  // State tracking upload progress and client-side validation errors.
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [imgError, setImgError] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const uploadPending = useRef(false);

  useEffect(() => {
    setImgError(false);
  }, [value]);

  const displayHelperText =
    helperText ??
    `JPEG, PNG, or WebP up to ${maxSizeMb}MB. EXIF GPS telemetry is stripped automatically per RA 10173.`;

  const handleFileProcess = async (file: File) => {
    if (disabled || uploadPending.current) return;
    setError(null);

    // Validate MIME (allow empty MIME on mobile/drag-drop when filename has a supported image extension)
    const validTypes = new Set([
      'image/jpeg',
      'image/jpg',
      'image/png',
      'image/webp',
      'image/heic',
      'image/heif',
    ]);
    const mime = file.type.toLowerCase();
    const hasValidExt = /\.(jpe?g|png|webp|heic|heif)$/i.test(file.name);
    if (mime ? !validTypes.has(mime) : !hasValidExt) {
      setError('Unsupported file type. Please upload a JPEG, PNG, or WebP image.');
      return;
    }

    // Validate size
    if (file.size > maxSizeMb * 1024 * 1024) {
      setError(`File is too large. Maximum allowed size is ${maxSizeMb}MB.`);
      return;
    }

    uploadPending.current = true;
    setUploading(true);
    onUploadingChange?.(true);
    try {
      const result = await uploadEvidencePhoto(file);
      onChange(result.file_url);
    } catch (err: unknown) {
      const msg = err instanceof ApiClientError ? err.message : 'The photo could not be uploaded. Choose the file again to retry.';
      setError(msg);
    } finally {
      uploadPending.current = false;
      setUploading(false);
      onUploadingChange?.(false);
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.currentTarget.files?.[0];
    if (file) void handleFileProcess(file);
    e.currentTarget.value = '';
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (disabled || uploading) return;

    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFileProcess(e.dataTransfer.files[0]);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!disabled && !uploading) setDragActive(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
  };

  const handleRemove = () => {
    onChange('');
    setError(null);
    if (inputRef.current) {
      inputRef.current.value = '';
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <label className="text-xs font-semibold uppercase tracking-wider text-slate-700">
          {label}
        </label>
        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
          <ShieldCheck className="h-3 w-3" />
          RA 10173 Sanitized
        </span>
      </div>

      {value ? (
        <div className="relative rounded-lg border border-slate-200 bg-slate-50 p-2.5 transition-all">
          <div className="flex items-center gap-3">
            <div className="relative h-16 w-16 flex-shrink-0 overflow-hidden rounded-md border border-slate-300 bg-slate-200">
              {imgError ? (
                <div className="flex h-full w-full items-center justify-center text-[10px] font-medium text-slate-500">
                  Preview N/A
                </div>
              ) : (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={resolveImageUrl(value)}
                  alt="Uploaded evidence preview"
                  className="h-full w-full object-cover"
                  crossOrigin="use-credentials"
                  onError={() => setImgError(true)}
                />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-800">
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>Photo Uploaded & Sanitized</span>
              </div>
              <p className="truncate text-xs text-slate-500">{value}</p>
              <button
                type="button"
                onClick={handleRemove}
                disabled={disabled}
                className="mt-1 text-xs font-medium text-red-600 hover:text-red-700 hover:underline"
              >
                Remove or replace photo
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div
          onClick={() => {
            if (!disabled && !uploading) inputRef.current?.click();
          }}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`flex flex-col items-center justify-center rounded-lg border-2 border-dashed p-4 text-center cursor-pointer transition-all ${
            dragActive
              ? 'border-emerald-500 bg-emerald-50/50'
              : 'border-slate-300 bg-slate-50/60 hover:bg-slate-100/60'
          } ${disabled ? 'opacity-50 cursor-not-allowed' : ''}`}
        >
          <input
            ref={inputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.jpg,.jpeg,.png,.webp,.heic,.heif"
            capture="environment"
            className="hidden"
            onChange={handleInputChange}
            disabled={disabled || uploading}
          />

          <button
            type="button"
            disabled={disabled || uploading}
            aria-busy={uploading}
            onClick={(e) => {
              e.stopPropagation();
              inputRef.current?.click();
            }}
            className="mb-1 flex min-h-11 items-center gap-2 rounded-lg px-2 text-slate-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-700"
          >
            <Camera className="h-5 w-5 text-emerald-700" aria-hidden="true" />
            <Upload className="h-4 w-4 text-slate-600" aria-hidden="true" />
            <span className="text-xs font-medium">
              {uploading ? 'Sanitizing & Uploading...' : 'Click or drop photo here'}
            </span>
          </button>

          <p className="text-[11px] text-slate-500">{displayHelperText}</p>
        </div>
      )}

      {error && <InlineSystemNotice>{error}</InlineSystemNotice>}
    </div>
  );
};
