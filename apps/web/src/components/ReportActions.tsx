'use client';

import { useState, type FormEvent } from 'react';
import { Ellipsis, Archive, ArchiveRestore, TriangleAlert } from 'lucide-react';
import { ADMIN_BTN_PRIMARY, ADMIN_INPUT, ADMIN_SELECT, AdminModal } from '@/components/admin/AdminUI';
import { changeReportDisposition } from '@/lib/api-client';
import type { WasteReport } from '@/types/reports';

export function ReportActionMenu({ reportId, actions }: {
  reportId: number;
  actions: { label: string; onClick: () => void; destructive?: boolean }[];
}) {
  if (!actions.length) return null;
  return (
    <details
      className="relative"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.currentTarget.open = false;
          event.currentTarget.querySelector('summary')?.focus();
        }
      }}
    >
      <summary aria-label={`Actions for report #${reportId}`} className="grid h-9 w-9 cursor-pointer list-none place-items-center rounded-full border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 [&::-webkit-details-marker]:hidden">
        <Ellipsis className="h-5 w-5" aria-hidden="true" />
      </summary>
      <div className="absolute right-0 z-20 mt-1 w-44 rounded-xl border border-slate-200 bg-white p-1 shadow-lg">
        {actions.map(({ label, onClick, destructive }) => (
          <button
            key={label} type="button"
            onClick={(event) => { event.currentTarget.closest('details')?.removeAttribute('open'); onClick(); }}
            className={`block w-full rounded-lg px-3 py-2 text-left text-xs font-semibold ${destructive ? 'text-red-700 hover:bg-red-50' : 'text-slate-700 hover:bg-emerald-50'}`}
          >
            {label}
          </button>
        ))}
      </div>
    </details>
  );
}

const WITHDRAWAL_REASONS = [
  ['DUPLICATE', 'Duplicate submission'], ['INCORRECT_INFORMATION', 'Incorrect information'],
  ['ACCIDENTAL', 'Submitted by mistake'], ['NO_LONGER_APPLICABLE', 'Concern no longer applicable'], ['OTHER', 'Other reason'],
];
const ARCHIVE_REASONS = [
  ['INVALID', 'Invalid submission'], ['ACCIDENTAL', 'Accidental submission'],
  ['INAPPROPRIATE', 'Irrelevant or inappropriate content'], ['ADMINISTRATIVE_CORRECTION', 'Administrative correction'],
];
const ACTION_CONTENT = {
  withdraw: { title: 'Withdraw report', explanation: 'This removes the report from the review queue. Barangay administrators can still review its audit history.', icon: TriangleAlert },
  duplicate: { title: 'Mark as duplicate', explanation: 'This archives the duplicate and excludes it from incident analytics. You can link the original valid report.', icon: Archive },
  archive: { title: 'Archive report', explanation: 'This removes the report from the active queue. Reports archived for administrative correction remain in historical analytics.', icon: Archive },
  restore: { title: 'Restore report', explanation: 'This returns the report to the active list with its original status and audit history.', icon: ArchiveRestore },
};

export type ReportAction = keyof typeof ACTION_CONTENT;

export function ReportActionDialog({ report, action, onClose, onSaved }: {
  report: WasteReport;
  action: ReportAction;
  onClose: () => void;
  onSaved: (updated: WasteReport) => void;
}) {
  const [reason, setReason] = useState('');
  const [details, setDetails] = useState('');
  const [originalId, setOriginalId] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const { title, explanation, icon } = ACTION_CONTENT[action];
  const reasons = action === 'withdraw' ? WITHDRAWAL_REASONS : ARCHIVE_REASONS;
  const needsDetails = action === 'restore' || reason === 'OTHER';

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const updated = await changeReportDisposition(report.id, action === 'duplicate' ? 'archive' : action, {
        reason: action === 'restore' ? details.trim() : action === 'duplicate' ? 'DUPLICATE' : reason,
        details: action === 'restore' ? undefined : details.trim() || undefined,
        duplicate_of_id: action === 'duplicate' && originalId ? Number(originalId) : undefined,
      });
      onSaved(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The report could not be updated.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <AdminModal isOpen onClose={() => { if (!saving) onClose(); }} title={title} subtitle={`Report #${report.id} · ${report.title}`} icon={icon}>
      <form onSubmit={submit} className="space-y-4 text-sm">
        <p className="text-slate-600">{explanation}</p>
        {(action === 'withdraw' || action === 'archive') && (
          <label className="block space-y-1 font-semibold text-slate-700">
            <span>Reason</span>
            <select className={ADMIN_SELECT} value={reason} onChange={(event) => setReason(event.target.value)} required>
              <option value="">Select a reason</option>
              {reasons.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
        )}
        {action === 'duplicate' && (
          <label className="block space-y-1 font-semibold text-slate-700">
            <span>Original report ID (optional)</span>
            <input className={ADMIN_INPUT} type="number" min={1} step={1} value={originalId} onChange={(event) => setOriginalId(event.target.value)} />
          </label>
        )}
        <label className="block space-y-1 font-semibold text-slate-700">
          <span>{action === 'restore' ? 'Reason for restoration' : `Details${needsDetails ? '' : ' (optional)'}`}</span>
          <textarea className={ADMIN_INPUT} rows={3} required={needsDetails} maxLength={500} value={details} onChange={(event) => setDetails(event.target.value)} />
        </label>
        {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-red-800">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" onClick={onClose} disabled={saving} className="rounded-full border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700">Cancel</button>
          <button type="submit" disabled={saving || (needsDetails && !details.trim())} className={action === 'restore' ? ADMIN_BTN_PRIMARY : 'rounded-full bg-red-700 px-4 py-2 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-50'}>
            {saving ? 'Saving…' : title}
          </button>
        </div>
      </form>
    </AdminModal>
  );
}
