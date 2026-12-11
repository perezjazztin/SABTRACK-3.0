'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Bricolage_Grotesque, Figtree } from 'next/font/google';
import { useAuth } from '@/lib/auth-context';
import { isAuthRoute } from '@/lib/auth-routes';
import { getPortalBasePath } from '@/lib/portal-routes';
import { isPublicServicePath, PUBLIC_SERVICES } from '@/lib/public-routes';
import {
  ArrowRight,
  LogIn,
  LogOut,
  User,
  ShieldAlert,
  Menu,
  X,
  UserPlus,
  Home as HomeIcon,
  Compass,
  Globe2,
  PhoneCall,
  CalendarDays,
  Megaphone,
  ChevronDown,
} from 'lucide-react';
import { SabtrackLogo } from '@/components/SabtrackLogo';
import { RealTimeClock } from '@/components/RealTimeClock';

const display = Bricolage_Grotesque({ subsets: ['latin'], variable: '--font-display', axes: ['opsz'] });
const body = Figtree({ subsets: ['latin'], variable: '--font-body' });

const D = 'font-[family-name:var(--font-display)]';
const ring = 'focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-500/40';

const NAV = [
  { label: 'Home', id: 'home', href: '/#home', icon: HomeIcon },
  { label: 'How it works', id: 'how-it-works', href: '/#how-it-works', icon: Compass },
  { label: 'About', id: 'about', href: '/#about', icon: Globe2 },
  { label: 'Contact', id: 'contact', href: '/#contact', icon: PhoneCall },
];
const SERVICE_ICONS = [CalendarDays, Megaphone];

const ROLE_LABELS: Record<string, string> = {
  RESIDENT: 'Resident',
  BARANGAY_STAFF: 'Staff',
  BARANGAY_ADMIN: 'Administrator',
};

