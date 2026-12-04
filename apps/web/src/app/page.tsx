'use client';


import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Bricolage_Grotesque, Figtree } from 'next/font/google';
import { submitEnvironmentalInquiry } from '@/lib/api-client';
import {
  Award, ArrowRight, BellRing, CheckCircle2, Clock, Compass, FileText,
  Globe2, Mail, MapPin, Phone, Recycle, Send, ShieldCheck, Truck,
  Leaf, Trash2, AlertTriangle, Users,
} from 'lucide-react';


// Next.js font loaders configuring display and body font typography variables.
const display = Bricolage_Grotesque({ subsets: ['latin'], variable: '--font-display', axes: ['opsz'] });
const body = Figtree({ subsets: ['latin'], variable: '--font-body' });


/* ---------------------------------------------------------------------------
   Design tokens
   --------------------------------------------------------------------------- */
const D = 'font-[family-name:var(--font-display)]';
const ring = 'focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-500/40';
const WRAP = 'max-w-7xl mx-auto px-4 sm:px-6 lg:px-8';
const H2 = `${D} text-3xl sm:text-4xl lg:text-5xl font-extrabold text-slate-900 tracking-[-0.03em] leading-[1.05] [text-wrap:balance]`;
const input =
  `w-full px-4 py-3 rounded-xl text-base text-slate-900 bg-slate-50 border border-slate-300 placeholder:text-slate-500 focus:bg-white focus:border-emerald-700 transition-colors ${ring}`;
const label = 'block text-sm font-bold text-slate-700 mb-1.5';
const lift = 'transition-all duration-300 motion-reduce:transition-none hover:-translate-y-1 motion-reduce:hover:translate-y-0';
const dots = { backgroundImage: 'radial-gradient(rgba(6,95,70,.18) 1.5px, transparent 1.5px)', backgroundSize: '18px 18px' };


/* ---------------------------------------------------------------------------
   Motion helpers: reveal on scroll and count-up numbers (both respect reduced motion)
   --------------------------------------------------------------------------- */
function useInView<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return;
    }
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setInView(true);
          io.disconnect();
        }
      },
      { threshold: 0.15 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return { ref, inView };
}


// Fades and lifts its children into view once, with an optional stagger delay.
function Reveal({ children, delay = 0, className = '' }: { children: React.ReactNode; delay?: number; className?: string }) {
  const { ref, inView } = useInView<HTMLDivElement>();
  return (
    <div
      ref={ref}
      style={{ transitionDelay: `${delay}ms` }}
      className={`min-w-0 transition-all duration-700 ease-out motion-reduce:transition-none ${
        inView ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-6 motion-reduce:opacity-100 motion-reduce:translate-y-0'
      } ${className}`}
    >
      {children}
    </div>
  );
}


