'use client';

import { useCallback, useRef, useState, type FormEvent } from 'react';
import {
  AdminFeedbackBanner, AdminModal, ADMIN_BTN_PRIMARY, ADMIN_BTN_SECONDARY, ADMIN_INPUT, ADMIN_SURFACE,
} from '@/components/admin/AdminUI';
import { Pagination } from '@/components/ui/Pagination';
import { correctPointsAward, getPointsAward, getPointsAwards } from '@/lib/api-client';
import { useDebouncedSearch, usePagedListing } from '@/lib/pagination';
import type { PointsAwardDetail } from '@/types/gamification';

function signed(points: number) {
  return points.toLocaleString(undefined, { signDisplay: 'exceptZero' });
}

export function PointsAwards() {
  const [search, setSearch] = useState('');
  const term = useDebouncedSearch(search);
  const loadAwards = useCallback((page: number, size: number) => getPointsAwards(page, size, term), [term]);
  const listing = usePagedListing(loadAwards, term, 10);
  const [award, setAward] = useState<PointsAwardDetail | null>(null);
  const [opening, setOpening] = useState(false);
  const [action, setAction] = useState<'adjust' | 'revoke' | null>(null);
  const [entitlement, setEntitlement] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const request = useRef<{ key: string; id: string } | null>(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  async function openAward(id: number) {
    setOpening(true);
    setError('');
    setSuccess('');
    setAction(null);
    try {
      setAward(await getPointsAward(id));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setOpening(false);
    }
  }

  function beginCorrection(nextAction: 'adjust' | 'revoke') {
    setError('');
    setAction(nextAction);
    setEntitlement(String(award?.effective_award ?? ''));
    setReason('');
    request.current = null;
  }

  const target = action === 'revoke' ? 0 : Number(entitlement);
  const validTarget = action === 'revoke' || !!entitlement && Number.isInteger(target) && target >= 1
    && target <= (award?.max_entitlement ?? 0);
  const delta = target - (award?.effective_award ?? 0);
  const projected = (award?.available_balance ?? 0) + delta;
  const valid = validTarget && delta !== 0 && projected >= 0 && !!reason.trim();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!award || !action || !valid || submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError('');
    try {
      const payload = {
        action,
        corrected_entitlement: action === 'adjust' ? target : undefined,
        reason: reason.trim(),
        expected_correction_id: award.corrections.at(-1)?.id ?? null,
      };
      const key = JSON.stringify(payload);
      if (request.current?.key !== key) request.current = { key, id: crypto.randomUUID() };
      const result = await correctPointsAward(award.id, { ...payload, request_id: request.current.id });
      setSuccess(`Correction recorded (${signed(result.points)} pts).`);
      setAward(null);
      setAction(null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return (
    <section className={`${ADMIN_SURFACE} space-y-4 p-5`} aria-label="Points awards">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold text-emerald-950">Points awards</h2>
        <input aria-label="Search points awards" placeholder="Resident, activity or award ID"
          maxLength={200} className={ADMIN_INPUT} value={search} onChange={(event) => setSearch(event.target.value)} />
      </div>
      {!award && (error || listing.error) && <p role="alert" className="text-sm text-rose-700">{error || listing.error}</p>}
      {success && <AdminFeedbackBanner type="success" text={success} onDismiss={() => setSuccess('')} />}
      {listing.loading && !listing.data && <p role="status">Loading awards…</p>}
      {listing.data?.items.length === 0 && <p className="text-sm text-slate-600">No points awards found.</p>}
      <ul className="divide-y divide-slate-100">
        {listing.data?.items.map((row) => (
          <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
            <div className="min-w-0">
              <p className="font-semibold text-slate-900">{row.resident_name} · {row.description}</p>
              <p className="text-slate-600">Award #{row.id} · {signed(row.points)} pts · {new Date(row.created_at).toLocaleDateString()}</p>
            </div>
            <button type="button" className={ADMIN_BTN_SECONDARY} disabled={opening} onClick={() => void openAward(row.id)}>
              View award #{row.id}
            </button>
          </li>
        ))}
      </ul>
      <Pagination {...listing.controls} total={listing.data?.total ?? 0} label="awards" />

      {award && (
        <AdminModal isOpen onClose={() => { if (!busy) { setAward(null); setError(''); } }}
          title={action === 'adjust' ? 'Adjust Points' : action === 'revoke' ? 'Revoke Points' : `Award #${award.id}`}>
          <div className="space-y-4 text-sm">
            <p className="font-semibold text-slate-900">{award.resident_name} · {award.description}</p>
            <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-slate-700">
              <dt>Original award</dt><dd>{award.points} pts</dd>
              <dt>Current effective award</dt><dd>{award.effective_award} pts</dd>
              <dt>Available balance</dt><dd>{award.available_balance} pts</dd>
            </dl>
            {error && <p role="alert" className="text-rose-700">{error}</p>}
            {action ? (
              <form onSubmit={submit} className="space-y-4">
                {action === 'adjust' ? (
                  <label className="block font-semibold">
                    Corrected points entitlement (maximum {award.max_entitlement})
                    <input type="number" min={1} max={award.max_entitlement} required className={ADMIN_INPUT}
                      value={entitlement} onChange={(event) => setEntitlement(event.target.value)} disabled={busy} />
                  </label>
                ) : <p>The original award will remain in the ledger. Confirm to revoke the full remaining award.</p>}
                <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-slate-700">
                  <dt>{action === 'revoke' ? 'Revocation' : 'Adjustment'}</dt><dd>{validTarget ? `${signed(delta)} pts` : '—'}</dd>
                  <dt>Resulting available balance</dt><dd>{validTarget ? `${projected} pts` : '—'}</dd>
                </dl>
                {validTarget && projected < 0 && <p className="text-rose-700">Insufficient available SAB-Points. Further review is required.</p>}
                <label className="block font-semibold">
                  Reason (required)
                  <textarea rows={3} required maxLength={1000} className={ADMIN_INPUT}
                    value={reason} onChange={(event) => setReason(event.target.value)} disabled={busy} />
                </label>
                <div className="flex flex-wrap justify-end gap-2">
                  <button type="button" className={ADMIN_BTN_SECONDARY} disabled={busy}
                    onClick={() => { setAction(null); setError(''); }}>Cancel</button>
                  <button type="submit" className={ADMIN_BTN_PRIMARY} disabled={busy || !valid}>
                    {busy ? 'Processing…' : action === 'adjust' ? 'Confirm Adjustment' : 'Confirm Revocation'}
                  </button>
                </div>
              </form>
            ) : (
              <>
                <h3 className="font-bold text-emerald-950">Adjustment history</h3>
                {award.corrections.length === 0 ? <p>No corrections recorded.</p> : (
                  <ul className="space-y-3">
                    {award.corrections.map((row) => (
                      <li key={row.id} className="rounded-xl bg-slate-50 p-3">
                        <p className="font-semibold">
                          {row.transaction_type === 'POINTS_REVOCATION' ? 'Revocation' : 'Adjustment'} {signed(row.points)} pts
                          {' · '}{row.effective_award_before} → {row.corrected_entitlement} pts
                        </p>
                        <p className="break-words">{row.correction_reason}</p>
                        <p className="text-xs text-slate-600">{row.correction_actor_name} · {new Date(row.created_at).toLocaleString()}</p>
                      </li>
                    ))}
                  </ul>
                )}
                {award.effective_award > 0 && (
                  <div className="flex flex-wrap justify-end gap-2">
                    <button type="button" className={ADMIN_BTN_SECONDARY} onClick={() => beginCorrection('revoke')}>Revoke Points</button>
                    <button type="button" className={ADMIN_BTN_PRIMARY} onClick={() => beginCorrection('adjust')}>Adjust Points</button>
                  </div>
                )}
              </>
            )}
          </div>
        </AdminModal>
      )}
    </section>
  );
}
