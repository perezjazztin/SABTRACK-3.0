'use client';

import React, { useState, useEffect, useCallback, useMemo, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  BookOpen,
  Video,
  Plus,
  Search,
  Edit3,
  Trash2,
  Eye,
  CheckCircle2,
  XCircle,
  ExternalLink,
  Sparkles,
  RotateCcw,
  Clock,
  Layers,
  X,
  ShieldCheck,
  AlertCircle,
  Play,
  FileText,
} from 'lucide-react';
import { ProtectedRoute } from '@/components/ProtectedRoute';
import { useAuth } from '@/lib/auth-context';
import {
  EducationalItem,
  TopicCategory,
  getAwarenessCatalog,
  saveAwarenessCatalog,
  addAwarenessResource,
  updateAwarenessResource,
  deleteAwarenessResource,
  resetAwarenessCatalog,
  subscribeToAwarenessUpdates,
} from '@/lib/awareness-catalog';

function AdminAwarenessContent() {
  let router: any;
  let searchParams: any;
  try {
    router = useRouter();
    searchParams = useSearchParams();
  } catch {
    // Isolated test environment fallback
  }

  const { user } = useAuth();
  const [items, setItems] = useState<EducationalItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<TopicCategory>('ALL');
  const [selectedType, setSelectedType] = useState<'ALL' | 'article' | 'video'>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PUBLISHED' | 'DRAFT'>('ALL');

  // Synchronize category with URL search param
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
    if (router && typeof router.replace === 'function') {
      const url = cat === 'ALL' ? '/admin/awareness' : `/admin/awareness?category=${cat}`;
      router.replace(url, { scroll: false });
    }
  };

  // Modals
  const [showEditModal, setShowEditModal] = useState(false);
  const [editingItem, setEditingItem] = useState<EducationalItem | null>(null);
  const [showPreviewModal, setShowPreviewModal] = useState(false);
  const [previewItem, setPreviewItem] = useState<EducationalItem | null>(null);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [itemToDelete, setItemToDelete] = useState<EducationalItem | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Form State for Create/Edit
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

  // Load catalog on mount and subscribe to external updates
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

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage(null);
    }, 4000);
  };

  // Filtered Items
  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      const matchesCategory =
        selectedCategory === 'ALL' || item.category === selectedCategory;
      const matchesType =
        selectedType === 'ALL' || item.type === selectedType;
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

  // Open Create Modal
  const handleOpenCreate = () => {
    setEditingItem(null);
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

  // Open Edit Modal
  const handleOpenEdit = (item: EducationalItem) => {
    setEditingItem(item);
    setFormData({
      title: item.title,
      subtitle: item.subtitle,
      category: item.category as any,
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

  // Submit Save/Create
  const handleSaveResource = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.title.trim()) {
      alert('Title is required.');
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
      // Update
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
      // Create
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

  // Toggle Published
  const handleTogglePublished = (item: EducationalItem) => {
    const nextStatus = item.isPublished === false ? true : false;
    updateAwarenessResource(item.id, { isPublished: nextStatus });
    showToast(
      nextStatus
        ? `"${item.title}" is now published to residents.`
        : `"${item.title}" unpublished (draft mode).`
    );
    loadCatalog();
  };

  // Delete Resource
  const handleDeleteConfirm = () => {
    if (!itemToDelete) return;
    deleteAwarenessResource(itemToDelete.id);
    showToast(`Resource "${itemToDelete.title}" removed.`);
    setItemToDelete(null);
    setShowDeleteModal(false);
    loadCatalog();
  };

  // Reset to Defaults
  const handleResetDefaults = () => {
    if (
      window.confirm(
        'Reset Awareness Hub catalog back to original verified baseline? Custom articles will be cleared.'
      )
    ) {
      resetAwarenessCatalog();
      showToast('Awareness Hub catalog restored to official verified baseline.');
      loadCatalog();
    }
  };

  return (
    <ProtectedRoute
      requiredRole={['BARANGAY_STAFF']}
      moduleName="Awareness Hub Content Management"
    >
      <div className="space-y-8">
        {/* Toast Notification */}
        {toastMessage && (
          <div className="fixed bottom-6 right-6 z-50 bg-emerald-800 text-white text-xs font-semibold px-4 py-3 rounded-2xl shadow-neu-raised flex items-center space-x-2 animate-fadeIn">
            <CheckCircle2 className="w-4 h-4 text-emerald-300" />
            <span>{toastMessage}</span>
          </div>
        )}

        {/* Executive Header Banner */}
        <div className="neu-card rounded-3xl border border-slate-200/70 p-7 sm:p-8 shadow-neu-raised flex flex-col md:flex-row md:items-center md:justify-between gap-6">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-bold text-emerald-800 uppercase tracking-wider bg-emerald-100/70 px-2.5 py-0.5 rounded-full border border-emerald-300/60 inline-flex items-center gap-1">
                <Sparkles className="w-3 h-3 text-emerald-700" />
                Staff Full Edit Access Mode
              </span>
              <span className="text-xs text-slate-300">&bull;</span>
              <span className="text-xs font-mono font-bold text-slate-600 bg-slate-100 px-2 py-0.5 rounded">
                User: {user?.full_name} ({user?.role})
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2.5">
              <BookOpen className="w-7 h-7 text-emerald-800" />
              Awareness Hub Content Management
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 max-w-2xl leading-relaxed">
              Curate, edit, publish, and manage educational waste segregation guides, Republic Act references, DIY zero-waste methods, and instructional videos for Barangay Sabang residents.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 self-start md:self-auto flex-shrink-0">
            <button
              onClick={handleResetDefaults}
              className="neu-btn-secondary inline-flex items-center px-3.5 py-2.5 rounded-xl text-xs font-semibold text-slate-700 hover:text-slate-900 transition-colors"
              title="Reset catalog back to verified baseline resources"
            >
              <RotateCcw className="w-3.5 h-3.5 mr-1.5 text-slate-500" />
              Reset Defaults
            </button>
            <Link
              href="/resident/awareness"
              target="_blank"
              rel="noopener noreferrer"
              className="neu-btn-secondary inline-flex items-center px-3.5 py-2.5 rounded-xl text-xs font-semibold text-slate-700 hover:text-emerald-800 transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5 mr-1.5" />
              Resident View
            </Link>
            <button
              onClick={handleOpenCreate}
              className="neu-btn-primary inline-flex items-center px-4 py-2.5 rounded-xl text-xs font-bold text-white transition-all shadow-neu-green"
            >
              <Plus className="w-4 h-4 mr-1.5" />
              Add Resource
            </button>
          </div>
        </div>

        {/* 4 KPI Summary Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="neu-card p-5 rounded-2xl border border-slate-200/70 shadow-neu-xs space-y-1">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
              Total Resources
            </span>
            <div className="text-2xl font-black text-slate-900">{items.length}</div>
            <p className="text-[11px] text-slate-500">Guides, articles & videos</p>
          </div>

          <div className="neu-card p-5 rounded-2xl border border-slate-200/70 shadow-neu-xs space-y-1">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
              Published Guides
            </span>
            <div className="text-2xl font-black text-emerald-800">
              {items.filter((i) => i.isPublished !== false).length}
            </div>
            <p className="text-[11px] text-emerald-700 font-medium">Visible to residents</p>
          </div>

          <div className="neu-card p-5 rounded-2xl border border-slate-200/70 shadow-neu-xs space-y-1">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
              Video Tutorials
            </span>
            <div className="text-2xl font-black text-blue-700">
              {items.filter((i) => i.type === 'video').length}
            </div>
            <p className="text-[11px] text-blue-600 font-medium">Verified YouTube media</p>
          </div>

          <div className="neu-card p-5 rounded-2xl border border-slate-200/70 shadow-neu-xs space-y-1">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
              Core Categories
            </span>
            <div className="text-2xl font-black text-purple-700">4</div>
            <p className="text-[11px] text-purple-600 font-medium">Segregation, Law, DIY, SDGs</p>
          </div>
        </div>

        {/* Interactive Search & Filters Toolbar */}
        <div className="neu-card rounded-2xl border border-slate-200/70 p-4 sm:p-5 shadow-neu-xs space-y-4">
          <div className="flex flex-col sm:flex-row gap-3 items-center justify-between">
            {/* Search Input */}
            <div className="relative w-full sm:w-80">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by title, keyword, or topic..."
                className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-slate-200/80 rounded-xl text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Type & Status Filters */}
            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              <select
                value={selectedType}
                onChange={(e) => setSelectedType(e.target.value as any)}
                className="px-3 py-2 bg-slate-50 border border-slate-200/80 rounded-xl text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-600"
              >
                <option value="ALL">All Media Types</option>
                <option value="article">Articles Only</option>
                <option value="video">Videos Only</option>
              </select>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as any)}
                className="px-3 py-2 bg-slate-50 border border-slate-200/80 rounded-xl text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-600"
              >
                <option value="ALL">All Statuses</option>
                <option value="PUBLISHED">Published Only</option>
                <option value="DRAFT">Drafts / Hidden</option>
              </select>
            </div>
          </div>

          {/* Category Tabs */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 pt-1 border-t border-slate-100">
            {(
              [
                { id: 'ALL', label: 'All Categories' },
                { id: 'SEGREGATION', label: 'Segregation & 3Rs' },
                { id: 'VIDEOS', label: 'Video Guides' },
                { id: 'COMPOSTING', label: 'Composting & DIY' },
                { id: 'SUSTAINABLE_DEV', label: 'RA 9003 & SDGs' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                onClick={() => handleCategoryChange(tab.id as TopicCategory)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex-shrink-0 ${
                  selectedCategory === tab.id
                    ? 'bg-emerald-800 text-white shadow-neu-xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80'
                }`}
              >
                {tab.label}
              </button>
            ))}
            <span className="text-xs text-slate-400 ml-auto flex-shrink-0 pl-2">
              Showing {filteredItems.length} of {items.length} resources
            </span>
          </div>
        </div>

        {/* Resources Management Table / Card List */}
        <div className="neu-card rounded-3xl border border-slate-200/70 shadow-neu-raised overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200/80 bg-[#e4ecf3] flex items-center justify-between">
            <h2 className="font-black text-slate-800 text-xs uppercase tracking-wider flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-800" />
              Barangay Sabang Educational Catalog (Staff Editable)
            </h2>
          </div>

          {filteredItems.length === 0 ? (
            <div className="p-12 text-center space-y-3">
              <BookOpen className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="text-xs font-semibold text-slate-500">
                No educational resources match the active filters or query.
              </p>
              <button
                onClick={() => {
                  setSearchQuery('');
                  setSelectedCategory('ALL');
                  setSelectedType('ALL');
                  setStatusFilter('ALL');
                }}
                className="text-xs font-bold text-emerald-700 hover:underline"
              >
                Clear all filters
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-200/70 bg-white">
              {filteredItems.map((item) => {
                const isPublished = item.isPublished !== false;
                const isVideo = item.type === 'video';

                return (
                  <div
                    key={item.id}
                    className="p-5 sm:p-6 hover:bg-slate-50/80 transition-colors flex flex-col md:flex-row md:items-center md:justify-between gap-4"
                  >
                    <div className="flex items-start space-x-3.5 min-w-0 max-w-3xl">
                      <div
                        className={`w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0 font-bold ${
                          isVideo
                            ? 'bg-blue-50 text-blue-700 border border-blue-200'
                            : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                        }`}
                      >
                        {isVideo ? <Video className="w-5 h-5" /> : <BookOpen className="w-5 h-5" />}
                      </div>

                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                              item.badgeColor || 'bg-slate-100 text-slate-700 border-slate-300'
                            }`}
                          >
                            {item.badge}
                          </span>
                          <span className="text-[10px] font-mono text-slate-400">
                            {item.category} &bull; {item.durationOrReadTime}
                          </span>
                          {item.isCustom && (
                            <span className="text-[10px] font-bold text-purple-700 bg-purple-50 px-2 py-0.5 rounded-full border border-purple-200">
                              Custom Guide
                            </span>
                          )}
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full border inline-flex items-center gap-1 ${
                              isPublished
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                : 'bg-slate-100 text-slate-500 border-slate-200'
                            }`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                isPublished ? 'bg-emerald-600' : 'bg-slate-400'
                              }`}
                            />
                            {isPublished ? 'Published' : 'Draft / Hidden'}
                          </span>
                        </div>

                        <h3 className="text-sm font-bold text-slate-900 leading-snug">
                          {item.title}
                        </h3>
                        <p className="text-xs text-slate-500 line-clamp-2 leading-relaxed">
                          {item.subtitle || item.summary}
                        </p>

                        {item.sourceName && (
                          <div className="text-[11px] text-slate-400 pt-0.5 flex items-center gap-1">
                            <span>Source: {item.sourceName}</span>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Action Controls for Staff */}
                    <div className="flex flex-wrap items-center gap-2 self-start md:self-auto flex-shrink-0 pt-2 md:pt-0 border-t md:border-t-0 border-slate-100">
                      {/* Toggle Published */}
                      <button
                        onClick={() => handleTogglePublished(item)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                          isPublished
                            ? 'text-slate-600 bg-slate-50 hover:bg-slate-100 border-slate-200'
                            : 'text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border-emerald-200'
                        }`}
                        title={isPublished ? 'Unpublish from resident view' : 'Publish to resident view'}
                      >
                        {isPublished ? 'Unpublish' : 'Publish'}
                      </button>

                      {/* Preview Button */}
                      <button
                        onClick={() => {
                          setPreviewItem(item);
                          setShowPreviewModal(true);
                        }}
                        className="p-2 rounded-xl text-slate-600 hover:text-emerald-800 bg-slate-100 hover:bg-emerald-50 border border-slate-200 transition-colors"
                        title="Preview Guide"
                        aria-label={`Preview ${item.title}`}
                      >
                        <Eye className="w-4 h-4" />
                      </button>

                      {/* Edit Button */}
                      <button
                        onClick={() => handleOpenEdit(item)}
                        className="px-3.5 py-1.5 rounded-xl text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 shadow-neu-xs transition-colors inline-flex items-center gap-1.5"
                        title="Edit Resource"
                        aria-label={`Edit ${item.title}`}
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Edit</span>
                      </button>

                      {/* Delete Button */}
                      <button
                        onClick={() => {
                          setItemToDelete(item);
                          setShowDeleteModal(true);
                        }}
                        className="p-2 rounded-xl text-slate-400 hover:text-rose-600 bg-slate-100 hover:bg-rose-50 border border-slate-200 transition-colors"
                        title="Delete Resource"
                        aria-label={`Delete ${item.title}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Modal: Create or Edit Educational Resource */}
        {showEditModal && (
          <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4 overflow-y-auto">
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="resource-modal-title"
              className="neu-modal rounded-3xl border border-slate-200/70 max-w-2xl w-full p-6 sm:p-7 space-y-5 shadow-neu-raised my-8"
            >
              <div className="flex items-center justify-between border-b pb-3.5">
                <div className="flex items-center space-x-2">
                  <div className="w-8 h-8 rounded-lg bg-emerald-100/70 text-emerald-800 flex items-center justify-center font-bold">
                    <BookOpen className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 id="resource-modal-title" className="font-bold text-slate-900 text-base">
                      {editingItem ? 'Edit Awareness Hub Resource' : 'Add New Awareness Resource'}
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      Staff content editor with instant resident synchronization
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setShowEditModal(false)}
                  className="text-slate-400 hover:text-slate-600 p-1"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleSaveResource} className="space-y-4 text-xs">
                {/* Type & Category Row */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Resource Type
                    </label>
                    <select
                      value={formData.type}
                      onChange={(e) => setFormData({ ...formData, type: e.target.value as any })}
                      className="w-full px-3 py-2 border rounded-xl bg-slate-50 text-slate-800 font-medium focus:ring-2 focus:ring-emerald-600"
                    >
                      <option value="article">Educational Article / Guide</option>
                      <option value="video">Instructional Video Guide</option>
                    </select>
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Core Topic Category
                    </label>
                    <select
                      value={formData.category}
                      onChange={(e) => setFormData({ ...formData, category: e.target.value as any })}
                      className="w-full px-3 py-2 border rounded-xl bg-slate-50 text-slate-800 font-medium focus:ring-2 focus:ring-emerald-600"
                    >
                      <option value="SEGREGATION">Segregation & 3Rs</option>
                      <option value="SUSTAINABLE_DEV">Republic Act 9003 & SDGs</option>
                      <option value="COMPOSTING">Composting & DIY Reduction</option>
                      <option value="VIDEOS">Video Media</option>
                    </select>
                  </div>
                </div>

                {/* Title */}
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Resource Title <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.title}
                    onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                    placeholder="e.g. Master Guide: Household Segregation & Clean Bin Preparation"
                    className="w-full px-3 py-2 border rounded-xl bg-white text-slate-900 focus:ring-2 focus:ring-emerald-600"
                  />
                </div>

                {/* Subtitle */}
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Subtitle / Summary Heading
                  </label>
                  <input
                    type="text"
                    value={formData.subtitle}
                    onChange={(e) => setFormData({ ...formData, subtitle: e.target.value })}
                    placeholder="Brief 1-line overview of the educational module"
                    className="w-full px-3 py-2 border rounded-xl bg-white text-slate-900 focus:ring-2 focus:ring-emerald-600"
                  />
                </div>

                {/* Duration & Badge */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Read Time / Watch Duration
                    </label>
                    <input
                      type="text"
                      value={formData.durationOrReadTime}
                      onChange={(e) => setFormData({ ...formData, durationOrReadTime: e.target.value })}
                      placeholder="e.g. 5 min read or 8 min watch"
                      className="w-full px-3 py-2 border rounded-xl bg-white text-slate-900 focus:ring-2 focus:ring-emerald-600"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Card Badge Label
                    </label>
                    <input
                      type="text"
                      value={formData.badge}
                      onChange={(e) => setFormData({ ...formData, badge: e.target.value })}
                      placeholder="e.g. Pillar 1: The Law or Verified Video Guide"
                      className="w-full px-3 py-2 border rounded-xl bg-white text-slate-900 focus:ring-2 focus:ring-emerald-600"
                    />
                  </div>
                </div>

                {/* Video URLs (if video type) */}
                {formData.type === 'video' && (
                  <div className="p-3 bg-blue-50/60 rounded-xl border border-blue-200/80 space-y-3">
                    <span className="text-[11px] font-bold text-blue-900 flex items-center gap-1">
                      <Video className="w-3.5 h-3.5 text-blue-700" />
                      Video Stream Embed Details
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                          YouTube Embed URL
                        </label>
                        <input
                          type="url"
                          value={formData.videoUrl}
                          onChange={(e) => setFormData({ ...formData, videoUrl: e.target.value })}
                          placeholder="https://www.youtube-nocookie.com/embed/..."
                          className="w-full px-3 py-1.5 border rounded-lg bg-white text-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                          Direct Watch Link
                        </label>
                        <input
                          type="url"
                          value={formData.externalWatchUrl}
                          onChange={(e) => setFormData({ ...formData, externalWatchUrl: e.target.value })}
                          placeholder="https://www.youtube.com/watch?v=..."
                          className="w-full px-3 py-1.5 border rounded-lg bg-white text-slate-900"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* Source Attribution & Link */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Author / Official Source Name
                    </label>
                    <input
                      type="text"
                      value={formData.sourceName}
                      onChange={(e) => setFormData({ ...formData, sourceName: e.target.value })}
                      placeholder="e.g. DENR EMB / Republic Act 9003"
                      className="w-full px-3 py-2 border rounded-xl bg-white text-slate-900 focus:ring-2 focus:ring-emerald-600"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Official Reference / Statute URL
                    </label>
                    <input
                      type="url"
                      value={formData.articleUrl}
                      onChange={(e) => setFormData({ ...formData, articleUrl: e.target.value })}
                      placeholder="https://lawphil.net/statutes/repacts/..."
                      className="w-full px-3 py-2 border rounded-xl bg-white text-slate-900 focus:ring-2 focus:ring-emerald-600"
                    />
                  </div>
                </div>

                {/* Summary */}
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Executive Summary (displayed on overview cards)
                  </label>
                  <textarea
                    rows={2}
                    value={formData.summary}
                    onChange={(e) => setFormData({ ...formData, summary: e.target.value })}
                    placeholder="Concise overview explaining why this guide matters for residents..."
                    className="w-full px-3 py-2 border rounded-xl bg-white text-slate-900 focus:ring-2 focus:ring-emerald-600"
                  />
                </div>

                {/* Content Paragraphs */}
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Full Article Content (separate paragraphs by blank line)
                  </label>
                  <textarea
                    rows={5}
                    value={formData.contentRaw}
                    onChange={(e) => setFormData({ ...formData, contentRaw: e.target.value })}
                    placeholder="Enter detailed educational sections. Separate each distinct paragraph with an empty line..."
                    className="w-full px-3 py-2 border rounded-xl bg-white text-slate-900 font-mono text-[11px] focus:ring-2 focus:ring-emerald-600"
                  />
                </div>

                {/* Key Takeaways */}
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Key Actionable Takeaways (one takeaway per line)
                  </label>
                  <textarea
                    rows={3}
                    value={formData.takeawaysRaw}
                    onChange={(e) => setFormData({ ...formData, takeawaysRaw: e.target.value })}
                    placeholder="Always rinse and dry recyclables before placing in bins&#10;Open burning carries barangay citation fines&#10;Turn compost weekly for oxygen flow"
                    className="w-full px-3 py-2 border rounded-xl bg-white text-slate-900 text-[11px] focus:ring-2 focus:ring-emerald-600"
                  />
                </div>

                {/* Published Checkbox */}
                <div className="flex items-center space-x-2.5 pt-1">
                  <input
                    type="checkbox"
                    id="isPublished"
                    checked={formData.isPublished}
                    onChange={(e) => setFormData({ ...formData, isPublished: e.target.checked })}
                    className="w-4 h-4 text-emerald-700 rounded border-slate-300 focus:ring-emerald-600"
                  />
                  <label htmlFor="isPublished" className="text-xs font-semibold text-slate-800">
                    Publish immediately to Resident Awareness Hub
                  </label>
                </div>

                {/* Action Buttons */}
                <div className="flex justify-end gap-2.5 pt-4 border-t border-slate-200">
                  <button
                    type="button"
                    onClick={() => setShowEditModal(false)}
                    className="px-4 py-2 text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl font-medium transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 text-white bg-emerald-800 hover:bg-emerald-900 rounded-xl font-bold transition-all shadow-neu-xs"
                  >
                    {editingItem ? 'Save Changes' : 'Create & Publish'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Modal: Preview Resource */}
        {showPreviewModal && previewItem && (
          <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4 overflow-y-auto">
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="preview-modal-title"
              className="neu-modal rounded-3xl border border-slate-200/70 max-w-xl w-full p-6 sm:p-7 space-y-4 shadow-neu-raised my-8"
            >
              <div className="flex items-center justify-between border-b pb-3">
                <div className="flex items-center gap-2">
                  <Eye className="w-4 h-4 text-emerald-800" />
                  <span className="text-xs font-bold text-slate-600 uppercase tracking-wider">
                    Resident View Preview
                  </span>
                </div>
                <button
                  onClick={() => setShowPreviewModal(false)}
                  className="text-slate-400 hover:text-slate-600"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <span
                    className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border ${previewItem.badgeColor}`}
                  >
                    {previewItem.badge}
                  </span>
                  <span className="text-[11px] text-slate-400 font-mono">
                    {previewItem.durationOrReadTime}
                  </span>
                </div>

                <h3 id="preview-modal-title" className="text-base font-black text-slate-900 leading-snug">
                  {previewItem.title}
                </h3>
                <p className="text-xs text-slate-600 font-medium leading-relaxed">
                  {previewItem.subtitle}
                </p>

                <div className="p-3 bg-emerald-50/60 rounded-xl border border-emerald-100 text-xs text-slate-700 leading-relaxed">
                  <strong>Summary: </strong>
                  {previewItem.summary}
                </div>

                <div className="space-y-2 text-xs text-slate-700 max-h-60 overflow-y-auto pr-1">
                  <span className="font-bold text-slate-800 block text-[11px] uppercase tracking-wider">
                    Content Sections:
                  </span>
                  {previewItem.content.map((p, idx) => (
                    <p key={idx} className="leading-relaxed bg-slate-50 p-2 rounded-lg border border-slate-100">
                      {p}
                    </p>
                  ))}
                </div>

                {previewItem.keyTakeaways.length > 0 && (
                  <div className="p-3 bg-slate-50 rounded-xl border border-slate-200/80 space-y-1 text-xs">
                    <span className="font-bold text-slate-800 block text-[11px] uppercase tracking-wider">
                      Key Takeaways:
                    </span>
                    <ul className="list-disc list-inside space-y-0.5 text-slate-600">
                      {previewItem.keyTakeaways.map((t, idx) => (
                        <li key={idx}>{t}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              <div className="flex justify-end pt-3 border-t">
                <button
                  onClick={() => setShowPreviewModal(false)}
                  className="px-4 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl"
                >
                  Close Preview
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Modal: Confirm Delete */}
        {showDeleteModal && itemToDelete && (
          <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="delete-dialog-title"
              className="neu-modal rounded-3xl border border-rose-200 max-w-sm w-full p-6 space-y-4 shadow-neu-raised"
            >
              <div className="flex items-center space-x-2 text-rose-700">
                <AlertCircle className="w-5 h-5 flex-shrink-0" />
                <h3 id="delete-dialog-title" className="font-bold text-slate-900 text-base">
                  Remove Educational Resource?
                </h3>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Are you sure you want to remove <strong>"{itemToDelete.title}"</strong> from the Awareness Hub? Residents will no longer see this guide.
              </p>
              <div className="flex justify-end gap-2 pt-2 border-t">
                <button
                  type="button"
                  onClick={() => setShowDeleteModal(false)}
                  className="px-3.5 py-1.5 text-xs text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleDeleteConfirm}
                  className="px-4 py-1.5 text-xs text-white bg-rose-700 hover:bg-rose-800 rounded-lg font-bold"
                >
                  Confirm Delete
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </ProtectedRoute>
  );
}

export default function AdminAwarenessPage() {
  return (
    <Suspense
      fallback={
        <div className="neu-card p-14 text-center text-sm text-slate-400 rounded-3xl border border-slate-200/70 shadow-neu-raised">
          <BookOpen className="w-7 h-7 animate-spin mx-auto mb-3 text-civic-forest" />
          Loading educational catalog...
        </div>
      }
    >
      <AdminAwarenessContent />
    </Suspense>
  );
}
