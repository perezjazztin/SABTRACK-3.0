import { SABANG_SECTOR_OPTIONS } from './sabang-locations';
import { ChatQueryRequest, ChatQueryResponse, QuickPromptItem } from '@/types/chatbot';
import { API_BASE_URL } from './config';
import { AUTH_SYNC_STORAGE_KEY } from './session-sync';
import { HealthResponse } from '@/types/api';
import type { PublicAnnouncement, PublicCollectionSchedules } from '@/types/public-services';
import { appendPage, type PageRequest, type PagedItems } from './pagination';
import { LoginCredentials, SessionUserResponse, RegisterPayload, User } from '@/types/auth';
import {
  ReportCreatePayload,
  ReportEditPayload,
  ReportDispositionPayload,
  ReportStatusUpdatePayload,
  ReportListResponse,
  WasteReport,
} from '@/types/reports';
import {
  ScheduleItem,
  ScheduleListResponse,
  ScheduleCreatePayload,
  AdvisoryItem,
  AdvisoryListResponse,
  AdvisoryCreatePayload,
  ScheduleNotificationResponse,
} from '@/types/schedules';
import {
  SupportedIdType,
  ScanIdResponse,
  VerifyFaceResponse,
} from '@/types/verification';

// Custom error class capturing HTTP status codes and structured validation errors from backend.
export class ApiClientError extends Error {
  constructor(
    message: string,
    public statusCode?: number,
    public details?: unknown,
    public retryAfterSeconds?: number
  ) {
    super(message);
    this.name = 'ApiClientError';
  }
}

type ValidationDetail = { message?: unknown; msg?: unknown };
type ErrorPayload = {
  error?: { message?: unknown; details?: ValidationDetail[] };
  detail?: unknown;
  message?: unknown;
};

const statusMessages: Record<number, string> = {
  400: 'Review the information you entered and try again.',
  408: 'The request timed out. Check your connection before trying again.',
  409: 'This conflicts with an existing record. Review your information and try again.',
  413: 'This file is too large. Choose a smaller file and try again.',
  422: 'Some information needs attention. Review the form and try again.',
  429: 'Too many requests. Wait before trying again.',
  502: 'A service SABTRACK depends on could not respond. Try again in a moment.',
  503: 'This service is temporarily unavailable. Try again in a moment.',
  504: 'The service took too long to respond. Check your connection before trying again.',
};

function safeClientMessage(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const message = value.trim();
  if (!message || message.length > 300 || /[\r\n<>]|https?:\/\/|[\w.+-]+@[\w.-]+|[A-Z]:\\|(?:^|\s)\/(?:\w+\/)+|Traceback|SQLAlchemy|IntegrityError|\b(?:SELECT|INSERT INTO|UPDATE)\s.+\b(?:FROM|WHERE|SET|VALUES)\b|api[_ -]?key|(?:token|password|secret)\s*[:=]/i.test(message)) return undefined;
  return message;
}

async function readResponseError(response: Response): Promise<ApiClientError> {
  const status = response.status;
  const fallback = statusMessages[status] ?? (status >= 500
    ? 'Something went wrong while processing your request. Try again in a moment.'
    : 'This request could not be completed. Review your information and try again.');
  const retryAfter = response.headers?.get('Retry-After');
  const retryDelay = retryAfter && (/^\d+$/.test(retryAfter)
    ? Number(retryAfter)
    : Math.ceil((Date.parse(retryAfter) - Date.now()) / 1000));
  const retryAfterSeconds = typeof retryDelay === 'number' && Number.isSafeInteger(retryDelay) && retryDelay > 0 ? retryDelay : undefined;
  if (status >= 500 || status === 408) return new ApiClientError(fallback, status, undefined, retryAfterSeconds);

  const payload = await response.json().catch(() => null) as ErrorPayload | null;
  const details = payload?.error?.details ?? payload?.detail;
  const messages = Array.isArray(details)
    ? [...new Set(details.map((detail: ValidationDetail | null) => safeClientMessage(detail?.message ?? detail?.msg)).filter(Boolean))].slice(0, 3)
    : [];
  const message = messages.length > 0 ? messages.join(' ') :
    safeClientMessage(payload?.error?.message) ?? safeClientMessage(payload?.detail) ?? safeClientMessage(payload?.message) ?? fallback;
  return new ApiClientError(message, status, undefined, retryAfterSeconds);
}

async function fetchWithFeedback(url: string, options: RequestInit): Promise<Response> {
  try {
    return await fetch(url, options);
  } catch (err) {
    if (err instanceof Error && err.name === 'TimeoutError') throw new ApiClientError(statusMessages[408], 408);
    throw new ApiClientError('Could not connect to SABTRACK. Check your connection and try again.', 0);
  }
}

async function readResponse<T>(response: Response): Promise<T> {
  if (!response.ok) throw await readResponseError(response);
  try {
    return await response.json() as T;
  } catch {
    throw new ApiClientError('SABTRACK received an unexpected response. Try again in a moment.', 502);
  }
}

// In-memory cache for active CSRF token across client transitions
let activeCsrfToken: string | null = null;

// Sets active CSRF token in memory and synchronizes with browser sessionStorage.
export function setCsrfToken(token: string | null): void {
  activeCsrfToken = token;
  if (typeof window !== 'undefined') {
    try {
      if (token) {
        window.sessionStorage?.setItem('sabtrack_csrf_token', token);
      } else {
        window.sessionStorage?.removeItem('sabtrack_csrf_token');
      }
    } catch {
      // Storage access may be restricted in sandboxed environments
    }
  }
}

