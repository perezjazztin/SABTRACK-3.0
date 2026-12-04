import { useId, type ReactNode } from 'react';
import { Recycle } from 'lucide-react';
import { AuthEcoBotSlot } from './EcoBotSlot';
import styles from './AuthShell.module.css';

export const authDisplay = 'font-[family-name:var(--font-display)]';
export const authHeading = `${authDisplay} text-[clamp(1.75rem,3.5vw,2.875rem)] font-extrabold leading-[1.04] tracking-tight text-emerald-950`;
export const authRecoveryHeading = `${authDisplay} text-[1.75rem] font-semibold leading-tight tracking-tight text-emerald-950 sm:text-[2rem]`;
export const authSectionHeading = `${authDisplay} text-xl font-semibold leading-tight tracking-tight text-emerald-950 md:text-[1.375rem]`;
export const authDescription = 'text-sm leading-relaxed text-slate-600 sm:text-base';
export const authLabel = 'mb-1.5 block text-sm font-semibold text-slate-800';
export const authInput = `${styles.field} min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 placeholder:text-slate-500 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/25 disabled:bg-slate-50 disabled:text-slate-500 aria-[invalid=true]:border-rose-600 md:text-sm`;
export const authFocus = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700';
export const authPasswordToggle = `${authFocus} absolute inset-y-0 right-0 grid min-w-11 place-items-center rounded-lg text-slate-600 hover:text-emerald-800 disabled:cursor-not-allowed disabled:opacity-60`;
export const authTextLink = `${authFocus} inline-flex min-h-11 items-center rounded-md text-sm font-semibold text-emerald-800 underline-offset-4 hover:underline`;
const noticeBase = 'flex items-start gap-2.5 rounded-xl border p-3.5 text-sm leading-relaxed';
export const authErrorNotice = `${noticeBase} border-rose-200 bg-rose-50 text-rose-900`;
export const authSuccessNotice = `${noticeBase} border-emerald-200 bg-emerald-50 text-emerald-950`;
export const authWarningNotice = `${noticeBase} border-amber-200 bg-amber-50 text-amber-950`;
const buttonBase = `inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${authFocus}`;
export const authPrimaryButton = `${buttonBase} bg-emerald-800 text-white hover:bg-emerald-950`;
export const authSecondaryButton = `${buttonBase} border border-emerald-700/35 bg-white text-emerald-900 hover:bg-emerald-50`;

const waveLayers = [
  'M100,0 L18,0 C-2,45 40,75 14,120 C-8,160 36,200 12,245 C-10,290 34,325 10,372 C-8,415 36,455 14,500 C-2,540 30,572 18,600 L100,600 Z',
  'M100,0 L40,0 C18,42 62,78 36,122 C12,165 58,205 34,250 C12,295 56,330 32,375 C12,420 58,458 36,503 C20,540 52,574 40,600 L100,600 Z',
  'M100,0 L66,0 C44,38 86,72 62,116 C40,158 82,198 60,242 C40,286 80,324 58,368 C40,410 82,448 62,494 C48,530 76,568 66,600 L100,600 Z',
];

function BrandWave({ horizontal = false }: { horizontal?: boolean }) {
  const patternId = useId();
  const layers = waveLayers.map((path, index) => (
    <path key={path} d={path} fill="white" fillOpacity={[0.18, 0.35, 1][index]} />
  ));

  if (horizontal) {
    return (
      <svg className={styles.waveHorizontal} viewBox="0 0 600 100" preserveAspectRatio="none" aria-hidden="true" focusable="false">
        <g transform="translate(600 0) rotate(90)">{layers}</g>
      </svg>
    );
  }

  return (
    <svg className={styles.waveVertical} aria-hidden="true" focusable="false">
      <defs>
        <pattern id={patternId} patternUnits="userSpaceOnUse" width="100%" height="760" viewBox="0 0 100 600" preserveAspectRatio="none">
          {layers}
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${patternId})`} />
    </svg>
  );
}

export default function AuthShell({ children, centered = false }: { children: ReactNode; centered?: boolean }) {
  return (
    <div className={styles.shell}>
      <aside className={styles.brand} aria-label="About SABTRACK">
        <div className={styles.brandContent}>
          <div className="flex items-center gap-3 md:block">
            <span className={styles.mark}>
              <Recycle className="h-6 w-6 md:h-9 md:w-9" aria-hidden="true" />
            </span>
            <h2 className={`${authDisplay} text-[1.625rem] font-extrabold leading-none tracking-tight md:text-[clamp(1.75rem,3.5vw,3.25rem)]`}>
              SABTRACK
            </h2>
          </div>
          <p className="text-sm font-semibold text-lime-200">Barangay Sabang · Lipa City</p>
          <p className="hidden max-w-[17rem] text-sm leading-relaxed text-emerald-50 md:block lg:text-base">
            Check waste collection schedules, report violations, and earn SAB-Points.
          </p>
        </div>
        <BrandWave />
        <BrandWave horizontal />
      </aside>
      <section className={`${styles.workspace} ${centered ? styles.centered : ''}`} aria-labelledby="auth-title">
        {children}
        <AuthEcoBotSlot className={styles.support} />
      </section>
    </div>
  );
}
