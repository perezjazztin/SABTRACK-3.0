'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ApiClientError } from '@/lib/api-client';
import { useAuth } from '@/lib/auth-context';
import { getPortalBasePath } from '@/lib/portal-routes';
import {
  AlertCircle,
  Camera,
  Check,
  Clock,
  Eye,
  EyeOff,
  Loader2,
  Recycle,
  TriangleAlert,
} from 'lucide-react';
import AuthShell, {
  authDescription, authErrorNotice, authHeading, authInput, authLabel, authPasswordToggle, authPrimaryButton,
  authSecondaryButton, authSectionHeading, authSuccessNotice, authTextLink, authWarningNotice,
} from '@/components/auth/AuthShell';
import FaceCaptureModal from '@/components/verification/FaceCaptureModal';

const ADMIN_ROLES = ['BARANGAY_STAFF', 'BARANGAY_ADMIN'];

// Role-based redirection path resolver directing admin to /admin, staff to /staff, and residents to /resident.
function getRedirectPath(role: string): string {
  if (role === 'BARANGAY_ADMIN' || role === 'BARANGAY_STAFF' || role === 'RESIDENT') {
    return getPortalBasePath(role);
  }
  return '/';
}

function formatCountdown(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  if (mins > 0) {
    return `${mins}m ${secs < 10 ? '0' : ''}${secs}s`;
  }
  return `${secs}s`;
}

const LOCKOUT_STORAGE_KEY = 'sabtrack_login_lockouts';

function normalizeEmailKey(value: string): string {
  return value.trim().toLowerCase();
}

function readLockouts(): Record<string, number> {
  try {
    const raw = localStorage.getItem(LOCKOUT_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, number>) : {};
  } catch {
    return {};
  }
}

function getAccountLockoutRemaining(emailKey: string): number {
  if (!emailKey) return 0;
  const map = readLockouts();
  const until = map[emailKey];
  if (!until) return 0;
  const remaining = Math.ceil((until - Date.now()) / 1000);
  if (remaining <= 0) {
    delete map[emailKey];
    try {
      localStorage.setItem(LOCKOUT_STORAGE_KEY, JSON.stringify(map));
    } catch {}
    return 0;
  }
  return remaining;
}

function setAccountLockout(emailKey: string, secs: number): void {
  if (!emailKey) return;
  const map = readLockouts();
  map[emailKey] = Date.now() + secs * 1000;
  try {
    localStorage.setItem(LOCKOUT_STORAGE_KEY, JSON.stringify(map));
  } catch {}
}

function clearAccountLockout(emailKey: string): void {
  if (!emailKey) return;
  const map = readLockouts();
  if (emailKey in map) {
    delete map[emailKey];
    try {
      localStorage.setItem(LOCKOUT_STORAGE_KEY, JSON.stringify(map));
    } catch {}
  }
}

function ValidTick({ show }: { show: boolean }) {
  return (
    <Check
      className={`pointer-events-none absolute right-4 top-3.5 w-4 h-4 text-emerald-700 transition-opacity ${show ? 'opacity-100' : 'opacity-0'
        }`}
      aria-hidden="true"
    />
  );
}

