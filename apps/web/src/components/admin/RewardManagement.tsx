'use client';

import { useCallback, useState, type FormEvent } from 'react';
import {
  AdminConfirmDialog, AdminFeedbackBanner, AdminModal,
  ADMIN_BTN_PRIMARY, ADMIN_BTN_SECONDARY, ADMIN_INPUT, ADMIN_SURFACE,
} from '@/components/admin/AdminUI';
import { Pagination } from '@/components/ui/Pagination';
import { getManagedRewards, getRewardRedemptions, reviewRedemption, transitionReward, updateReward } from '@/lib/api-client';
import { asPagedItems, usePagedListing } from '@/lib/pagination';
import type { RedemptionRequest, RedemptionStatus, RewardItem, RewardUpdate } from '@/types/gamification';

function rewardStatus(reward: RewardItem) {
  if (reward.archived_at) return 'Archived';
  if (!reward.is_active) return 'Hidden';
  if (reward.stock_quantity === 0) return 'Out of Stock';
  if (reward.is_available === false) return 'Temporarily Unavailable';
  return 'Available';
}

function RewardEditor({ reward, onClose, onSaved }: {
  reward: RewardItem;
  onClose: () => void;
  onSaved: (reward: RewardItem) => void;
}) {
  const [name, setName] = useState(reward.name);
  const [description, setDescription] = useState(reward.description);
  const [price, setPrice] = useState(String(reward.points_required));
  const [stock, setStock] = useState(String(reward.stock_quantity));
  const [visibility, setVisibility] = useState(!reward.is_active ? 'hidden'
    : reward.is_available === false ? 'unavailable' : 'available');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !name.trim() || !description.trim()) return;
    const payload: RewardUpdate = {
      name: name.trim(), description: description.trim(), points_required: Number(price),
      is_active: visibility !== 'hidden',
      is_available: visibility === 'hidden' ? reward.is_available !== false : visibility === 'available',
    };
    if (Number(stock) !== reward.stock_quantity) {
      payload.stock_quantity = Number(stock);
      payload.expected_stock_quantity = reward.stock_quantity;
    }
    setBusy(true);
    setError('');
    try {
      onSaved(await updateReward(reward.id, payload));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AdminModal isOpen title="Edit reward" onClose={() => { if (!busy) onClose(); }}>
      <form onSubmit={submit} className="space-y-4 text-sm">
        {error && <p role="alert" className="text-rose-700">{error}</p>}
        <fieldset disabled={busy} className="space-y-3">
          <label className="block font-semibold">Reward name
            <input className={ADMIN_INPUT} required maxLength={150} value={name} onChange={(event) => setName(event.target.value)} />
          </label>
          <label className="block font-semibold">Description
            <textarea className={ADMIN_INPUT} rows={3} required maxLength={2000} value={description} onChange={(event) => setDescription(event.target.value)} />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block font-semibold">Points required
              <input className={ADMIN_INPUT} type="number" min={1} max={2147483647} required value={price} onChange={(event) => setPrice(event.target.value)} />
            </label>
            <label className="block font-semibold">Stock quantity
              <input className={ADMIN_INPUT} type="number" min={0} max={2147483646} required value={stock} onChange={(event) => setStock(event.target.value)} />
            </label>
          </div>
          <label className="block font-semibold">Catalog availability
            <select className={ADMIN_INPUT} value={visibility} onChange={(event) => setVisibility(event.target.value)}>
              <option value="available">Available when in stock</option>
              <option value="unavailable">Temporarily unavailable</option>
              <option value="hidden">Hidden</option>
            </select>
          </label>
        </fieldset>
        <div className="flex justify-end gap-2">
          <button type="button" className={ADMIN_BTN_SECONDARY} disabled={busy} onClick={onClose}>Cancel</button>
          <button type="submit" className={ADMIN_BTN_PRIMARY} disabled={busy || !name.trim() || !description.trim()}>
            {busy ? 'Saving…' : 'Save reward'}
          </button>
        </div>
      </form>
    </AdminModal>
  );
}