// Retrieves CSRF token from memory, cookie, or sessionStorage for mutating requests.
export function getCsrfToken(): string | null {
  if (activeCsrfToken) {
    return activeCsrfToken;
  }
  // Fallback 1: Read accessible document.cookie (sabtrack_csrf)
  if (typeof document !== 'undefined') {
    try {
      const match = document.cookie.match(/(?:^|;\s*)sabtrack_csrf=([^;]+)/);
      if (match && match[1]) {
        activeCsrfToken = decodeURIComponent(match[1].trim());
        return activeCsrfToken;
      }
    } catch {
      // Ignore cookie parsing error
    }
  }
  // Fallback 2: Read from sessionStorage
  if (typeof window !== 'undefined') {
    try {
      const stored = window.sessionStorage?.getItem('sabtrack_csrf_token');
      if (stored) {
        activeCsrfToken = stored;
        return activeCsrfToken;
      }
    } catch {
      // Ignore storage access error
    }
  }
  return null;
}

const AUTH_PUBLIC_ENDPOINTS = new Set([
  '/api/v1/auth/login',
  '/api/v1/auth/login-face',
  '/api/v1/auth/register',
]);

function sessionSignal(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage?.getItem(AUTH_SYNC_STORAGE_KEY) ?? null;
  } catch {
    return null;
  }
}

function handleUnauthorizedResponse(status: number, endpoint: string): void {
  if (status !== 401 || AUTH_PUBLIC_ENDPOINTS.has(endpoint)) {
    return;
  }
  setCsrfToken(null);
  if (typeof window !== 'undefined') {
    if (endpoint === '/api/v1/auth/me') return;
    if (endpoint !== '/api/v1/auth/logout') {
      window.dispatchEvent(new CustomEvent('sabtrack:session-expired'));
    } else {
      window.dispatchEvent(new CustomEvent('sabtrack:unauthorized'));
    }
  }
}

/**
 * Centralized fetch helper for FastAPI backend endpoints.
 * Automatically includes credentials (cookies) and CSRF header on mutating requests.
 * Proactively retrieves or refreshes CSRF tokens to prevent 403 CSRF validation failures.
 */
export async function apiFetch<T>(
  endpoint: string,
  options: RequestInit = {},
  isRetry = false
): Promise<T> {
  const requestSession = sessionSignal();
  const url = `${API_BASE_URL}${endpoint}`;
  // Extracts HTTP verb (GET, POST, PUT, PATCH, DELETE) to determine whether CSRF token is required.
  const method = (options.method || 'GET').toUpperCase();
  const isMutating = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method);

  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...(!(options.body instanceof FormData) && { 'Content-Type': 'application/json' }),
    'Cache-Control': 'no-cache, no-store, must-revalidate',
    Pragma: 'no-cache',
  };

  // Attach X-CSRF-Token header to state-mutating requests
  if (isMutating) {
    let token = getCsrfToken();
    // Proactively fetch session context if token is missing and not logging in/registering
    if (!token && endpoint !== '/api/v1/auth/login' && endpoint !== '/api/v1/auth/register' && endpoint !== '/api/v1/auth/login-face') {
      try {
        const me = await getMe();
        token = me?.csrf_token || getCsrfToken();
      } catch {
        // Unauthenticated request will proceed and return 401
      }
    }
    if (token) {
      headers['X-CSRF-Token'] = token;
    }
  }

  try {
    const response = await fetchWithFeedback(url, {
      ...options,
      headers: {
        ...headers,
        ...((options.headers as Record<string, string>) || {}),
      },
      // Include cookies cross-origin / same-origin
      credentials: 'include',
      cache: 'no-store',
    });

    if (!response.ok) {
      const error = await readResponseError(response);

      // If CSRF validation failed and we haven't retried yet, refresh token from /auth/me and retry once
      if (
        response.status === 403 &&
        requestSession === sessionSignal() &&
        !isRetry &&
        isMutating &&
        typeof error.message === 'string' &&
        error.message.toLowerCase().includes('csrf')
      ) {
        try {
          const me = await getMe();
          if (me?.csrf_token && requestSession === sessionSignal()) {
            setCsrfToken(me.csrf_token);
            return await apiFetch<T>(endpoint, options, true);
          }
        } catch {
          // If session is expired, re-throw original error below
        }
      }

      if (requestSession === sessionSignal()) handleUnauthorizedResponse(response.status, endpoint);

      throw error;
    }

    return await readResponse<T>(response);
  } catch (error) {
    if (error instanceof ApiClientError) throw error;
    throw new ApiClientError('The request could not be completed. Try again in a moment.', 500);
  }
}

/**
 * System health check.
 */
export async function getHealth(): Promise<HealthResponse> {
  return apiFetch<HealthResponse>('/api/v1/health');
}

/**
 * Authenticate with credentials and initialize session.
 */
/**
 * Register a new resident user account.
 */
function sectorCode(id?: number | null) {
  return SABANG_SECTOR_OPTIONS.find(option => option.sectorId === id)?.sectorCode;
}

export async function registerResident(payload: RegisterPayload): Promise<User> {
  return apiFetch<User>('/api/v1/auth/register', {
    method: 'POST',
    body: JSON.stringify({ ...payload, sector_code: sectorCode(payload.area_id) }),
  });
}

/**
 * Upload and scan government ID (Step 1 & 2).
 */
const UPLOADABLE_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);

