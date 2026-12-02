'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  Check,
  CheckCircle,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Mail,
  Recycle,
  ShieldCheck,
} from 'lucide-react';
import { confirmPasswordReset, requestPasswordReset } from '@/lib/api-client';

const MIN_PASSWORD_LENGTH = 8;

const labelClass = 'block text-sm font-semibold text-slate-800 mb-1';
const underlineInput =
  'w-full bg-transparent border-0 border-b-2 border-emerald-200 px-0 pt-1.5 pb-2 pr-8 text-sm text-slate-900 ' +
  'placeholder:text-slate-400 outline-none focus:outline-none focus-visible:outline-none transition-colors focus:border-emerald-600 focus:ring-0 ' +
  'disabled:opacity-60 aria-[invalid=true]:border-rose-400';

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

export default function ForgotPasswordPage() {
  const router = useRouter();
  const redirectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [mode, setMode] = useState<'request' | 'reset'>('request');
  const [email, setEmail] = useState('');
  const [token, setToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDone, setIsDone] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    try {
      if (typeof window !== 'undefined') {
        const params = new URLSearchParams(window.location.search);
        const urlToken = params.get('token');
        const urlEmail = params.get('email');
        if (urlEmail) {
          setEmail(urlEmail);
        }
        if (urlToken && urlToken.trim()) {
          setToken(urlToken.trim());
          setMode('reset');
        }
      }
    } catch {
      // Ignore URLSearchParams errors in restricted environments
    }

    return () => {
      if (redirectTimer.current) {
        clearTimeout(redirectTimer.current);
      }
    };
  }, []);

  const emailLooksValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const passwordsMismatch = confirmPassword.length > 0 && newPassword !== confirmPassword;

  const handleRequestSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    setErrorMessage(null);
    setStatusMessage(null);

    if (!emailLooksValid) {
      setErrorMessage('Please enter a valid email address.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await requestPasswordReset(email.trim().toLowerCase());
      setStatusMessage(res.message);
    } catch (err) {
      setErrorMessage(
        err instanceof Error && err.message
          ? err.message
          : 'Unable to process password reset request. Please try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting || isDone) return;

    setErrorMessage(null);
    setStatusMessage(null);

    if (token.trim().length < 16) {
      setErrorMessage('Please provide a valid password reset token from your email.');
      return;
    }
    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      setErrorMessage(`Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`);
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMessage('Passwords do not match. Please verify both entries.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await confirmPasswordReset(token.trim(), newPassword);
      setIsDone(true);
      setStatusMessage(res.message);
      redirectTimer.current = setTimeout(() => {
        router.push('/login?reset=success');
      }, 1200);
    } catch (err) {
      setErrorMessage(
        err instanceof Error && err.message
          ? err.message
          : 'Unable to reset password. The reset token may be invalid or expired.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="font-sans w-full min-h-screen flex flex-col md:flex-row relative bg-white overflow-x-hidden">
      {/* Left: Brand panel */}
      <aside className="relative w-full md:w-[38%] lg:w-[34%] bg-gradient-to-b from-[#064e3b] via-[#047857] to-[#022c22] text-white px-8 sm:px-12 pt-28 sm:pt-32 md:pt-36 pb-12 flex flex-col justify-between items-center text-center shrink-0 z-10">
        <div className="flex flex-col items-center gap-4 md:flex-1 md:justify-center md:pr-6 max-w-xs mx-auto">
          <p className="text-lg font-semibold tracking-wide text-emerald-100">Account Recovery</p>

          <div className="w-24 h-24 rounded-full bg-white flex items-center justify-center shadow-xl shadow-emerald-950/40 my-1">
            <Recycle className="w-12 h-12 text-emerald-700" aria-hidden="true" />
          </div>

          <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight -mt-1 text-white">SABTRACK 3.0</h2>

          <p className="text-xs sm:text-sm leading-relaxed text-emerald-100/90 font-normal max-w-[16rem]">
            Securely recover access to your Barangay Sabang resident or staff account with a single-use reset link.
          </p>
        </div>

        <div className="flex items-start gap-2.5 text-left text-xs leading-relaxed text-emerald-100/80 md:pr-6 mt-8 max-w-[17rem]">
          <ShieldCheck className="w-4 h-4 flex-shrink-0 mt-0.5 text-emerald-200" aria-hidden="true" />
          <p>
            <span className="font-bold text-white">Single-use protection.</span> Reset links expire in
            30 minutes and immediately invalidate prior active sessions.
          </p>
        </div>

        <CloudEdge />
      </aside>

      {/* Right: Form panel */}
      <section className="flex-1 w-full bg-white flex flex-col justify-center px-6 sm:px-12 md:px-14 lg:px-20 pt-28 sm:pt-32 md:pt-36 pb-16 relative z-10 overflow-y-auto">
        <div className="max-w-md w-full mx-auto">
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-800 text-left mb-2">
            {mode === 'request' ? 'Forgot your password?' : 'Set a new password'}
          </h1>
          <p className="text-sm text-slate-500 text-left mb-8">
            {mode === 'request'
              ? 'Enter your registered email address and we will send you a password reset link.'
              : 'Enter your reset token and choose a strong new password (minimum 8 characters).'}
          </p>

          {errorMessage && (
            <div
              role="alert"
              className="mb-5 p-3.5 rounded-2xl text-xs flex items-start gap-2.5 bg-rose-50 text-rose-800 border border-rose-200"
            >
              <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0 mt-0.5" aria-hidden="true" />
              <span className="font-medium">{errorMessage}</span>
            </div>
          )}

          {statusMessage && (
            <div
              role="status"
              className="mb-5 p-3.5 rounded-2xl text-xs flex items-start gap-2.5 bg-emerald-50 text-emerald-900 border border-emerald-200"
            >
              <CheckCircle className="w-4 h-4 text-emerald-600 flex-shrink-0 mt-0.5" aria-hidden="true" />
              <span className="font-medium">{statusMessage}</span>
            </div>
          )}

          {mode === 'request' ? (
            <form onSubmit={handleRequestSubmit} className="space-y-6">
              <div>
                <label htmlFor="reset-email" className={labelClass}>
                  Account Email
                </label>
                <div className="relative">
                  <input
                    id="reset-email"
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
                      setErrorMessage(null);
                    }}
                    placeholder="e.g. resident@example.com"
                    className={underlineInput}
                  />
                  <Check
                    className={`pointer-events-none absolute right-0 bottom-3 w-4 h-4 text-emerald-500 transition-opacity ${
                      emailLooksValid ? 'opacity-100' : 'opacity-0'
                    }`}
                    aria-hidden="true"
                  />
                </div>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-2">
                <button
                  type="submit"
                  disabled={isSubmitting || !email.trim()}
                  aria-busy={isSubmitting}
                  className="inline-flex items-center justify-center rounded-full px-8 py-3 text-sm font-bold text-white
                    bg-gradient-to-b from-emerald-500 to-emerald-700 shadow-lg shadow-emerald-700/30
                    transition hover:from-emerald-500 hover:to-emerald-800
                    disabled:opacity-50 disabled:cursor-not-allowed disabled:shadow-none"
                >
                  {isSubmitting ? (
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" aria-hidden="true" />
                  ) : (
                    <Mail className="w-4 h-4 mr-2" aria-hidden="true" />
                  )}
                  {isSubmitting ? 'Sending link…' : 'Send Reset Link'}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setErrorMessage(null);
                    setStatusMessage(null);
                    setMode('reset');
                  }}
                  className="inline-flex items-center justify-center rounded-full px-6 py-3 text-xs font-semibold
                    text-emerald-800 border-2 border-emerald-200 bg-white transition
                    hover:border-emerald-500 hover:bg-emerald-50"
                >
                  <KeyRound className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
                  I have a reset token
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleResetSubmit} className="space-y-6">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="reset-token" className="block text-sm font-semibold text-slate-800">
                    Reset Token
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setErrorMessage(null);
                      setStatusMessage(null);
                      setMode('request');
                    }}
                    className="text-xs font-semibold text-emerald-700 hover:underline"
                  >
                    Request a new link
                  </button>
                </div>
                <input
                  id="reset-token"
                  name="token"
                  type="text"
                  required
                  disabled={isSubmitting || isDone}
                  value={token}
                  onChange={(e) => {
                    setToken(e.target.value);
                    setErrorMessage(null);
                  }}
                  placeholder="Paste the reset token from your email"
                  className={`${underlineInput} font-mono text-xs`}
                />
              </div>

              <div>
                <label htmlFor="new-password" className={labelClass}>
                  New Password
                </label>
                <div className="relative">
                  <input
                    id="new-password"
                    name="newPassword"
                    type={showNewPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    minLength={MIN_PASSWORD_LENGTH}
                    disabled={isSubmitting || isDone}
                    value={newPassword}
                    onChange={(e) => {
                      setNewPassword(e.target.value);
                      setErrorMessage(null);
                    }}
                    placeholder={`Minimum ${MIN_PASSWORD_LENGTH} characters`}
                    className={underlineInput}
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPassword((v) => !v)}
                    aria-label={showNewPassword ? 'Hide new password' : 'Show new password'}
                    className="absolute right-0 bottom-2 p-1 text-slate-400 hover:text-emerald-700"
                  >
                    {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="confirm-new-password" className={labelClass}>
                  Confirm New Password
                </label>
                <div className="relative">
                  <input
                    id="confirm-new-password"
                    name="confirmPassword"
                    type={showConfirmPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    minLength={MIN_PASSWORD_LENGTH}
                    disabled={isSubmitting || isDone}
                    value={confirmPassword}
                    onChange={(e) => {
                      setConfirmPassword(e.target.value);
                      setErrorMessage(null);
                    }}
                    aria-invalid={passwordsMismatch ? true : undefined}
                    placeholder="Re-enter your new password"
                    className={underlineInput}
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword((v) => !v)}
                    aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                    className="absolute right-0 bottom-2 p-1 text-slate-400 hover:text-emerald-700"
                  >
                    {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                {passwordsMismatch && (
                  <p className="mt-1 text-[11px] text-rose-700" role="status">
                    Passwords do not match
                  </p>
                )}
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-2">
                {isDone ? (
                  <Link
                    href="/login?reset=success"
                    className="inline-flex items-center justify-center rounded-full px-8 py-3 text-sm font-bold text-white
                      bg-gradient-to-b from-emerald-500 to-emerald-700 shadow-lg shadow-emerald-700/30"
                  >
                    Proceed to Sign In →
                  </Link>
                ) : (
                  <button
                    type="submit"
                    disabled={
                      isSubmitting ||
                      token.trim().length < 16 ||
                      newPassword.length < MIN_PASSWORD_LENGTH ||
                      newPassword !== confirmPassword
                    }
                    aria-busy={isSubmitting}
                    className="inline-flex items-center justify-center rounded-full px-8 py-3 text-sm font-bold text-white
                      bg-gradient-to-b from-emerald-500 to-emerald-700 shadow-lg shadow-emerald-700/30
                      transition hover:from-emerald-500 hover:to-emerald-800
                      disabled:opacity-50 disabled:cursor-not-allowed disabled:shadow-none"
                  >
                    {isSubmitting && <Loader2 className="w-4 h-4 mr-2 animate-spin" aria-hidden="true" />}
                    {isSubmitting ? 'Resetting password…' : 'Reset Password'}
                  </button>
                )}
              </div>
            </form>
          )}

          <p className="text-center text-xs text-slate-500 mt-8">
            <Link href="/login" className="hover:text-emerald-700 hover:underline font-medium">
              ← Back to Sign In
            </Link>
          </p>
        </div>
      </section>
    </div>
  );
}