const VOUCHER_ACTIONS = { APPROVED: 'Approve', FULFILLED: 'Fulfill', CANCELLED: 'Cancel and refund' } as const;
type VoucherAction = keyof typeof VOUCHER_ACTIONS;

function RewardHistory({ reward, onClose, onReview }: { reward: RewardItem; onClose: () => void; onReview: () => void }) {
  const [status, setStatus] = useState<RedemptionStatus | ''>('');
  const [review, setReview] = useState<{ voucher: RedemptionRequest; status: VoucherAction } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const load = useCallback((page: number, size: number) => getRewardRedemptions(reward.id, page, size, status || undefined),
    [reward.id, status]);
  const history = usePagedListing(load, status, 10);

  async function confirm() {
    if (!review || busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await reviewRedemption(review.voucher.id, { status: review.status });
      setSuccess(`Voucher ${result.claim_code} updated.`);
      setReview(null);
      void history.refresh(true);
      onReview();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AdminModal isOpen title="Redemption history" subtitle={reward.name} maxWidthClass="max-w-2xl"
      onClose={() => { if (!busy) onClose(); }}>
      <div className="space-y-3 text-sm">
        {(error || history.error) && <p role="alert" className="text-rose-700">{error || history.error}</p>}
        {success && <p role="status" className="text-emerald-800">{success}</p>}
        {review ? (
          <div className="space-y-3">
            <p>{VOUCHER_ACTIONS[review.status]} voucher <strong>{review.voucher.claim_code}</strong>?</p>
            {review.status === 'CANCELLED' && <p>This will return {review.voucher.points_spent} points and release one stock unit.</p>}
            <div className="flex justify-end gap-2">
              <button type="button" className={ADMIN_BTN_SECONDARY} disabled={busy}
                onClick={() => { setReview(null); setError(''); }}>Back</button>
              <button type="button" className={ADMIN_BTN_PRIMARY} disabled={busy} onClick={() => void confirm()}>
                {busy ? 'Processing…' : VOUCHER_ACTIONS[review.status]}
              </button>
            </div>
          </div>
        ) : (
          <>
            <label className="block font-semibold">Voucher status
              <select className={ADMIN_INPUT} value={status} onChange={(event) => setStatus(event.target.value as RedemptionStatus | '')}>
                <option value="">All statuses</option>
                <option value="PENDING">Pending</option>
                <option value="APPROVED">Approved</option>
                <option value="FULFILLED">Fulfilled</option>
                <option value="CANCELLED">Cancelled</option>
              </select>
            </label>
            {history.loading && !history.data && <p role="status">Loading vouchers…</p>}
            {history.data?.items.length === 0 && <p>No matching redemptions.</p>}
            <ul className="divide-y divide-slate-100">
              {history.data?.items.map((voucher) => (
                <li key={voucher.id} className="space-y-2 py-3">
                  <p className="font-semibold">{voucher.reward_name} · {voucher.points_spent} pts</p>
                  <p>{voucher.resident_name} · {voucher.claim_code} · {voucher.status}</p>
                  <p className="text-xs text-slate-600">{new Date(voucher.created_at).toLocaleString()}</p>
                  {voucher.review_notes && <p className="break-words">{voucher.review_notes}</p>}
                  <div className="flex flex-wrap gap-2">
                    {(voucher.status === 'PENDING' ? (['APPROVED', 'CANCELLED'] as const)
                      : voucher.status === 'APPROVED' ? (['FULFILLED'] as const) : []).map((nextStatus) => (
                      <button key={nextStatus} type="button" className={ADMIN_BTN_SECONDARY}
                        onClick={() => { setReview({ voucher, status: nextStatus }); setSuccess(''); }}>
                        {VOUCHER_ACTIONS[nextStatus]}
                      </button>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
            <Pagination {...history.controls} total={history.data?.total ?? 0} label="vouchers" />
          </>
        )}
      </div>
    </AdminModal>
  );
}

export function RewardManagement() {
  const load = useCallback(async (page: number, size: number) => {
    const items = await getManagedRewards();
    const start = (page - 1) * size;
    return asPagedItems({ items: items.slice(start, start + size), total: items.length });
  }, []);
  const listing = usePagedListing(load, 'reward-management');
  const [editing, setEditing] = useState<RewardItem | null>(null);
  const [viewing, setViewing] = useState<RewardItem | null>(null);
  const [lifecycle, setLifecycle] = useState<{ reward: RewardItem; action: 'archive' | 'restore' } | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function changeLifecycle() {
    if (!lifecycle || busy) return;
    setBusy(true);
    try {
      const result = await transitionReward(lifecycle.reward.id, lifecycle.action);
      setFeedback({ type: 'success', text: `${result.name} ${lifecycle.action === 'archive' ? 'archived' : 'restored'}.` });
      void listing.refresh(true);
    } catch (err) {
      setFeedback({ type: 'error', text: (err as Error).message });
    } finally {
      setLifecycle(null);
      setBusy(false);
    }
  }

  return (
    <section className={`${ADMIN_SURFACE} space-y-4 p-5`} aria-label="Reward management">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold text-emerald-950">Reward management</h2>
        <button type="button" className={ADMIN_BTN_SECONDARY} onClick={() => void listing.refresh()}>Refresh rewards</button>
      </div>
      {feedback && <AdminFeedbackBanner {...feedback} onDismiss={() => setFeedback(null)} />}
      {listing.error && <p role="alert" className="text-sm text-rose-700">{listing.error}</p>}
      {listing.loading && !listing.data && <p role="status">Loading rewards…</p>}
      {listing.data?.items.length === 0 && <p className="text-sm text-slate-600">No rewards found.</p>}
      <ul className="divide-y divide-slate-100">
        {listing.data?.items.map((reward) => (
          <li key={reward.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
            <div>
              <p className="font-semibold text-slate-900">{reward.name}</p>
              <p className="text-slate-600">{rewardStatus(reward)} · {reward.stock_quantity} in stock · {reward.points_required} pts</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {!reward.archived_at && <button type="button" className={ADMIN_BTN_SECONDARY} onClick={() => setEditing(reward)}>Edit reward</button>}
              <button type="button" className={ADMIN_BTN_SECONDARY}
                onClick={() => setLifecycle({ reward, action: reward.archived_at ? 'restore' : 'archive' })}>
                {reward.archived_at ? 'Restore reward' : 'Archive reward'}
              </button>
              <button type="button" className={ADMIN_BTN_SECONDARY} onClick={() => setViewing(reward)}>Redemption history</button>
            </div>
          </li>
        ))}
      </ul>
      <Pagination {...listing.controls} total={listing.data?.total ?? 0} label="rewards" />
      {editing && <RewardEditor reward={editing} onClose={() => setEditing(null)} onSaved={(reward) => {
        setEditing(null);
        setFeedback({ type: 'success', text: `${reward.name} updated.` });
        void listing.refresh(true);
      }} />}
      {viewing && <RewardHistory reward={viewing} onClose={() => setViewing(null)} onReview={() => void listing.refresh(true)} />}
      {lifecycle && (
        <AdminConfirmDialog isOpen busy={busy} title={lifecycle.action === 'archive' ? 'Archive reward' : 'Restore reward'}
          message={lifecycle.action === 'archive'
            ? 'This reward will no longer be available for new redemptions. Previous redemption records will remain preserved.'
            : 'This reward will return to its previous catalog visibility and availability settings. Redemption requires available stock.'}
          confirmLabel={lifecycle.action === 'archive' ? 'Archive reward' : 'Restore reward'}
          onCancel={() => { if (!busy) setLifecycle(null); }} onConfirm={() => void changeLifecycle()} />
      )}
    </section>
  );
}
