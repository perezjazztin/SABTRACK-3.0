'use client';

import React, { useState, useEffect } from 'react';
import { Bricolage_Grotesque } from 'next/font/google';
import {
  HelpCircle,
  ShieldCheck,
  X,
  Phone,
  Mail,
  Clock,
  MapPin,
} from 'lucide-react';
import { SabtrackLogo } from '@/components/SabtrackLogo';

// Same display font as the rest of the portal. The page components define
// --font-display on their own wrapper, so the footer (which lives in the layout,
// outside those wrappers) needs to define it too. Body text inherits the system font.
const display = Bricolage_Grotesque({ subsets: ['latin'], variable: '--font-display', axes: ['opsz'] });
const D = 'font-[family-name:var(--font-display)]';

export interface DashboardFooterProps {
  className?: string;
}

// Shared dialog shell so Help and Privacy look identical.
function FooterDialog({
  labelId,
  icon: Icon,
  title,
  subtitle,
  onClose,
  closeLabel,
  actionLabel,
  children,
}: {
  labelId: string;
  icon: React.ElementType;
  title: string;
  subtitle: string;
  onClose: () => void;
  closeLabel: string;
  actionLabel: string;
  children: React.ReactNode;
}) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={labelId}
      className={`${display.variable} fixed inset-0 z-50 flex items-center justify-center bg-[#082f23]/50 p-4 backdrop-blur-sm animate-in fade-in duration-150`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="max-h-[90vh] w-full max-w-lg space-y-5 overflow-y-auto rounded-3xl border border-white bg-white p-6 shadow-[0_30px_80px_-30px_rgba(6,78,59,0.55)] ring-1 ring-emerald-900/5 sm:p-7">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700">
              <Icon className="h-5 w-5" />
            </span>
            <div>
              <h3 id={labelId} className={`${D} text-lg font-extrabold leading-tight tracking-tight text-[#082f23]`}>
                {title}
              </h3>
              <p className="text-xs text-slate-500">{subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={closeLabel}
            className="shrink-0 rounded-full p-2 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600/40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {children}

        <div className="flex justify-end pt-1">
          <button
            type="button"
            onClick={onClose}
            className="h-10 rounded-xl bg-[#0b5d3f] px-5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-[#0a6b48] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600/40"
          >
            {actionLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

function InfoRow({
  icon: Icon,
  label,
  children,
}: {
  icon: React.ElementType;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-start gap-3 rounded-2xl bg-[#f4f8f5] p-3.5">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white text-emerald-700 shadow-sm">
        <Icon className="h-4 w-4" />
      </span>
      <div className="min-w-0">
        <span className="block text-sm font-bold text-slate-800">{label}</span>
        <span className="block text-[13px] leading-relaxed text-slate-600">{children}</span>
      </div>
    </div>
  );
}

function PolicyBlock({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl bg-[#f4f8f5] p-4">
      <span className="block text-sm font-bold text-[#082f23]">{title}</span>
      <p className="mt-1 text-[13px] leading-relaxed text-slate-600">{children}</p>
    </div>
  );
}

// Compact footer rendered at the bottom of administrative and resident portal layouts.
export const DashboardFooter: React.FC<DashboardFooterProps> = ({ className = '' }) => {
  const [helpOpen, setHelpOpen] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);

  // Close modals on Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setHelpOpen(false);
        setPrivacyOpen(false);
      }
    };

    if (helpOpen || privacyOpen) {
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [helpOpen, privacyOpen]);

  const linkClass =
    'inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[12px] font-semibold text-slate-600 transition-colors hover:bg-emerald-50 hover:text-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600/40';

  return (
    <>
      <footer
        className={`${display.variable} mt-auto w-full border-t border-slate-200/70 bg-white/85 px-4 py-3 text-xs text-slate-500 backdrop-blur-xl sm:px-6 lg:px-8 ${className}`}
        data-testid="dashboard-footer"
      >
        {/* sm:pr-40 keeps the links clear of the floating EcoBot button */}
        <div className="mx-auto flex max-w-[1440px] flex-col items-center justify-between gap-3 text-center sm:flex-row sm:pr-40 sm:text-left">
          {/* Left: brand, version and copyright */}
          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 sm:justify-start">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white shadow-sm ring-1 ring-emerald-100">
                <SabtrackLogo />
              </span>
              <span className={`${D} text-sm font-extrabold tracking-tight text-[#082f23]`}>SABTRACK</span>
              <span className="rounded-full bg-[#b6f23a]/40 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-900">
                v3.0.0
              </span>
            </div>

            <span className="hidden text-slate-300 sm:inline" aria-hidden="true">
              &bull;
            </span>

            <span className="text-[12px] text-slate-500">
              &copy; {new Date().getFullYear()} Barangay Sabang, Lipa City. All rights reserved.
            </span>
          </div>

          {/* Right: help and privacy */}
          <nav className="flex items-center gap-1" aria-label="Footer links">
            <button
              type="button"
              onClick={() => setHelpOpen(true)}
              className={linkClass}
              aria-label="Open Help & Support dialog"
            >
              <HelpCircle className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
              Help &amp; Support
            </button>
            <button
              type="button"
              onClick={() => setPrivacyOpen(true)}
              className={linkClass}
              aria-label="Open Privacy Policy dialog"
            >
              <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
              Privacy Policy
            </button>
          </nav>
        </div>
      </footer>

      {/* Help & Support */}
      {helpOpen && (
        <FooterDialog
          labelId="help-support-title"
          icon={HelpCircle}
          title="Help & Support"
          subtitle="Barangay Sabang Solid Waste Management Desk"
          onClose={() => setHelpOpen(false)}
          closeLabel="Close Help & Support dialog"
          actionLabel="Close"
        >
          <div className="space-y-2.5">
            <InfoRow icon={Phone} label="Hotline assistance">
              <span className="tabular-nums">(043) 784-2190 &bull; +63 917 842 1900</span>
            </InfoRow>
            <InfoRow icon={Mail} label="Support email">
              swmo@sabtrack.lipa.gov.ph
            </InfoRow>
            <InfoRow icon={Clock} label="Office hours">
              Monday &ndash; Friday, 8:00 AM &ndash; 5:00 PM
            </InfoRow>
            <InfoRow icon={MapPin} label="Barangay Hall">
              Barangay Sabang Council, Lipa City, Batangas 4217
            </InfoRow>
          </div>

          <div className="rounded-2xl border border-emerald-200/70 bg-emerald-50 p-4 text-[13px] leading-relaxed text-emerald-900">
            <span className="block font-bold">Need help with schedules or reports?</span>
            <p className="mt-1 text-emerald-800/90">
              For missed garbage pickups or urgent waste incidents, submit a report through{' '}
              <strong className="font-semibold">My Reports</strong> or reach the Barangay Desk during office hours.
            </p>
          </div>
        </FooterDialog>
      )}

      {/* Privacy Policy */}
      {privacyOpen && (
        <FooterDialog
          labelId="privacy-policy-title"
          icon={ShieldCheck}
          title="Data Privacy Policy"
          subtitle="Republic Act No. 10173 · Data Privacy Act of 2012"
          onClose={() => setPrivacyOpen(false)}
          closeLabel="Close Privacy Policy dialog"
          actionLabel="Understood"
        >
          <div className="space-y-2.5">
            <PolicyBlock title="1. Purpose and scope of data collection">
              SABTRACK processes user identity details exclusively for municipal waste collection scheduling,
              verified community incident reporting, and civic stewardship rewards in Barangay Sabang.
            </PolicyBlock>
            <PolicyBlock title="2. EXIF and GPS telemetry sanitization">
              In compliance with RA 10173, all user-submitted incident photos are automatically sanitized on upload
              to strip embedded EXIF camera telemetry and device identifiers.
            </PolicyBlock>
            <PolicyBlock title="3. Role-based confidentiality and integrity">
              Personal reports are accessible only to authorized Barangay Staff and Administrators. Unauthorized
              personnel are strictly kept away from confidential resident information.
            </PolicyBlock>
          </div>

          <div className="rounded-2xl border border-emerald-200/70 bg-emerald-50 p-4 text-[13px] leading-relaxed text-emerald-900">
            <span className="font-bold">Barangay Data Protection Officer:</span>{' '}
            swmo@sabtrack.lipa.gov.ph &bull; Barangay Sabang Council
          </div>
        </FooterDialog>
      )}
    </>
  );
};
