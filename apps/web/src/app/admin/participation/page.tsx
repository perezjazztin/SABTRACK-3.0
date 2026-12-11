'use client';

import { Pagination } from '@/components/ui/Pagination';
import { asPagedItems, useDebouncedSearch, useLocalPagination, usePagedListing } from '@/lib/pagination';
import React, { useState, useEffect, useCallback, useMemo, Suspense } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { getPersonnelBasePath } from '@/lib/portal-routes';
import { useRealtimeSync } from '@/lib/use-realtime-sync';
import {
  Award,
  CheckCircle2,
  Plus,
  RefreshCw,
  Calendar,
  MapPin,
  Clock,
  Camera,
  ShieldCheck,
  Sparkles,
  Search,
} from 'lucide-react';
import { ProtectedRoute } from '@/components/ProtectedRoute';
import { ClaimEvidencePreview, ClaimEvidenceViewer } from '@/components/ClaimEvidence';
import { PointsAwards } from '@/components/admin/PointsAwards';
import { RewardManagement } from '@/components/admin/RewardManagement';
import { useOptionalAuth } from '@/lib/auth-context';
import { PortalNavigationSkeleton, SkeletonTableRows } from '@/components/ui/SystemStates';
import {
  getAllClaims,
  getInitiatives,
  createInitiative,
  reviewClaim,
} from '@/lib/api-client';
import { useOptionalNotifications } from '@/lib/notification-context';
import { MarkAllReadButton, UnreadDotPill } from '@/components/dashboard/UnreadControls';
import {
  AdminPageHeader,
  AdminKpiCard,
  AdminFeedbackBanner,
  AdminModal,
  ADMIN_SURFACE,
  ADMIN_SURFACE_INTERACTIVE,
  ADMIN_INPUT,
  ADMIN_BTN_PRIMARY,
  ADMIN_BTN_LIME,
  ADMIN_BTN_SECONDARY,
  ADMIN_BTN_GHOST_LIGHT,
  ADMIN_TH,
  ADMIN_DISPLAY,
} from '@/components/admin/AdminUI';
import {
  ClaimItem,
  InitiativeItem,
  InitiativeCreatePayload,
  ClaimReviewPayload,
} from '@/types/gamification';

