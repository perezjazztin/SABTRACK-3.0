'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertCircle, ArrowLeft, ArrowRight, Camera, Check, Circle, Eye, EyeOff,
  Loader2, ScanFace, ShieldCheck,
} from 'lucide-react';
import { ApiClientError, registerResident, scanGovernmentId, verifyFaceBiometrics } from '@/lib/api-client';
import { MIN_PASSWORD_LENGTH, evaluatePasswordPolicy } from '@/lib/password-policy';
import {
  SABANG_LOCATIONS,
  SABANG_SECTOR_OPTIONS,
  getLocationsForSector,
  isLocationInSector,
} from '@/lib/sabang-locations';
import type { ScanIdResponse, SupportedIdType, VerifyFaceResponse } from '@/types/verification';
import AuthShell, {
  authDescription, authErrorNotice, authFocus, authHeading, authInput, authLabel, authPasswordToggle,
  authPrimaryButton, authSecondaryButton, authSectionHeading, authSuccessNotice, authTextLink,
} from '@/components/auth/AuthShell';
import IdImageField from '@/components/auth/IdImageField';
import FaceCaptureModal from '@/components/verification/FaceCaptureModal';
import IdCaptureModal from '@/components/verification/IdCaptureModal';

const SUPPORTED_IDS: { type: SupportedIdType; label: string }[] = [
  { type: 'PHILIPPINE_NATIONAL_ID', label: 'Philippine National ID (PhilSys)' },
  { type: 'DRIVERS_LICENSE', label: "Driver's License (LTO)" },
  { type: 'PASSPORT', label: 'Philippine Passport (DFA)' },
  { type: 'UMID', label: 'UMID Card (SSS / GSIS)' },
];

const STEPS = [
  { id: 'id', label: 'Government ID', title: 'Verify your government ID', description: 'Give consent and add a clear photo of a supported ID.' },
  { id: 'face', label: 'Face check', title: 'Verify your face', description: 'Follow the on-screen prompts so SABTRACK can compare your live capture with your ID portrait.' },
  { id: 'account', label: 'Account details', title: 'Set up your account', description: 'Check the details read from your ID and choose how you’ll sign in.' },
  { id: 'review', label: 'Review', title: 'Review and create your account', description: 'Check your details and confirm your consent to finish registration.' },
] as const;

type Step = (typeof STEPS)[number]['id'];
type Side = 'front' | 'back';

const DEFAULT_LIMITATIONS_NOTICE =
  'Automated verification checks whether the text is readable and whether your live capture resembles the ID portrait. It does not check physical security features such as holograms or consult government registries, and cannot confirm that an ID is authentic.';

const checkbox = authFocus + ' mt-0.5 h-5 w-5 shrink-0 accent-emerald-800 disabled:opacity-60';

