'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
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
  ShieldCheck,
  TriangleAlert,
} from 'lucide-react';
import FaceCaptureModal from '@/components/verification/FaceCaptureModal';

const raleway = { className: 'font-sans' };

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

/* ---------- Shared styles (identical to register) ---------- */

const labelClass = 'block text-sm font-semibold text-slate-800 mb-1';
const underlineInput =
  'w-full bg-transparent border-0 border-b-2 border-emerald-200 px-0 pt-1.5 pb-2 pr-8 text-sm text-slate-900 ' +
  'placeholder:text-slate-400 outline-none focus:outline-none focus-visible:outline-none transition-colors focus:border-emerald-600 focus:ring-0 ' +
  'disabled:opacity-60 aria-[invalid=true]:border-rose-400';

function ValidTick({ show }: { show: boolean }) {
  return (
    <Check
      className={`pointer-events-none absolute right-0 bottom-3 w-4 h-4 text-emerald-500 transition-opacity ${show ? 'opacity-100' : 'opacity-0'
        }`}
      aria-hidden="true"
    />
  );
}

/* Layered organic wave edge between the green panel and the white form panel. */
function CloudEdge() {
  return (
    <svg
      className="hidden md:block absolute inset-y-0 -right-px h-full w-24 lg:w-32 pointer-events-none z-20"
      viewBox="0 0 100 600"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <path
        fill="#ffffff"
        fillOpacity="0.18"
        d="M100,0 L18,0 C-2,45 40,75 14,120 C-8,160 36,200 12,245 C-10,290 34,325 10,372 C-8,415 36,455 14,500 C-2,540 30,572 18,600 L100,600 Z"
      />
      <path
        fill="#ffffff"
        fillOpacity="0.35"
        d="M100,0 L40,0 C18,42 62,78 36,122 C12,165 58,205 34,250 C12,295 56,330 32,375 C12,420 58,458 36,503 C20,540 52,574 40,600 L100,600 Z"
      />
      <path
        fill="#ffffff"
        d="M100,0 L66,0 C44,38 86,72 62,116 C40,158 82,198 60,242 C40,286 80,324 58,368 C40,410 82,448 62,494 C48,530 76,568 66,600 L100,600 Z"
      />
    </svg>
  );
}