// Counts up to a number the first time it scrolls into view.
function CountUp({ to, suffix = '', duration = 1400 }: { to: number; suffix?: string; duration?: number }) {
  const { ref, inView } = useInView<HTMLSpanElement>();
  const [value, setValue] = useState(0);
  useEffect(() => {
    if (!inView) return;
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setValue(to);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / duration);
      setValue(Math.round(to * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [inView, to, duration]);
  return (
    <span ref={ref}>
      {value.toLocaleString('en-US')}
      {suffix}
    </span>
  );
}


// Reusable pill badge component for section category tags.
function Badge({ icon: Icon, children, className = '' }: { icon: React.ElementType; children: React.ReactNode; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-emerald-50 border border-emerald-200 text-sm font-bold text-emerald-900 ${className}`}>
      <Icon className="w-4 h-4 shrink-0 text-emerald-600" aria-hidden="true" />
      {children}
    </span>
  );
}


// Standard section heading block so every section opens the same way.
function SectionHeader({
  icon, badge, title, subtitle, center = false, children,
}: {
  icon: React.ElementType;
  badge: string;
  title: string;
  subtitle: string;
  center?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <div className={center ? 'text-center max-w-2xl mx-auto space-y-3' : 'flex flex-col md:flex-row md:items-end justify-between gap-4'}>
      <div className={center ? 'space-y-3' : 'space-y-3 max-w-3xl'}>
        <Badge icon={icon}>{badge}</Badge>
        <h2 className={H2}>{title}</h2>
        <p className={`text-slate-600 text-base sm:text-lg leading-relaxed ${center ? '' : 'max-w-2xl'}`}>{subtitle}</p>
      </div>
      {children}
    </div>
  );
}


/* Concentric rings: a reusable decorative shape */
function Rings({ className = '' }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 200 200" className={`pointer-events-none absolute ${className}`} fill="none" stroke="currentColor">
      {[90, 70, 50, 30].map((r) => <circle key={r} cx="100" cy="100" r={r} strokeWidth="1.5" />)}
    </svg>
  );
}


/* Soft wave divider */
function Wave({ fill }: { fill: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 1440 90" preserveAspectRatio="none" className="absolute inset-x-0 bottom-0 w-full h-12 sm:h-20">
      <path fill={fill} d="M0,48 C180,100 360,0 600,40 C840,80 1020,10 1220,44 C1320,60 1390,50 1440,40 L1440,90 L0,90 Z" />
    </svg>
  );
}


/* ---------------------------------------------------------------------------
   Content
   --------------------------------------------------------------------------- */
// Key community metrics shown under the hero buttons (numeric ones count up).
const STATS: { icon: React.ElementType; value: React.ReactNode; label: string }[] = [
  { icon: MapPin, value: <CountUp to={7} suffix="+" />, label: 'Puroks covered' },
  { icon: Users, value: <CountUp to={25003} />, label: 'Estimated residents' },
  { icon: Recycle, value: <CountUp to={4} />, label: 'Waste categories' },
];


// Three-stage resident user journey mapping schedule lookup, incident reporting, and civic rewards.
// `shape` and `offset` create the staggered arrangement; the inner layout is identical on all cards.
const STEPS = [
  { n: 1, icon: Clock, tag: 'Smart scheduling', title: 'View Collection Schedules', body: 'Access garbage collection schedules and advisories for your designated service area to stay informed and prepare for scheduled collections.', foot: 'Timely morning dispatch', img: '/images/card_scheduling.jpg', alt: 'Scheduled truck collection in Batangas', chip: 'bg-emerald-700', shape: 'rounded-tl-[4.5rem] rounded-br-[4.5rem]', offset: 'lg:mb-10' },
  { n: 2, icon: ShieldCheck, tag: 'Community Reporting', title: 'Report a Waste Concern', body: 'Submit waste-related concerns with photographic evidence and monitor the progress of your reports through SABTRACK.', foot: 'Confidential reports', img: '/images/card_reporting.jpg', alt: 'Resident reporting street cleanliness', chip: 'bg-teal-700', shape: 'rounded-t-[4.5rem]', offset: 'lg:mt-10' },
  { n: 3, icon: Award, tag: 'Community Engagement', title: 'Participate and Earn SAB-Points', body: 'Every verified clean habit earns SAB-Points. Climb the Purok Cleanliness Leaderboard and inspire your neighbors.', foot: 'Leaderboard & eco-rewards', img: '/images/card_community.jpg', alt: 'Youth and volunteers in Sabang', chip: 'bg-lime-800', shape: 'rounded-tr-[4.5rem] rounded-bl-[4.5rem]', offset: 'lg:mb-10' },
];


// Household waste categorization guidelines pursuant to Republic Act 9003.
const STREAMS = [
  { name: 'Biodegradable (Nabubulok)', short: 'Biodegradable', bin: 'Green bin', rule: 'Drain excess liquid and keep the bin covered.', tip: 'Food scraps, vegetable peels, dried garden leaves, fruit rinds, leftover food.', icon: Leaf, box: 'bg-emerald-50 border-emerald-200', orb: 'bg-emerald-200/60', chip: 'bg-emerald-600', text: 'text-emerald-950', sel: 'ring-emerald-500' },
  { name: 'Recyclables (I-recycle)', short: 'Recyclables', bin: 'Blue bin', rule: 'Banlawan at Patuyuin: rinse, dry and empty first.', tip: 'Clean PET bottles, plastic containers, cardboard cartons, aluminum cans, paper.', icon: Recycle, box: 'bg-sky-50 border-sky-200', orb: 'bg-sky-200/60', chip: 'bg-sky-600', text: 'text-sky-950', sel: 'ring-sky-500' },
  { name: 'Residual (Di-nabubulok)', short: 'Residual', bin: 'Black bin', rule: 'Wrap sanitary items securely before disposal.', tip: 'Single-use sachets, snack wrappers, soiled plastic film, worn slippers, styrofoam.', icon: Trash2, box: 'bg-slate-100 border-slate-200', orb: 'bg-slate-300/60', chip: 'bg-slate-600', text: 'text-slate-900', sel: 'ring-slate-500' },
  { name: 'Special & hazardous', short: 'Hazardous', bin: 'Red bin', rule: 'Never in curbside bags. Bring to the Barangay MRF.', tip: 'Expired medicines, used batteries, fluorescent tubes, electronics, paint cans.', icon: AlertTriangle, box: 'bg-rose-50 border-rose-200', orb: 'bg-rose-200/60', chip: 'bg-rose-600', text: 'text-rose-950', sel: 'ring-rose-500' },
];


// United Nations Sustainable Development Goals (SDG) alignment matrix.
const SDGS = [
  { n: 11, bg: '#F99D26', box: 'border-amber-200 from-amber-50 to-orange-50/40', target: 'Target 11.6', title: 'Sustainable Cities & Communities', body: 'Minimizing per-capita environmental impact through solid waste management and disciplined barangay collection routes.' },
  { n: 12, bg: '#BF8B2E', box: 'border-yellow-200 from-yellow-50 to-amber-50/40', target: 'Target 12.5', title: 'Responsible Consumption & Production', body: 'Reducing waste generation through source segregation, materials recovery facility (MRF) logistics and recycling.' },
  { n: 13, bg: '#48773E', box: 'border-emerald-200 from-emerald-50 to-teal-50/40', target: 'Target 13.3', title: 'Climate Action & Education', body: 'Ending illegal open burning (siga) and roadside dumping through civic reporting and ecological awareness.' },
  { n: 17, bg: '#19486A', box: 'border-blue-200 from-blue-50 to-indigo-50/40', target: 'Target 17.17', title: 'Partnerships for the Goals', body: 'Collaborative digital governance between BatStateU, Barangay Sabang leaders and local residents.' },
];


// Official contact channels and environmental desk operating hours.
const CONTACTS = [
  { icon: MapPin, title: 'Barangay Hall location', text: 'Barangay Sabang, Lipa City, Batangas, Philippines 4217' },
  { icon: Phone, title: 'Solid Waste Management hotline', text: '(043) 784-2190 / +63 917 842 1900' },
  { icon: Mail, title: 'Official correspondence', text: 'swmo@sabtrack.lipa.gov.ph / barangaysabang.lipa@gmail.com' },
  { icon: Clock, title: 'Office hours', text: 'Monday to Friday: 8:00 AM – 5:00 PM (Saturday morning special route dispatch)' },
];


// Public landing page featuring platform objectives, waste sorting guides, SDGs, and civic contact desk.
export default function Home() {
  // State variables managing citizen contact inquiries and feedback banners.
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactCategory, setContactCategory] = useState('Schedule Inquiry');
  const [contactMessage, setContactMessage] = useState('');
  const [contactSubmitting, setContactSubmitting] = useState(false);
  const [contactSubmitted, setContactSubmitted] = useState(false);
  const [contactError, setContactError] = useState<string | null>(null);
  const [bulletinContact, setBulletinContact] = useState('');
  const [bulletinSubscribed, setBulletinSubscribed] = useState(false);
  const [streamIdx, setStreamIdx] = useState(0);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);


  // Arrow, Home and End keys move between waste stream tabs.
  const handleTabKey = (e: React.KeyboardEvent, i: number) => {
    const last = STREAMS.length - 1;
    const next =
      e.key === 'ArrowRight' ? (i === last ? 0 : i + 1)
      : e.key === 'ArrowLeft' ? (i === 0 ? last : i - 1)
      : e.key === 'Home' ? 0
      : e.key === 'End' ? last
      : null;
    if (next === null) return;
    e.preventDefault();
    setStreamIdx(next);
    tabRefs.current[next]?.focus();
  };


  // Handles citizen inquiry form submission and dispatches it to the website email via API.
  const handleContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setContactError(null);
    setContactSubmitted(false);
    setContactSubmitting(true);
    try {
      await submitEnvironmentalInquiry({
        name: contactName.trim(),
        contact: contactEmail.trim(),
        category: contactCategory,
        message: contactMessage.trim(),
      });
      setContactSubmitted(true);
      setContactName('');
      setContactEmail('');
      setContactMessage('');
      setTimeout(() => setContactSubmitted(false), 6000);
    } catch (err: unknown) {
      setContactError(
        err instanceof Error && err.message
          ? err.message
          : 'Unable to send your inquiry right now. Please try again.'
      );
    } finally {
      setContactSubmitting(false);
    }
  };
  // Handles SMS and email bulletin opt-in subscription submissions.
  const handleBulletinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!bulletinContact.trim()) return;
    setBulletinSubscribed(true);
    setBulletinContact('');
  };


  return (
    <div id="home" className={`${display.variable} ${body.variable} font-[family-name:var(--font-body)] w-full pb-12 sm:pb-16 relative overflow-hidden text-slate-800 antialiased`}>
      <style>{`
        @keyframes sabRise{from{opacity:0;transform:translateY(22px)}to{opacity:1;transform:none}}
        @keyframes sabDrift{0%,100%{transform:translate(0,0)}50%{transform:translate(16px,-20px)}}
        .sab-rise{animation:sabRise .8s cubic-bezier(.2,.7,.2,1) both}
        .sab-d1{animation-delay:.12s}.sab-d2{animation-delay:.26s}.sab-d3{animation-delay:.4s}
        .sab-drift{animation:sabDrift 14s ease-in-out infinite}
        @media (prefers-reduced-motion:reduce){.sab-rise,.sab-drift{animation:none}}
      `}</style>


      {/* ============================ 1. HERO ============================ */}
      <section className="w-full relative min-h-screen min-h-[100svh] flex flex-col overflow-hidden bg-slate-900">
        <div className="absolute inset-0 z-0">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/hero_aerial.jpg" alt="Aerial view of Barangay Sabang" className="w-full h-full object-cover object-center" />
          <div className="absolute inset-0 bg-[linear-gradient(90deg,rgba(244,248,245,0.92)_0%,rgba(244,248,245,0.84)_50%,rgba(244,248,245,0.6)_100%)] xl:bg-[linear-gradient(90deg,rgba(244,248,245,0.95)_0%,rgba(244,248,245,0.93)_30%,rgba(244,248,245,0.82)_46%,rgba(244,248,245,0.38)_60%,rgba(244,248,245,0.1)_73%,rgba(244,248,245,0)_85%)]" />
          <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[#f4f8f5] to-transparent" />
          <div aria-hidden="true" className="sab-drift absolute -top-24 -left-24 w-[26rem] h-[26rem] rounded-full bg-emerald-300/30 blur-3xl" />
        </div>


        <div className={`relative z-10 ${WRAP} pt-28 lg:pt-32 pb-12 lg:pb-14 w-full flex flex-col justify-center flex-1`}>
          <div className="max-w-5xl space-y-4 lg:space-y-5">
            <h1 className={`${D} sab-rise font-extrabold tracking-[-0.03em] text-slate-900 [font-variation-settings:'opsz'_24]`}>
              <span className="block whitespace-nowrap leading-[1] tracking-[-0.03em] text-[clamp(1.85rem,9.6vw,3.65rem)] lg:text-[clamp(3.2rem,min(6.4vw,11.8svh),6.4rem)] lg:leading-[0.98]">
                Better{' '}
                <span className="relative inline-block text-emerald-700">
                  Sabang
                  <svg aria-hidden="true" viewBox="0 0 300 16" preserveAspectRatio="none" className="absolute left-0 -bottom-1 w-full h-2 sm:h-3 text-lime-400">
                    <path d="M3 11 C70 2 140 15 297 5" fill="none" stroke="currentColor" strokeWidth="6" strokeLinecap="round" />
                  </svg>
                </span>
                ,
              </span>
              <span className="block leading-[1] lg:whitespace-nowrap tracking-[-0.03em] text-[clamp(1.85rem,9.6vw,3.65rem)] lg:text-[clamp(3.2rem,min(6.4vw,11.8svh),6.4rem)] lg:leading-[0.98]">
                Better Tomorrow.
              </span>
            </h1>


            <p className="sab-rise sab-d1 text-slate-700 text-[17px] sm:text-lg lg:text-[clamp(1.15rem,1.47vw,1.375rem)] leading-relaxed lg:leading-normal max-w-xl lg:max-w-[30em]">
              A cleaner, greener Sabang through smarter waste management and active community participation.
            </p>


            <div className="sab-rise sab-d2 flex flex-col sm:flex-row gap-3 sm:items-center">
              <Link href="/register" className={`group inline-flex items-center justify-center px-7 py-3.5 rounded-full font-bold text-base lg:text-[17px] text-white bg-emerald-700 hover:bg-emerald-800 shadow-lg shadow-emerald-700/30 transition-colors ${ring}`}>
                Join our community
                <ArrowRight className="w-5 h-5 ml-2 group-hover:translate-x-1 transition-transform motion-reduce:transition-none" aria-hidden="true" />
              </Link>
              <a href="#how-it-works" className={`inline-flex items-center justify-center px-6 py-3.5 rounded-full font-bold text-base lg:text-[17px] text-slate-800 bg-white/90 hover:bg-white border border-slate-300 shadow-sm backdrop-blur-md transition-colors ${ring}`}>
                <Compass className="w-5 h-5 mr-2 text-emerald-600" aria-hidden="true" />
                How SABTRACK works
              </a>
            </div>


            <dl className="sab-rise sab-d3 grid grid-cols-3 divide-x divide-slate-300 sm:flex sm:flex-wrap">
              {STATS.map((s) => (
                <div key={s.label} className="flex min-w-0 flex-col items-start gap-1.5 px-3 first:pl-0 last:pr-0 sm:flex-row sm:items-center sm:gap-3 sm:px-5 lg:px-7">
                  <s.icon className="h-7 w-7 shrink-0 text-emerald-700 sm:h-8 sm:w-8 lg:h-9 lg:w-9" aria-hidden="true" />
                  <div className="min-w-0">
                    <dt className={`${D} text-[1.375rem] sm:text-[1.7rem] lg:text-[2rem] font-extrabold leading-none tracking-tight text-slate-900`}>{s.value}</dt>
                    <dd className="mt-1 text-xs font-medium leading-snug text-slate-700 sm:text-[13px] lg:text-[15px]">{s.label}</dd>
                  </div>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </section>


      {/* One consistent gap between every section. Change it here and the whole page follows. */}
      <div className="space-y-16 sm:space-y-20 lg:space-y-24 pt-8 sm:pt-10 lg:pt-12">
        {/* ========================= 2. HOW IT WORKS (staggered cards) ========================= */}
        <section id="how-it-works" className={`${WRAP} scroll-mt-28 relative`}>
          <div aria-hidden="true" className="hidden md:block absolute -top-8 right-0 w-36 h-36 opacity-60" style={dots} />
          <div className="relative space-y-8 sm:space-y-10">
            <Reveal>
              <SectionHeader
                icon={Compass}
                badge="Resident Services"
                title="Waste Management Services"
                subtitle="Find collection information, report community concerns, and participate in local environmental initiatives."
              >
                <Link href="/register" className={`group inline-flex items-center self-start md:self-auto text-base font-bold text-emerald-700 hover:text-emerald-800 rounded-lg shrink-0 ${ring}`}>
                  Access Resident Portal
                  <ArrowRight className="w-5 h-5 ml-1.5 group-hover:translate-x-1 transition-transform motion-reduce:transition-none" aria-hidden="true" />
                </Link>
              </SectionHeader>
            </Reveal>


            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 lg:gap-6">
              {STEPS.map((s, i) => (
                <Reveal key={s.title} delay={i * 110} className={`flex flex-col ${i === 2 ? 'md:col-span-2 lg:col-span-1' : ''}`}>
                  <article className={`group relative isolate flex min-h-[30rem] lg:min-h-[34rem] flex-col justify-end overflow-hidden rounded-[2rem] bg-slate-900 shadow-lg hover:shadow-2xl ${s.shape} ${s.offset} ${lift}`}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={s.img} alt={s.alt} className="absolute inset-0 -z-20 w-full h-full object-cover group-hover:scale-105 transition-transform duration-500 motion-reduce:transition-none motion-reduce:group-hover:scale-100" />
                    <div className="absolute inset-0 -z-10 bg-gradient-to-t from-slate-950 from-10% via-slate-950/80 via-55% to-transparent to-90%" />
                    <span className={`${D} absolute top-7 left-7 ${s.chip} text-white text-sm font-extrabold px-4 py-1.5 rounded-full shadow-md ring-4 ring-white/30`}>Step {s.n}</span>
                    {/* Reserved line heights keep icons, titles, text and footers level across cards. */}
                    <div className="px-7 pt-24 pb-8 text-white">
                      <span className="w-10 h-10 rounded-full bg-white/95 text-emerald-800 flex items-center justify-center shadow"><s.icon className="w-5 h-5" aria-hidden="true" /></span>
                      <p className="mt-3 text-sm font-bold leading-5 text-emerald-200">{s.tag}</p>
                      <h3 className={`${D} mt-1 text-xl sm:text-2xl font-bold tracking-tight leading-tight lg:min-h-[3.75rem] [text-wrap:balance]`}>{s.title}</h3>
                      <p className="mt-2 text-[15px] leading-6 text-slate-100 lg:min-h-[9rem] xl:min-h-[6rem]">{s.body}</p>
                      <p className="mt-4 border-t border-white/25 pt-3 text-sm font-bold leading-5 text-emerald-200">{s.foot}</p>
                    </div>
                  </article>
                </Reveal>
              ))}
            </div>
          </div>
        </section>


        {/* ======================= 3. SORTING GUIDE + BULLETIN ======================= */}
        <section id="guide" className={`${WRAP} scroll-mt-28`}>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-stretch">
            <Reveal className="lg:col-span-7 flex">
              <div className="flex-1 min-w-0 bg-white rounded-[2rem] p-6 sm:p-8 border border-slate-200 shadow-sm space-y-6 relative overflow-hidden">
                <div aria-hidden="true" className="absolute -top-16 -right-16 w-48 h-48 rounded-full bg-emerald-100" />
                <div className="space-y-3 relative">
                  <Badge icon={Recycle}>Waste Management Awareness</Badge>
                  <h3 className={`${D} text-3xl sm:text-4xl font-extrabold text-slate-900 tracking-[-0.03em] leading-[1.05] max-w-md`}>Guide to Proper Waste Segregation</h3>
                  <p className="text-base text-slate-600 leading-relaxed">Proper waste segregation begins at home. Pick a bin to see what belongs in it.</p>
                </div>


                {/* Interactive stream picker */}
                <div role="tablist" aria-label="Waste streams" className="relative grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {STREAMS.map((s, i) => {
                    const active = i === streamIdx;
                    return (
                      <button
                        key={s.short}
                        ref={(el) => { tabRefs.current[i] = el; }}
                        type="button"
                        role="tab"
                        id={`stream-tab-${i}`}
                        aria-controls={`stream-panel-${i}`}
                        aria-selected={active}
                        tabIndex={active ? 0 : -1}
                        onClick={() => setStreamIdx(i)}
                        onKeyDown={(e) => handleTabKey(e, i)}
                        className={`flex min-w-0 flex-col items-center gap-2 rounded-2xl border px-1.5 py-3 text-center transition-colors motion-reduce:transition-none ${ring} ${
                          active ? `${s.box} ring-2 ring-offset-2 ${s.sel} shadow-sm` : 'border-slate-200 bg-white hover:bg-slate-50'
                        }`}
                      >
                        <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl text-white ${s.chip}`}>
                          <s.icon className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <span className={`${D} text-[13px] sm:text-sm font-bold leading-tight ${active ? s.text : 'text-slate-700'}`}>{s.short}</span>
                      </button>
                    );
                  })}
                </div>


                {/* All panels share one grid cell, so the height never changes when switching tabs. */}
                <div className="relative grid">
                  {STREAMS.map((s, i) => (
                    <div
                      key={s.short}
                      role="tabpanel"
                      id={`stream-panel-${i}`}
                      aria-labelledby={`stream-tab-${i}`}
                      tabIndex={0}
                      className={`[grid-area:1/1] relative min-w-0 overflow-hidden rounded-3xl border p-5 sm:p-6 ${s.box} ${ring} ${i === streamIdx ? 'sab-rise' : 'invisible'}`}
                    >
                      <span aria-hidden="true" className={`absolute -top-14 -right-14 h-32 w-32 rounded-full ${s.orb}`} />
                      <div className="relative grid grid-cols-[3.5rem_minmax(0,1fr)] content-start gap-x-4 gap-y-3">
                        <span className={`grid h-14 w-14 place-items-center rounded-2xl text-white shadow-md ${s.chip}`}>
                          <s.icon className="h-7 w-7" aria-hidden="true" />
                        </span>
                        <div className="flex min-w-0 flex-col items-start justify-center gap-1.5">
                          <h4 className={`${D} text-lg sm:text-xl font-bold leading-tight break-words ${s.text}`}>{s.name}</h4>
                          <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-bold text-slate-700">{s.bin}</span>
                        </div>
                        <p className="col-span-2 sm:col-span-1 sm:col-start-2 text-[15px] leading-relaxed text-slate-700">{s.tip}</p>
                        <p className="col-span-2 sm:col-span-1 sm:col-start-2 flex items-start gap-2 rounded-xl bg-white px-3 py-2 text-sm font-semibold leading-5 text-slate-800">
                          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                          {s.rule}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </Reveal>


            <Reveal delay={120} className="lg:col-span-5 flex">
              <div className="flex-1 min-w-0 relative overflow-hidden bg-gradient-to-br from-[#d9f99d] via-[#bef264] to-[#84cc16] rounded-[2rem] p-6 sm:p-8 border border-lime-300 text-slate-900 flex flex-col justify-between gap-8 shadow-sm">
                <Rings className="-bottom-20 -right-20 w-72 h-72 text-slate-900/15" />
                <div className="space-y-3 relative">
                  <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border border-transparent bg-slate-900/10 text-sm font-bold"><BellRing className="w-4 h-4 shrink-0" aria-hidden="true" />Collection Updates and Advisories</span>
                  <h3 className={`${D} text-3xl sm:text-4xl font-extrabold text-slate-950 tracking-[-0.03em] leading-[1.05]`}>Stay informed.<br />Stay prepared.</h3>
                  <p className="text-base text-slate-800 leading-relaxed">Access the latest collection advisories, schedule changes, and official announcements through your resident account.</p>
                </div>
                <div className="space-y-3 relative">
                  {bulletinSubscribed ? (
                    <div role="status" className="p-4 rounded-2xl bg-white text-emerald-950 text-base flex items-center gap-2.5 shadow-sm">
                      <CheckCircle2 className="w-5 h-5 text-emerald-700 flex-shrink-0" aria-hidden="true" />
                      <span className="font-bold">Subscribed! You’ll receive collection updates.</span>
                    </div>
                  ) : (
                    <form onSubmit={handleBulletinSubmit} className="flex flex-col sm:flex-row lg:flex-col xl:flex-row gap-2.5">
                      <label htmlFor="bulletin" className="sr-only">Mobile number or email</label>
                      <input id="bulletin" type="text" required value={bulletinContact} onChange={(e) => setBulletinContact(e.target.value)} placeholder="Mobile number or email" className={`${input} h-12 min-w-0 sm:flex-1 lg:flex-none xl:flex-1 !bg-white !border-slate-400`} />
                      <button type="submit" className={`h-12 shrink-0 px-7 rounded-full bg-slate-900 text-white text-base font-bold hover:bg-slate-800 transition-colors ${ring}`}>Subscribe</button>
                    </form>
                  )}
                  <p className="text-sm text-slate-900 flex items-start gap-1.5"><ShieldCheck className="mt-0.5 w-4 h-4 flex-shrink-0" aria-hidden="true" />Protected under RA 10173 (Data Privacy Act). No advertising.</p>
                </div>
              </div>
            </Reveal>
          </div>
        </section>


        {/* ============================ 4. ABOUT + SDGs ============================ */}
        <section id="about" className="relative scroll-mt-28">
          <div aria-hidden="true" className="absolute inset-x-0 top-16 -bottom-4 bg-gradient-to-b from-[#f4f8f5] to-white" />
          <div className={`relative ${WRAP} space-y-8 sm:space-y-10`}>
            <Reveal>
              <SectionHeader
                center
                icon={Globe2}
                badge="About the Platform"
                title="About SABTRACK"
                subtitle="A digital governance project for Barangay Sabang, Lipa City, aligned with the United Nations Sustainable Development Goals."
              />
            </Reveal>


            <div className="space-y-3.5">
              <div className="flex items-center justify-between gap-4">
                <h3 className="text-sm font-bold text-slate-600">UN Sustainable Development Goals alignment</h3>
                <span className="text-sm font-bold text-emerald-700 whitespace-nowrap">UN 2030 Agenda</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 lg:gap-5">
                {SDGS.map((g, i) => (
                  <Reveal key={g.n} delay={i * 90} className="flex">
                    <article className={`relative flex-1 overflow-hidden p-5 border bg-gradient-to-br space-y-2.5 shadow-sm hover:shadow-lg hover:-translate-y-1 transition-all duration-300 motion-reduce:transition-none ${g.box} ${i % 2 ? 'rounded-[1.75rem] rounded-tl-[3rem]' : 'rounded-[1.75rem] rounded-br-[3rem]'}`}>
                      <span aria-hidden="true" className={`${D} absolute -bottom-4 -right-1 text-[7rem] font-extrabold leading-none opacity-[0.08]`} style={{ color: g.bg }}>{g.n}</span>
                      <div className="relative flex items-center justify-between">
                        <span className={`${D} w-12 h-12 rounded-2xl text-white flex items-center justify-center font-extrabold text-lg shadow-md rotate-[-6deg]`} style={{ backgroundColor: g.bg }}><span className="sr-only">Goal </span>{g.n}</span>
                        <span className="text-xs font-bold text-slate-800 bg-white/80 px-2.5 py-1 rounded-full">{g.target}</span>
                      </div>
                      <h4 className={`${D} relative text-lg font-bold tracking-tight text-slate-900 leading-snug`}>{g.title}</h4>
                      <p className="relative text-[15px] text-slate-700 leading-relaxed">{g.body}</p>
                    </article>
                  </Reveal>
                ))}
              </div>
            </div>


            <Reveal>
              <div className="relative overflow-hidden bg-white rounded-[2rem] p-6 sm:p-8 border border-slate-200 shadow-sm grid grid-cols-1 md:grid-cols-2 gap-6 lg:gap-8 items-stretch">
                <div aria-hidden="true" className="absolute -top-20 -left-20 w-64 h-64 rounded-full bg-emerald-100/70" />
                <div className="relative min-w-0 space-y-3.5">
                  <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-emerald-50 text-emerald-900 text-sm font-bold border border-emerald-200"><FileText className="w-4 h-4 shrink-0 text-emerald-700" aria-hidden="true" />IT 313 — System Analysis and Design</span>
                  <h3 className={`${D} text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900`}>Project Information</h3>
                  <blockquote className={`${D} p-5 rounded-3xl rounded-tl-none bg-emerald-50/80 border-l-4 border-emerald-700 text-lg text-emerald-950 leading-snug font-medium`}>
                    &ldquo;SABTRACK: A Digital Solid Waste Management and Community Engagement Platform for Barangay Sabang&rdquo;
                  </blockquote>
                  <dl className="space-y-2 text-[15px] text-slate-700">
                    <div><dt className="inline font-bold text-slate-900">Institution: </dt><dd className="inline">Batangas State University – The NEU, Lipa Campus</dd></div>
                    <div><dt className="inline font-bold text-slate-900">Proponents: </dt><dd className="inline">Jazztin H. Perez, Faith A. Valencia, May Sigrid M. Dimaano</dd></div>
                    <div><dt className="inline font-bold text-slate-900">Client / LGU partner: </dt><dd className="inline">Barangay Sabang Council (Barangay Local Government Unit), Lipa City, Batangas, Philippines</dd></div>
                  </dl>
                </div>


                <div className="relative min-w-0 p-5 sm:p-6 rounded-3xl rounded-tr-[2.5rem] bg-slate-50 border border-slate-200 space-y-3.5">
                  <h4 className="flex items-start gap-2 text-lg font-bold text-slate-900"><ShieldCheck className="mt-1 w-5 h-5 shrink-0 text-emerald-600" aria-hidden="true" />Statutory compliance &amp; ethical guardrails</h4>
                  <ul className="space-y-3.5 text-[15px] text-slate-700 leading-relaxed">
                    {[
                      ['Republic Act 9003:', 'Philippine Ecological Solid Waste Management Act compliance for systematic segregation at source.'],
                      ['Republic Act 10173:', 'Philippine Data Privacy Act compliance, with automatic EXIF GPS sanitization on uploads.'],
                    ].map(([t, d]) => (
                      <li key={t} className="flex items-start gap-2.5"><CheckCircle2 className="w-5 h-5 text-emerald-600 flex-shrink-0 mt-0.5" aria-hidden="true" /><span><strong className="text-slate-900">{t}</strong> {d}</span></li>
                    ))}
                    <li className="flex items-start gap-2.5"><CheckCircle2 className="w-5 h-5 text-emerald-600 flex-shrink-0 mt-0.5" aria-hidden="true" /><span className="min-w-0"><strong className="text-slate-900">Field validation notice:</strong> Synthetic evaluation data is labeled <code className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-900 text-sm font-mono font-bold break-all">is_demo_data=True</code> until formal barangay route surveys are finalized.</span></li>
                  </ul>
                </div>
              </div>
            </Reveal>
          </div>
        </section>


        {/* ============================ 5. CONTACT ============================ */}
        <section id="contact" className={`${WRAP} scroll-mt-28`}>
          <div className="space-y-8 sm:space-y-10">
            <Reveal>
              <SectionHeader
                center
                icon={Phone}
                badge="Get in touch"
                title="Contact the Environmental Desk"
                subtitle="Need collection help, a schedule clarified, or want to register a community clean-up drive? Reach out to the Barangay Sabang Council desk."
              />
            </Reveal>


            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-stretch">
              <Reveal className="lg:col-span-5 flex">
                <div className="flex-1 min-w-0 bg-gradient-to-br from-[#064e3b] via-[#065f46] to-[#043327] text-white p-6 sm:p-8 rounded-[2rem] rounded-tl-[4rem] space-y-6 shadow-xl border border-emerald-500/30 relative overflow-hidden">
                  <div aria-hidden="true" className="absolute -top-12 -right-12 w-48 h-48 bg-emerald-400/20 rounded-full blur-2xl pointer-events-none" />
                  <Rings className="-bottom-24 -left-20 w-72 h-72 text-emerald-300/15" />
                  <div className="relative z-10 pt-3">
                    <span className="text-sm font-bold text-emerald-300">Official barangay information</span>
                    <h3 className={`${D} text-2xl sm:text-3xl font-bold tracking-tight mt-1`}>Barangay Sabang Government Center</h3>
                    <p className="text-[15px] text-emerald-100 mt-2 leading-relaxed">Solid Waste Management &amp; Environmental Protection Committee, Lipa City, Batangas.</p>
                  </div>
                  <ul className="space-y-4 relative z-10">
                    {CONTACTS.map((c) => (
                      <li key={c.title} className="flex items-start gap-3.5">
                        <span className="p-2.5 rounded-2xl rounded-tr-md bg-white/10 border border-emerald-400/20 text-emerald-300 flex-shrink-0"><c.icon className="w-5 h-5" aria-hidden="true" /></span>
                        <div className="min-w-0">
                          <p className="font-semibold text-white text-base">{c.title}</p>
                          <p className="text-emerald-100 text-[15px] mt-0.5 leading-snug break-words">{c.text}</p>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              </Reveal>


              <Reveal delay={120} className="lg:col-span-7 flex">
                <div className="flex-1 min-w-0 bg-white p-6 sm:p-8 rounded-[2rem] rounded-br-[4rem] space-y-5 border border-slate-200 shadow-sm">
                  <div>
                    <h3 className={`${D} text-2xl sm:text-3xl font-bold tracking-tight text-slate-900`}>Send an inquiry to the Environmental Desk</h3>
                    <p className="text-base text-slate-600 mt-1">Questions about truck schedules or recycling drives? Leave a message below.</p>
                  </div>


                  <div aria-live="polite">
                    {contactSubmitted && (
                      <div role="status" className="p-4 rounded-2xl bg-emerald-50 text-emerald-900 flex items-start gap-3 border border-emerald-200">
                        <CheckCircle2 className="w-5 h-5 text-emerald-700 flex-shrink-0 mt-0.5" aria-hidden="true" />
                        <div>
                          <p className="font-bold text-base">Inquiry sent successfully!</p>
                          <p className="text-sm text-emerald-800 mt-0.5">Thank you for reaching out. The Barangay Sabang environmental officer will review your inquiry within office hours.</p>
                        </div>
                      </div>
                    )}
                    {contactError && (
                      <div role="alert" className="p-4 rounded-2xl bg-rose-50 text-rose-900 flex items-start gap-3 border border-rose-200">
                        <AlertTriangle className="w-5 h-5 text-rose-700 flex-shrink-0 mt-0.5" aria-hidden="true" />
                        <div>
                          <p className="font-bold text-base">Could not send inquiry</p>
                          <p className="text-sm text-rose-800 mt-0.5">{contactError}</p>
                        </div>
                      </div>
                    )}
                  </div>


                  <form onSubmit={handleContactSubmit} className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label htmlFor="contactName" className={label}>Your name</label>
                        <input id="contactName" type="text" required value={contactName} onChange={(e) => setContactName(e.target.value)} placeholder="e.g. Maria Clara" className={input} />
                      </div>
                      <div>
                        <label htmlFor="contactEmail" className={label}>Contact email or phone</label>
                        <input id="contactEmail" type="text" required value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} placeholder="e.g. resident@gmail.com" className={input} />
                      </div>
                    </div>
                    <div>
                      <label htmlFor="contactCategory" className={label}>Topic category</label>
                      <select id="contactCategory" value={contactCategory} onChange={(e) => setContactCategory(e.target.value)} className={input}>
                        <option value="Schedule Inquiry">Collection schedule &amp; routing</option>
                        <option value="Violation Follow-up">Waste violation / missed pickup follow-up</option>
                        <option value="SAB-Points">SAB-Points &amp; volunteer rewards</option>
                        <option value="General Feedback">General feedback &amp; suggestions</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="contactMessage" className={label}>Inquiry message</label>
                      <textarea id="contactMessage" rows={4} required minLength={3} value={contactMessage} onChange={(e) => setContactMessage(e.target.value)} placeholder="Tell the Barangay Sabang team how we can help…" className={`${input} resize-none`} />
                    </div>
                    <button type="submit" disabled={contactSubmitting} className={`inline-flex items-center px-7 py-3.5 rounded-full text-base font-bold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 disabled:cursor-not-allowed shadow-md shadow-emerald-700/20 transition-colors ${ring}`}>
                      <Send className="w-5 h-5 mr-2" aria-hidden="true" />{contactSubmitting ? 'Sending inquiry…' : 'Submit inquiry'}
                    </button>
                  </form>
                </div>
              </Reveal>
            </div>
          </div>
        </section>


        {/* ============================== 6. CTA ============================== */}
        <section className={WRAP}>
          <Reveal>
            <div className="bg-gradient-to-br from-[#064e3b] via-[#047857] to-[#065f46] text-white rounded-[2.5rem] px-6 pt-10 pb-16 sm:px-14 sm:pt-14 sm:pb-20 text-center relative overflow-hidden shadow-2xl border border-emerald-400/30">
              <div aria-hidden="true" className="sab-drift absolute top-0 right-1/4 w-72 h-72 bg-emerald-300/15 rounded-full blur-3xl pointer-events-none" />
              <Rings className="-top-24 -left-24 w-96 h-96 text-white/15" />
              <Rings className="-bottom-28 -right-20 w-96 h-96 text-lime-300/20" />
              <div className="absolute inset-x-0 bottom-0 h-16 opacity-30" aria-hidden="true"><Wave fill="#bef264" /></div>
              <div className="relative z-10 max-w-2xl mx-auto space-y-4">
                <div className="w-14 h-14 bg-white/10 backdrop-blur-md rounded-3xl rotate-6 flex items-center justify-center mx-auto text-lime-200 border border-white/20 shadow-md"><Truck className="w-7 h-7" aria-hidden="true" /></div>
                <h2 className={`${D} text-3xl sm:text-5xl font-extrabold tracking-[-0.03em] leading-[1.02] [text-wrap:balance]`}>Ready to build a cleaner Barangay Sabang?</h2>
                <p className="text-base sm:text-lg text-emerald-50 leading-relaxed max-w-lg mx-auto">Register your resident account to see collection schedules, submit geo-tagged incident reports and join community eco-drives.</p>
                <div className="pt-2 flex flex-wrap gap-3 justify-center">
                  <Link href="/register" className={`px-8 py-3.5 rounded-full text-base font-extrabold text-emerald-900 bg-lime-300 hover:bg-white shadow-lg transition-colors ${ring}`}>Register now</Link>
                  <Link href="/login" className={`px-8 py-3.5 rounded-full text-base font-bold text-white bg-emerald-800/80 hover:bg-emerald-800 border border-emerald-300/40 shadow-md transition-colors ${ring}`}>Sign in to portal</Link>
                </div>
              </div>
            </div>
          </Reveal>
        </section>
      </div>
    </div>
  );
}

