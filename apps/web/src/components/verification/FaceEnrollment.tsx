'use client';

import { useState, type FormEvent } from 'react';
import FaceCaptureModal from './FaceCaptureModal';
import { enrollResidentFace } from '@/lib/api-client';
import type { SupportedIdType } from '@/types/verification';

const idTypes: Record<SupportedIdType, string> = {
  PHILIPPINE_NATIONAL_ID: 'Philippine National ID',
  DRIVERS_LICENSE: "Driver's license",
  PASSPORT: 'Philippine passport',
  UMID: 'UMID',
};

const fieldClass = 'mt-1 block w-full rounded-lg border border-slate-300 bg-white p-2 text-sm';
const buttonClass = 'rounded-lg bg-emerald-800 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50';

export default function FaceEnrollment() {
  const [expanded, setExpanded] = useState(false);
  const [idType, setIdType] = useState<SupportedIdType>('PHILIPPINE_NATIONAL_ID');
  const [password, setPassword] = useState('');
  const [front, setFront] = useState<File>();
  const [back, setBack] = useState<File>();
  const [face, setFace] = useState<Blob>();
  const [cameraOpen, setCameraOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ message: string; error: boolean }>();

  function clearCapture() {
    setPassword('');
    setFront(undefined);
    setBack(undefined);
    setFace(undefined);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!front || !face || busy) return;
    setNotice(undefined);
    setBusy(true);
    try {
      const result = await enrollResidentFace(password, idType, front, face, back);
      clearCapture();
      setExpanded(false);
      setNotice({ message: result.message, error: false });
    } catch (error) {
      setNotice({ message: error instanceof Error ? error.message : 'Face setup failed. Please try again.', error: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-4 rounded-2xl border border-emerald-100 p-4">
      {notice && <p className="mb-3 text-sm" role={notice.error ? 'alert' : 'status'}>{notice.message}</p>}
      {expanded ? (
        <>
          <form onSubmit={handleSubmit} aria-label="Set up face login" className="space-y-3">
            <p className="text-sm text-slate-700">
              Use the same government ID you registered with and take a fresh selfie. SABTRACK uses the capture for future face sign-ins.
            </p>
            <fieldset disabled={busy} className="grid gap-3 sm:grid-cols-2">
              <label className="text-sm font-medium">
                Current password
                <input className={fieldClass} type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required />
              </label>
              <label className="text-sm font-medium">
                Government ID type
                <select className={fieldClass} value={idType} onChange={(event) => setIdType(event.target.value as SupportedIdType)}>
                  {Object.entries(idTypes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
              <label className="text-sm font-medium">
                Front of ID
                <input className={fieldClass} type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setFront(event.target.files?.[0])} required />
              </label>
              <label className="text-sm font-medium">
                Back of ID (optional)
                <input className={fieldClass} type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setBack(event.target.files?.[0])} />
              </label>
            </fieldset>
            <div className="flex flex-wrap items-center gap-3">
              <button type="button" disabled={busy} className="text-sm font-semibold text-emerald-800 underline" onClick={() => setCameraOpen(true)}>
                {face ? 'Retake selfie' : 'Capture selfie'}
              </button>
              <button type="submit" disabled={!face || busy} className={buttonClass}>
                {busy ? 'Verifying?' : 'Verify and save face'}
              </button>
              <button type="button" disabled={busy} className="text-sm text-slate-700" onClick={() => {
                clearCapture();
                setNotice(undefined);
                setExpanded(false);
              }}>Cancel</button>
            </div>
          </form>
          <FaceCaptureModal
            isOpen={cameraOpen}
            mode="login"
            onClose={() => setCameraOpen(false)}
            onCapture={(image) => {
              setFace(image);
              setCameraOpen(false);
            }}
          />
        </>
      ) : (
        <button type="button" className={buttonClass} onClick={() => {
          setNotice(undefined);
          setExpanded(true);
        }}>Set up face login</button>
      )}
    </div>
  );
}