// Main civic portal navigation bar with active section indicator, clock, and authentication state.
export const Header: React.FC = () => {
  const { user, isAuthenticated, logout, loading } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [servicesOpen, setServicesOpen] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [progress, setProgress] = useState(0);
  const [activeId, setActiveId] = useState('home');
  const [pill, setPill] = useState<{ left: number; width: number } | null>(null);
  const navRef = useRef<HTMLElement>(null);
  const servicesRef = useRef<HTMLDivElement>(null);
  const servicesButtonRef = useRef<HTMLButtonElement>(null);
  const mobileToggleRef = useRef<HTMLButtonElement>(null);
  const pathname = usePathname() || '';

  const isAuthPage = isAuthRoute(pathname);
  const isPortalRoute =
    pathname === '/resident' ||
    pathname.startsWith('/resident/') ||
    pathname === '/staff' ||
    pathname.startsWith('/staff/') ||
    pathname === '/admin' ||
    pathname.startsWith('/admin/');
  const isLanding = pathname === '' || pathname === '/' || pathname.startsWith('/#');
  const isPublicService = isPublicServicePath(pathname);
  const showServices = isLanding || isPublicService || isAuthPage;
  const showLandingLinks = !isAuthenticated || isPublicService;
  const showNavigation = showLandingLinks || showServices;
  const activeNav = isPublicService ? 'public-services' : isLanding && showLandingLinks ? activeId : null;
  const isTimeHidden = showServices || isAuthPage;
  const isOverlayPage = isTimeHidden;
  const desktop = showServices ? 'lg:flex' : 'md:flex';
  const mobile = showServices ? 'lg:hidden' : 'md:hidden';
  // Signed-in dashboard pages use the unified sidebar layout instead of the global top header.
  const isDashboard = !isOverlayPage && isAuthenticated && !!user;

  /* Theme tokens. Light and translucent so the header melts into the hero;
     deep emerald (#064e3b, the footer's top colour) is reserved for the active pill and primary button. */
  const t = {
    title: 'text-slate-900',
    sub: 'text-slate-600',
    navWrap: 'bg-emerald-900/[0.06] ring-1 ring-emerald-900/10',
    navPill: 'bg-[#064e3b] shadow-md shadow-emerald-900/25',
    navActive: 'text-white',
    navIdle: 'text-slate-600 hover:text-emerald-800',
    ghost: 'text-slate-700 hover:bg-emerald-900/[0.06] hover:text-emerald-800',
    ghostIcon: 'text-emerald-600',
    primary:
      'bg-gradient-to-br from-emerald-600 to-[#064e3b] text-white hover:from-emerald-700 hover:to-[#043327] shadow-lg shadow-emerald-900/25',
    portal: 'text-emerald-900 bg-emerald-50/90 hover:bg-emerald-100 ring-1 ring-emerald-200',
    portalIcon: 'text-emerald-600',
    signout: 'text-slate-600 hover:text-rose-700 hover:bg-rose-50',
    burger: 'text-emerald-900 bg-white/80 hover:bg-white ring-1 ring-emerald-900/10',
  };

  /* Scroll state: surface firms up + thin reading-progress line */
  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      setScrolled(y > 8);
      setProgress(max > 0 ? Math.min(1, y / max) : 0);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, [pathname]);

  /* Track which landing-page section is in view */
  useEffect(() => {
    if (!isLanding) return;

    const sectionIds = NAV.filter((n) => n.id !== 'home').map((n) => n.id);

    const update = () => {
      // Bottom of the page → last section (Contact is short, so it may never reach the line)
      const atBottom =
        window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
      if (atBottom && window.scrollY > 0) {
        setActiveId(sectionIds[sectionIds.length - 1]);
        return;
      }

      // Home is the default until a section's top passes the 40% line of the viewport
      const line = window.innerHeight * 0.4;
      let current = 'home';
      for (const id of sectionIds) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top <= line) current = id;
      }
      setActiveId(current);
    };

    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [isLanding, pathname]);

  /* Position the sliding indicator behind the active nav link */
  useEffect(() => {
    if (!activeNav || !showNavigation) {
      setPill(null);
      return;
    }
    const measure = () => {
      const nav = navRef.current;
      const activeLink = nav?.querySelector<HTMLElement>(`[data-nav="${activeNav}"]`);
      if (!nav || !activeLink) return;
      const rect = activeLink.getBoundingClientRect();
      setPill({ left: rect.left - nav.getBoundingClientRect().left, width: rect.width });
    };
    measure();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    if (navRef.current) observer?.observe(navRef.current);
    window.addEventListener('resize', measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [activeNav, showNavigation]);

  /* Close the mobile menu on navigation or Escape */
  useEffect(() => {
    setMobileMenuOpen(false);
    setServicesOpen(false);
  }, [pathname]);
  useEffect(() => {
    if (!mobileMenuOpen && !servicesOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (servicesOpen) {
        setServicesOpen(false);
        servicesButtonRef.current?.focus();
      } else {
        setMobileMenuOpen(false);
        mobileToggleRef.current?.focus();
      }
    };
    const onPointerDown = (e: PointerEvent) => {
      if (e.target instanceof Node && !servicesRef.current?.contains(e.target)) {
        setServicesOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    if (servicesOpen) document.addEventListener('pointerdown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [mobileMenuOpen, servicesOpen]);

  const handleLogout = async () => {
    setIsSigningOut(true);
    try {
      await logout();
    } finally {
      setIsSigningOut(false);
    }
  };

  const isProcessingSignOut = isSigningOut;
  const portalLabel = user?.role === 'BARANGAY_STAFF' ? 'Staff Console' : 'Admin Console';

  /* Profile chip data (falls back gracefully if your user object has no name field) */
  const roleLabel = ROLE_LABELS[user?.role ?? ''] ?? 'Account';
  const u = user as unknown as Record<string, unknown> | null;
  const rawName: string =
    (typeof u?.full_name === 'string' && u.full_name) ||
    (typeof u?.fullName === 'string' && u.fullName) ||
    (typeof u?.name === 'string' && u.name) ||
    (typeof u?.username === 'string' && u.username) ||
    (typeof u?.email === 'string' ? u.email.split('@')[0] : '') ||
    roleLabel;
  // Strip any "(Fictional)" tag from the shown name
  const displayName: string = rawName.replace(/\s*\(\s*fictional\s*\)/gi, '').trim() || roleLabel;
  const initial = displayName.trim().charAt(0).toUpperCase() || 'U';
  const isResident = user?.role === 'RESIDENT';

  const profileChip = (
    <>
      <span className="grid h-9 w-9 flex-shrink-0 place-items-center rounded-xl rounded-tr-md bg-gradient-to-br from-lime-300 to-emerald-500 text-sm font-extrabold text-emerald-950 shadow-sm shadow-emerald-900/20 ring-2 ring-white">
        {initial}
      </span>
      <span className="hidden lg:block text-left leading-tight">
        <span className="block max-w-[9rem] truncate text-sm font-bold text-slate-900">{displayName}</span>
        <span className="block text-[11px] font-medium text-slate-500">{roleLabel}</span>
      </span>
    </>
  );

  const signOutContent = isProcessingSignOut ? (
    <>
      <span
        className="mr-1.5 h-4 w-4 animate-spin rounded-full border-2 border-rose-600 border-t-transparent motion-reduce:animate-none"
        aria-hidden="true"
      />
      Signing out…
    </>
  ) : (
    <>
      <LogOut className="mr-1.5 h-4 w-4" aria-hidden="true" />
      Sign out
    </>
  );

  if (isPortalRoute) {
    return null;
  }

  return (
    <>
      <style>{`
        @keyframes sabMenu{from{opacity:0;transform:translateY(-8px) scale(.98)}to{opacity:1;transform:none}}
        .sab-menu{animation:sabMenu .22s cubic-bezier(.2,.7,.2,1) both;transform-origin:top center}
        @media (prefers-reduced-motion:reduce){.sab-menu{animation:none}}
      `}</style>

      <header
        className={`${display.variable} ${body.variable} font-[family-name:var(--font-body)] z-50 w-full antialiased transition-all ${
          isOverlayPage
            ? 'sticky top-3 sm:top-4 px-3 sm:px-6 lg:px-8 pointer-events-none -mb-[68px] sm:-mb-[76px]'
            : 'sticky top-0'
        }`}
      >
        {/* Shell. Landing/auth: frosted-glass capsule as wide as the footer and hero (max-w-7xl). Elsewhere: flat bar. */}
        <div
          className={`transition-shadow duration-300 motion-reduce:transition-none ${
            isOverlayPage
              ? `pointer-events-auto mx-auto max-w-7xl rounded-[1.75rem] ${
                  scrolled ? 'shadow-xl shadow-emerald-900/15' : 'shadow-lg shadow-emerald-900/[0.07]'
                }`
              : `w-full border-b border-emerald-900/10 ${scrolled ? 'shadow-lg shadow-emerald-900/10' : ''}`
          }`}
        >
          <div
            className={`relative flex items-center justify-between gap-3 py-2.5 backdrop-blur-2xl backdrop-saturate-150 transition-colors duration-300 motion-reduce:transition-none ${
              isOverlayPage
                ? `${servicesOpen ? '' : 'overflow-hidden'} rounded-[1.75rem] px-3 ring-1 ring-white/70 sm:px-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.85)] ${
                    scrolled ? 'bg-white/85' : 'bg-gradient-to-r from-white/70 via-white/55 to-emerald-50/60'
                  }`
                : isDashboard
                  ? 'bg-[#f4f8f5]/95 px-4 sm:px-6'
                  : 'bg-[#f4f8f5]/95 px-4 sm:px-6 lg:px-8'
            }`}
          >
            {/* Brand */}
            <Link href="/" aria-label="SABTRACK home" className={`group relative flex items-center gap-2.5 rounded-xl pr-2 sm:gap-3 ${ring}`}>
              <span className="grid h-10 w-10 flex-shrink-0 place-items-center rounded-2xl rounded-tr-md bg-white shadow-lg shadow-emerald-900/20 ring-2 ring-white transition-transform group-hover:-rotate-6 motion-reduce:transition-none sm:h-11 sm:w-11">
                <SabtrackLogo />
              </span>
              <span className="leading-none">
                <span className="flex items-center gap-1.5">
                  <span className={`${D} text-lg font-extrabold tracking-tight sm:text-xl ${t.title}`}>SABTRACK</span>
                  <span className="rounded-full bg-lime-300 px-2 py-0.5 text-[10px] font-extrabold text-emerald-950">3.0</span>
                </span>
                <span className={`mt-1 hidden text-[11px] font-medium sm:block ${t.sub}`}>
                  Barangay Sabang &bull; Lipa City
                </span>
              </span>
            </Link>

            {/* Desktop navigation with sliding indicator */}
            {showNavigation && (
              <nav
                ref={navRef}
                aria-label="Primary"
                className={`relative z-20 hidden items-center gap-0.5 whitespace-nowrap rounded-full p-1 ${desktop} ${t.navWrap}`}
              >
                {pill && (
                  <span
                    aria-hidden="true"
                    className={`absolute bottom-1 top-1 rounded-full transition-[left,width] duration-300 ease-out motion-reduce:transition-none ${t.navPill}`}
                    style={{ left: pill.left, width: pill.width }}
                  />
                )}
                {showLandingLinks && NAV.map((n) => {
                  const active = isLanding && activeId === n.id;
                  return (
                    <Link
                      key={n.id}
                      href={n.href}
                      data-nav={n.id}
                      aria-current={active ? 'location' : undefined}
                      onClick={() => setServicesOpen(false)}
                      className={`relative z-10 rounded-full ${showServices ? 'px-3 xl:px-4' : 'px-4'} py-2 text-sm font-bold transition-colors motion-reduce:transition-none ${ring} ${
                        active ? t.navActive : t.navIdle
                      }`}
                    >
                      {n.label}
                    </Link>
                  );
                })}
                {showServices && (
                  <div
                    ref={servicesRef}
                    className="relative"
                    onBlur={(event) => {
                      if (!event.currentTarget.contains(event.relatedTarget)) setServicesOpen(false);
                    }}
                  >
                    <button
                      ref={servicesButtonRef}
                      type="button"
                      data-nav="public-services"
                      aria-expanded={servicesOpen}
                      aria-controls="public-services-menu"
                      onClick={() => setServicesOpen((open) => !open)}
                      className={`relative flex items-center gap-1.5 rounded-full px-3 py-2 text-sm font-bold transition-colors xl:px-4 motion-reduce:transition-none ${ring} ${isPublicService ? t.navActive : t.navIdle}`}
                    >
                      Public Services
                      <ChevronDown className={`h-4 w-4 transition-transform motion-reduce:transition-none ${servicesOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
                    </button>
                    <ul id="public-services-menu" hidden={!servicesOpen} className="absolute right-0 top-full mt-3 w-56 space-y-1 rounded-2xl border border-emerald-900/10 bg-white p-2 shadow-xl shadow-emerald-900/15">
                      {PUBLIC_SERVICES.map((service, index) => {
                        const Icon = SERVICE_ICONS[index];
                        const active = isPublicServicePath(pathname, service.href);
                        return (
                          <li key={service.href}>
                            <Link
                              href={service.href}
                              aria-current={active ? 'page' : undefined}
                              onClick={() => setServicesOpen(false)}
                              className={`flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-bold ${active ? 'bg-emerald-100 text-emerald-950' : 'text-slate-700 hover:bg-emerald-50 hover:text-emerald-900'} ${ring}`}
                            >
                              <Icon className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                              {service.label}
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}
              </nav>
            )}

            {/* Desktop actions */}
            {isDashboard && user ? (
              <div className="relative ml-auto hidden items-center gap-3 md:flex">
                <RealTimeClock variant="minimal" />

                {/* Profile chip */}
                {isResident ? (
                  <Link
                    href="/resident/profile"
                    aria-label="Open my profile"
                    className={`flex items-center gap-2.5 rounded-full py-1 pl-1 pr-3 transition-colors hover:bg-emerald-50 ${ring}`}
                  >
                    {profileChip}
                  </Link>
                ) : (
                  <div className="flex items-center gap-2.5 rounded-full py-1 pl-1 pr-3">{profileChip}</div>
                )}

                <button
                  type="button"
                  onClick={handleLogout}
                  disabled={loading || isProcessingSignOut}
                  aria-label="Sign out of SABTRACK"
                  className={`inline-flex items-center rounded-full px-4 py-2 text-sm font-bold transition-colors disabled:opacity-50 ${t.signout} ${ring}`}
                >
                  {signOutContent}
                </button>
              </div>
            ) : (
              <div className={`relative z-10 hidden shrink-0 items-center gap-2 ${desktop}`}>
                {!isTimeHidden && <RealTimeClock />}

                {isAuthenticated && user ? (
                  <div className="flex items-center gap-2">
                    {/* Strict role isolation: RESIDENT only navigates to Resident Portal */}
                    {user.role === 'RESIDENT' && (
                      <Link
                        href="/resident"
                        className={`inline-flex items-center rounded-full px-4 py-2.5 text-sm font-bold transition-colors ${t.portal} ${ring}`}
                      >
                        <User className={`mr-1.5 h-4 w-4 ${t.portalIcon}`} aria-hidden="true" />
                        Resident Portal
                      </Link>
                    )}

                    {/* STAFF navigates to /staff, ADMIN to /admin */}
                    {['BARANGAY_STAFF', 'BARANGAY_ADMIN'].includes(user.role) && (
                      <Link
                        href={getPortalBasePath(user.role)}
                        className={`inline-flex items-center rounded-full px-4 py-2.5 text-sm font-bold transition-colors ${t.portal} ${ring}`}
                      >
                        <ShieldAlert className={`mr-1.5 h-4 w-4 ${t.portalIcon}`} aria-hidden="true" />
                        {portalLabel}
                      </Link>
                    )}

                    <button
                      type="button"
                      onClick={handleLogout}
                      disabled={loading || isProcessingSignOut}
                      aria-label="Sign out of SABTRACK"
                      className={`inline-flex items-center rounded-full px-4 py-2.5 text-sm font-bold transition-colors disabled:opacity-50 ${t.signout} ${ring}`}
                    >
                      {signOutContent}
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <Link
                      href="/register"
                      className={`inline-flex items-center rounded-full px-4 py-2.5 text-sm font-bold transition-colors ${t.ghost} ${ring}`}
                    >
                      <UserPlus className={`mr-1.5 h-4 w-4 ${t.ghostIcon}`} aria-hidden="true" />
                      Register
                    </Link>
                    <Link
                      href="/login"
                      className={`group inline-flex items-center rounded-full py-2.5 pl-5 pr-4 text-sm font-extrabold transition-colors ${t.primary} ${ring}`}
                    >
                      Login
                      <ArrowRight className="ml-1.5 h-4 w-4 text-lime-300 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" aria-hidden="true" />
                    </Link>
                  </div>
                )}
              </div>
            )}

            {/* Mobile hamburger */}
            <div className={`relative z-10 flex items-center ${mobile}`}>
              <button
                ref={mobileToggleRef}
                type="button"
                onClick={() => setMobileMenuOpen((o) => !o)}
                aria-label="Toggle navigation menu"
                aria-expanded={mobileMenuOpen}
                aria-controls="mobile-menu"
                className={`grid h-10 w-10 place-items-center rounded-full transition-colors ${t.burger} ${ring}`}
              >
                {mobileMenuOpen ? <X className="h-5 w-5" aria-hidden="true" /> : <Menu className="h-5 w-5" aria-hidden="true" />}
              </button>
            </div>

            {/* Reading progress */}
            {scrolled && !isDashboard && (
              <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-[3px] overflow-hidden">
                <span
                  className="block h-full bg-gradient-to-r from-emerald-500 to-lime-400"
                  style={{ width: `${progress * 100}%` }}
                />
              </span>
            )}
          </div>
        </div>

        {/* Mobile drawer */}
        {mobileMenuOpen && (
          <div
            id="mobile-menu"
            className={`sab-menu pointer-events-auto space-y-3 bg-white/90 p-4 shadow-2xl shadow-emerald-900/15 backdrop-blur-2xl ${mobile} ${
              isOverlayPage
                ? 'absolute inset-x-3 top-full mx-auto mt-2 max-h-[calc(100dvh-6rem)] max-w-7xl overflow-y-auto rounded-[1.75rem] ring-1 ring-emerald-900/10 sm:inset-x-6'
                : 'rounded-none border-b border-emerald-100'
            }`}
          >
            {!isTimeHidden && (
              <div className="flex justify-center">
                <RealTimeClock className={`w-full justify-center ${isDashboard ? 'border-emerald-100 bg-emerald-50/70' : ''}`} />
              </div>
            )}

            {showLandingLinks && (
              <div className="grid grid-cols-2 gap-2.5">
                {NAV.map((n) => {
                  const active = isLanding && activeId === n.id;
                  return (
                    <Link
                      key={n.id}
                      href={n.href}
                      onClick={() => setMobileMenuOpen(false)}
                      aria-current={active ? 'location' : undefined}
                      className={`flex flex-col gap-2 rounded-2xl p-3.5 text-sm font-bold transition-colors ${ring} ${
                        active
                          ? 'bg-[#064e3b] text-white'
                          : 'bg-white/70 text-slate-800 ring-1 ring-emerald-900/10 hover:bg-emerald-50'
                      }`}
                    >
                      <span
                        className={`grid h-9 w-9 place-items-center rounded-xl rounded-tr-md ${
                          active ? 'bg-lime-300 text-emerald-950' : 'bg-emerald-50 text-emerald-700'
                        }`}
                      >
                        <n.icon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      {n.label}
                    </Link>
                  );
                })}
              </div>
            )}

            {showServices && (
              <div className="space-y-2 border-t border-emerald-900/10 pt-3">
                <p className="px-1 text-sm font-bold text-slate-700">Public Services</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {PUBLIC_SERVICES.map((service, index) => {
                    const Icon = SERVICE_ICONS[index];
                    const active = isPublicServicePath(pathname, service.href);
                    return (
                      <Link
                        key={service.href}
                        href={service.href}
                        aria-current={active ? 'page' : undefined}
                        onClick={() => setMobileMenuOpen(false)}
                        className={`flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-bold ${active ? 'bg-[#064e3b] text-white' : 'bg-emerald-50 text-emerald-900 hover:bg-emerald-100'} ${ring}`}
                      >
                        <Icon className="h-4 w-4" aria-hidden="true" />
                        {service.label}
                      </Link>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="space-y-2">
              {isAuthenticated && user ? (
                <>
                  {user.role === 'RESIDENT' && (
                    <Link
                      href="/resident"
                      onClick={() => setMobileMenuOpen(false)}
                      className={`flex items-center gap-2.5 rounded-2xl px-4 py-3 text-sm font-bold ${t.portal} ${ring}`}
                    >
                      <User className={`h-4 w-4 ${t.portalIcon}`} aria-hidden="true" />
                      Resident Portal
                    </Link>
                  )}
                  {['BARANGAY_STAFF', 'BARANGAY_ADMIN'].includes(user.role) && (
                    <Link
                      href={getPortalBasePath(user.role)}
                      onClick={() => setMobileMenuOpen(false)}
                      className={`flex items-center gap-2.5 rounded-2xl px-4 py-3 text-sm font-bold ${t.portal} ${ring}`}
                    >
                      <ShieldAlert className={`h-4 w-4 ${t.portalIcon}`} aria-hidden="true" />
                      {portalLabel}
                    </Link>
                  )}
                  <button
                    type="button"
                    onClick={async () => {
                      setMobileMenuOpen(false);
                      await handleLogout();
                    }}
                    disabled={loading || isProcessingSignOut}
                    className={`flex w-full items-center justify-center rounded-2xl px-4 py-3 text-sm font-bold text-rose-700 ring-1 ring-rose-200 transition-colors hover:bg-rose-50 disabled:opacity-50 ${ring}`}
                  >
                    {signOutContent}
                  </button>
                </>
              ) : (
                <div className="grid grid-cols-2 gap-2.5">
                  <Link
                    href="/register"
                    onClick={() => setMobileMenuOpen(false)}
                    className={`flex items-center justify-center gap-1.5 rounded-2xl bg-white px-3 py-3.5 text-sm font-bold text-slate-800 ring-1 ring-slate-300 transition-colors hover:bg-slate-50 ${ring}`}
                  >
                    <UserPlus className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                    Register
                  </Link>
                  <Link
                    href="/login"
                    onClick={() => setMobileMenuOpen(false)}
                    className={`flex items-center justify-center gap-1.5 rounded-2xl px-3 py-3.5 text-sm font-extrabold transition-colors ${t.primary} ${ring}`}
                  >
                    <LogIn className="h-4 w-4 text-lime-300" aria-hidden="true" />
                    Login
                  </Link>
                </div>
              )}
            </div>
          </div>
        )}
      </header>

      {/* Full-screen opaque white screen sign out transition */}
      {isProcessingSignOut && (
        <div
          role="status"
          aria-live="polite"
          className="fixed inset-0 z-[100] flex select-none flex-col items-center justify-center bg-white p-6"
        >
          <div className="flex max-w-xs animate-in fade-in flex-col items-center justify-center space-y-4 text-center duration-100">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl rounded-tr-md bg-gradient-to-br from-lime-300 to-emerald-500 text-emerald-950 shadow-lg shadow-emerald-900/20">
              <div className="h-6 w-6 animate-spin rounded-full border-2 border-emerald-950 border-t-transparent" />
            </div>
            <div className="space-y-1">
              <h3 className={`${D} text-base font-extrabold tracking-tight text-slate-900`}>
                Signing out…
              </h3>
              <p className="text-xs text-slate-400">Barangay Sabang Civic Portal</p>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
