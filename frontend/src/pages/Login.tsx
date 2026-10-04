import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, CheckCircle2, Eye, EyeOff, LockKeyhole, Mail, ShieldCheck, Stethoscope, UserRound } from 'lucide-react';

interface LoginProps {
  googleClientId: string | null;
  registrationEnabled: boolean;
  onLogin: (email: string, password: string) => Promise<void>;
  onCreateAccount: (name: string, email: string, password: string) => Promise<void>;
  onGoogleCredential: (credential: string) => Promise<void>;
}

interface GoogleCredentialResponse { credential: string; }
interface GoogleIdentityApi {
  initialize: (options: { client_id: string; callback: (response: GoogleCredentialResponse) => void; auto_select?: boolean }) => void;
  renderButton: (parent: HTMLElement, options: { theme: string; size: string; shape: string; text: string; width: number; logo_alignment: string }) => void;
}
declare global { interface Window { google?: { accounts: { id: GoogleIdentityApi } }; } }

export const Login: React.FC<LoginProps> = ({ googleClientId, registrationEnabled, onLogin, onCreateAccount, onGoogleCredential }) => {
  const [mode, setMode] = useState<'signin' | 'create'>('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const googleButton = useRef<HTMLDivElement>(null);
  const googleCallback = useRef(onGoogleCredential);
  googleCallback.current = onGoogleCredential;

  useEffect(() => {
    const buttonElement = googleButton.current;
    if (!googleClientId || !buttonElement) return;
    let cancelled = false;
    const render = () => {
      if (cancelled || !window.google?.accounts.id) return;
      buttonElement.replaceChildren();
      window.google.accounts.id.initialize({
        client_id: googleClientId,
        callback: ({ credential }) => {
          setBusy(true);
          setError('');
          void googleCallback.current(credential).catch(reason => setError(reason instanceof Error ? reason.message : 'Google sign-in could not be completed.')).finally(() => setBusy(false));
        },
      });
      window.google.accounts.id.renderButton(buttonElement, {
        theme: 'filled_black', size: 'large', shape: 'rectangular',
        text: mode === 'create' ? 'signup_with' : 'signin_with', width: 360, logo_alignment: 'left',
      });
    };
    const existing = document.querySelector<HTMLScriptElement>('script[data-google-identity]');
    if (window.google?.accounts.id) render();
    else if (existing) existing.addEventListener('load', render, { once: true });
    else {
      const script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client'; script.async = true; script.defer = true;
      script.dataset.googleIdentity = 'true'; script.addEventListener('load', render, { once: true });
      document.head.appendChild(script);
    }
    return () => { cancelled = true; buttonElement.replaceChildren(); };
  }, [googleClientId, mode]);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setError('');
    if (mode === 'create') {
      if (password !== confirmPassword) { setError('The passwords do not match.'); return; }
      if (password.length < 12) { setError('Use a password with at least 12 characters.'); return; }
    }
    setBusy(true);
    try {
      if (mode === 'signin') await onLogin(email.trim(), password);
      else await onCreateAccount(name.trim(), email.trim(), password);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The request could not be completed. Check your details and try again.');
    } finally { setBusy(false); }
  };

  const changeMode = (next: 'signin' | 'create') => { setMode(next); setError(''); };

  return <main className="flex min-h-screen items-center justify-center overflow-x-hidden bg-[#100e18] p-4 sm:p-8">
    <div className="grid min-h-[min(760px,calc(100vh-4rem))] w-full max-w-[1180px] overflow-hidden rounded-2xl border border-[#39334b] bg-[#14121d] shadow-[0_32px_100px_rgba(0,0,0,.42)] motion-safe:animate-[page-reveal_.55s_ease-out_both] lg:grid-cols-[1.08fr_.92fr]">
      <section className="relative flex min-h-[480px] flex-col justify-between overflow-hidden border-b border-[#302b40] p-7 sm:p-10 lg:border-b-0 lg:border-r lg:p-12">
        <div aria-hidden="true" className="absolute inset-0 bg-[radial-gradient(ellipse_at_70%_48%,rgba(107,83,194,.2),transparent_58%)]"/>
        <div className="relative z-10 flex items-center gap-3"><span className="grid h-12 w-12 place-items-center rounded-xl border border-[#6b5caa] bg-[#282239] text-[#b9adff]"><Stethoscope className="h-6 w-6"/></span><div><p className="text-xl font-semibold tracking-tight text-[#f3efff]">Cepha<span className="text-[#aa9cff]">Vision</span></p><p className="text-sm text-[#c4bfd2]">Cephalometric review</p></div></div>
        <div className="relative z-10 my-12 max-w-[500px]"><p className="text-sm font-medium uppercase tracking-[.16em] text-[#c8bdff]">Clinical image review</p><h1 className="mt-4 text-5xl font-medium leading-[1.08] tracking-[-.035em] text-[#f6f3fb] sm:text-6xl">See the structure.<br/><span className="text-[#b9adff]">Review every point.</span></h1><p className="mt-5 max-w-sm text-lg leading-7 text-[#d0cada]">Review cephalometric landmarks, measurements, and corrections alongside the original image.</p>
          <div className="mt-8 grid gap-3 sm:grid-cols-2"><div className="flex items-center gap-3 rounded-lg border border-white/[0.08] bg-[#171520]/85 px-4 py-4 text-base text-[#e0d9ec]"><CheckCircle2 className="h-5 w-5 shrink-0 text-[#61d8b2]"/>Editable landmark review</div><div className="flex items-center gap-3 rounded-lg border border-white/[0.08] bg-[#171520]/85 px-4 py-4 text-base text-[#e0d9ec]"><ShieldCheck className="h-5 w-5 shrink-0 text-[#b5a9ff]"/>Clinician-led interpretation</div></div>
        </div>
        <p className="relative z-10 text-sm text-[#b4aec5]">{registrationEnabled ? 'Local accounts · Patient records stay on this device' : 'Private workspace · access is limited to approved accounts'}</p>
      </section>

      <section className="flex items-center p-7 sm:p-10 lg:p-12"><div className="mx-auto w-full max-w-sm">
        <p className="text-sm font-medium uppercase tracking-[.16em] text-[#c8bdff]">Workspace access</p>
        <h2 className="mt-3 text-3xl font-semibold tracking-tight text-[#f3efff]">{mode === 'signin' ? 'Welcome back' : 'Create your account'}</h2>
        <p className="mt-3 text-base leading-7 text-[#c4bfd2]">{mode === 'signin' ? 'Sign in to open your patient and study workspace.' : 'Your account keeps your local studies separate from other users on this device.'}</p>
        {registrationEnabled && <div className="mt-6 grid grid-cols-2 rounded-lg border border-[#39334b] bg-[#100e18] p-1" role="tablist" aria-label="Account access">
          <button type="button" role="tab" aria-selected={mode === 'signin'} onClick={() => changeMode('signin')} className={`min-h-11 rounded-md text-sm font-semibold transition ${mode === 'signin' ? 'bg-[#29243b] text-white' : 'text-[#b4aec5] hover:text-white'}`}>Sign in</button>
          <button type="button" role="tab" aria-selected={mode === 'create'} onClick={() => changeMode('create')} className={`min-h-11 rounded-md text-sm font-semibold transition ${mode === 'create' ? 'bg-[#29243b] text-white' : 'text-[#b4aec5] hover:text-white'}`}>Create account</button>
        </div>}
        <form onSubmit={event => void submit(event)} className="mt-5 space-y-4">
          {mode === 'create' && <div><label htmlFor="login-name" className="mb-2 block text-sm font-semibold text-[#e8e3f0]">Full name</label><div className="flex items-center gap-3 rounded-lg border border-[#49425d] bg-[#100e18] px-4 focus-within:border-[#a99bff] focus-within:ring-2 focus-within:ring-[#7965df]/25"><UserRound aria-hidden="true" className="h-5 w-5 shrink-0 text-[#aaa0ca]"/><input id="login-name" autoComplete="name" required maxLength={100} value={name} onChange={event => setName(event.target.value)} placeholder="Your name" className="min-w-0 flex-1 bg-transparent py-3.5 text-base text-white outline-none placeholder:text-[#918aa5]"/></div></div>}
          <div><label htmlFor="login-email" className="mb-2 block text-sm font-semibold text-[#e8e3f0]">Email address</label><div className="flex items-center gap-3 rounded-lg border border-[#49425d] bg-[#100e18] px-4 focus-within:border-[#a99bff] focus-within:ring-2 focus-within:ring-[#7965df]/25"><Mail aria-hidden="true" className="h-5 w-5 shrink-0 text-[#aaa0ca]"/><input id="login-email" type="email" autoComplete="username" required value={email} onChange={event => setEmail(event.target.value)} placeholder="doctor@clinic.com" className="min-w-0 flex-1 bg-transparent py-3.5 text-base text-white outline-none placeholder:text-[#918aa5]"/></div></div>
          <div><label htmlFor="login-password" className="mb-2 block text-sm font-semibold text-[#e8e3f0]">Password</label><div className="flex items-center gap-3 rounded-lg border border-[#49425d] bg-[#100e18] px-4 focus-within:border-[#a99bff] focus-within:ring-2 focus-within:ring-[#7965df]/25"><LockKeyhole aria-hidden="true" className="h-5 w-5 shrink-0 text-[#aaa0ca]"/><input id="login-password" type={showPassword ? 'text' : 'password'} autoComplete={mode === 'signin' ? 'current-password' : 'new-password'} minLength={mode === 'create' ? 12 : undefined} required value={password} onChange={event => setPassword(event.target.value)} placeholder={mode === 'create' ? 'At least 12 characters' : 'Enter your password'} className="min-w-0 flex-1 bg-transparent py-3.5 text-base text-white outline-none placeholder:text-[#918aa5]"/><button type="button" onClick={() => setShowPassword(value => !value)} aria-label={showPassword ? 'Hide password' : 'Show password'} className="rounded p-1 text-[#b4aec5] hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#b9adff]">{showPassword ? <EyeOff className="h-5 w-5"/> : <Eye className="h-5 w-5"/>}</button></div></div>
          {mode === 'create' && <div><label htmlFor="confirm-password" className="mb-2 block text-sm font-semibold text-[#e8e3f0]">Confirm password</label><div className="flex items-center gap-3 rounded-lg border border-[#49425d] bg-[#100e18] px-4 focus-within:border-[#a99bff] focus-within:ring-2 focus-within:ring-[#7965df]/25"><LockKeyhole aria-hidden="true" className="h-5 w-5 shrink-0 text-[#aaa0ca]"/><input id="confirm-password" type={showPassword ? 'text' : 'password'} autoComplete="new-password" required value={confirmPassword} onChange={event => setConfirmPassword(event.target.value)} placeholder="Re-enter your password" className="min-w-0 flex-1 bg-transparent py-3.5 text-base text-white outline-none placeholder:text-[#918aa5]"/></div></div>}
          {error && <p role="alert" className="rounded-lg border border-[#78434c] bg-[#382329] px-4 py-3 text-sm font-medium text-[#ffbac5]">{error}</p>}
          <button type="submit" disabled={busy} className="inline-flex min-h-14 w-full items-center justify-center gap-3 rounded-xl bg-[#7965df] px-5 py-4 text-lg font-semibold text-white transition hover:bg-[#8976ed] disabled:cursor-wait disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c8bdff]">{busy ? 'Please wait…' : mode === 'signin' ? 'Sign in' : 'Create account'} {!busy && <ArrowRight aria-hidden="true" className="h-5 w-5"/>}</button>
        </form>
        
        <div className="my-5 flex items-center gap-3 text-sm text-[#aaa4c0]"><span className="h-px flex-1 bg-[#39334b]"/><span>or continue with</span><span className="h-px flex-1 bg-[#39334b]"/></div>
        {googleClientId ? <div ref={googleButton} className={`flex min-h-10 justify-center ${busy ? 'pointer-events-none opacity-60' : ''}`} aria-label="Continue with Google"/> : <section className="rounded-xl border border-[#51466f] bg-[#191724] p-4" aria-labelledby="google-setup-title">
          <div className="flex items-start gap-3">
            <span aria-hidden="true" className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-[#39334b] bg-[#100e18] text-lg font-semibold text-[#e8e3f0]">G</span>
            <div className="min-w-0">
              <h3 id="google-setup-title" className="text-sm font-semibold text-[#f0ecfa]">Google sign-in isn’t connected yet</h3>
              <p className="mt-1 text-sm leading-5 text-[#c4bfd2]">This app needs a Google Web OAuth client ID before Google accounts can sign in. It isn’t a problem with your Google account.</p>
            </div>
          </div>
          <ol className="mt-3 space-y-1 pl-12 text-xs leading-5 text-[#b4aec5]">
            <li>1. Create a Web OAuth client in Google Cloud.</li>
            <li>2. Add <code className="rounded bg-[#100e18] px-1 py-0.5 text-[#d4caff]">http://127.0.0.1:5173</code> as an authorized JavaScript origin.</li>
            <li>3. Set <code className="rounded bg-[#100e18] px-1 py-0.5 text-[#d4caff]">CEPHAVISION_GOOGLE_CLIENT_ID</code> in the backend <code className="rounded bg-[#100e18] px-1 py-0.5 text-[#d4caff]">.env</code>, then restart the backend.</li>
          </ol>
          <a href="https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid" target="_blank" rel="noreferrer" className="mt-3 inline-flex min-h-10 items-center rounded-lg border border-[#61558d] px-3 text-sm font-semibold text-[#d4caff] transition hover:bg-[#29243b] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#b9adff]">Open Google setup guide <ArrowRight aria-hidden="true" className="ml-2 h-4 w-4"/></a>
        </section>}
        <p className="mt-5 text-sm leading-6 text-[#b4aec5]">{registrationEnabled ? 'Local accounts keep patient records on this device. This preview does not send account-verification or password-reset emails.' : 'Sign in with the Google account authorized for this private workspace.'}</p>
      </div></section>
    </div>
  </main>;
};
