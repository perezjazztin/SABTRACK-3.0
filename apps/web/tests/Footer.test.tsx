import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';
import { Footer } from '@/components/Footer';

let mockPathname = '/';

vi.mock('next/navigation', () => ({
  usePathname: () => mockPathname,
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
  }),
}));

describe('Footer Component Modern Civic Styling & LGU Attribution', () => {
  beforeEach(() => {
    mockPathname = '/';
  });

  it('renders Barangay Sabang branding, statutory compliance badges, navigation links, and LGU contacts', () => {
    const { container } = render(<Footer />);

    // Branding & Location
    expect(screen.getByText('SABTRACK')).toBeInTheDocument();
    expect(screen.getByText(/Barangay Sabang • Lipa City/i)).toBeInTheDocument();
    expect(
      screen.getByText(/A community platform for Barangay Sabang: collection schedules, waste reports, awareness learning and civic rewards/i)
    ).toBeInTheDocument();

    // Statutory Compliance Chips
    expect(screen.getByText(/RA 9003 aligned/i)).toBeInTheDocument();
    expect(screen.getByText(/RA 10173 privacy/i)).toBeInTheDocument();

    // Explore Navigation Links
    expect(screen.getByRole('link', { name: /How it works/i })).toHaveAttribute('href', '/#how-it-works');
    expect(screen.getByRole('link', { name: /Sorting guide/i })).toHaveAttribute('href', '/#guide');
    expect(screen.getByRole('link', { name: /About/i })).toHaveAttribute('href', '/#about');
    expect(screen.getByRole('link', { name: /Contact/i })).toHaveAttribute('href', '/#contact');

    // LGU Contacts & Copyright
    expect(screen.getByText('(043) 784-2190')).toBeInTheDocument();
    expect(screen.getByText('sabtrack.system@gmail.com')).toBeInTheDocument();
    expect(screen.getByText(/Mon–Fri, 8:00 AM – 5:00 PM/i)).toBeInTheDocument();
    expect(
      screen.getByText(/© 2026 SABTRACK Development Team • Built for Barangay Sabang environmental stewardship\./i)
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Back to top/i })).toHaveAttribute('href', '#home');

    // Ensure legacy neomorphism classes are removed from the footer
    expect(container.querySelectorAll('.neu-card').length).toBe(0);
    expect(container.querySelectorAll('.neu-socket').length).toBe(0);
    expect(container.querySelectorAll('.neu-chip').length).toBe(0);
  });

  it('hides the public landing footer on authenticated portals and auth screens', () => {
    mockPathname = '/admin/schedules';
    const { container, rerender } = render(<Footer />);
    expect(container.querySelector('footer')).not.toBeInTheDocument();

    mockPathname = '/login';
    rerender(<Footer />);
    expect(container.querySelector('footer')).not.toBeInTheDocument();
  });
});