function ProgressStepper({ activeIndex }: { activeIndex: number }) {
  return (
    <ol aria-label="Registration progress" data-testid="verification-stepper" className="grid grid-cols-4 gap-2 sm:gap-3">
      {STEPS.map(({ id, label }, index) => {
        const current = index === activeIndex;
        const complete = index < activeIndex;
        return (
          <li key={id} aria-current={current ? 'step' : undefined} className="min-w-0">
            <div className={'mb-2 h-1 rounded-full ' + (current ? 'bg-emerald-800' : complete ? 'bg-lime-500' : 'bg-slate-200')} />
            <div className={'flex flex-col items-start gap-1 text-[0.6875rem] font-bold leading-tight sm:text-sm lg:flex-row lg:gap-1.5 ' + (current ? 'text-emerald-900' : 'text-slate-600')}>
              <span className={'flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[0.6875rem] ' +
                (current ? 'bg-emerald-800 text-white' : complete ? 'bg-emerald-100 text-emerald-900' : 'bg-slate-100 text-slate-700')}>
                {complete ? <Check className="h-3 w-3" aria-hidden="true" /> : index + 1}
              </span>
              <span className="min-w-0 break-words pt-0.5">{label}{complete && <span className="sr-only"> (complete)</span>}</span>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
function PasswordField({ id, label, value, onChange, describedBy, invalid }: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  describedBy: string;
  invalid?: boolean;
}) {
  const [visible, setVisible] = useState(false);

  return (
    <div>
      <label htmlFor={id} className={authLabel}>{label}</label>
      <div className="relative">
        <input
          id={id}
          name={id}
          type={visible ? 'text' : 'password'}
          autoComplete="new-password"
          required
          minLength={MIN_PASSWORD_LENGTH}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          className={authInput + ' pr-12'}
        />
        <button
          type="button"
          onClick={() => setVisible(!visible)}
          aria-label={(visible ? 'Hide ' : 'Show ') + label.toLowerCase()}
          className={authPasswordToggle}
        >
          {visible ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
        </button>
      </div>
    </div>
  );
}

function PasswordStrength({ password }: { password: string }) {
  const { checks, valid, strength } = evaluatePasswordPolicy(password);
  const barLabels = ['Weak', 'Fair', 'Good', 'Strong'];

  return (
    <div id="password-requirements" className="space-y-2 text-[0.8125rem] text-slate-600">
      {password ? (
        <>
          <div className="flex items-center gap-3">
            <div className="flex flex-1 gap-1" aria-hidden="true">
              {barLabels.map((label, index) => (
                <span
                  key={label}
                  className={
                    'h-1.5 flex-1 rounded-full ' +
                    (index < strength.level
                      ? valid
                        ? 'bg-emerald-700'
                        : 'bg-rose-500'
                      : 'bg-slate-200')
                  }
                />
              ))}
            </div>
            <span className={'font-semibold ' + (valid ? 'text-emerald-900' : 'text-rose-800')}>
              Strength: {strength.label}
            </span>
          </div>
          <ul className="grid gap-x-4 gap-y-1 sm:grid-cols-2">
            {checks.map(({ id, label, met }) => {
              const Icon = met ? Check : Circle;
              return (
                <li key={id} className={'flex items-start gap-1.5 ' + (met ? 'text-emerald-800' : 'text-slate-600')}>
                  <Icon className="mt-1 h-3 w-3 shrink-0" aria-hidden="true" />
                  <span>{label}<span className="sr-only">{met ? ' (met)' : ' (not met)'}</span></span>
                </li>
              );
            })}
          </ul>
        </>
      ) : (
        <p>Use at least 6 characters with an uppercase letter, lowercase letter, and number.</p>
      )}
    </div>
  );
}

function DetailsList({ details }: { details: [string, string][] }) {
  return (
    <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
      {details.map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className="text-slate-600">{label}</dt>
          <dd className="break-words font-bold text-slate-900">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export default function RegisterPage() {
  const router = useRouter();
  const [step, setStep] = useState<Step>('id');
  const [biometricConsent, setBiometricConsent] = useState(false);
  const [selectedIdType, setSelectedIdType] = useState<SupportedIdType>('PHILIPPINE_NATIONAL_ID');
  const [idFile, setIdFile] = useState<File | null>(null);
  const [idBackFile, setIdBackFile] = useState<File | null>(null);
  const [camera, setCamera] = useState<Side | 'face' | null>(null);
  const [scan, setScan] = useState<ScanIdResponse | null>(null);
  const [match, setMatch] = useState<VerifyFaceResponse | null>(null);
  const [acceptedPrivacy, setAcceptedPrivacy] = useState(false);

  const [fullName, setFullName] = useState('');
  const [residentIdNum, setResidentIdNum] = useState('');
  const [email, setEmail] = useState('');
  const [emailTouched, setEmailTouched] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [areaId, setAreaId] = useState<number | ''>('');
  const [residentialLocation, setResidentialLocation] = useState('');

  const [pending, setPending] = useState<'scan' | 'face' | 'register' | null>(null);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<{ title?: string; message: string } | null>(null);
  const [needsRescan, setNeedsRescan] = useState(false);
  const stepHeading = useRef<HTMLHeadingElement>(null);
  const errorAlert = useRef<HTMLDivElement>(null);
  const focusStep = useRef(false);
  const redirectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const activeIndex = STEPS.findIndex(({ id }) => id === step);
  const activeStep = STEPS[activeIndex];
  const isBusy = pending !== null;
  const details = scan?.extracted_data;
  const passwordPolicy = evaluatePasswordPolicy(password);
  const passwordInvalid = password.length > 0 && !passwordPolicy.valid;
  const passwordMismatch = confirmPassword.length > 0 && password !== confirmPassword;
  const cleanEmail = email.trim().toLowerCase();
  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail);
  const emailInvalid = emailTouched && cleanEmail.length > 0 && !emailValid;
  const sectorStreets = getLocationsForSector(areaId ? Number(areaId) : null);
  const locationValid = Boolean(
    areaId && residentialLocation && isLocationInSector(residentialLocation, Number(areaId))
  );
  const canReview = Boolean(
    biometricConsent && match?.verification_token && fullName.trim() && residentIdNum.trim() && emailValid &&
    locationValid && passwordPolicy.valid && password === confirmPassword
  );
  const loginHref = '/login' + (cleanEmail ? '?email=' + encodeURIComponent(cleanEmail) : '');
  const registeredHref = '/login?email=' + encodeURIComponent(cleanEmail) + '&registered=true';

  useEffect(() => {
    if (focusStep.current) {
      focusStep.current = false;
      stepHeading.current?.focus();
    }
  }, [step, done]);

  useEffect(() => {
    if (!error) return;
    if (document.activeElement === document.body) errorAlert.current?.focus({ preventScroll: true });
    errorAlert.current?.scrollIntoView?.({ block: 'nearest' });
  }, [error]);

  useEffect(() => () => {
    if (redirectTimer.current) clearTimeout(redirectTimer.current);
  }, []);

  function goTo(next: Step) {
    setError(null);
    focusStep.current = step !== next;
    setStep(next);
  }

  function clearVerification() {
    setScan(null);
    setMatch(null);
    setAcceptedPrivacy(false);
    setNeedsRescan(false);
    setError(null);
  }

  function changeIdFile(side: Side, file: File | null) {
    if (side === 'front') setIdFile(file);
    else setIdBackFile(file);
    clearVerification();
  }

  function restartVerification() {
    clearVerification();
    setIdFile(null);
    setIdBackFile(null);
    setFullName('');
    setResidentIdNum('');
    setAreaId('');
    setResidentialLocation('');
    goTo('id');
  }

  function handleSectorChange(nextVal: string) {
    const nextId = nextVal ? Number(nextVal) : '';
    setAreaId(nextId);
    setError(null);
    if (!nextId) {
      setResidentialLocation('');
      return;
    }
    if (nextId === 1) {
      setResidentialLocation('General Luna St.');
      return;
    }
    if (!isLocationInSector(residentialLocation, nextId)) {
      setResidentialLocation('');
    }
  }

  async function handleScan() {
    if (!biometricConsent || !idFile || isBusy) return;
    setError(null);
    setPending('scan');
    try {
      const result = await scanGovernmentId(idFile, selectedIdType, idBackFile);
      const extracted = result.extracted_data;
      const address = extracted.address?.toUpperCase() ?? '';
      const matchedStreet = [...SABANG_LOCATIONS]
        .sort((a, b) => b.name.length - a.name.length)
        .find((loc) => address.includes(loc.name.toUpperCase()) || (loc.sectorId === 1 && address.includes('GENERAL LUNA')));
      const sectorMatch = matchedStreet
        ? SABANG_SECTOR_OPTIONS.find((opt) => opt.sectorId === matchedStreet.sectorId)
        : SABANG_SECTOR_OPTIONS.find(
            ({ sectorId }) => address.includes('SECTOR ' + (sectorId - 1)) || address.includes('PUROK ' + sectorId)
          );
      setFullName(extracted.full_name || '');
      setResidentIdNum(extracted.id_number_masked || '');
      setAreaId(sectorMatch?.sectorId ?? '');
      setResidentialLocation(
        matchedStreet?.name ?? (sectorMatch?.sectorId === 1 ? 'General Luna St.' : '')
      );
      setScan(result);
      setNeedsRescan(false);
      goTo('face');
    } catch (err) {
      setError({ title: 'ID scan failed', message: err instanceof Error ? err.message : 'Use a sharp, well-lit photo and try again.' });
    } finally {
      setPending(null);
    }
  }

  async function handleFaceCapture(face: Blob, poses: Blob[] = []) {
    setCamera(null);
    if (!biometricConsent || !scan || match || needsRescan || isBusy) return;
    setError(null);
    setPending('face');
    try {
      const result = await verifyFaceBiometrics(scan.temp_verification_id, face, poses);
      if (result.status !== 'VERIFIED' || !result.verification_token) {
        throw new Error(result.message || 'Face verification failed. Please try again.');
      }
      setMatch(result);
      setIdFile(null);
      setIdBackFile(null);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Try again with good lighting and keep your face in frame.';
      const expired = /session expired|original government id image not found|rescan your/i.test(message);
      const unclear = (err instanceof ApiClientError && err.statusCode === 422) ||
        /unclear|blurry|too dark|overexposed|no face|unreadable|low resolution|blank/i.test(message);
      const mismatch = /does not match|did not match|mismatch|different person/i.test(message);
      let title = 'Face verification failed';
      if (expired) title = 'Scan your ID again';
      else if (unclear) title = 'Captured Image Is Unclear';
      else if (mismatch) title = 'Face Does Not Match ID Photograph';
      setNeedsRescan(expired);
      setError({ title, message });
    } finally {
      setPending(null);
    }
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isBusy || done) return;
    if (step === 'account') {
      if (!areaId) {
        setError({ message: 'Please select your residential area.' });
        return;
      }
      if (!residentialLocation) {
        setError({ message: 'Please select your street or subdivision.' });
        return;
      }
      if (!isLocationInSector(residentialLocation, Number(areaId))) {
        setError({ message: 'The selected street or subdivision does not belong to the selected area.' });
        return;
      }
      if (!passwordPolicy.valid) {
        setError({
          title: 'Password does not meet requirements',
          message: passwordPolicy.errorMessage ?? 'Use at least 6 characters with an uppercase letter, lowercase letter, and number.',
        });
        return;
      }
      if (password !== confirmPassword) {
        setError({ message: 'Passwords do not match.' });
        return;
      }
      if (canReview) goTo('review');
      return;
    }
    if (step !== 'review' || !locationValid || !passwordPolicy.valid || password !== confirmPassword || !canReview || !match || !acceptedPrivacy || needsRescan) {
      if (step === 'review' && !locationValid) {
        setError({ message: 'Please select a valid location within Barangay Sabang.' });
      } else if (step === 'review' && !passwordPolicy.valid) {
        setError({
          title: 'Password does not meet requirements',
          message: passwordPolicy.errorMessage ?? 'Use at least 6 characters with an uppercase letter, lowercase letter, and number.',
        });
      }
      return;
    }

    setError(null);
    setPending('register');
    try {
      await registerResident({
        email: cleanEmail,
        password,
        full_name: fullName.trim(),
        area_id: Number(areaId),
        residential_location: residentialLocation,
        resident_id_num: residentIdNum.trim().toUpperCase(),
        verification_token: match.verification_token,
      });

      try {
        localStorage.removeItem('sabtrack_registered_resident_id');
        localStorage.setItem('sabtrack_registered_email', cleanEmail);
      } catch {
        // Registration succeeds even when browser storage is unavailable.
      }

      clearVerification();
      setFullName('');
      setResidentIdNum('');
      setPassword('');
      setConfirmPassword('');
      setAreaId('');
      setResidentialLocation('');
      focusStep.current = true;
      setDone(true);
      redirectTimer.current = setTimeout(() => router.push(registeredHref), 500);
    } catch (err) {
      const message = err instanceof Error && err.message ? err.message : 'Registration failed. Please try again.';
      setNeedsRescan(/identity verification token|verification token has expired/i.test(message));
      setError({ message });
    } finally {
      setPending(null);
    }
  }

  const detectedId = details?.detected_id_label ||
    SUPPORTED_IDS.find(({ type }) => type === (details?.detected_id_type || details?.id_type))?.label ||
    'Government ID';

  return (
    <>
      <AuthShell>
        <div className="mx-auto w-full max-w-[41rem]">
          <header className="mb-5 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 sm:mb-6">
            <h1 id="auth-title" className={authHeading + ' md:mt-0.5 md:self-start'}>Register as a Resident</h1>
            {!done && (
              <>
                <Link href={loginHref} className={authTextLink}>Sign in</Link>
                <p className={authDescription + ' col-span-full mt-1'}>
                  Verify your identity and set up your SABTRACK account.
                </p>
              </>
            )}
          </header>
          {done ? (
            <div className="space-y-4" role="status">
              <Check className="h-8 w-8 text-emerald-800" aria-hidden="true" />
              <h2 ref={stepHeading} tabIndex={-1} className={authSectionHeading}>Account created</h2>
              <p className="text-slate-700">Resident identity verified and account registered successfully. Redirecting to sign in…</p>
              <Link href={registeredHref} className={authPrimaryButton}>Continue to sign in <ArrowRight className="h-4 w-4" aria-hidden="true" /></Link>
            </div>
          ) : (
            <>
              <ProgressStepper activeIndex={activeIndex} />
              <section aria-labelledby="registration-step-title" className="mt-5 border-t border-slate-200 pt-5 sm:mt-6">
                <h2 id="registration-step-title" ref={stepHeading} tabIndex={-1} className={authSectionHeading + ' scroll-mt-32'}>
                  {activeStep.title}
                </h2>
                <p className={authDescription + ' mt-1'}>{activeStep.description}</p>

                {error && (
                  <div
                    role="alert"
                    tabIndex={-1}
                    ref={errorAlert}
                    data-testid={step === 'face' ? 'face-match-notification' : step === 'id' ? 'id-scan-error' : undefined}
                    className={authErrorNotice + ' mt-4 scroll-mt-32'}
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <div>
                      {error.title && <p className="font-bold">{error.title}</p>}
                      <p>{error.message}</p>
                    </div>
                  </div>
                )}

                <form onSubmit={handleSubmit} className="mt-4 space-y-4">
                  {step === 'id' && (
                    <>
                      <label className="flex cursor-pointer items-start gap-3 rounded-xl bg-emerald-50 p-3.5 text-sm leading-normal text-emerald-950">
                        <input
                          type="checkbox"
                          data-testid="biometric-consent-checkbox"
                          checked={biometricConsent}
                          disabled={isBusy}
                          onChange={(event) => {
                            setBiometricConsent(event.target.checked);
                            if (!event.target.checked) clearVerification();
                          }}
                          className={checkbox}
                        />
                        <span><strong className="mb-0.5 block font-semibold">Consent to identity verification</strong>
                          I consent to the processing of my government ID images and live facial captures for identity matching under the Philippine Data Privacy Act (RA 10173). SABTRACK uses a facial template for facial sign-in.
                        </span>
                      </label>
                      <div>
                        <label htmlFor="idType" className={authLabel}>Select Government ID Type</label>
                        <select
                          id="idType"
                          value={selectedIdType}
                          onChange={(event) => {
                            setSelectedIdType(event.target.value as SupportedIdType);
                            clearVerification();
                          }}
                          disabled={!biometricConsent || isBusy}
                          className={authInput}
                        >
                          {SUPPORTED_IDS.map(({ type, label }) => <option key={type} value={type}>{label}</option>)}
                        </select>
                      </div>
                      <div className="grid gap-4 sm:grid-cols-2">
                        {(['front', 'back'] as const).map((side) => (
                          <IdImageField
                            key={side}
                            side={side}
                            file={side === 'front' ? idFile : idBackFile}
                            disabled={!biometricConsent || isBusy}
                            onFileChange={(file) => changeIdFile(side, file)}
                            onCameraOpen={() => setCamera(side)}
                          />
                        ))}
                      </div>
                      {idFile && idBackFile && <p className="text-sm font-semibold text-emerald-800">Front &amp; back IDs ready to scan.</p>}
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                        <button
                          type="button"
                          onClick={scan ? () => goTo('face') : handleScan}
                          disabled={!biometricConsent || !idFile || isBusy}
                          className={authPrimaryButton}
                        >
                          {pending === 'scan' && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                          {pending === 'scan' ? 'Scanning ID…' : scan ? 'Continue to face check' : error ? 'Retry ID scan' : 'Scan & Process ID'}
                          {pending !== 'scan' && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
                        </button>
                        {error && <button type="button" className={authTextLink} onClick={restartVerification}>Upload different ID</button>}
                      </div>
                      {pending === 'scan' && <p role="status" className="text-sm text-slate-600">Reading the ID and checking the document type.</p>}
                    </>
                  )}


                  {step === 'face' && (
                    <>
                      {match ? (
                        <div role="status" data-testid="face-match-notification" className={authSuccessNotice}>
                          <Check className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                          <div>
                            <p className="font-bold">Face Matches ID Photograph</p>
                            <p>{match.message}</p>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-start gap-3 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-950">
                          <ScanFace className="mt-0.5 h-5 w-5 shrink-0 text-emerald-800" aria-hidden="true" />
                          <div>
                            <p className="font-bold">Get ready for the camera check</p>
                            <p className="mt-1 leading-relaxed">Use even lighting, keep your whole face in view, and allow camera access when your browser asks. Follow the prompts through six poses.</p>
                          </div>
                        </div>
                      )}
                      {details && (
                        <details data-testid="ocr-extracted-summary" className="rounded-xl border border-slate-200 px-4">
                          <summary className={authFocus + ' cursor-pointer rounded-md py-3 text-sm font-bold text-emerald-900'}>
                            Details read from your {detectedId}
                          </summary>
                          <div className="border-t border-slate-200 py-3">
                            <DetailsList details={[
                              ['Full name', details.full_name || 'Not detected'],
                              ['Masked ID number', details.id_number_masked || 'Not detected'],
                              ['Date of birth', details.dob ? details.dob + (details.age == null ? '' : ' (' + details.age + ' yrs)') : 'Not visible on ID'],
                              ['Address', details.address || 'Not visible on ID'],
                            ]} />
                          </div>
                        </details>
                      )}
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                        {match ? (
                          <button type="button" onClick={() => goTo('account')} className={authPrimaryButton}>
                            Continue to account details <ArrowRight className="h-4 w-4" aria-hidden="true" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              if (!isBusy && !needsRescan) setCamera('face');
                            }}
                            disabled={needsRescan}
                            aria-disabled={isBusy || undefined}
                            className={authPrimaryButton + ' aria-disabled:cursor-wait aria-disabled:opacity-60'}
                          >
                            {pending === 'face'
                              ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                              : <Camera className="h-4 w-4" aria-hidden="true" />}
                            {pending === 'face' ? 'Checking your face…' : error && !needsRescan ? 'Repeat face capture' : 'Start face verification'}
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={match || error || needsRescan ? restartVerification : () => goTo('id')}
                          className={authSecondaryButton}
                        >
                          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                          {match ? 'Re-verify ID' : error || needsRescan ? 'Re-upload / Rescan ID' : 'Back to ID'}
                        </button>
                      </div>
                      {pending === 'face' && <p role="status" className="text-sm text-slate-600">Comparing your live captures with your ID portrait.</p>}
                    </>
                  )}

                  {step === 'account' && (
                    <fieldset data-testid="personal-info-section" className="min-w-0 space-y-4">
                      <legend className="sr-only">Personal information and account credentials</legend>
                      <div className="grid gap-4 sm:grid-cols-2">
                        <div>
                          <label htmlFor="fullName" className={authLabel}>Full legal name</label>
                          <input id="fullName" name="fullName" autoComplete="name" required className={authInput}
                            value={fullName} onChange={(event) => setFullName(event.target.value)} />
                        </div>
                        <div>
                          <label htmlFor="residentIdNum" className={authLabel}>Resident ID number</label>
                          <input id="residentIdNum" name="residentIdNum" autoComplete="off" autoCapitalize="characters" spellCheck={false}
                            required aria-describedby="resident-id-help" className={authInput}
                            value={residentIdNum} onChange={(event) => setResidentIdNum(event.target.value.toUpperCase())} />
                          <p id="resident-id-help" className="mt-1 text-xs text-slate-600">Your Barangay Sabang or verified government ID number.</p>
                        </div>
                        <div className="sm:col-span-2">
                          <label htmlFor="email" className={authLabel}>Email address</label>
                          <input id="email" name="email" type="email" autoComplete="email" autoCapitalize="none" spellCheck={false}
                            required className={authInput} value={email} onChange={(event) => setEmail(event.target.value)}
                            aria-invalid={emailInvalid || undefined} aria-describedby={emailInvalid ? 'email-error' : undefined}
                            onBlur={() => {
                              setEmail(cleanEmail);
                              setEmailTouched(true);
                            }} />
                          {emailInvalid && (
                            <p id="email-error" role="status" className="mt-1 text-sm text-rose-800">Enter a valid email address.</p>
                          )}
                        </div>
                        <div>
                          <label htmlFor="purok" className={authLabel}>Purok / Sector *</label>
                          <select
                            id="purok"
                            name="purok"
                            required
                            value={areaId}
                            aria-describedby="residential-location-help"
                            className={authInput}
                            onChange={(event) => handleSectorChange(event.target.value)}
                          >
                            <option value="">Select your Purok / Sector</option>
                            {SABANG_SECTOR_OPTIONS.map(({ sectorId, label }) => (
                              <option key={sectorId} value={sectorId}>{label}</option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label htmlFor="residentialLocation" className={authLabel}>Street or subdivision *</label>
                          <select
                            id="residentialLocation"
                            name="residentialLocation"
                            required
                            disabled={!areaId}
                            value={residentialLocation}
                            aria-describedby="residential-location-help"
                            className={authInput}
                            onChange={(event) => {
                              setResidentialLocation(event.target.value);
                              setError(null);
                            }}
                          >
                            <option value="">
                              {areaId ? 'Select your street or subdivision' : 'Select Purok / Sector first'}
                            </option>
                            {sectorStreets.map((loc) => (
                              <option key={loc.name} value={loc.name}>{loc.name}</option>
                            ))}
                          </select>
                        </div>
                        <p id="residential-location-help" className="sm:col-span-2 -mt-2 text-xs text-slate-600">
                          Your selected area will personalize your collection schedules and waste reporting.
                        </p>
                        <PasswordField id="password" label="Password" value={password} onChange={setPassword} invalid={passwordInvalid} describedBy="password-requirements" />
                        <div>
                          <PasswordField id="confirmPassword" label="Confirm password" value={confirmPassword}
                            onChange={setConfirmPassword} invalid={passwordMismatch} describedBy="confirm-password-status" />
                          <p id="confirm-password-status" role="status" className={'mt-1 text-xs ' + (passwordMismatch ? 'text-rose-800' : 'text-emerald-800')}>
                            {passwordMismatch ? 'Passwords do not match' : confirmPassword ? 'Passwords match' : ''}
                          </p>
                        </div>
                      </div>
                      <PasswordStrength password={password} />
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button type="submit" disabled={!canReview} className={authPrimaryButton}>
                          Proceed to final verification <ArrowRight className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <button type="button" onClick={() => goTo('face')} className={authSecondaryButton}>
                          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back
                        </button>
                      </div>
                    </fieldset>
                  )}

                  {step === 'review' && (
                    <fieldset data-testid="final-verification-section" disabled={isBusy} className="min-w-0 space-y-4">
                      <legend className="sr-only">Final verification and consent</legend>
                      <div className="rounded-xl border border-slate-200 p-4">
                        <DetailsList details={[
                          ['Full legal name', fullName.trim()],
                          ['Resident / masked ID', residentIdNum.trim().toUpperCase()],
                          ['Email address', cleanEmail],
                          ['Purok / Sector', SABANG_SECTOR_OPTIONS.find(({ sectorId }) => sectorId === areaId)?.label ?? 'Not provided'],
                          ['Street or subdivision', residentialLocation || 'Not provided'],
                        ]} />
                      </div>
                      <div data-testid="verification-limitations" className="flex items-start gap-3 rounded-xl bg-amber-50 p-4 text-sm leading-relaxed text-amber-950">
                        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
                        <div>
                          <p className="font-bold">Verification limitations</p>
                          <p className="mt-1">{match?.limitations_notice || scan?.limitations_notice || DEFAULT_LIMITATIONS_NOTICE}</p>
                        </div>
                      </div>
                      <label className="flex cursor-pointer items-start gap-3 text-sm leading-relaxed text-slate-800">
                        <input type="checkbox" required checked={acceptedPrivacy}
                          onChange={(event) => setAcceptedPrivacy(event.target.checked)} className={checkbox} />
                        <span>I confirm that my details are accurate, acknowledge the verification limitations, and agree to the processing of my civic data under the Philippine Data Privacy Act (RA 10173) and Ecological Solid Waste Management guidelines.</span>
                      </label>
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {needsRescan ? (
                          <button type="button" onClick={restartVerification} className={authPrimaryButton}>Verify ID again</button>
                        ) : (
                          <button type="submit" disabled={!canReview || !acceptedPrivacy} className={authPrimaryButton}>
                            {pending === 'register' && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                            {pending === 'register' ? 'Creating account…' : 'Create Resident Account'}
                          </button>
                        )}
                        <button type="button" disabled={needsRescan} onClick={() => {
                          setAcceptedPrivacy(false);
                          goTo('account');
                        }} className={authSecondaryButton}>
                          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Edit personal info
                        </button>
                      </div>
                      {pending === 'register' && <p role="status" className="text-sm text-slate-600">Creating your resident account.</p>}
                    </fieldset>
                  )}
                </form>
              </section>
            </>
          )}
        </div>
      </AuthShell>
      <IdCaptureModal
        isOpen={camera === 'front' || camera === 'back'}
        side={camera === 'back' ? 'back' : 'front'}
        onCapture={(file) => {
          if (camera === 'front' || camera === 'back') changeIdFile(camera, file);
          setCamera(null);
        }}
        onClose={() => setCamera(null)}
      />
      <FaceCaptureModal isOpen={camera === 'face'} onCapture={handleFaceCapture} onClose={() => setCamera(null)} />
    </>
  );
}