export default function LoginPage() {
  const router = useRouter();
  const {
    login,
    loginWithFace,
    isAuthenticated,
    user,
    loading = false,
    isLoggingOut = false,
    sessionExpired = false,
  } = useAuth();
  const hasRedirectedRef = React.useRef(false);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [capsLockOn, setCapsLockOn] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isFaceModalOpen, setIsFaceModalOpen] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);
  const [expiredNotice, setExpiredNotice] = useState<string | null>(null);
  const [lockoutSeconds, setLockoutSeconds] = useState<number | null>(null);

  const currentEmailKey = normalizeEmailKey(email);
  const isLockedOut = lockoutSeconds !== null && lockoutSeconds > 0;
  const isLockoutExpired = lockoutSeconds === 0;

  const displayError = isLockedOut
    ? `Too many failed login attempts. Please wait ${lockoutSeconds} second${lockoutSeconds === 1 ? '' : 's'} before retrying.`
    : isLockoutExpired
    ? 'Lockout expired. You may now try signing in again.'
    : errorMessage;

  // Prefetch downstream portal routes for instantaneous navigation upon login
  useEffect(() => {
    if (typeof router.prefetch === 'function') {
      router.prefetch('/resident');
      router.prefetch('/staff');
      router.prefetch('/admin');
    }
  }, [router]);

  // Pre-fill email from registration or query parameter and show confirmation notice
  useEffect(() => {
    try {
      if (typeof window !== 'undefined') {
        localStorage.removeItem('sabtrack_login_lockout_until');
        localStorage.removeItem('sabtrack_registered_resident_id');
        const params = new URLSearchParams(window.location.search);
        const queryEmail = params.get('email');
        const isRegistered = params.get('registered') === 'true';
        const isReset = params.get('reset') === 'success';

        const storedEmail = queryEmail || localStorage.getItem('sabtrack_registered_email');
        if (storedEmail) {
          setEmail(storedEmail);
        }

        if (isReset) {
          setSuccessNotice(
            'Password reset successfully! Please sign in with your new password.'
          );
        } else if (isRegistered) {
          setSuccessNotice(
            'Account registered successfully! Please enter your password or click Facial Verification to sign in.'
          );
        }

        if (params.get('expired') === '1' || sessionExpired) {
          setExpiredNotice(
            'Your previous session ended for security. Please sign in again to continue.'
          );
        }
      }
    } catch {
      // Storage or URLSearchParams unavailable in test/sandboxed environments
    }
  }, [sessionExpired]);

  // Sync per-account lockout countdown whenever the entered account email changes
  useEffect(() => {
    if (!currentEmailKey) {
      setLockoutSeconds(null);
      return;
    }
    const remaining = getAccountLockoutRemaining(currentEmailKey);
    if (remaining > 0) {
      setLockoutSeconds(remaining);
      setErrorMessage(
        `Too many failed login attempts. Please wait ${remaining} second${remaining === 1 ? '' : 's'} before retrying.`
      );
    } else {
      setLockoutSeconds(null);
      setErrorMessage((prev) =>
        prev && /Too many failed login attempts|Lockout expired/i.test(prev) ? null : prev
      );
    }
  }, [currentEmailKey]);

  // Real-time decreasing countdown timer scoped to the currently locked account
  useEffect(() => {
    if (!isLockedOut || !currentEmailKey) {
      return;
    }

    const timer = window.setInterval(() => {
      const remaining = getAccountLockoutRemaining(currentEmailKey);
      setLockoutSeconds(remaining > 0 ? remaining : 0);
    }, 1000);

    return () => window.clearInterval(timer);
  }, [isLockedOut, currentEmailKey]);

  const emailLooksValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

  const navigateTo = React.useCallback(
    (path: string) => {
      if (hasRedirectedRef.current) return;
      hasRedirectedRef.current = true;
      if (typeof router.push === 'function') {
        router.push(path);
      } else if (typeof router.replace === 'function') {
        router.replace(path);
      }
    },
    [router]
  );

  // Already signed in (once session verification settles): send user to their role dashboard.
  useEffect(() => {
    if (!loading && !isLoggingOut && isAuthenticated && user) {
      navigateTo(getRedirectPath(user.role));
    }
  }, [loading, isLoggingOut, isAuthenticated, user, navigateTo]);

  const applyAuthError = (err: unknown, emailKey: string, fallbackMessage: string) => {
    const rawMessage = err instanceof Error && err.message ? err.message : fallbackMessage;
    const match = rawMessage.match(/wait (\d+) seconds?/i);
    const delay = err instanceof ApiClientError && err.statusCode === 429 ? err.retryAfterSeconds : undefined;
    const secs = delay ?? (match ? Number(match[1]) : undefined);
    if (secs && Number.isSafeInteger(secs)) {
      setAccountLockout(emailKey, secs);
      setLockoutSeconds(secs);
    } else {
      setLockoutSeconds(null);
    }
    setErrorMessage(rawMessage);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting || isLockedOut) return;

    const attemptEmailKey = currentEmailKey;
    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const authenticatedUser = await login({ email: email.trim(), password });
      clearAccountLockout(attemptEmailKey);
      // Keep loading state active during navigation
      navigateTo(getRedirectPath(authenticatedUser.role));
    } catch (err) {
      applyAuthError(
        err,
        attemptEmailKey,
        'We could not sign you in. Please check your details and try again.'
      );
      if (!(err instanceof ApiClientError && (err.statusCode === 0 || err.statusCode === 408 || (err.statusCode ?? 0) >= 500))) {
        setPassword('');
      }
      setIsSubmitting(false);
    }
  };

  const handleKeyEvent = (e: React.KeyboardEvent<HTMLInputElement>) => {
    setCapsLockOn(e.getModifierState('CapsLock'));
  };

  const clearError = () => {
    if (errorMessage && !isLockedOut) {
      setErrorMessage(null);
      setLockoutSeconds(null);
    }
  };

  const handleOpenFaceLogin = () => {
    if (isLockedOut) return;
    if (!email.trim()) {
      setErrorMessage('Please enter your Account Email above first so we can verify your face against your resident profile.');
      const emailInput = document.getElementById('email');
      if (emailInput) {
        emailInput.focus();
      }
      return;
    }
    setErrorMessage(null);
    setIsFaceModalOpen(true);
  };

  const handleFaceLoginCapture = async (faceBlob: Blob) => {
    const attemptEmailKey = currentEmailKey;
    setIsFaceModalOpen(false);
    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const authenticatedUser = await loginWithFace(email.trim(), faceBlob);
      clearAccountLockout(attemptEmailKey);
      navigateTo(getRedirectPath(authenticatedUser.role));
    } catch (err) {
      applyAuthError(
        err,
        attemptEmailKey,
        'Facial verification login failed. Please try again or sign in with your password.'
      );
      setIsSubmitting(false);
    }
  };

  // Calm branded portal handoff once an active session is confirmed.
  if (!loading && !isLoggingOut && isAuthenticated && user) {
    const portalLabel = ADMIN_ROLES.includes(user.role)
      ? 'Barangay Operations & Governance Portal'
      : 'Resident Environmental Portal';
    return (
      <div
        className="fixed inset-0 z-30 flex items-center justify-center bg-[#f4f8f5] p-6"
        role="status"
        aria-live="polite"
      >
        <div className="w-full max-w-md rounded-3xl border border-emerald-900/10 bg-white p-8 text-center shadow-[0_20px_50px_-24px_rgba(6,78,59,0.35)] space-y-4 sab-page-enter">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#0b5d3f] to-[#064e3b] text-[#b6f23a] shadow-md">
            <Recycle className="h-7 w-7" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <span className="inline-flex items-center rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800 ring-1 ring-emerald-200">
              Session verified
            </span>
            <h2 className={authSectionHeading}>
              Opening {portalLabel}…
            </h2>
            <p className="text-xs text-slate-500">
              Taking you directly to your dashboard.
            </p>
          </div>
          <div className="space-y-2 pt-1">
            <div className="sab-skeleton h-3 w-3/4 mx-auto rounded-full" />
            <div className="sab-skeleton h-3 w-1/2 mx-auto rounded-full" />
          </div>
        </div>
      </div>
    );
  }

  const errorId = 'login-error';

  return (
    <>
      <AuthShell>
        <div className="mx-auto w-full max-w-md">
          <header className="mb-5 sm:mb-6">
            <h1 id="auth-title" className={authHeading}>Welcome back</h1>
            <p className={authDescription + ' mt-1'}>Sign in to your SABTRACK account.</p>
          </header>

          {/* Session Expired Notice */}
          {expiredNotice && !displayError && !successNotice && (
            <div
              role="status"
              className={authWarningNotice + ' mb-4'}
            >
              <Clock className="w-4 h-4 text-amber-700 flex-shrink-0 mt-0.5" aria-hidden="true" />
              <div className="flex-1 font-medium">{expiredNotice}</div>
            </div>
          )}

          {/* Registration / Account Creation Success Notice */}
          {successNotice && !displayError && (
            <div
              role="status"
              className={authSuccessNotice + ' mb-4'}
            >
              <Check className="w-4 h-4 text-emerald-600 flex-shrink-0 mt-0.5" aria-hidden="true" />
              <div className="flex-1 font-medium">{successNotice}</div>
            </div>
          )}

          {/* Error alert (announced to screen readers) */}
          {displayError && (
            <div
              id={errorId}
              role="alert"
              className={(isLockoutExpired ? authSuccessNotice : authErrorNotice) + ' mb-4'}
            >
              {isLockoutExpired ? (
                <Check className="w-4 h-4 text-emerald-600 flex-shrink-0 mt-0.5" aria-hidden="true" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0 mt-0.5" aria-hidden="true" />
              )}
              <div className="flex-1">
                <span className="font-medium">{displayError}</span>
                {isLockedOut && (
                  <div className="mt-2.5 flex items-center justify-between flex-wrap gap-2 pt-2 border-t border-rose-200/60">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-rose-800">
                      <Clock className="w-3.5 h-3.5 text-rose-700" aria-hidden="true" />
                      <span>Cooldown remaining:</span>
                    </div>
                    <div className="inline-flex flex-wrap items-center gap-1.5 rounded-md border border-rose-200 bg-white px-2 py-1 text-xs font-semibold tabular-nums text-rose-800">
                      <span>{formatCountdown(lockoutSeconds)}</span>
                      <span className="font-normal text-rose-700">
                        ({lockoutSeconds}s decreasing)
                      </span>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Account Email */}
            <div>
              <label htmlFor="email" className={authLabel}>
                Account Email
              </label>
              <div className="relative">
                <input
                  id="email"
                  name="email"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  autoCapitalize="none"
                  spellCheck={false}
                  required
                  disabled={isSubmitting}
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    clearError();
                  }}
                  aria-invalid={errorMessage ? true : undefined}
                  aria-describedby={errorMessage ? errorId : undefined}
                  placeholder="e.g. resident@example.com"
                  className={authInput + ' pr-12'}
                />
                <ValidTick show={emailLooksValid} />
              </div>
            </div>

            {/* Password */}
            <div>
              <label htmlFor="password" className={authLabel}>Password</label>
              <div className="relative">
                <input
                  id="password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  disabled={isSubmitting}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    clearError();
                  }}
                  onKeyUp={handleKeyEvent}
                  onKeyDown={handleKeyEvent}
                  onBlur={() => setCapsLockOn(false)}
                  aria-invalid={errorMessage ? true : undefined}
                  aria-describedby={errorMessage ? errorId : undefined}
                  placeholder="Enter your password"
                  className={authInput + ' pr-12'}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  disabled={isSubmitting}
                  aria-label={showPassword ? 'Hide entry' : 'Show entry'}
                  aria-pressed={showPassword}
                  className={authPasswordToggle}
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <Eye className="w-4 h-4" aria-hidden="true" />
                  )}
                </button>
              </div>

              {capsLockOn && (
                <p className="mt-1.5 flex items-center gap-1.5 text-xs text-amber-800" role="status">
                  <TriangleAlert className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Caps Lock is on</span>
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <button
                type="submit"
                disabled={isSubmitting || !email || !password || isLockedOut}
                aria-busy={isSubmitting}
                className={authPrimaryButton}
              >
                {isSubmitting && <Loader2 className="h-4 w-4 motion-safe:animate-spin" aria-hidden="true" />}
                {isLockedOut && <Clock className="h-4 w-4" aria-hidden="true" />}
                {isSubmitting ? 'Signing in…' : isLockedOut ? `Wait ${lockoutSeconds}s` : 'Sign In'}
              </button>

              <Link
                href={`/forgot-password${email.trim() ? `?email=${encodeURIComponent(email.trim().toLowerCase())}` : ''}`}
                className={authTextLink}
              >
                Forgot password?
              </Link>
            </div>

            <div className="border-t border-slate-200 pt-4">
              <button
                type="button"
                onClick={handleOpenFaceLogin}
                disabled={isSubmitting || isLockedOut}
                className={authSecondaryButton + ' w-full'}
              >
                <Camera className="w-4 h-4 text-emerald-700" aria-hidden="true" />
                <span>Facial Verification Sign In</span>
              </button>
            </div>
          </form>

          <div className="mt-3 flex flex-wrap justify-between gap-x-4">
            <Link href="/register" className={authTextLink}>Create a resident account</Link>
            <Link href="/" className={authTextLink}>
              ← Back to home
            </Link>
          </div>
        </div>
      </AuthShell>

      {/* Live Facial Biometric Capture Modal for Sign In */}
      <FaceCaptureModal
        isOpen={isFaceModalOpen}
        onCapture={handleFaceLoginCapture}
        onClose={() => setIsFaceModalOpen(false)}
        mode="login"
      />
    </>
  );
}