async function fitImageForUpload(file: File, maxBytes: number, reencode = false): Promise<File> {
  const needsNormalization = !UPLOADABLE_IMAGE_MIMES.has(file.type.toLowerCase());
  if (!reencode && !needsNormalization && file.size <= maxBytes) return file;

  if (typeof createImageBitmap !== 'function') {
    if (file.size <= maxBytes) return file;
    throw new ApiClientError('Could not resize the image. Please choose a smaller photo.');
  }

  const bitmap = await createImageBitmap(file).catch(() => {
    throw new ApiClientError('Could not read the photo. Try a smaller JPEG, PNG, or WebP.');
  });
  try {
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    if (!context) throw new ApiClientError('Could not resize the image. Please choose a smaller photo.');

    const attempts: [number, number][] = [
      [1800, 0.85],
      [1600, 0.72],
      [1280, 0.6],
    ];
    for (const [maxDim, quality] of attempts) {
      const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      context.fillStyle = '#fff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

      const resized = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
      if (resized && resized.size <= maxBytes) {
        return new File([resized], file.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' });
      }
    }
    throw new ApiClientError('Please choose a smaller photo.');
  } finally {
    bitmap.close();
  }
}

export async function enrollResidentFace(
  password: string,
  idType: SupportedIdType,
  front: File,
  liveFace: Blob,
  back?: File,
): Promise<{ message: string }> {
  const form = new FormData();
  const idPhotoBudget = 1536 * 1024;
  form.append('password', password);
  form.append('id_type', idType);
  form.append('id_front', await fitImageForUpload(front, idPhotoBudget));
  if (back) form.append('id_back', await fitImageForUpload(back, idPhotoBudget));
  form.append('live_face', liveFace, 'live-face.jpg');
  return apiFetch('/api/v1/auth/face-enrollment', { method: 'POST', body: form });
}

export async function scanGovernmentId(
  file: File,
  idType: SupportedIdType,
  backFile?: File | null
): Promise<ScanIdResponse> {
  const formData = new FormData();
  formData.append('id_type', idType);
  const photoBudget = (backFile ? 2 : 4) * 1024 * 1024;
  formData.append('file', await fitImageForUpload(file, photoBudget));
  if (backFile) {
    formData.append('back_file', await fitImageForUpload(backFile, photoBudget));
  }

  const res = await fetchWithFeedback(`${API_BASE_URL}/api/v1/identity-verification/scan-id`, {
    method: 'POST',
    body: formData,
  });

  return readResponse<ScanIdResponse>(res);
}

/**
 * Verify live camera face snapshot against ID portrait (Step 3 & 4).
 */
export async function verifyFaceBiometrics(
  tempVerificationId: string,
  liveFaceBlob: Blob,
  additionalFaces?: Blob[]
): Promise<VerifyFaceResponse> {
  const formData = new FormData();
  formData.append('temp_verification_id', tempVerificationId);
  formData.append('live_face', liveFaceBlob, 'live_face.jpg');
  if (additionalFaces && additionalFaces.length > 0) {
    additionalFaces.forEach((blob, idx) => {
      formData.append('additional_faces', blob, `face_pose_${idx + 1}.jpg`);
    });
  }

  const res = await fetchWithFeedback(`${API_BASE_URL}/api/v1/identity-verification/verify-face`, {
    method: 'POST',
    body: formData,
  });

  return readResponse<VerifyFaceResponse>(res);
}

export async function login(credentials: LoginCredentials): Promise<SessionUserResponse> {
  const data = await apiFetch<SessionUserResponse>('/api/v1/auth/login', {
    method: 'POST',
    body: JSON.stringify(credentials),
  });
  if (data?.csrf_token) {
    setCsrfToken(data.csrf_token);
  }
  return data;
}

export async function loginWithFace(email: string, liveFaceBlob: Blob): Promise<SessionUserResponse> {
  const formData = new FormData();
  formData.append('email', email);
  formData.append('live_face', liveFaceBlob, 'live_face.jpg');

  const res = await fetchWithFeedback(`${API_BASE_URL}/api/v1/auth/login-face`, {
    method: 'POST',
    body: formData,
    credentials: 'include',
  });

  const data = await readResponse<SessionUserResponse>(res);
  if (data?.csrf_token) {
    setCsrfToken(data.csrf_token);
  }
  return data;
}

/**
 * Request a password reset email link for a registered account.
 */
export async function requestPasswordReset(email: string): Promise<{ message: string }> {
  return apiFetch<{ message: string }>('/api/v1/auth/forgot-password', {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
}

/**
 * Reset account password using a valid single-use reset token.
 */
export async function confirmPasswordReset(
  token: string,
  newPassword: string
): Promise<{ message: string }> {
  return apiFetch<{ message: string }>('/api/v1/auth/reset-password', {
    method: 'POST',
    body: JSON.stringify({ token, new_password: newPassword }),
  });
}

/**
 * Terminate active session and clear cookies.
 */
export async function logout(): Promise<void> {
  try {
    await apiFetch<{ message: string }>('/api/v1/auth/logout', {
      method: 'POST',
    });
  } finally {
    setCsrfToken(null);
  }
}

/**
 * Inspect active session identity and permissions.
 */
export async function getMe(): Promise<SessionUserResponse> {
  const requestSession = sessionSignal();
  const data = await apiFetch<SessionUserResponse>('/api/v1/auth/me');
  if (data?.csrf_token && requestSession === sessionSignal()) {
    setCsrfToken(data.csrf_token);
  }
  return data;
}

export async function updateDisplayName(accountId: number, displayName: string | null): Promise<{ display_name: string | null }> {
  return apiFetch(`/api/v1/auth/me/display-name?expected_account_id=${accountId}`, {
    method: 'PATCH',
    body: JSON.stringify({ display_name: displayName }),
  });
}

export async function updateResidentialLocation(
  accountId: number,
  areaId: number,
  residentialLocation: string
): Promise<import('@/types/auth').User> {
  return apiFetch(`/api/v1/auth/me/residential-location?expected_account_id=${accountId}`, {
    method: 'PATCH',
    body: JSON.stringify({ area_id: areaId, sector_code: sectorCode(areaId), residential_location: residentialLocation }),
  });
}

/**
 * Submit a community waste report (Resident).
 */
export async function createReport(payload: ReportCreatePayload): Promise<WasteReport> {
  return apiFetch<WasteReport>('/api/v1/reports', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

/**
 * Fetch reports submitted by current resident.
 */
export async function getMyReports(params?: PageRequest & { status?: string }): Promise<ReportListResponse> {
  const query = new URLSearchParams();
  if (params?.status) query.set('status', params.status);
  appendPage(query, params);
  return apiFetch<ReportListResponse>(`/api/v1/reports/my${query.size ? `?${query}` : ''}`);
}

/**
 * Fetch all reports for staff/admin review with optional filters.
 */
export async function getAllReports(params?: PageRequest & {
  category?: string;
  status?: string;
  areaId?: number;
  unassignedArea?: boolean;
  scope?: 'active' | 'inactive';
  includeMetrics?: boolean;
  search?: string;
  sort?: 'urgent' | 'newest' | 'oldest' | 'recently_updated';
  completedOnly?: boolean;
}): Promise<ReportListResponse> {
  const searchParams = new URLSearchParams();
  if (params?.category) searchParams.set('category', params.category);
  if (params?.status) searchParams.set('status', params.status);
  if (params?.unassignedArea) searchParams.set('unassigned_area', 'true');
  else if (params?.areaId !== undefined) searchParams.set('area_id', String(params.areaId));
  if (params?.scope) searchParams.set('scope', params.scope);
  if (params?.includeMetrics) searchParams.set('include_metrics', 'true');
  if (params?.search) searchParams.set('search', params.search);
  if (params?.sort) searchParams.set('sort', params.sort);
  if (params?.completedOnly) searchParams.set('completed_only', 'true');
  appendPage(searchParams, params);
  const queryString = searchParams.toString();
  const endpoint = `/api/v1/reports${queryString ? `?${queryString}` : ''}`;
  return apiFetch<ReportListResponse>(endpoint);
}

/**
 * Fetch single report details with full status history.
 */
export async function getReportById(id: number): Promise<WasteReport> {
  return apiFetch<WasteReport>(`/api/v1/reports/${id}`);
}

/**
 * Update report status and append to immutable history (Staff / Admin).
 */
export async function updateReportStatus(
  id: number,
  payload: ReportStatusUpdatePayload
): Promise<WasteReport> {
  return apiFetch<WasteReport>(`/api/v1/reports/${id}/status`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function editReport(id: number, payload: ReportEditPayload): Promise<WasteReport> {
  return apiFetch<WasteReport>(`/api/v1/reports/${id}`, {
    method: 'PATCH', body: JSON.stringify(payload),
  });
}

export async function changeReportDisposition(
  id: number, action: 'withdraw' | 'archive' | 'restore', payload: ReportDispositionPayload,
): Promise<WasteReport> {
  return apiFetch<WasteReport>(`/api/v1/reports/${id}/${action}`, {
    method: 'POST', body: JSON.stringify(payload),
  });
}


export async function getSchedules(params?: {
  areaId?: number;
  dayOfWeek?: string;
}): Promise<ScheduleListResponse> {
  const searchParams = new URLSearchParams();
  if (params?.areaId) searchParams.set('area_id', params.areaId.toString());
  if (params?.dayOfWeek) searchParams.set('day_of_week', params.dayOfWeek);
  const query = searchParams.toString();
  return apiFetch<ScheduleListResponse>(`/api/v1/schedules${query ? `?${query}` : ''}`);
}

export async function createSchedule(
  payload: ScheduleCreatePayload
): Promise<ScheduleItem> {
  return apiFetch<ScheduleItem>('/api/v1/schedules', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateSchedule(
  scheduleId: number,
  payload: Partial<ScheduleCreatePayload>
): Promise<ScheduleItem> {
  return apiFetch<ScheduleItem>(`/api/v1/schedules/${scheduleId}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export async function deleteSchedule(scheduleId: number): Promise<{ message: string; id: number }> {
  return apiFetch<{ message: string; id: number }>(`/api/v1/schedules/${scheduleId}`, {
    method: 'DELETE',
  });
}

export async function getAdvisories(params?: {
  areaId?: number;
}): Promise<AdvisoryListResponse> {
  const searchParams = new URLSearchParams();
  if (params?.areaId) searchParams.set('area_id', params.areaId.toString());
  const query = searchParams.toString();
  return apiFetch<AdvisoryListResponse>(`/api/v1/schedules/advisories${query ? `?${query}` : ''}`);
}

export async function createAdvisory(
  payload: AdvisoryCreatePayload
): Promise<AdvisoryItem> {
  return apiFetch<AdvisoryItem>('/api/v1/schedules/advisories', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function deleteAdvisory(
  advisoryId: number
): Promise<{ message: string; id: number }> {
  return apiFetch<{ message: string; id: number }>(`/api/v1/schedules/advisories/${advisoryId}`, {
    method: 'DELETE',
  });
}

export function setAdvisoryPublicVisibility(advisoryId: number, isPublic: boolean) {
  return apiFetch<{ is_public: boolean }>(`/api/v1/schedules/advisories/${advisoryId}/public-visibility`, {
    method: 'PATCH',
    body: JSON.stringify({ is_public: isPublic }),
  });
}


export interface AreaItem {
  id: number;
  code: string;
  name: string;
  description?: string | null;
}

export async function getScheduleAreas(): Promise<AreaItem[]> {
  return apiFetch<AreaItem[]>('/api/v1/schedules/areas');
}
export async function subscribeScheduleNotification(
  scheduleId: number,
  email?: string
): Promise<ScheduleNotificationResponse> {
  const endpoint = `/api/v1/schedules/${scheduleId}/notify`;
  return apiFetch<ScheduleNotificationResponse>(endpoint, {
    method: 'POST',
    body: JSON.stringify({ email: email || undefined }),
  });
}



import {
  AnnouncementItem,
  AnnouncementListResponse,
  AnnouncementCreatePayload,
  AnnouncementUpdatePayload,
} from '@/types/announcements';

export async function getAnnouncements(category?: string, params?: PageRequest & {
  search?: string;
  management?: boolean;
  statusFilter?: 'ACTIVE' | 'PUBLISHED' | 'ARCHIVED' | 'DRAFT' | 'SCHEDULED' | 'ALL';
  priority?: import('@/types/announcements').AnnouncementPriority;
}): Promise<AnnouncementListResponse> {
  const searchParams = new URLSearchParams();
  if (category) searchParams.set('category', category);
  if (params?.search) searchParams.set('search', params.search);
  if (params?.management) searchParams.set('management', 'true');
  if (params?.statusFilter) searchParams.set('status_filter', params.statusFilter);
  if (params?.priority) searchParams.set('priority', params.priority);
  appendPage(searchParams, params);
  const query = searchParams.toString();
  return apiFetch<AnnouncementListResponse>(`/api/v1/announcements${query ? `?${query}` : ''}`);
}

export async function createAnnouncement(
  payload: AnnouncementCreatePayload
): Promise<AnnouncementItem> {
  return apiFetch<AnnouncementItem>('/api/v1/announcements', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateAnnouncement(
  announcementId: number,
  payload: AnnouncementUpdatePayload
): Promise<AnnouncementItem> {
  return apiFetch<AnnouncementItem>(`/api/v1/announcements/${announcementId}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function deleteAnnouncement(
  announcementId: number,
  reason?: string
): Promise<{ message: string; id: number }> {
  const query = reason?.trim() ? `?reason=${encodeURIComponent(reason.trim())}` : '';
  return apiFetch<{ message: string; id: number }>(`/api/v1/announcements/${announcementId}${query}`, {
    method: 'DELETE',
  });
}

export async function archiveAnnouncement(
  announcementId: number,
  reason?: string
): Promise<AnnouncementItem> {
  return apiFetch<AnnouncementItem>(`/api/v1/announcements/${announcementId}/archive`, {
    method: 'POST',
    body: JSON.stringify({ reason: reason?.trim() || undefined }),
  });
}

export async function restoreAnnouncement(announcementId: number): Promise<AnnouncementItem> {
  return apiFetch<AnnouncementItem>(`/api/v1/announcements/${announcementId}/restore`, {
    method: 'POST',
  });
}

export function setAnnouncementPublicVisibility(announcementId: number, isPublic: boolean) {
  return apiFetch<{ is_public: boolean }>(`/api/v1/announcements/${announcementId}/public-visibility`, {
    method: 'PATCH',
    body: JSON.stringify({ is_public: isPublic }),
  });
}

async function fetchPublicService<T>(path: string, signal: AbortSignal): Promise<T> {
  const response = await fetchWithFeedback(`${API_BASE_URL}/api/v1/public/${path}`, {
    headers: { Accept: 'application/json' },
    credentials: 'omit',
    cache: 'no-store',
    signal,
  });
  return readResponse<T>(response);
}

export interface CommunityStats {
  service_areas: number;
  resident_accounts: number;
  waste_types: number;
}

export function getCommunityStats(signal: AbortSignal) {
  return fetchPublicService<CommunityStats>('community-stats', signal);
}

export function getPublicCollectionSchedules(signal: AbortSignal) {
  return fetchPublicService<PublicCollectionSchedules>('collection-schedules', signal);
}

export function getPublicAnnouncements(signal: AbortSignal) {
  return fetchPublicService<PublicAnnouncement[]>('announcements', signal);
}

export function getPublicAnnouncementPage(params: PageRequest & { category?: string; search?: string }) {
  const query = new URLSearchParams();
  appendPage(query, params);
  if (params.search) query.set('search', params.search);
  if (params.category) query.set('category', params.category);
  return fetchPublicService<PagedItems<PublicAnnouncement>>(`announcements?${query}`, AbortSignal.timeout(15000));
}

export function getPublicAnnouncement(id: string, signal: AbortSignal) {
  return fetchPublicService<PublicAnnouncement>(`announcements/${encodeURIComponent(id)}`, signal);
}


import {
  InitiativeItem,
  ClaimItem,
  ResidentPointsSummary,
  InitiativeCreatePayload,
  ClaimCreatePayload,
  ClaimReviewPayload,
  ArticleReadingStatus,
  ArticleReadingSession,
  ArticleReadingCompletion,
  AwarenessHeartbeatResponse,
  AwarenessStatusResponse,
} from '@/types/gamification';

import type {
  AwardCorrection, AwardCorrectionPayload, PointsAward, PointsAwardDetail, RewardUpdate, RedemptionStatus,
} from '@/types/gamification';

export function getPointsAwards(page: number, pageSize: number, search: string) {
  const query = new URLSearchParams({ page: String(page), page_size: String(pageSize), search });
  return apiFetch<PagedItems<PointsAward>>(`/api/v1/gamification/awards?${query}`);
}

export function getPointsAward(id: number) {
  return apiFetch<PointsAwardDetail>(`/api/v1/gamification/awards/${id}`);
}

export function correctPointsAward(id: number, payload: AwardCorrectionPayload) {
  return apiFetch<AwardCorrection>(`/api/v1/gamification/awards/${id}/corrections`, {
    method: 'POST', body: JSON.stringify(payload),
  });
}

export function getManagedRewards() {
  return apiFetch<RewardItem[]>('/api/v1/gamification/admin/rewards');
}

export function updateReward(id: number, payload: RewardUpdate) {
  return apiFetch<RewardItem>(`/api/v1/gamification/admin/rewards/${id}`, {
    method: 'PATCH', body: JSON.stringify(payload),
  });
}

export function transitionReward(id: number, action: 'archive' | 'restore') {
  return apiFetch<RewardItem>(`/api/v1/gamification/admin/rewards/${id}/${action}`, { method: 'POST' });
}

export function getRewardRedemptions(id: number, page: number, pageSize: number, status?: RedemptionStatus) {
  const query = new URLSearchParams({ page: String(page), page_size: String(pageSize) });
  if (status) query.set('status', status);
  return apiFetch<PagedItems<RedemptionRequest>>(`/api/v1/gamification/admin/rewards/${id}/redemptions?${query}`);
}

export async function getArticleReadingStatus(): Promise<ArticleReadingStatus> {
  return apiFetch<ArticleReadingStatus>('/api/v1/gamification/article-reading/status');
}

export async function getAwarenessStatus(): Promise<AwarenessStatusResponse> {
  return apiFetch<AwarenessStatusResponse>('/api/v1/gamification/awareness/status');
}

export async function submitAwarenessHeartbeat(
  resourceId: string,
  sessionId?: string | null
): Promise<AwarenessHeartbeatResponse> {
  return apiFetch<AwarenessHeartbeatResponse>('/api/v1/gamification/awareness/heartbeat', {
    method: 'POST',
    body: JSON.stringify({ resource_id: resourceId, session_id: sessionId || null }),
  });
}

export async function openArticleReading(articleId: string): Promise<ArticleReadingSession> {
  return apiFetch<ArticleReadingSession>('/api/v1/gamification/article-reading/open', {
    method: 'POST',
    body: JSON.stringify({ article_id: articleId }),
  });
}

export async function completeArticleReading(
  sessionId: string
): Promise<ArticleReadingCompletion> {
  return apiFetch<ArticleReadingCompletion>('/api/v1/gamification/article-reading/complete', {
    method: 'POST',
    body: JSON.stringify({ session_id: sessionId }),
  });
}

export async function getMyPointsSummary(): Promise<ResidentPointsSummary> {
  return apiFetch<ResidentPointsSummary>('/api/v1/gamification/my-points');
}

/**
 * Alias for getMyPointsSummary to support both naming conventions.
 */
export const getPointsSummary = getMyPointsSummary;

export async function getInitiatives(): Promise<InitiativeItem[]> {
  return apiFetch<InitiativeItem[]>('/api/v1/gamification/initiatives');
}

export async function createInitiative(payload: InitiativeCreatePayload): Promise<InitiativeItem> {
  return apiFetch<InitiativeItem>('/api/v1/gamification/initiatives', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function submitClaim(payload: ClaimCreatePayload): Promise<ClaimItem> {
  return apiFetch<ClaimItem>('/api/v1/gamification/claims', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function getMyClaims(): Promise<ClaimItem[]>;
export function getMyClaims(params: PageRequest): Promise<PagedItems<ClaimItem>>;
export function getMyClaims(params?: PageRequest) {
  const query = new URLSearchParams();
  appendPage(query, params);
  return apiFetch<ClaimItem[] | PagedItems<ClaimItem>>(`/api/v1/gamification/claims/my${query.size ? `?${query}` : ''}`);
}

interface ClaimPageRequest extends PageRequest {
  search?: string;
  sort?: 'newest' | 'oldest' | 'recently_reviewed';
  completedOnly?: boolean;
}
export function getAllClaims(status?: string): Promise<ClaimItem[]>;
export function getAllClaims(status: string | undefined, params: ClaimPageRequest): Promise<PagedItems<ClaimItem>>;
export function getAllClaims(status?: string, params?: ClaimPageRequest) {
  const query = new URLSearchParams();
  if (status) query.set('status', status);
  if (params?.search) query.set('search', params.search);
  if (params?.sort) query.set('sort', params.sort);
  if (params?.completedOnly) query.set('completed_only', 'true');
  appendPage(query, params);
  return apiFetch<ClaimItem[] | PagedItems<ClaimItem>>(`/api/v1/gamification/claims${query.size ? `?${query}` : ''}`);
}

export async function reviewClaim(
  claimId: number,
  payload: ClaimReviewPayload
): Promise<ClaimItem> {
  return apiFetch<ClaimItem>(`/api/v1/gamification/claims/${claimId}/review`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}


import {
  AnalyticsOverviewResponse,
  AnalyticsQueryFilters,
  DatasetMode,
  NarrativeSummaryResponse,
  WhatIfScenarioRequest,
  WhatIfScenarioResult,
} from '@/types/analytics';

function buildAnalyticsQuery(filters?: AnalyticsQueryFilters): string {
  if (!filters) return '';
  const query = new URLSearchParams();
  if (filters.days !== undefined) query.set('days', String(filters.days));
  if (filters.start_date) query.set('start_date', filters.start_date);
  if (filters.end_date) query.set('end_date', filters.end_date);
  if (filters.area_id !== undefined) query.set('area_id', String(filters.area_id));
  if (filters.category && filters.category !== 'ALL') query.set('category', filters.category);
  if (filters.status && filters.status !== 'ALL') query.set('status', filters.status);
  if (filters.granularity) query.set('granularity', filters.granularity);
  if (filters.horizon_days !== undefined) query.set('horizon_days', String(filters.horizon_days));
  if (filters.dataset_mode) query.set('dataset_mode', filters.dataset_mode);
  const qs = query.toString();
  return qs ? `?${qs}` : '';
}

export async function getAnalyticsOverview(
  filters?: AnalyticsQueryFilters
): Promise<AnalyticsOverviewResponse> {
  return apiFetch<AnalyticsOverviewResponse>(`/api/v1/analytics/overview${buildAnalyticsQuery(filters)}`);
}

export async function simulatePrescriptiveScenario(
  payload: WhatIfScenarioRequest,
  filters?: AnalyticsQueryFilters
): Promise<WhatIfScenarioResult> {
  return apiFetch<WhatIfScenarioResult>(
    `/api/v1/analytics/prescriptive/simulate${buildAnalyticsQuery(filters)}`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

export async function getReportNarrativeSummary(
  filtersOrMode: AnalyticsQueryFilters | DatasetMode = 'all'
): Promise<NarrativeSummaryResponse> {
  const filters: AnalyticsQueryFilters =
    typeof filtersOrMode === 'string' ? { dataset_mode: filtersOrMode } : filtersOrMode;
  return apiFetch<NarrativeSummaryResponse>(
    `/api/v1/analytics/narrative-summary${buildAnalyticsQuery(filters)}`,
    {
      method: 'POST',
    }
  );
}


import {
  AdminUserItem,
  UserDetailItem,
  UserListResponse,
  UserCreatePayload,
} from '@/types/users';

export async function getUsers(params?: PageRequest & {
  role?: string;
  isActive?: boolean;
  lifecycle?: 'ACTIVE' | 'DEACTIVATED' | 'ARCHIVED' | 'ALL';
  includeArchived?: boolean;
  search?: string;
}): Promise<UserListResponse> {
  const searchParams = new URLSearchParams();
  if (params?.role) searchParams.set('role', params.role);
  if (params?.isActive !== undefined) searchParams.set('is_active', params.isActive.toString());
  if (params?.lifecycle) searchParams.set('lifecycle', params.lifecycle);
  if (params?.includeArchived) searchParams.set('include_archived', 'true');
  if (params?.search) searchParams.set('search', params.search);
  appendPage(searchParams, params);
  const query = searchParams.toString();
  return apiFetch<UserListResponse>(`/api/v1/users${query ? `?${query}` : ''}`);
}

export async function getUserDetail(userId: number): Promise<UserDetailItem> {
  return apiFetch<UserDetailItem>(`/api/v1/users/${userId}`);
}

export async function archiveUser(userId: number, reason: string): Promise<AdminUserItem> {
  return apiFetch<AdminUserItem>(`/api/v1/users/${userId}/archive`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  });
}

export async function restoreUser(userId: number, reason: string): Promise<AdminUserItem> {
  return apiFetch<AdminUserItem>(`/api/v1/users/${userId}/restore`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  });
}

export async function createUser(payload: UserCreatePayload): Promise<AdminUserItem> {
  return apiFetch<AdminUserItem>('/api/v1/users', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateUserStatus(userId: number, isActive: boolean): Promise<AdminUserItem> {
  return apiFetch<AdminUserItem>(`/api/v1/users/${userId}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ is_active: isActive }),
  });
}

export async function updateUserRole(userId: number, role: string): Promise<AdminUserItem> {
  return apiFetch<AdminUserItem>(`/api/v1/users/${userId}/role`, {
    method: 'PATCH',
    body: JSON.stringify({ role }),
  });
}

export async function deleteUser(userId: number, reason?: string): Promise<{ message: string; id: number }> {
  const query = reason?.trim() ? `?reason=${encodeURIComponent(reason.trim())}` : '';
  return apiFetch<{ message: string; id: number }>(`/api/v1/users/${userId}${query}`, {
    method: 'DELETE',
  });
}


export async function uploadEvidencePhoto(
  file: File,
  isRetry = false
): Promise<{ file_url: string; filename: string }> {
  const url = `${API_BASE_URL}/api/v1/uploads`;
  const formData = new FormData();
  const imageBudget = 3.5 * 1024 * 1024;
  const prepared = await fitImageForUpload(file, imageBudget);
  formData.append('file', prepared);

  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  let token = getCsrfToken();
  if (!token) {
    try {
      const me = await getMe();
      token = me?.csrf_token || getCsrfToken();
    } catch {
      // Unauthenticated
    }
  }
  if (token) {
    headers['X-CSRF-Token'] = token;
  }

  const response = await fetchWithFeedback(url, {
    method: 'POST',
    headers,
    body: formData,
    credentials: 'include',
    cache: 'no-store',
  });

  if (!response.ok) {
    const error = await readResponseError(response);

    if (
      response.status === 403 &&
      !isRetry &&
      typeof error.message === 'string' &&
      error.message.toLowerCase().includes('csrf')
    ) {
      try {
        const me = await getMe();
        if (me?.csrf_token) {
          setCsrfToken(me.csrf_token);
          return await uploadEvidencePhoto(file, true);
        }
      } catch {
        // Fall through
      }
    }

    if (
      !isRetry &&
      prepared === file &&
      (response.status === 400 || response.status === 413) &&
      typeof createImageBitmap === 'function'
    ) {
      try {
        const jpeg = await fitImageForUpload(file, imageBudget, true);
        return await uploadEvidencePhoto(jpeg, true);
      } catch {
        // Fall through to surface the original server error if client conversion fails.
      }
    }

    handleUnauthorizedResponse(response.status, '/api/v1/uploads');

    throw error;
  }

  return readResponse<{ file_url: string; filename: string }>(response);
}

export function resolveImageUrl(url: string | null | undefined): string {
  if (!url) return '';
  if (url.startsWith('http://') || url.startsWith('https://')) {
    return url;
  }
  if (url.startsWith('/api/v1')) {
    return `${API_BASE_URL}${url}`;
  }
  if (url.startsWith('/')) {
    return `${API_BASE_URL}/api/v1${url}`;
  }
  return `${API_BASE_URL}/api/v1/${url}`;
}

export async function queryEcoBot(payload: ChatQueryRequest): Promise<ChatQueryResponse> {
  return apiFetch<ChatQueryResponse>('/api/v1/chatbot/query', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function getEcoBotPrompts(): Promise<QuickPromptItem[]> {
  return apiFetch<QuickPromptItem[]>('/api/v1/chatbot/prompts', {
    method: 'GET',
  });
}

// ---------------------------------------------------------------------------
// Gamification: Leaderboard, Civic Tasks, Rewards Catalog & Redemptions
// ---------------------------------------------------------------------------
import {
  RewardItem,
  RedemptionRequest,
  RedemptionReviewPayload,
  LeaderboardEntry,
  CivicTaskItem,
} from '@/types/gamification';

/**
 * Leaderboard — top residents ranked by verified SAB-Points (RA 10173 masked names).
 */
export async function getLeaderboard(): Promise<LeaderboardEntry[]> {
  return apiFetch<LeaderboardEntry[]>('/api/v1/gamification/leaderboard');
}

/**
 * Civic Tasks — predefined missions and completion progress for the resident.
 */
export async function getCivicTasks(): Promise<CivicTaskItem[]> {
  return apiFetch<CivicTaskItem[]>('/api/v1/gamification/tasks');
}

/**
 * Rewards Catalog — active prizes redeemable with SAB-Points.
 */
export async function getRewards(): Promise<RewardItem[]> {
  return apiFetch<RewardItem[]>('/api/v1/gamification/rewards');
}

/**
 * Redeem SAB-Points for a reward. Writes a double-entry ledger deduction.
 */
export async function redeemReward(rewardId: number, expectedPointsRequired?: number): Promise<RedemptionRequest> {
  return apiFetch<RedemptionRequest>('/api/v1/gamification/redeem', {
    method: 'POST',
    body: JSON.stringify({ reward_id: rewardId, expected_points_required: expectedPointsRequired }),
  });
}

/**
 * My redemption vouchers and claim status history.
 */
export function getMyRedemptions(): Promise<RedemptionRequest[]>;
export function getMyRedemptions(params: PageRequest): Promise<PagedItems<RedemptionRequest>>;
export function getMyRedemptions(params?: PageRequest) {
  const query = new URLSearchParams();
  appendPage(query, params);
  return apiFetch<RedemptionRequest[] | PagedItems<RedemptionRequest>>(`/api/v1/gamification/my-redemptions${query.size ? `?${query}` : ''}`);
}

export function getMyLedger(params: PageRequest) {
  const query = new URLSearchParams();
  appendPage(query, params);
  return apiFetch<PagedItems<ResidentPointsSummary['ledger_history'][number]>>(`/api/v1/gamification/my-ledger?${query}`);
}

export async function reviewRedemption(
  redemptionId: number,
  payload: RedemptionReviewPayload
): Promise<RedemptionRequest> {
  return apiFetch<RedemptionRequest>(
    `/api/v1/gamification/redemptions/${redemptionId}/review`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }
  );
}

// ---------------------------------------------------------------------------
// Centralized Per-User Notifications & Read/Unread Tracking
// ---------------------------------------------------------------------------
import {
  NotificationListResponse,
  NotificationSummary,
  MarkReadResponse,
} from '@/types/notifications';

export async function getNotifications(params?: {
  module?: string;
  subKey?: string;
  unreadOnly?: boolean;
  limit?: number;
}): Promise<NotificationListResponse> {
  const searchParams = new URLSearchParams();
  if (params?.module) searchParams.set('module', params.module);
  if (params?.subKey) searchParams.set('sub_key', params.subKey);
  if (params?.unreadOnly) searchParams.set('unread_only', 'true');
  if (params?.limit) searchParams.set('limit', String(params.limit));
  const query = searchParams.toString();
  return apiFetch<NotificationListResponse>(`/api/v1/notifications${query ? `?${query}` : ''}`);
}

export async function getNotificationSummary(): Promise<NotificationSummary> {
  return apiFetch<NotificationSummary>('/api/v1/notifications/summary');
}

export async function markNotificationRead(notificationId: number): Promise<MarkReadResponse> {
  return apiFetch<MarkReadResponse>(`/api/v1/notifications/${notificationId}/read`, {
    method: 'POST',
  });
}

export async function markNotificationsRead(payload: {
  entity_type?: string;
  entity_id?: string | number;
  module?: string;
  sub_key?: string;
  notification_ids?: number[];
}): Promise<MarkReadResponse> {
  return apiFetch<MarkReadResponse>('/api/v1/notifications/mark-read', {
    method: 'POST',
    body: JSON.stringify({
      ...payload,
      entity_id: payload.entity_id !== undefined ? String(payload.entity_id) : undefined,
    }),
  });
}

export async function markAllNotificationsRead(payload?: {
  module?: string;
  sub_key?: string;
}): Promise<MarkReadResponse> {
  return apiFetch<MarkReadResponse>('/api/v1/notifications/mark-all-read', {
    method: 'POST',
    body: JSON.stringify(payload || {}),
  });
}

export interface EnvironmentalInquiryPayload {
  name: string;
  contact: string;
  category: string;
  message: string;
}

export interface EnvironmentalInquiryResponse {
  success: boolean;
  message: string;
  recipient: string;
}

export async function submitEnvironmentalInquiry(
  payload: EnvironmentalInquiryPayload
): Promise<EnvironmentalInquiryResponse> {
  return apiFetch<EnvironmentalInquiryResponse>('/api/v1/notifications/inquiry', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function askAnalytics(question: string, filters: AnalyticsQueryFilters, previousTopic?: string) {
  return apiFetch<{ reply: string; topic: string; filters?: AnalyticsQueryFilters }>(
    `/api/v1/analytics/ask${buildAnalyticsQuery(filters)}`,
    { method: 'POST', body: JSON.stringify({ question, previous_topic: previousTopic }) }
  );
}