function AdminParticipationContent() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const basePath = getPersonnelBasePath(pathname);
  const { isEntityUnread, markEntityRead } = useOptionalNotifications();
  const isAdmin = useOptionalAuth()?.user?.role === 'BARANGAY_ADMIN';
  const [management, setManagement] = useState<'awards' | 'rewards' | null>(null);

  const [initiatives, setInitiatives] = useState<InitiativeItem[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>('PENDING');
  const [searchQuery, setSearchQuery] = useState('');
  const [initiativeError, setInitiativeError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const queryStatus = searchParams?.get('status');
  const queryTab = searchParams?.get('tab');

  useEffect(() => {
    if (queryStatus) {
      setStatusFilter(queryStatus.toUpperCase());
    }
    if (queryTab === 'initiatives') {
      const el = document.getElementById('initiatives-section');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth' });
      }
    }
  }, [queryStatus, queryTab]);

  const handleStatusFilterChange = (status: string) => {
    setStatusFilter(status);
    router.replace(`${basePath}/participation?status=${status}`, { scroll: false });
  };

  // Review modal
  const [selectedClaim, setSelectedClaim] = useState<ClaimItem | null>(null);
  const [proof, setProof] = useState<ClaimItem | null>(null);
  const [evidenceReady, setEvidenceReady] = useState(false);
  const [reviewNotes, setReviewNotes] = useState('');
  const [customPoints, setCustomPoints] = useState<number>(25);
  const [reviewing, setReviewing] = useState(false);

  // Create initiative modal
  const [showInitModal, setShowInitModal] = useState(false);
  const [initForm, setInitForm] = useState<InitiativeCreatePayload>({
    title: '',
    description: '',
    points_reward: 50,
    event_date: '',
    location: '',
  });
  const [creatingInit, setCreatingInit] = useState(false);

  const showToast = (type: 'success' | 'error', text: string) => {
    setFeedback({ type, text });
    if (type === 'success') {
      setTimeout(() => setFeedback(null), 5000);
    }
  };

  const search = useDebouncedSearch(searchQuery);
  const loadClaims = useCallback(async (page: number, pageSize: number) => asPagedItems(await getAllClaims(
    statusFilter === 'ALL' ? undefined : statusFilter,
    { page, pageSize, search: search || undefined },
  )), [statusFilter, search]);
  const { data, loading, error: claimError, refresh: refreshClaims, clearError, controls } = usePagedListing(
    loadClaims, JSON.stringify([statusFilter, search]), 20,
  );
  const claims = data?.items ?? [];
  const error = claimError || initiativeError;
  const initiativePage = useLocalPagination(initiatives);

  const loadInitiatives = useCallback(async () => {
    try {
      setInitiatives(await getInitiatives());
      setInitiativeError(null);
    } catch {
      setInitiativeError('Failed to fetch initiatives.');
    }
  }, []);
  useEffect(() => { void loadInitiatives(); }, [loadInitiatives]);
  useRealtimeSync(() => refreshClaims(true), { entity: 'claims' });
  useRealtimeSync(loadInitiatives, { entity: 'initiatives' });

  const handleOpenReview = (claim: ClaimItem) => {
    setSelectedClaim(claim);
    setEvidenceReady(false);
    setReviewNotes('');
    setCustomPoints(claim.activity_type === 'SEGREGATION' ? 25 : claim.points_requested);
    void markEntityRead('claim', claim.id);
  };

  const handleReviewDecision = async (status: 'APPROVED' | 'REJECTED') => {
    if (!selectedClaim || (status === 'APPROVED' && selectedClaim.evidence_url && !evidenceReady)) return;
    setReviewing(true);
    try {
      const payload: ClaimReviewPayload = {
        status,
        review_notes: reviewNotes.trim() || undefined,
        ...(status === 'APPROVED' && selectedClaim.activity_type !== 'SEGREGATION'
          ? { points_awarded: customPoints }
          : {}),
      };
      await reviewClaim(selectedClaim.id, payload);
      setSelectedClaim(null);
      showToast(
        'success',
        status === 'APPROVED'
          ? 'Participation claim approved and SAB-Points issued.'
          : 'Participation claim marked as rejected.'
      );
      await refreshClaims();
    } catch (err: unknown) {
      showToast('error', (err as Error).message || 'Failed to review claim.');
    } finally {
      setReviewing(false);
    }
  };

  const handleCreateInitiative = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingInit(true);
    try {
      await createInitiative(initForm);
      setShowInitModal(false);
      setInitForm({
        title: '',
        description: '',
        points_reward: 50,
        event_date: '',
        location: '',
      });
      showToast('success', 'Community clean-up initiative published.');
      await loadInitiatives();
    } catch (err: unknown) {
      showToast('error', (err as Error).message || 'Failed to create initiative.');
    } finally {
      setCreatingInit(false);
    }
  };

  const filteredClaims = claims;
  const totalClaims = data?.total ?? 0;
  const pendingCount = data?.counts?.PENDING ?? claims.filter((claim) => claim.status === 'PENDING').length;
  const approvedCount = data?.counts?.APPROVED ?? claims.filter((claim) => claim.status === 'APPROVED').length;
  const activeInitiativesCount = useMemo(
    () => initiatives.filter((i) => i.is_active).length,
    [initiatives]
  );

  return (
    <ProtectedRoute
      requiredRole={['BARANGAY_STAFF', 'BARANGAY_ADMIN']}
      requiredPermission="participation:review"
      moduleName="SAB-Points Verification & Cleanliness Initiatives"
    >
      <div className="space-y-6">
        <AdminPageHeader
          badge="Civic Engagement & Rewards"
          subtitleTag="RA 9003 Compliance"
          title="SAB-Points Verification & Cleanliness Initiatives"
          description="Verify resident participation claims with attached evidence, issue tamper-proof SAB-Points, and organize community clean-up drives."
          icon={Award}
          actions={
            <>
              <MarkAllReadButton module="participation" />
              {isAdmin && (
                <>
                  <button type="button" className={ADMIN_BTN_GHOST_LIGHT} aria-pressed={management === 'awards'}
                    onClick={() => setManagement(management === 'awards' ? null : 'awards')}>Points Awards</button>
                  <button type="button" className={ADMIN_BTN_GHOST_LIGHT} aria-pressed={management === 'rewards'}
                    onClick={() => setManagement(management === 'rewards' ? null : 'rewards')}>Manage Rewards</button>
                </>
              )}
              <button
                type="button"
                onClick={() => { void refreshClaims(); void loadInitiatives(); }}
                disabled={loading}
                className={ADMIN_BTN_GHOST_LIGHT}
                title="Refresh claims and campaigns"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
              <button
                type="button"
                onClick={() => setShowInitModal(true)}
                className={ADMIN_BTN_LIME}
              >
                <Plus className="h-4 w-4" />
                New Initiative
              </button>
            </>
          }
        />

        {isAdmin && management === 'awards' && <PointsAwards />}
        {isAdmin && management === 'rewards' && <RewardManagement />}

        {feedback && (
          <AdminFeedbackBanner
            type={feedback.type}
            text={feedback.text}
            onDismiss={() => setFeedback(null)}
          />
        )}

        {error && (
          <AdminFeedbackBanner
            type="error"
            text={error}
            onDismiss={() => { clearError(); setInitiativeError(null); }}
          />
        )}

        {/* KPI Cards */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <AdminKpiCard
            label="Pending Verification"
            value={pendingCount}
            hint={statusFilter === 'PENDING' ? 'In active review queue' : 'Pending within selection'}
            icon={Clock}
            tone={pendingCount > 0 ? 'amber' : 'slate'}
            pulseDot={pendingCount > 0}
          />
          <AdminKpiCard
            label="Approved Claims"
            value={approvedCount}
            hint="Ledger credits issued"
            icon={CheckCircle2}
            tone="emerald"
          />
          <AdminKpiCard
            label="Filtered Claims"
            value={totalClaims}
            hint={`View: ${statusFilter}`}
            icon={ShieldCheck}
            tone="sky"
          />
          <AdminKpiCard
            label="Community Drives"
            value={initiatives.length}
            hint={`${activeInitiativesCount} active campaigns`}
            icon={Sparkles}
            tone="emerald"
          />
        </div>

        {/* Claims Queue Table */}
        <section className={`${ADMIN_SURFACE} overflow-hidden`}>
          <div className="flex flex-col gap-4 border-b border-emerald-950/10 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                <ShieldCheck className="h-4.5 w-4.5" />
              </div>
              <div>
                <h2 className={`${ADMIN_DISPLAY} text-base font-extrabold text-emerald-950`}>
                  Resident Participation Claims Queue
                </h2>
                <p className="text-xs text-slate-500">
                  {totalClaims} matching claim{totalClaims === 1 ? '' : 's'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative min-w-[200px] flex-1 sm:flex-initial">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery} maxLength={200}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search resident or activity..."
                  aria-label="Search participation claims"
                  className={`${ADMIN_INPUT} py-2 pl-10 pr-3 text-xs`}
                />
              </div>

              <div className="inline-flex flex-wrap rounded-xl bg-slate-100 p-1">
                {['PENDING', 'APPROVED', 'REJECTED', 'ALL'].map((status) => (
                  <button
                    key={status}
                    type="button"
                    onClick={() => handleStatusFilterChange(status)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-all ${
                      statusFilter === status
                        ? 'bg-emerald-700 text-white shadow-sm'
                        : 'text-slate-600 hover:text-emerald-900'
                    }`}
                  >
                    {status}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-emerald-900/10 bg-[#f0f7f2]">
                  <th className={ADMIN_TH}>Resident</th>
                  <th className={ADMIN_TH}>Civic Action Title</th>
                  <th className={ADMIN_TH}>Claim Type</th>
                  <th className={ADMIN_TH}>Award / Requested</th>
                  <th className={ADMIN_TH}>Evidence</th>
                  <th className={ADMIN_TH}>Status</th>
                  <th className={`${ADMIN_TH} text-right`}>Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {loading && claims.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="p-0">
                      <SkeletonTableRows rows={4} columns={7} />
                    </td>
                  </tr>
                ) : filteredClaims.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-6 py-12 text-center text-slate-500">
                      No claims found matching status filter &ldquo;{statusFilter}&rdquo;.
                    </td>
                  </tr>
                ) : (
                  filteredClaims.map((claim) => {
                    const unread = isEntityUnread('claim', claim.id);
                    return (
                      <tr
                        key={claim.id}
                        className={`transition-colors hover:bg-emerald-50/40 ${
                          unread ? 'bg-[#f6fee8]' : ''
                        }`}
                      >
                        <td className="px-4 py-3.5 font-semibold text-slate-900">
                          <div className="flex items-center gap-2">
                            <span>{claim.resident_name}</span>
                            {unread && <UnreadDotPill label="New" />}
                          </div>
                        </td>
                        <td className="max-w-xs px-4 py-3.5">
                          <div className="truncate font-bold text-slate-800">
                            {claim.activity_title}
                          </div>
                          <div className="truncate text-[11px] text-slate-500">
                            {claim.description}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 font-semibold text-slate-700">
                          <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-700">
                            {claim.activity_type ?? 'OTHER'}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 font-bold text-emerald-800">
                          {claim.activity_type === 'SEGREGATION'
                            ? '25 pts fixed'
                            : `+${claim.points_requested} pts`}
                        </td>
                        <td className="px-4 py-3.5">
                          {claim.evidence_url ? (
                            <button
                              type="button"
                              onClick={() => {
                                setProof(claim);
                                if (unread) void markEntityRead('claim', claim.id);
                              }}
                              className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:underline"
                            >
                              <span>View Proof</span>
                              <Camera className="h-3 w-3" />
                            </button>
                          ) : (
                            <span className="text-slate-400">None attached</span>
                          )}
                        </td>
                        <td className="px-4 py-3.5">
                          <span
                            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                              claim.status === 'APPROVED'
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                : claim.status === 'REJECTED'
                                ? 'border-rose-200 bg-rose-50 text-rose-800'
                                : 'border-amber-200 bg-amber-50 text-amber-800'
                            }`}
                          >
                            {claim.status}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            {unread && claim.status !== 'PENDING' && (
                              <button
                                type="button"
                                onClick={() => void markEntityRead('claim', claim.id)}
                                className="rounded-full border border-emerald-700/20 bg-emerald-50 px-2.5 py-1 text-[10px] font-bold text-emerald-900 hover:bg-[#b6f23a]/35"
                              >
                                Mark read
                              </button>
                            )}
                            {claim.status === 'PENDING' ? (
                              <button
                                type="button"
                                onClick={() => handleOpenReview(claim)}
                                className="rounded-xl bg-emerald-700 px-3.5 py-1.5 text-xs font-bold text-white shadow-sm transition-colors hover:bg-emerald-800"
                              >
                                Review
                              </button>
                            ) : (
                              <span className="text-[11px] font-medium text-slate-500">
                                Reviewed ({claim.reviewed_by_name || 'Staff'})
                              </span>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
            <div className="p-3"><Pagination {...controls} total={totalClaims} label="claims" /></div>
          </div>
        </section>

        {/* Active Community Participation Initiatives */}
        <section id="initiatives-section" className="space-y-4">
          <div className={`${ADMIN_SURFACE} p-5 sm:p-6`}>
            <div className="flex flex-col gap-3 border-b border-emerald-950/10 pb-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1">
                <h2
                  className={`${ADMIN_DISPLAY} flex items-center gap-2 text-lg font-extrabold text-emerald-950`}
                >
                  <Sparkles className="h-5 w-5 text-emerald-700" />
                  Community Participation Activities &amp; Clean-Up Campaigns ({initiatives.length})
                </h2>
                <p className="text-xs text-slate-500">
                  Scheduled environmental initiatives, tree planting drives, and zero-waste community actions eligible for SAB-Points.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowInitModal(true)}
                className={ADMIN_BTN_PRIMARY}
              >
                <Plus className="h-4 w-4" />
                Add Activity
              </button>
            </div>

            {initiatives.length === 0 ? (
              <div className="mt-5 rounded-2xl border border-dashed border-emerald-900/15 bg-emerald-50/40 p-8 text-center">
                <p className="text-sm font-bold text-emerald-950">
                  No community initiatives posted yet
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Create a clean-up drive or environmental campaign to invite resident participation.
                </p>
              </div>
            ) : (
              <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                {initiativePage.items.map((init) => {
                  const matchingClaims = claims.filter((c) => c.initiative_id === init.id);
                  const pendingMatching = matchingClaims.filter(
                    (c) => c.status === 'PENDING'
                  ).length;
                  const unread = isEntityUnread('initiative', init.id);

                  return (
                    <div
                      key={init.id}
                      onClick={() => unread && void markEntityRead('initiative', init.id)}
                      className={`${ADMIN_SURFACE_INTERACTIVE} flex flex-col justify-between space-y-3 rounded-2xl bg-slate-50/70 p-5 ${
                        unread ? 'cursor-pointer ring-2 ring-[#b6f23a]/70' : ''
                      }`}
                    >
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                              +{init.points_reward} SAB-Points
                            </span>
                            {unread && <UnreadDotPill label="New" />}
                          </div>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                              init.is_active
                                ? 'bg-emerald-100/80 text-emerald-900'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {init.is_active ? 'Active' : 'Closed'}
                          </span>
                        </div>

                        <h3 className="text-sm font-bold leading-snug text-slate-900">
                          {init.title}
                        </h3>
                        <p className="line-clamp-2 text-xs leading-relaxed text-slate-600">
                          {init.description}
                        </p>
                      </div>

                      <div className="space-y-1.5 border-t border-slate-200/70 pt-3 text-[11px] text-slate-500">
                        <div className="flex items-center gap-1.5">
                          <Calendar className="h-3.5 w-3.5 flex-shrink-0 text-emerald-700" />
                          <span className="font-semibold text-slate-700">{init.event_date}</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <MapPin className="h-3.5 w-3.5 flex-shrink-0 text-emerald-700" />
                          <span className="truncate">{init.location}</span>
                        </div>
                        {matchingClaims.length > 0 && (
                          <div className="pt-1 text-[11px] font-bold text-emerald-700">
                            {matchingClaims.length} participant claim
                            {matchingClaims.length > 1 ? 's' : ''} ({pendingMatching} pending
                            verification)
                          </div>
                        )}
                        {unread && (
                          <div className="flex justify-end pt-1">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void markEntityRead('initiative', init.id);
                              }}
                              className="rounded-full border border-emerald-700/20 bg-emerald-50 px-2.5 py-0.5 text-[10px] font-bold text-emerald-900 hover:bg-[#b6f23a]/35"
                            >
                              Mark read
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        <Pagination {...initiativePage.controls} total={initiatives.length} label="initiatives" />

        {/* Modal: Review Claim */}
        <AdminModal
          isOpen={Boolean(selectedClaim)}
          onClose={() => { if (!proof) setSelectedClaim(null); }}
          title={selectedClaim ? `Verify Participation Claim #${selectedClaim.id}` : ''}
          subtitle="Validate resident evidence and approve or reject SAB-Points issuance."
          icon={ShieldCheck}
          titleId="claim-review-title"
          maxWidthClass="max-w-lg"
        >
          {selectedClaim && (
            <div className="space-y-4 text-xs">
              <div className="space-y-2 rounded-2xl border border-slate-200/80 bg-slate-50/80 p-4">
                <div>
                  <span className="text-slate-500">Resident: </span>
                  <span className="font-bold text-slate-900">{selectedClaim.resident_name}</span>
                </div>
                <div>
                  <span className="text-slate-500">Action: </span>
                  <span className="font-bold text-slate-900">{selectedClaim.activity_title}</span>
                </div>
                <div>
                  <span className="text-slate-500">Claim Type: </span>
                  <span className="font-bold text-slate-900">
                    {selectedClaim.activity_type ?? 'OTHER'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500">Description: </span>
                  <p className="mt-0.5 text-slate-700">{selectedClaim.description}</p>
                </div>
                <ClaimEvidencePreview key={selectedClaim.id} claim={selectedClaim}
                  open={() => setProof(selectedClaim)} onReady={setEvidenceReady} />
              </div>

              {selectedClaim.activity_type === 'SEGREGATION' ? (
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3.5">
                  <p className="font-bold text-emerald-950">Fixed 25-point award</p>
                  <p className="mt-1 text-slate-700">
                    Approved segregation claims receive 25 points; custom awards are not available.
                  </p>
                </div>
              ) : (
                <div>
                  <label
                    htmlFor="claim-points-input"
                    className="mb-1.5 block font-bold text-slate-700"
                  >
                    Points to Award upon Approval
                  </label>
                  <input
                    id="claim-points-input"
                    type="number"
                    value={customPoints}
                    onChange={(e) => setCustomPoints(Number(e.target.value))}
                    min={1}
                    max={500}
                    className={ADMIN_INPUT}
                  />
                </div>
              )}

              <div>
                <label
                  htmlFor="claim-notes-input"
                  className="mb-1.5 block font-bold text-slate-700"
                >
                  Official Verification Remarks / Justification
                </label>
                <textarea
                  id="claim-notes-input"
                  rows={3}
                  value={reviewNotes}
                  onChange={(e) => setReviewNotes(e.target.value)}
                  placeholder="e.g. Verified with clean-up drive roll-call list..."
                  className={ADMIN_INPUT}
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => handleReviewDecision('REJECTED')}
                  disabled={reviewing}
                  className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-bold text-rose-700 transition-colors hover:bg-rose-100 disabled:opacity-50"
                >
                  Reject Claim
                </button>
                <button
                  type="button"
                  onClick={() => handleReviewDecision('APPROVED')}
                  disabled={reviewing || Boolean(selectedClaim.evidence_url && !evidenceReady)}
                  className={ADMIN_BTN_PRIMARY}
                >
                  {reviewing ? 'Processing...' : 'Approve & Issue Points'}
                </button>
              </div>
            </div>
          )}
        </AdminModal>
        {proof && <ClaimEvidenceViewer claim={proof} close={() => setProof(null)} />}

        {/* Modal: Create Initiative */}
        <AdminModal
          isOpen={showInitModal}
          onClose={() => setShowInitModal(false)}
          title="Create Clean-up Drive or Campaign"
          subtitle="Publish a community activity where residents can earn SAB-Points."
          icon={Sparkles}
        >
          <form onSubmit={handleCreateInitiative} className="space-y-4 text-xs">
            <div>
              <label className="mb-1.5 block font-bold uppercase tracking-wider text-slate-600">
                Initiative Title
              </label>
              <input
                type="text"
                value={initForm.title}
                onChange={(e) => setInitForm({ ...initForm, title: e.target.value })}
                placeholder="e.g. Barangay Sabang Riverbank Clean-Up Drive"
                className={ADMIN_INPUT}
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1.5 block font-bold uppercase tracking-wider text-slate-600">
                  Points Reward
                </label>
                <input
                  type="number"
                  value={initForm.points_reward}
                  onChange={(e) =>
                    setInitForm({ ...initForm, points_reward: Number(e.target.value) })
                  }
                  min={5}
                  max={500}
                  className={ADMIN_INPUT}
                  required
                />
              </div>
              <div>
                <label className="mb-1.5 block font-bold uppercase tracking-wider text-slate-600">
                  Event Date / Window
                </label>
                <input
                  type="text"
                  value={initForm.event_date}
                  onChange={(e) => setInitForm({ ...initForm, event_date: e.target.value })}
                  placeholder="e.g. Oct 12, 2026 · 7 AM"
                  className={ADMIN_INPUT}
                  required
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block font-bold uppercase tracking-wider text-slate-600">
                Location / Meeting Point
              </label>
              <input
                type="text"
                value={initForm.location}
                onChange={(e) => setInitForm({ ...initForm, location: e.target.value })}
                placeholder="e.g. Barangay Sabang Covered Court"
                className={ADMIN_INPUT}
                required
              />
            </div>

            <div>
              <label className="mb-1.5 block font-bold uppercase tracking-wider text-slate-600">
                Campaign Description
              </label>
              <textarea
                rows={3}
                value={initForm.description}
                onChange={(e) => setInitForm({ ...initForm, description: e.target.value })}
                placeholder="Describe participation mechanics, gear to bring, and proof requirements..."
                className={ADMIN_INPUT}
                required
              />
            </div>

            <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={() => setShowInitModal(false)}
                className={ADMIN_BTN_SECONDARY}
              >
                Cancel
              </button>
              <button type="submit" disabled={creatingInit} className={ADMIN_BTN_PRIMARY}>
                {creatingInit ? 'Creating...' : 'Publish Campaign'}
              </button>
            </div>
          </form>
        </AdminModal>
      </div>
    </ProtectedRoute>
  );
}

export default function AdminParticipationPage() {
  return (
    <Suspense
      fallback={
        <PortalNavigationSkeleton
          mode="content"
          label="Loading SAB-Points verification console..."
        />
      }
    >
      <AdminParticipationContent />
    </Suspense>
  );
}
