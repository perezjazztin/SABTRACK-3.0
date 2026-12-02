import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import ForgotPasswordPage from '@/app/forgot-password/page';
import * as apiClient from '@/lib/api-client';

const mockPush = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
  }),
}));

describe('ForgotPasswordPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.history.pushState({}, '', '/forgot-password');
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('submits email to request a password reset link', async () => {
    const reqSpy = vi.spyOn(apiClient, 'requestPasswordReset').mockResolvedValue({
      message: 'If an account with that email exists, a password reset link has been sent.',
    });

    render(<ForgotPasswordPage />);

    fireEvent.change(screen.getByLabelText(/Account Email/i), {
      target: { value: 'Resident@Sabtrack.test' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Send Reset Link/i }));

    await waitFor(() => {
      expect(reqSpy).toHaveBeenCalledWith('resident@sabtrack.test');
      expect(
        screen.getByText(/If an account with that email exists, a password reset link has been sent\./i)
      ).toBeInTheDocument();
    });
  });

  it('pre-fills token from URL query and resets password cleanly', async () => {
    window.history.pushState({}, '', '/forgot-password?token=valid_reset_token_1234567890');

    const resetSpy = vi.spyOn(apiClient, 'confirmPasswordReset').mockResolvedValue({
      message: 'Password has been reset successfully. You can now sign in with your new password.',
    });

    render(<ForgotPasswordPage />);

    expect(screen.getByRole('heading', { name: /Set a new password/i })).toBeInTheDocument();
    const tokenInput = screen.getByLabelText(/Reset Token/i) as HTMLInputElement;
    expect(tokenInput.value).toBe('valid_reset_token_1234567890');

    fireEvent.change(screen.getByLabelText(/^New Password$/i), {
      target: { value: 'StrongNewPass2026!' },
    });
    fireEvent.change(screen.getByLabelText(/Confirm New Password/i), {
      target: { value: 'StrongNewPass2026!' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^Reset Password$/i }));

    await waitFor(() => {
      expect(resetSpy).toHaveBeenCalledWith('valid_reset_token_1234567890', 'StrongNewPass2026!');
      expect(screen.getByText(/Password has been reset successfully/i)).toBeInTheDocument();
      expect(screen.getByRole('link', { name: /Proceed to Sign In/i })).toHaveAttribute(
        'href',
        '/login?reset=success'
      );
    });
  });
});
