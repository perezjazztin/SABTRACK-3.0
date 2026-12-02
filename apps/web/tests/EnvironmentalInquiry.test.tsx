import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import Home from '@/app/page';
import * as apiClient from '@/lib/api-client';

vi.mock('@/lib/api-client', () => ({
  submitEnvironmentalInquiry: vi.fn(),
}));

describe('Home Environmental Desk Inquiry Form', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('submits the Environmental Desk inquiry to the backend API and shows success confirmation', async () => {
    vi.mocked(apiClient.submitEnvironmentalInquiry).mockResolvedValueOnce({
      success: true,
      message: 'Inquiry sent successfully to the Barangay Sabang Environmental Desk.',
      recipient: 'sabtrack.system@gmail.com',
    });

    render(<Home />);

    fireEvent.change(screen.getByLabelText(/Your name/i), {
      target: { value: 'Maria Clara' },
    });
    fireEvent.change(screen.getByLabelText(/Contact email or phone/i), {
      target: { value: 'maria.clara@gmail.com' },
    });
    fireEvent.change(screen.getByLabelText(/Topic category/i), {
      target: { value: 'Violation Follow-up' },
    });
    fireEvent.change(screen.getByLabelText(/Inquiry message/i), {
      target: { value: 'Missed garbage pickup along Purok 2.' },
    });

    fireEvent.click(screen.getByRole('button', { name: /Submit inquiry/i }));

    await waitFor(() => {
      expect(apiClient.submitEnvironmentalInquiry).toHaveBeenCalledWith({
        name: 'Maria Clara',
        contact: 'maria.clara@gmail.com',
        category: 'Violation Follow-up',
        message: 'Missed garbage pickup along Purok 2.',
      });
    });

    expect(await screen.findByText(/Inquiry sent successfully!/i)).toBeInTheDocument();
  });

  it('displays an error alert if inquiry delivery fails', async () => {
    vi.mocked(apiClient.submitEnvironmentalInquiry).mockRejectedValueOnce(
      new Error('Unable to send your inquiry right now.')
    );

    render(<Home />);

    fireEvent.change(screen.getByLabelText(/Your name/i), {
      target: { value: 'Juan Dela Cruz' },
    });
    fireEvent.change(screen.getByLabelText(/Contact email or phone/i), {
      target: { value: 'juan@gmail.com' },
    });
    fireEvent.change(screen.getByLabelText(/Inquiry message/i), {
      target: { value: 'Need schedule details for Purok 5.' },
    });

    fireEvent.click(screen.getByRole('button', { name: /Submit inquiry/i }));

    expect(await screen.findByText(/Could not send inquiry/i)).toBeInTheDocument();
    expect(screen.getByText(/Unable to send your inquiry right now\./i)).toBeInTheDocument();
  });
});
