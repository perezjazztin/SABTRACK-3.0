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
} from 'lucide-react';
import { confirmPasswordReset, requestPasswordReset } from '@/lib/api-client';
import { MIN_PASSWORD_LENGTH, evaluatePasswordPolicy } from '@/lib/password-policy';
import AuthShell, {
  authErrorNotice, authInput, authLabel, authPasswordToggle, authPrimaryButton,
  authRecoveryHeading, authSecondaryButton, authSuccessNotice, authTextLink,
} from '@/components/auth/AuthShell';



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
  const passwordPolicy = evaluatePasswordPolicy(newPassword);
  const passwordInvalid = newPassword.length > 0 && !passwordPolicy.valid;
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
    if (!passwordPolicy.valid) {
      setErrorMessage(passwordPolicy.errorMessage ?? `Password must be at least ${MIN_PASSWORD_LENGTH} characters and include an uppercase letter, lowercase letter, and number.`);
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
    <AuthShell centered>
      <div className="mx-auto w-full max-w-md">
        <h1 id="auth-title" className={authRecoveryHeading}>
          {mode === 'request' ? 'Forgot your password?' : 'Set a new password'}
        </h1>
        <p className="mb-5 mt-2 text-sm leading-relaxed text-slate-600 sm:text-base">
          {mode === 'request'
            ? 'Enter your registered email address and we will send you a password reset link.'
            : 'Enter your reset token and choose a new password (at least 6 characters with uppercase, lowercase, and a number).'}
        </p>

        {errorMessage && (
          <div
            role="alert"
            className={authErrorNotice + ' mb-4'}
          >
            <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0 mt-0.5" aria-hidden="true" />
            <span className="font-medium">{errorMessage}</span>
          </div>
        )}

        {statusMessage && (
          <div
            role="status"
            className={authSuccessNotice + ' mb-4'}
          >
            <CheckCircle className="w-4 h-4 text-emerald-600 flex-shrink-0 mt-0.5" aria-hidden="true" />
            <span className="font-medium">{statusMessage}</span>
          </div>
        )}

        {mode === 'request' ? (
          <form onSubmit={handleRequestSubmit} className="space-y-4">
            <div>
              <label htmlFor="reset-email" className={authLabel}>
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
                  className={authInput + ' pr-12'}
                />
                <Check
                  className={`pointer-events-none absolute right-4 top-3.5 h-4 w-4 text-emerald-700 transition-opacity ${
                    emailLooksValid ? 'opacity-100' : 'opacity-0'
                  }`}
                  aria-hidden="true"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-2.5 pt-1">
              <button
                type="submit"
                disabled={isSubmitting || !email.trim()}
                aria-busy={isSubmitting}
                className={authPrimaryButton}
              >
                {isSubmitting ? (
                  <Loader2 className="h-4 w-4 motion-safe:animate-spin" aria-hidden="true" />
                ) : (
                  <Mail className="h-4 w-4" aria-hidden="true" />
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
                className={authSecondaryButton}
              >
                <KeyRound className="h-4 w-4" aria-hidden="true" />
                I have a reset token
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleResetSubmit} className="space-y-4">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-x-3">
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
                  className={authTextLink}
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
                className={authInput}
              />
            </div>

            <div>
              <label htmlFor="new-password" className={authLabel}>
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
                  aria-invalid={passwordInvalid || undefined}
                  aria-describedby="reset-password-requirements"
                  placeholder={`Minimum ${MIN_PASSWORD_LENGTH} characters`}
                  className={authInput + ' pr-12'}
                />
                <button
                  type="button"
                  onClick={() => setShowNewPassword((v) => !v)}
                  disabled={isSubmitting || isDone}
                  aria-label={showNewPassword ? 'Hide new password' : 'Show new password'}
                  className={authPasswordToggle}
                >
                  {showNewPassword ? <EyeOff className="w-4 h-4" aria-hidden="true" /> : <Eye className="w-4 h-4" aria-hidden="true" />}
                </button>
              </div>
            </div>

            <div>
              <ul id="reset-password-requirements" className="mb-3 grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-slate-600">
                {passwordPolicy.checks.map(({ id, label, met }) => (
                  <li key={id} className={'flex items-center gap-1.5 ' + (met ? 'text-emerald-800 font-medium' : '')}>
                    <Check className={'h-3 w-3 shrink-0 ' + (met ? 'opacity-100' : 'opacity-30')} aria-hidden="true" />
                    <span>{label}</span>
                  </li>
                ))}
              </ul>
              <label htmlFor="confirm-new-password" className={authLabel}>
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
                  aria-describedby={passwordsMismatch ? 'reset-password-mismatch' : undefined}
                  placeholder="Re-enter your new password"
                  className={authInput + ' pr-12'}
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword((v) => !v)}
                  disabled={isSubmitting || isDone}
                  aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                  className={authPasswordToggle}
                >
                  {showConfirmPassword ? <EyeOff className="w-4 h-4" aria-hidden="true" /> : <Eye className="w-4 h-4" aria-hidden="true" />}
                </button>
              </div>
              {passwordsMismatch && (
                <p id="reset-password-mismatch" className="mt-1 text-xs text-rose-800" role="status">
                  Passwords do not match
                </p>
              )}
            </div>

            <div className="flex flex-wrap gap-2.5 pt-1">
              {isDone ? (
                <Link
                  href="/login?reset=success"
                  className={authPrimaryButton}
                >
                  Proceed to Sign In →
                </Link>
              ) : (
                <button
                  type="submit"
                  disabled={
                    isSubmitting ||
                    token.trim().length < 16 ||
                    !passwordPolicy.valid ||
                    newPassword !== confirmPassword
                  }
                  aria-busy={isSubmitting}
                  className={authPrimaryButton}
                >
                  {isSubmitting && <Loader2 className="h-4 w-4 motion-safe:animate-spin" aria-hidden="true" />}
                  {isSubmitting ? 'Resetting password…' : 'Reset Password'}
                </button>
              )}
            </div>
          </form>
        )}

        <p className="mt-3">
          <Link href="/login" className={authTextLink}>
            ← Back to Sign In
          </Link>
        </p>
      </div>
    </AuthShell>
  );
}
