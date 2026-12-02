'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Bricolage_Grotesque, Figtree } from 'next/font/google';
import { ArrowRight, ArrowUp, Clock, Leaf, Mail, Phone, ShieldCheck, Scale } from 'lucide-react';
export { DashboardFooter } from './DashboardFooter';

const display = Bricolage_Grotesque({ subsets: ['latin'], variable: '--font-display', axes: ['opsz'] });
const body = Figtree({ subsets: ['latin'], variable: '--font-body' });

const D = 'font-[family-name:var(--font-display)]';
const ring = 'focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-400/50';

/* Concentric rings, same decorative shape used on the landing page */
function Rings({ className = '' }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 200 200" className={`pointer-events-none absolute ${className}`} fill="none" stroke="currentColor">
      {[90, 70, 50, 30].map((r) => <circle key={r} cx="100" cy="100" r={r} strokeWidth="1.5" />)}
    </svg>
  );
}

const LINKS = [
  { label: 'How it works', href: '/#how-it-works' },
  { label: 'Sorting guide', href: '/#guide' },
  { label: 'About', href: '/#about' },
  { label: 'Contact', href: '/#contact' },
];

const CONTACTS = [
  { icon: Phone, label: 'Hotline', text: '(043) 784-2190', href: 'tel:+63437842190' },
  { icon: Mail, label: 'Email', text: 'sabtrack.system@gmail.com', href: 'mailto:sabtrack.system@gmail.com' },
  { icon: Clock, label: 'Office hours', text: 'Mon–Fri, 8:00 AM – 5:00 PM' },
];

// Landing page footer displaying project metadata, academic attribution, and LGU emergency contacts.
export const Footer: React.FC = () => {
  const pathname = usePathname() || '';
  const isDashboard =
    pathname.startsWith('/admin') ||
    pathname.startsWith('/staff') ||
    pathname.startsWith('/resident');
  const isAuthPage =
    pathname === '/register' ||
    pathname.startsWith('/register') ||
    pathname === '/login' ||
    pathname.startsWith('/login');

  // Dashboards and full-screen auth pages do not render the main landing footer
  if (isDashboard || isAuthPage) {
    return null;
  }

  return (
    <footer
      className={`${display.variable} ${body.variable} font-[family-name:var(--font-body)] mt-auto relative overflow-hidden rounded-t-[2.5rem] sm:rounded-t-[3rem] bg-gradient-to-b from-[#064e3b] via-[#043327] to-[#021f17] text-emerald-100 antialiased`}
    >
      {/* Ambient background */}
      <div aria-hidden="true" className="pointer-events-none absolute -top-24 left-1/4 h-96 w-96 rounded-full bg-emerald-400/15 blur-3xl" />
      <div aria-hidden="true" className="pointer-events-none absolute -bottom-32 right-1/4 h-80 w-80 rounded-full bg-lime-300/10 blur-3xl" />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-60"
        style={{
          backgroundImage: 'radial-gradient(rgba(255,255,255,0.07) 1px, transparent 1px)',
          backgroundSize: '26px 26px',
          maskImage: 'linear-gradient(to bottom, black 0%, transparent 70%)',
          WebkitMaskImage: 'linear-gradient(to bottom, black 0%, transparent 70%)',
        }}
      />
      <Rings className="-bottom-24 -right-20 h-72 w-72 text-lime-300/10" />

      <div className="relative z-10 mx-auto max-w-7xl px-4 pb-6 pt-10 sm:px-6 lg:px-8">
        {/* Main grid */}
        <div className="grid grid-cols-1 items-start gap-8 md:grid-cols-12 md:gap-10">
          {/* Brand */}
          <div className="space-y-4 md:col-span-5">
            <div className="flex items-center gap-3">
              <span className="grid h-11 w-11 flex-shrink-0 place-items-center rounded-2xl rounded-tr-md bg-gradient-to-br from-lime-300 to-emerald-500 text-emerald-950 shadow-lg shadow-black/30 ring-2 ring-white/20">
                <Leaf className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <p className={`${D} text-2xl font-extrabold tracking-tight text-white`}>SABTRACK</p>
                <p className="text-xs font-medium text-emerald-300/80">Barangay Sabang &bull; Lipa City</p>
              </div>
            </div>

            <p className="max-w-sm text-[15px] leading-relaxed text-emerald-100/75">
              A community platform for Barangay Sabang: collection schedules, waste reports, awareness learning and
              civic rewards in one place.
            </p>

            <div className="flex flex-wrap gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-emerald-50 ring-1 ring-white/10">
                <Scale className="h-3.5 w-3.5 text-lime-300" aria-hidden="true" />
                RA 9003 aligned
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-emerald-50 ring-1 ring-white/10">
                <ShieldCheck className="h-3.5 w-3.5 text-lime-300" aria-hidden="true" />
                RA 10173 privacy
              </span>
            </div>
          </div>

          {/* Links */}
          <nav aria-label="Footer" className="md:col-span-3">
            <h3 className={`${D} mb-3 text-lg font-bold text-white`}>Explore</h3>
            <ul className="space-y-1">
              {LINKS.map((l) => (
                <li key={l.href}>
                  <Link
                    href={l.href}
                    className={`group inline-flex items-center gap-1.5 rounded-md py-1 text-[15px] text-emerald-100/85 transition-colors hover:text-lime-300 motion-reduce:transition-none ${ring}`}
                  >
                    {l.label}
                    <ArrowRight
                      className="h-3.5 w-3.5 -translate-x-1 opacity-0 transition-all group-hover:translate-x-0 group-hover:opacity-100 motion-reduce:transition-none"
                      aria-hidden="true"
                    />
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          {/* Contact */}
          <div className="md:col-span-4">
            <h3 className={`${D} mb-3 text-lg font-bold text-white`}>Contact</h3>
            <ul className="space-y-2.5">
              {CONTACTS.map((c) => {
                const content = (
                  <>
                    <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl bg-white/10 text-lime-300 ring-1 ring-emerald-400/20">
                      <c.icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-xs font-medium text-emerald-300/70">{c.label}</span>
                      <span className="block break-words text-[15px] text-white">{c.text}</span>
                    </span>
                  </>
                );
                return (
                  <li key={c.text}>
                    {c.href ? (
                      <a href={c.href} className={`flex items-center gap-3 rounded-xl transition-opacity hover:opacity-90 motion-reduce:transition-none ${ring}`}>
                        {content}
                      </a>
                    ) : (
                      <div className="flex items-center gap-3">{content}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        </div>

        {/* Bottom bar */}
        <div className="mt-10 flex flex-col items-center justify-between gap-3 border-t border-white/10 pt-5 text-sm text-emerald-200/80 sm:flex-row">
          <p className="text-center sm:text-left">
            &copy; 2026 SABTRACK Development Team &bull; Built for Barangay Sabang environmental stewardship.
          </p>
          <a
            href="#home"
            className={`inline-flex items-center gap-1.5 rounded-full border border-emerald-300/20 bg-white/10 px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-white/20 motion-reduce:transition-none ${ring}`}
          >
            Back to top
            <ArrowUp className="h-4 w-4" aria-hidden="true" />
          </a>
        </div>
      </div>
    </footer>
  );
};