/* ---------- Page ---------- */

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
    const match = rawMessage.match(/wait (\d+) seconds/i);
    if (match) {
      const secs = parseInt(match[1], 10);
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
      setPassword('');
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
        className={`${raleway.className} fixed inset-0 z-30 flex items-center justify-center bg-[#f4f8f5] p-6`}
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
            <h2 className="text-lg font-extrabold text-emerald-950">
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
    // Pinned to the viewport so nothing from the parent layout (padding, footer, body height) can show as a white strip under the green panel.
    <div className={`${raleway.className} fixed inset-0 overflow-y-auto overflow-x-hidden bg-white`}>
    <div className="relative flex min-h-full w-full flex-col md:flex-row">
      {/* ---------- Left: full-height brand panel ---------- */}
      <aside className="relative w-full md:w-[38%] lg:w-[34%] bg-gradient-to-b from-[#064e3b] via-[#047857] to-[#022c22] text-white px-8 sm:px-12 pt-28 sm:pt-32 md:pt-36 pb-12 flex flex-col justify-between items-center text-center shrink-0 z-10">
        <div className="flex flex-col items-center gap-4 md:flex-1 md:justify-center md:pr-6 max-w-xs mx-auto">
          <p className="text-lg font-semibold tracking-wide text-emerald-100">Welcome to</p>

          <div className="w-24 h-24 rounded-full bg-white flex items-center justify-center shadow-xl shadow-emerald-950/40 my-1">
            <Recycle className="w-12 h-12 text-emerald-700" aria-hidden="true" />
          </div>

          <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight -mt-1 text-white">SABTRACK</h2>

          <p className="text-xs sm:text-sm leading-relaxed text-emerald-100/90 font-normal max-w-[16rem]">
            The Barangay Sabang Solid Waste Management Platform. Sign in to monitor collection schedules,
            submit violation reports, and earn civic SAB-Points.
          </p>
        </div>

        <div className="flex items-start gap-2.5 text-left text-xs leading-relaxed text-emerald-100/80 md:pr-6 mt-8 max-w-[17rem]">
          <ShieldCheck className="w-4 h-4 flex-shrink-0 mt-0.5 text-emerald-200" aria-hidden="true" />
          <p>
            <span className="font-bold text-white">Privacy-first.</span> Authenticated session
            security with encrypted credentials and zero public identity leakage.
          </p>
        </div>

        <CloudEdge />
      </aside>

      {/* ---------- Right: full-height form panel ---------- */}
      <section className="flex-1 w-full bg-white flex flex-col justify-center px-6 sm:px-12 md:px-14 lg:px-20 pt-28 sm:pt-32 md:pt-36 pb-16 relative z-10 overflow-y-auto">
        <div className="max-w-md w-full mx-auto">
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-800 text-left mb-2">
            Welcome back
          </h1>
          <p className="text-sm text-slate-500 text-left mb-8">
            Sign in to your SABTRACK account to continue
          </p>

          {/* Session Expired Notice */}
          {expiredNotice && !displayError && !successNotice && (
            <div
              role="status"
              className="mb-5 p-3.5 rounded-2xl text-xs flex items-start gap-2.5 bg-amber-50 text-amber-900 border border-amber-200"
            >
              <Clock className="w-4 h-4 text-amber-700 flex-shrink-0 mt-0.5" aria-hidden="true" />
              <div className="flex-1 font-medium">{expiredNotice}</div>
            </div>
          )}

          {/* Registration / Account Creation Success Notice */}
          {successNotice && !displayError && (
            <div
              role="status"
              className="mb-5 p-3.5 rounded-2xl text-xs flex items-start gap-2.5 bg-emerald-50 text-emerald-900 border border-emerald-200 animate-in fade-in"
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
              className={`mb-5 p-3.5 rounded-2xl text-xs flex items-start gap-2.5 border transition-colors ${
                isLockoutExpired
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-rose-50 text-rose-800 border-rose-200'
              }`}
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
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-rose-800">
                      <Clock className="w-3.5 h-3.5 text-rose-600 animate-pulse" aria-hidden="true" />
                      <span>Cooldown remaining:</span>
                    </div>
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white border border-rose-200 shadow-xs font-mono text-xs font-bold text-rose-700 tabular-nums">
                      <span className="inline-block w-1.5 h-1.5 rounded-full bg-rose-500 animate-ping" aria-hidden="true" />
                      <span>{formatCountdown(lockoutSeconds)}</span>
                      <span className="text-[10px] font-normal text-rose-500">
                        ({lockoutSeconds}s decreasing)
                      </span>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-6">
            {/* Account Email */}
            <div>
              <label htmlFor="email" className={labelClass}>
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
                  autoFocus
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
                  className={underlineInput}
                />
                <ValidTick show={emailLooksValid} />
              </div>
            </div>

            {/* Password */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="password" className="block text-sm font-semibold text-slate-800">
                  Password
                </label>
                <Link
                  href={`/forgot-password${email.trim() ? `?email=${encodeURIComponent(email.trim().toLowerCase())}` : ''}`}
                  className="text-xs font-semibold text-emerald-700 hover:text-emerald-900 hover:underline transition-colors"
                >
                  Forgot password?
                </Link>
              </div>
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
                  className={underlineInput}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  disabled={isSubmitting}
                  aria-label={showPassword ? 'Hide entry' : 'Show entry'}
                  aria-pressed={showPassword}
                  className="absolute right-0 bottom-2 p-1 text-slate-400 hover:text-emerald-700 focus-visible:text-emerald-700 outline-none rounded transition-colors"
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <Eye className="w-4 h-4" aria-hidden="true" />
                  )}
                </button>
              </div>

              {capsLockOn && (
                <p className="mt-1.5 flex items-center gap-1.5 text-[11px] text-amber-700" role="status">
                  <TriangleAlert className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Caps Lock is on</span>
                </p>
              )}
            </div>

            {/* Actions */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-2">
              <button
                type="submit"
                disabled={isSubmitting || !email || !password || isLockedOut}
                aria-busy={isSubmitting}
                className="inline-flex items-center justify-center rounded-full px-8 py-3 text-sm font-bold text-white
                  bg-gradient-to-b from-emerald-500 to-emerald-700 shadow-lg shadow-emerald-700/30
                  transition hover:from-emerald-500 hover:to-emerald-800 hover:shadow-emerald-700/40
                  focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2
                  disabled:opacity-50 disabled:cursor-not-allowed disabled:shadow-none"
              >
                {isSubmitting && <Loader2 className="w-4 h-4 mr-2 animate-spin" aria-hidden="true" />}
                {isLockedOut && <Clock className="w-4 h-4 mr-2 animate-pulse" aria-hidden="true" />}
                {isSubmitting ? 'Signing in…' : isLockedOut ? `Wait ${lockoutSeconds}s` : 'Sign In'}
              </button>

              <Link
                href="/register"
                aria-disabled={isSubmitting}
                className="inline-flex items-center justify-center rounded-full px-8 py-3 text-sm font-semibold
                  text-emerald-800 border-2 border-emerald-200 bg-white transition
                  hover:border-emerald-500 hover:bg-emerald-50
                  focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2"
              >
                Sign up
              </Link>
            </div>

            {/* Divider */}
            <div className="relative my-4">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-slate-200" />
              </div>
              <div className="relative flex justify-center text-xs uppercase">
                <span className="bg-white px-3 text-slate-400 font-semibold tracking-wider">
                  Or sign in with
                </span>
              </div>
            </div>

            {/* Facial Biometric Verification Login Option */}
            <button
              type="button"
              onClick={handleOpenFaceLogin}
              disabled={isSubmitting || isLockedOut}
              className="w-full inline-flex items-center justify-center gap-2.5 rounded-full px-6 py-2.5 text-xs sm:text-sm font-bold text-emerald-900 border-2 border-emerald-300 bg-emerald-50/70 hover:bg-emerald-100/90 hover:border-emerald-500 transition-all shadow-sm active:scale-[0.99] disabled:opacity-50"
            >
              <Camera className="w-4 h-4 text-emerald-700" />
              <span>Facial Verification Sign In</span>
            </button>

            {/* Helper text */}
            <p className="text-xs text-slate-500 text-center pt-2">
              New resident? Create an account to get started.
            </p>
          </form>

          <p className="text-center text-xs text-slate-500 mt-8">
            <Link href="/" className="hover:text-emerald-700 hover:underline">
              ← Back to home
            </Link>
          </p>
        </div>
      </section>

      {/* Live Facial Biometric Capture Modal for Sign In */}
      <FaceCaptureModal
        isOpen={isFaceModalOpen}
        onCapture={handleFaceLoginCapture}
        onClose={() => setIsFaceModalOpen(false)}
        mode="login"
      />
    </div>
    </div>
  );
}