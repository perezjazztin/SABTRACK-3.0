'use client';

import { useState } from 'react';
import { createPortal } from 'react-dom';
import { EvidenceThumbnail } from '@/components/EvidenceThumbnail';
import { PhotoZoomModal } from '@/components/PhotoZoomModal';
import { resolveImageUrl } from '@/lib/api-client';
import type { ClaimItem } from '@/types/gamification';

function proofUrl(claim: ClaimItem) {
  return resolveImageUrl(`/api/v1/gamification/claims/${claim.id}/evidence`);
}

export function ClaimEvidencePreview({ claim, open, onReady }: {
  claim: ClaimItem;
  open: () => void;
  onReady: (ready: boolean) => void;
}) {
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [attempt, setAttempt] = useState(0);

  if (!claim.evidence_url) return <p className="text-slate-500">No photographic evidence was submitted.</p>;
  return (
    <div className="space-y-1.5">
      <p className="font-semibold text-slate-700">Submitted photographic evidence</p>
      <div className="flex items-center gap-3">
        <div className="h-16 w-20 shrink-0 overflow-hidden rounded-xl border border-slate-200">
          <EvidenceThumbnail key={attempt} src={proofUrl(claim)} alt="Submitted evidence thumbnail"
            onLoad={() => { setStatus('ready'); onReady(true); }}
            onError={() => { setStatus('error'); onReady(false); }} />
        </div>
        <div className="space-y-1">
          {claim.evidence_is_demo && <p className="font-bold text-emerald-800">Demo Evidence</p>}
          {status === 'loading' && <p role="status" className="text-slate-500">Loading evidence photo…</p>}
          {status === 'error' && (
            <>
              <p role="status" className="text-rose-700">Evidence unavailable. Approval requires the submitted photo.</p>
              <button type="button" className="font-semibold text-emerald-700 hover:underline"
                onClick={() => { setAttempt((value) => value + 1); setStatus('loading'); }}>Retry evidence</button>
            </>
          )}
          <button type="button" className="block font-semibold text-emerald-700 hover:underline" onClick={open}>
            View Evidence Photo
          </button>
        </div>
      </div>
    </div>
  );
}

export function ClaimEvidenceViewer({ claim, close }: { claim: ClaimItem; close: () => void }) {
  return createPortal(
    <div className="relative z-[80]">
      <PhotoZoomModal isOpen onClose={close} imageUrl={proofUrl(claim)} title="Participation Evidence Photo"
        subtitle={claim.activity_title} sample={claim.evidence_is_demo} sampleLabel="Demo Evidence" />
    </div>,
    document.body,
  );
}
