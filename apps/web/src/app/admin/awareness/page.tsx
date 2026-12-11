'use client';

import { Pagination } from '@/components/ui/Pagination';
import { useLocalPagination } from '@/lib/pagination';
import React, { useState, useEffect, useCallback, useMemo, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { getPersonnelBasePath } from '@/lib/portal-routes';
import {
  BookOpen,
  Video,
  Plus,
  Search,
  Edit3,
  Trash2,
  Eye,
  CheckCircle2,
  RotateCcw,
  Clock,
  Layers,
  ShieldCheck,
  FileText,
} from 'lucide-react';
import { ProtectedRoute } from '@/components/ProtectedRoute';
import { PortalNavigationSkeleton, SkeletonCardList } from '@/components/ui/SystemStates';
import { useAuth } from '@/lib/auth-context';
import {
  AdminPageHeader,
  AdminKpiCard,
  AdminFeedbackBanner,
  AdminModal,
  AdminConfirmDialog,
  ADMIN_SURFACE,
  ADMIN_INPUT,
  ADMIN_SELECT,
  ADMIN_BTN_PRIMARY,
  ADMIN_BTN_LIME,
  ADMIN_BTN_SECONDARY,
  ADMIN_BTN_GHOST_LIGHT,
  ADMIN_DISPLAY,
} from '@/components/admin/AdminUI';
import {
  EducationalItem,
  TopicCategory,
  getAwarenessCatalog,
  addAwarenessResource,
  updateAwarenessResource,
  deleteAwarenessResource,
  resetAwarenessCatalog,
  subscribeToAwarenessUpdates,
} from '@/lib/awareness-catalog';

const CATEGORY_TABS: { value: TopicCategory; label: string }[] = [
  { value: 'ALL', label: 'All Topics' },
  { value: 'SEGREGATION', label: 'Segregation & 3Rs' },
  { value: 'SUSTAINABLE_DEV', label: 'RA 9003 & SDGs' },
  { value: 'COMPOSTING', label: 'Composting & DIY' },
  { value: 'VIDEOS', label: 'Video Media' },
];

function AdminAwarenessContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user } = useAuth();

  const [items, setItems] = useState<EducationalItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<TopicCategory>('ALL');
  const [selectedType, setSelectedType] = useState<'ALL' | 'article' | 'video'>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PUBLISHED' | 'DRAFT'>('ALL');

  const queryCategory = searchParams?.get('category');
  useEffect(() => {
    if (queryCategory) {
      const cat = queryCategory.toUpperCase();
      if (['ALL', 'SEGREGATION', 'VIDEOS', 'COMPOSTING', 'SUSTAINABLE_DEV'].includes(cat)) {
        setSelectedCategory(cat as TopicCategory);
      }
    }
  }, [queryCategory]);

  const handleCategoryChange = (cat: TopicCategory) => {
    setSelectedCategory(cat);
    const basePath = getPersonnelBasePath(typeof window !== 'undefined' ? window.location.pathname : '/staff');
    const url = cat === 'ALL' ? `${basePath}/awareness` : `${basePath}/awareness?category=${cat}`;
    router.replace(url, { scroll: false });
  };

  // Modals
  const [showEditModal, setShowEditModal] = useState(false);
  const [editingItem, setEditingItem] = useState<EducationalItem | null>(null);
  const [previewItem, setPreviewItem] = useState<EducationalItem | null>(null);
  const [itemToDelete, setItemToDelete] = useState<EducationalItem | null>(null);
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);

  const [formData, setFormData] = useState({
    title: '',
    subtitle: '',
    category: 'SEGREGATION' as 'VIDEOS' | 'SEGREGATION' | 'SUSTAINABLE_DEV' | 'COMPOSTING',
    type: 'article' as 'article' | 'video',
    durationOrReadTime: '5 min read',
    badge: 'Staff Curated Guide',
    sourceName: 'Barangay Sabang Environmental Education',
    articleUrl: '',
    videoUrl: '',
    externalWatchUrl: '',
    summary: '',
    contentRaw: '',
    takeawaysRaw: '',
    isPublished: true,
  });

  const loadCatalog = useCallback(() => {
    setLoading(true);
    try {
      const data = getAwarenessCatalog();
      setItems(data);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCatalog();
    const unsubscribe = subscribeToAwarenessUpdates((updated) => {
      setItems(updated);
    });
    return unsubscribe;
  }, [loadCatalog]);

  const showToast = (text: string, type: 'success' | 'error' = 'success') => {
    setFeedback({ type, text });
    if (type === 'success') {
      setTimeout(() => setFeedback(null), 4000);
    }
  };

  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      const matchesCategory =
        selectedCategory === 'ALL' || item.category === selectedCategory;
      const matchesType = selectedType === 'ALL' || item.type === selectedType;
      const matchesStatus =
        statusFilter === 'ALL' ||
        (statusFilter === 'PUBLISHED' && item.isPublished !== false) ||
        (statusFilter === 'DRAFT' && item.isPublished === false);
      const query = searchQuery.trim().toLowerCase();
      const matchesSearch =
        !query ||
        item.title.toLowerCase().includes(query) ||
        item.subtitle.toLowerCase().includes(query) ||
        item.summary.toLowerCase().includes(query) ||
        item.badge.toLowerCase().includes(query);

      return matchesCategory && matchesType && matchesStatus && matchesSearch;
    });
  }, [items, selectedCategory, selectedType, statusFilter, searchQuery]);

  const catalogPage = useLocalPagination(filteredItems, JSON.stringify([selectedCategory, selectedType, statusFilter, searchQuery]));
  const stats = useMemo(() => {
    const published = items.filter((i) => i.isPublished !== false).length;
    const drafts = items.length - published;
    const videos = items.filter((i) => i.type === 'video').length;
    const articles = items.length - videos;
    return { total: items.length, published, drafts, videos, articles };
  }, [items]);

  const handleOpenCreate = () => {
    setEditingItem(null);
    setModalError(null);
    setFormData({
      title: '',
      subtitle: '',
      category: 'SEGREGATION',
      type: 'article',
      durationOrReadTime: '5 min read',
      badge: 'Staff Curated Guide',
      sourceName: 'Barangay Sabang Environmental Education',
      articleUrl: '',
      videoUrl: '',
      externalWatchUrl: '',
      summary: '',
      contentRaw: '',
      takeawaysRaw: '',
      isPublished: true,
    });
    setShowEditModal(true);
  };

  const handleOpenEdit = (item: EducationalItem) => {
    setEditingItem(item);
    setModalError(null);
    setFormData({
      title: item.title,
      subtitle: item.subtitle,
      category: item.category as 'VIDEOS' | 'SEGREGATION' | 'SUSTAINABLE_DEV' | 'COMPOSTING',
      type: item.type,
      durationOrReadTime: item.durationOrReadTime || '5 min read',
      badge: item.badge || 'Staff Curated',
      sourceName: item.sourceName || 'Barangay Sabang Environmental Education',
      articleUrl: item.articleUrl || '',
      videoUrl: item.videoUrl || '',
      externalWatchUrl: item.externalWatchUrl || '',
      summary: item.summary || '',
      contentRaw: Array.isArray(item.content) ? item.content.join('\n\n') : '',
      takeawaysRaw: Array.isArray(item.keyTakeaways) ? item.keyTakeaways.join('\n') : '',
      isPublished: item.isPublished !== false,
    });
    setShowEditModal(true);
  };

  const handleSaveResource = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.title.trim()) {
      setModalError('Resource title is required.');
      return;
    }

    const contentArray = formData.contentRaw
      .split('\n')
      .map((p) => p.trim())
      .filter((p) => p.length > 0);

    const takeawaysArray = formData.takeawaysRaw
      .split('\n')
      .map((t) => t.trim().replace(/^[-*•]\s*/, ''))
      .filter((t) => t.length > 0);

    const badgeColor =
      formData.category === 'VIDEOS'
        ? 'bg-blue-100 text-blue-800 border-blue-300'
        : formData.category === 'COMPOSTING'
        ? 'bg-teal-100 text-teal-800 border-teal-300'
        : formData.category === 'SUSTAINABLE_DEV'
        ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
        : 'bg-amber-100 text-amber-800 border-amber-300';

    if (editingItem) {
      const updated = updateAwarenessResource(editingItem.id, {
        title: formData.title.trim(),
        subtitle: formData.subtitle.trim(),
        category: formData.category,
        type: formData.type,
        durationOrReadTime: formData.durationOrReadTime.trim(),
        badge: formData.badge.trim(),
        badgeColor,
        sourceName: formData.sourceName.trim(),
        articleUrl: formData.articleUrl.trim() || undefined,
        videoUrl: formData.videoUrl.trim() || undefined,
        externalWatchUrl: formData.externalWatchUrl.trim() || undefined,
        summary: formData.summary.trim(),
        content: contentArray.length > 0 ? contentArray : [formData.summary.trim()],
        keyTakeaways: takeawaysArray.length > 0 ? takeawaysArray : [formData.subtitle.trim()],
        isPublished: formData.isPublished,
      });

      if (updated) {
        showToast(`Resource "${updated.title}" successfully updated!`);
      }
    } else {
      const created = addAwarenessResource({
        title: formData.title.trim(),
        subtitle: formData.subtitle.trim(),
        category: formData.category,
        type: formData.type,
        durationOrReadTime: formData.durationOrReadTime.trim(),
        badge: formData.badge.trim(),
        badgeColor,
        sourceName: formData.sourceName.trim(),
        articleUrl: formData.articleUrl.trim() || undefined,
        videoUrl: formData.videoUrl.trim() || undefined,
        externalWatchUrl: formData.externalWatchUrl.trim() || undefined,
        summary: formData.summary.trim(),
        content: contentArray.length > 0 ? contentArray : [formData.summary.trim()],
        keyTakeaways: takeawaysArray.length > 0 ? takeawaysArray : [formData.subtitle.trim()],
        isPublished: formData.isPublished,
      });

      showToast(`New resource "${created.title}" successfully created and published!`);
    }

    setShowEditModal(false);
    loadCatalog();
  };

  const handleTogglePublished = (item: EducationalItem) => {
    const nextStatus = item.isPublished === false;
    updateAwarenessResource(item.id, { isPublished: nextStatus });
    showToast(
      nextStatus
        ? `"${item.title}" is now published to residents.`
        : `"${item.title}" unpublished (draft mode).`
    );
    loadCatalog();
  };

  const handleDeleteConfirm = () => {
    if (!itemToDelete) return;
    deleteAwarenessResource(itemToDelete.id);
    showToast(`Resource "${itemToDelete.title}" removed.`);
    setItemToDelete(null);
    loadCatalog();
  };

  const handleConfirmResetDefaults = () => {
    resetAwarenessCatalog();
    setShowResetConfirm(false);
    showToast('Awareness Hub catalog restored to official verified baseline.');
    loadCatalog();
  };

  return (
    <ProtectedRoute
      requiredRole={['BARANGAY_STAFF']}
      moduleName="Awareness Hub Content Management"
    >
      <div className="space-y-6">
        <AdminPageHeader
          badge="Staff Full Edit Access Mode"
          subtitleTag={user ? `${user.full_name} (${user.role})` : 'Barangay Staff'}
          title="Awareness Hub Content Management"
          description="Curate, edit, publish, and maintain environmental education articles, RA 9003 guides, and multimedia resources visible in the Resident Awareness Hub."
          icon={BookOpen}
          actions={
            <>
              <button
                type="button"
                onClick={() => setShowResetConfirm(true)}
                className={ADMIN_BTN_GHOST_LIGHT}
                title="Restore verified starter catalog"
              >
                <RotateCcw className="h-4 w-4" />
                Reset Defaults
              </button>
              <button
                type="button"
                onClick={handleOpenCreate}
                className={ADMIN_BTN_LIME}
              >
                <Plus className="h-4 w-4" />
                Add Resource
              </button>
            </>
          }
        />

        {feedback && (
          <AdminFeedbackBanner
            type={feedback.type}
            text={feedback.text}
            onDismiss={() => setFeedback(null)}
          />
        )}

        {/* KPI Cards */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <AdminKpiCard
            label="Total Resources"
            value={stats.total}
            hint="Catalog entries managed"
            icon={Layers}
            tone="emerald"
          />
          <AdminKpiCard
            label="Published to Residents"
            value={stats.published}
            hint="Live in Resident Hub"
            icon={CheckCircle2}
            tone="emerald"
          />
          <AdminKpiCard
            label="Draft / Unpublished"
            value={stats.drafts}
            hint="Hidden from public feed"
            icon={FileText}
            tone={stats.drafts > 0 ? 'amber' : 'slate'}
          />
          <AdminKpiCard
            label="Articles & Videos"
            value={`${stats.articles} / ${stats.videos}`}
            hint="Reading guides / video guides"
            icon={Video}
            tone="sky"
          />
        </div>

        {/* Filter & Search Toolbar */}
        <section className={`${ADMIN_SURFACE} p-5`}>
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-1.5">
              {CATEGORY_TABS.map((tab) => (
                <button
                  key={tab.value}
                  type="button"
                  onClick={() => handleCategoryChange(tab.value)}
                  className={`rounded-xl px-3.5 py-2 text-xs font-bold transition-all ${
                    selectedCategory === tab.value
                      ? 'bg-emerald-700 text-white shadow-sm'
                      : 'bg-slate-100 text-slate-600 hover:bg-emerald-50 hover:text-emerald-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative min-w-[210px] flex-1 sm:flex-initial">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search title, summary, tag..."
                  aria-label="Search awareness resources"
                  className={`${ADMIN_INPUT} py-2 pl-10 pr-3 text-xs`}
                />
              </div>

              <select
                value={selectedType}
                onChange={(e) => setSelectedType(e.target.value as 'ALL' | 'article' | 'video')}
                aria-label="Filter by media type"
                className={`${ADMIN_SELECT} w-auto py-2 text-xs font-semibold`}
              >
                <option value="ALL">All Formats</option>
                <option value="article">Articles</option>
                <option value="video">Videos</option>
              </select>

              <select
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(e.target.value as 'ALL' | 'PUBLISHED' | 'DRAFT')
                }
                aria-label="Filter by publication status"
                className={`${ADMIN_SELECT} w-auto py-2 text-xs font-semibold`}
              >
                <option value="ALL">All Statuses</option>
                <option value="PUBLISHED">Published</option>
                <option value="DRAFT">Draft Only</option>
              </select>
            </div>
          </div>
        </section>

        {/* Catalog List */}
        {loading && items.length === 0 ? (
          <SkeletonCardList count={4} columns={2} />
        ) : filteredItems.length === 0 ? (
          <div className={`${ADMIN_SURFACE} p-12 text-center`}>
            <BookOpen className="mx-auto h-10 w-10 text-emerald-800/30" />
            <h2 className="mt-3 text-base font-bold text-slate-800">
              No awareness resources match these filters
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Reset filters or add a new educational guide for Barangay Sabang residents.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {catalogPage.items.map((item) => {
              const isPublished = item.isPublished !== false;
              return (
                <article
                  key={item.id}
                  className={`${ADMIN_SURFACE} flex flex-col justify-between p-5 transition-all hover:shadow-[0_18px_36px_-18px_rgba(6,78,59,0.28)]`}
                >
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${item.badgeColor}`}
                        >
                          {item.type === 'video' ? (
                            <Video className="h-3 w-3" />
                          ) : (
                            <BookOpen className="h-3 w-3" />
                          )}
                          {item.badge}
                        </span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                            isPublished
                              ? 'bg-emerald-50 text-emerald-800'
                              : 'bg-amber-50 text-amber-800'
                          }`}
                        >
                          {isPublished ? 'Published' : 'Draft'}
                        </span>
                      </div>

                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500">
                        <Clock className="h-3 w-3 text-emerald-700" />
                        {item.durationOrReadTime}
                      </span>
                    </div>

                    <h3
                      className={`${ADMIN_DISPLAY} mt-3 text-base font-extrabold leading-snug text-emerald-950`}
                    >
                      {item.title}
                    </h3>
                    {item.subtitle && (
                      <p className="mt-1 text-xs font-semibold text-emerald-800/80">
                        {item.subtitle}
                      </p>
                    )}
                    <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-slate-600">
                      {item.summary}
                    </p>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3.5">
                    <span className="max-w-[200px] truncate text-[11px] font-medium text-slate-500">
                      Source: {item.sourceName}
                    </span>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleTogglePublished(item)}
                        className={`rounded-xl border px-3 py-1.5 text-[11px] font-bold transition-colors ${
                          isPublished
                            ? 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
                            : 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                        }`}
                      >
                        {isPublished ? 'Unpublish' : 'Publish'}
                      </button>

                      <button
                        type="button"
                        onClick={() => setPreviewItem(item)}
                        aria-label={`Preview ${item.title}`}
                        title="Preview resource"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition-colors hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-800"
                      >
                        <Eye className="h-3.5 w-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => handleOpenEdit(item)}
                        aria-label={`Edit ${item.title}`}
                        title="Edit resource"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition-colors hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-800"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => setItemToDelete(item)}
                        aria-label={`Delete ${item.title}`}
                        title="Delete resource"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition-colors hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        <Pagination {...catalogPage.controls} total={filteredItems.length} label="resources" />

        {/* Create / Edit Modal */}
        <AdminModal
          isOpen={showEditModal}
          onClose={() => setShowEditModal(false)}
          title={editingItem ? 'Edit Awareness Hub Resource' : 'Add New Awareness Resource'}
          subtitle="Educational content is immediately synchronized with the Resident Awareness Hub."
          icon={BookOpen}
          maxWidthClass="max-w-2xl"
        >
          <form onSubmit={handleSaveResource} className="space-y-4 text-xs">
            {modalError && (
              <AdminFeedbackBanner
                type="error"
                text={modalError}
                onDismiss={() => setModalError(null)}
              />
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block font-bold uppercase tracking-wider text-slate-600">
                  Format Type
                </label>
                <select
                  value={formData.type}
                  onChange={(e) =>
                    setFormData({ ...formData, type: e.target.value as 'article' | 'video' })
                  }
                  className={ADMIN_SELECT}
                >
                  <option value="article">Article / Reading Guide</option>
                  <option value="video">Video Media</option>
                </select>
              </div>
              <div>
                <label className="mb-1.5 block font-bold uppercase tracking-wider text-slate-600">
                  Topic Category
                </label>
                <select
                  value={formData.category}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      category: e.target.value as
                        | 'VIDEOS'
                        | 'SEGREGATION'
                        | 'SUSTAINABLE_DEV'
                        | 'COMPOSTING',
                    })
                  }
                  className={ADMIN_SELECT}
                >
                  <option value="SEGREGATION">Segregation &amp; 3Rs</option>
                  <option value="SUSTAINABLE_DEV">Republic Act 9003 &amp; SDGs</option>
                  <option value="COMPOSTING">Composting &amp; DIY Reduction</option>
                  <option value="VIDEOS">Video Media</option>
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block font-bold text-slate-700">
                Resource Title <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={formData.title}
                onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                placeholder="e.g. Master Guide: Household Segregation & Clean Bin Preparation"
                className={ADMIN_INPUT}
              />
            </div>

            <div>
              <label className="mb-1.5 block font-bold text-slate-700">
                Subtitle / Summary Heading
              </label>
              <input
                type="text"
                value={formData.subtitle}
                onChange={(e) => setFormData({ ...formData, subtitle: e.target.value })}
                placeholder="Brief 1-line overview of the educational module"
                className={ADMIN_INPUT}
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block font-bold text-slate-700">
                  Read Time / Watch Duration
                </label>
                <input
                  type="text"
                  value={formData.durationOrReadTime}
                  onChange={(e) =>
                    setFormData({ ...formData, durationOrReadTime: e.target.value })
                  }
                  placeholder="e.g. 5 min read or 8 min watch"
                  className={ADMIN_INPUT}
                />
              </div>
              <div>
                <label className="mb-1.5 block font-bold text-slate-700">
                  Card Badge Label
                </label>
                <input
                  type="text"
                  value={formData.badge}
                  onChange={(e) => setFormData({ ...formData, badge: e.target.value })}
                  placeholder="e.g. Pillar 1: The Law or Verified Video Guide"
                  className={ADMIN_INPUT}
                />
              </div>
            </div>

            {formData.type === 'video' && (
              <div className="space-y-3 rounded-2xl border border-sky-200 bg-sky-50/70 p-4">
                <span className="flex items-center gap-1.5 text-[11px] font-bold text-sky-900">
                  <Video className="h-3.5 w-3.5 text-sky-700" />
                  Video Stream Embed Details
                </span>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                      YouTube Embed URL
                    </label>
                    <input
                      type="url"
                      value={formData.videoUrl}
                      onChange={(e) => setFormData({ ...formData, videoUrl: e.target.value })}
                      placeholder="https://www.youtube-nocookie.com/embed/..."
                      className={ADMIN_INPUT}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                      Direct Watch Link
                    </label>
                    <input
                      type="url"
                      value={formData.externalWatchUrl}
                      onChange={(e) =>
                        setFormData({ ...formData, externalWatchUrl: e.target.value })
                      }
                      placeholder="https://www.youtube.com/watch?v=..."
                      className={ADMIN_INPUT}
                    />
                  </div>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block font-bold text-slate-700">
                  Author / Official Source Name
                </label>
                <input
                  type="text"
                  value={formData.sourceName}
                  onChange={(e) => setFormData({ ...formData, sourceName: e.target.value })}
                  placeholder="e.g. DENR EMB / Republic Act 9003"
                  className={ADMIN_INPUT}
                />
              </div>
              <div>
                <label className="mb-1.5 block font-bold text-slate-700">
                  Official Reference / Statute URL
                </label>
                <input
                  type="url"
                  value={formData.articleUrl}
                  onChange={(e) => setFormData({ ...formData, articleUrl: e.target.value })}
                  placeholder="https://lawphil.net/statutes/repacts/..."
                  className={ADMIN_INPUT}
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block font-bold text-slate-700">
                Executive Summary (displayed on overview cards)
              </label>
              <textarea
                rows={2}
                value={formData.summary}
                onChange={(e) => setFormData({ ...formData, summary: e.target.value })}
                placeholder="Concise overview explaining why this guide matters for residents..."
                className={ADMIN_INPUT}
              />
            </div>

            <div>
              <label className="mb-1.5 block font-bold text-slate-700">
                Full Article Content (separate paragraphs by blank line)
              </label>
              <textarea
                rows={4}
                value={formData.contentRaw}
                onChange={(e) => setFormData({ ...formData, contentRaw: e.target.value })}
                placeholder="Enter detailed educational sections. Separate each distinct paragraph with an empty line..."
                className={`${ADMIN_INPUT} font-mono text-[11px]`}
              />
            </div>

            <div>
              <label className="mb-1.5 block font-bold text-slate-700">
                Key Actionable Takeaways (one takeaway per line)
              </label>
              <textarea
                rows={3}
                value={formData.takeawaysRaw}
                onChange={(e) => setFormData({ ...formData, takeawaysRaw: e.target.value })}
                placeholder="Always rinse and dry recyclables before placing in bins&#10;Open burning carries barangay citation fines"
                className={`${ADMIN_INPUT} text-[11px]`}
              />
            </div>

            <label className="flex cursor-pointer items-center gap-2.5 rounded-2xl border border-emerald-900/10 bg-emerald-50/50 p-3">
              <input
                type="checkbox"
                checked={formData.isPublished}
                onChange={(e) => setFormData({ ...formData, isPublished: e.target.checked })}
                className="h-4 w-4 rounded border-emerald-400 text-emerald-700 focus:ring-emerald-600"
              />
              <span className="font-bold text-emerald-950">
                Publish immediately to the Resident Awareness Hub
              </span>
            </label>

            <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={() => setShowEditModal(false)}
                className={ADMIN_BTN_SECONDARY}
              >
                Cancel
              </button>
              <button type="submit" className={ADMIN_BTN_PRIMARY}>
                {editingItem ? 'Save Changes' : 'Create & Publish'}
              </button>
            </div>
          </form>
        </AdminModal>

        {/* Preview Modal */}
        <AdminModal
          isOpen={Boolean(previewItem)}
          onClose={() => setPreviewItem(null)}
          title={previewItem?.title || ''}
          subtitle={previewItem?.subtitle}
          icon={BookOpen}
          maxWidthClass="max-w-2xl"
        >
          {previewItem && (
            <div className="space-y-4 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`rounded-full border px-2.5 py-0.5 font-bold ${previewItem.badgeColor}`}>
                  {previewItem.badge}
                </span>
                <span className="text-slate-500">{previewItem.durationOrReadTime}</span>
                <span className="text-slate-400">&bull;</span>
                <span className="font-medium text-slate-600">{previewItem.sourceName}</span>
              </div>

              {previewItem.summary && (
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-emerald-950">
                  {previewItem.summary}
                </div>
              )}

              <div className="space-y-2.5 leading-relaxed text-slate-700">
                {previewItem.content.map((paragraph, idx) => (
                  <p key={idx}>{paragraph}</p>
                ))}
              </div>

              {previewItem.keyTakeaways.length > 0 && (
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                  <h4 className="mb-2 flex items-center gap-1.5 font-bold text-slate-900">
                    <ShieldCheck className="h-4 w-4 text-emerald-700" />
                    Key Resident Takeaways
                  </h4>
                  <ul className="space-y-1.5 text-slate-700">
                    {previewItem.keyTakeaways.map((tip, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-600" />
                        <span>{tip}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="flex justify-end border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => setPreviewItem(null)}
                  className={ADMIN_BTN_SECONDARY}
                >
                  Close Preview
                </button>
              </div>
            </div>
          )}
        </AdminModal>

        {/* Confirm Delete */}
        <AdminConfirmDialog
          isOpen={Boolean(itemToDelete)}
          title="Delete Awareness Resource?"
          message={
            itemToDelete
              ? `Remove "${itemToDelete.title}" from the Awareness Hub catalog? This cannot be undone unless defaults are reset.`
              : ''
          }
          confirmLabel="Delete Resource"
          tone="danger"
          onConfirm={handleDeleteConfirm}
          onCancel={() => setItemToDelete(null)}
        />

        {/* Confirm Reset Defaults */}
        <AdminConfirmDialog
          isOpen={showResetConfirm}
          title="Restore Official Verified Catalog?"
          message="Reset the Awareness Hub catalog back to the original verified baseline? Custom articles will be cleared."
          confirmLabel="Restore Baseline"
          tone="primary"
          onConfirm={handleConfirmResetDefaults}
          onCancel={() => setShowResetConfirm(false)}
        />
      </div>
    </ProtectedRoute>
  );
}

export default function AdminAwarenessPage() {
  return (
    <Suspense
      fallback={
        <PortalNavigationSkeleton
          mode="content"
          label="Loading Awareness Hub manager..."
        />
      }
    >
      <AdminAwarenessContent />
    </Suspense>
  );
}
