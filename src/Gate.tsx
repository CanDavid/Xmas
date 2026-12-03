import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { flushSync } from 'react-dom';
import { Delete, LockKeyhole, Shield } from 'lucide-react';
import { authStorageKey, client, message, rpc, supabase } from './api';
import { failPin, getPin, makePin, mustLock, mustSignIn, pinKey, putPin, validPin, verifyPin } from './pin';

const Workspace = lazy(() => import('./Workspace'));
type Step = 'loading' | 'pin' | 'login' | 'setup' | 'open';
export const idleKey = 'xmas.idle_minutes';
const idleMs = () => {
  const value = Number(localStorage.getItem(idleKey));
  return ([1, 2, 5, 10, 15].includes(value) ? value : 5) * 60000;
};

export function PinSetup({ action, allowDefault = false }: { action: (pin: string) => Promise<void>; allowDefault?: boolean }) {
  const [pin, setPin] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!validPin(pin) || pin !== confirmation) { setError('Introduce el mismo código de seis dígitos en ambos campos.'); return; }
    setBusy(true);
    setError('');
    try { await action(pin); } catch (reason) { setError(message(reason)); } finally { setBusy(false); }
  };
  return <form className="stack" onSubmit={submit}>
    <label>Nuevo código<input type="password" inputMode="numeric" autoComplete="new-password" pattern="[0-9]{6}" maxLength={6} required value={pin} onChange={event => setPin(event.target.value)} /></label>
    <label>Repetir código<input type="password" inputMode="numeric" autoComplete="new-password" pattern="[0-9]{6}" maxLength={6} required value={confirmation} onChange={event => setConfirmation(event.target.value)} /></label>
    {allowDefault && <button className="link" type="button" onClick={() => { setPin('123456'); setConfirmation('123456'); }}>Usar 123456</button>}
    {error && <p className="error" role="alert">{error}</p>}
    <button className="primary" disabled={busy}>{busy ? 'Guardando…' : 'Guardar código'}</button>
  </form>;
}

export function Gate() {
  const [step, setStep] = useState<Step>(supabase ? 'loading' : 'login');
  const current = useRef<Step>(step);
  const identity = useRef('');
  const attempt = useRef(0);
  const working = useRef(false);
  const [digits, setDigits] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  const last = useRef(Date.now());
  const go = useCallback((next: Step) => {
    current.current = next;
    setStep(next);
    setDigits('');
  }, []);
  const lock = useCallback(() => {
    attempt.current++;
    working.current = false;
    document.body.dataset.locked = 'true';
    flushSync(() => {
      setBusy(false);
      setError('');
      if (current.current === 'open' || current.current === 'pin') go(identity.current ? 'pin' : 'login');
      if (current.current === 'setup') go('login');
    });
  }, [go]);

  const open = useCallback(() => {
    if (document.hidden) { go('pin'); return; }
    last.current = Date.now();
    delete document.body.dataset.locked;
    setError('');
    go('open');
  }, [go]);

  useEffect(() => {
    if (!supabase) return;
    let active = true;
    const instance = supabase;
    const { data: { subscription } } = instance.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (event === 'INITIAL_SESSION') {
        identity.current = session?.user.id ?? '';
        const record = identity.current ? getPin(identity.current) : null;
        if (record && !mustSignIn(record)) { setRetry(record.retryAt); go('pin'); }
        else go('login');
      }
      if (event === 'SIGNED_OUT' || (session && identity.current && session.user.id !== identity.current)) {
        attempt.current++;
        working.current = false;
        identity.current = '';
        document.body.dataset.locked = 'true';
        setBusy(false);
        go('login');
      }
    });
    return () => { active = false; subscription.unsubscribe(); };
  }, [go]);

  useEffect(() => {
    const hide = () => { if (document.hidden) lock(); };
    const restore = (event: PageTransitionEvent) => { if (event.persisted) lock(); };
    const activity = () => {
      if (current.current !== 'open') return;
      if (mustLock(Date.now(), last.current, idleMs(), document.hidden)) { lock(); return; }
      last.current = Date.now();
    };
    document.addEventListener('visibilitychange', hide);
    document.addEventListener('freeze', lock);
    window.addEventListener('pagehide', lock);
    window.addEventListener('pageshow', restore);
    const events = ['pointerdown', 'keydown', 'scroll'];
    events.forEach(event => window.addEventListener(event, activity, { passive: true }));
    const timer = window.setInterval(() => {
      if (current.current === 'open' && mustLock(Date.now(), last.current, idleMs(), document.hidden)) lock();
      setRetry(until => until && until <= Date.now() ? 0 : until);
    }, 500);
    return () => {
      document.removeEventListener('visibilitychange', hide);
      document.removeEventListener('freeze', lock);
      window.removeEventListener('pagehide', lock);
      window.removeEventListener('pageshow', restore);
      events.forEach(event => window.removeEventListener(event, activity));
      clearInterval(timer);
    };
  }, [lock]);

  const signOut = async () => {
    const user = identity.current;
    lock();
    if (user) localStorage.removeItem(pinKey(user));
    go('login');
    const { error: failure } = await client().auth.signOut({ scope: 'local' });
    if (failure) {
      await client().auth.stopAutoRefresh();
      for (const suffix of ['', '-code-verifier', '-user']) localStorage.removeItem(authStorageKey + suffix);
      window.location.reload();
    }
  };

  const login = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (working.current) return;
    const form = event.currentTarget;
    const values = new FormData(form);
    const generation = ++attempt.current;
    working.current = true;
    setError('');
    setBusy(true);
    try {
      const { data, error: failure } = await client().auth.signInWithPassword({ email: String(values.get('email')).trim(), password: String(values.get('password')) });
      form.reset();
      if (failure) throw failure;
      if (!data.user || !await rpc<boolean>('xmas_allowed')) {
        await client().auth.signOut({ scope: 'local' });
        throw new Error('Esta cuenta no está autorizada.');
      }
      if (generation !== attempt.current || document.hidden) return;
      identity.current = data.user.id;
      go('setup');
    } catch (reason) { setError(message(reason)); } finally {
      if (generation === attempt.current) { setBusy(false); working.current = false; }
    }
  };

  const digit = useCallback(async (value: string) => {
    if (working.current || current.current !== 'pin' || retry > Date.now()) return;
    if (value === 'delete') { setDigits(digits.slice(0, -1)); return; }
    const candidate = digits + value;
    setDigits(candidate);
    setError('');
    if (candidate.length !== 6) return;
    const generation = ++attempt.current;
    working.current = true;
    setBusy(true);
    const user = identity.current;
    const record = getPin(user);
    try {
      if (!record || mustSignIn(record)) { go('login'); return; }
      const accepted = await verifyPin(candidate, record);
      if (generation !== attempt.current || document.hidden) return;
      if (!accepted) {
        const failed = failPin(record);
        putPin(user, failed);
        setError('Código incorrecto.');
        if (mustSignIn(failed)) { go('login'); setError('Introduce las credenciales para restablecer el código.'); }
        else setRetry(failed.retryAt);
        setDigits('');
        return;
      }
      putPin(user, { ...record, failures: 0, retryAt: 0 });
      open();
    } catch (reason) { setDigits(''); setError(message(reason)); } finally {
      if (generation === attempt.current) { working.current = false; setBusy(false); }
    }
  }, [digits, go, open, retry]);

  useEffect(() => {
    if (step !== 'pin') return;
    const keydown = (event: KeyboardEvent) => {
      const key = event.key;
      if (/^[0-9]$/.test(key) || key === 'Backspace') { event.preventDefault(); void digit(key === 'Backspace' ? 'delete' : key); }
    };
    window.addEventListener('keydown', keydown);
    return () => window.removeEventListener('keydown', keydown);
  }, [digit, step]);

  if (step === 'open') return <div id="private-workspace"><Suspense fallback={<div className="neutral"><p>Cargando…</p></div>}><Workspace owner={identity.current} lock={lock} signOut={signOut} /></Suspense></div>;
  return <main className="neutral">
    <section className="access">
      <div className="access-icon"><Shield size={31} strokeWidth={1.55} /></div>
      <h1>Gestiones Xmas</h1>
      {step === 'loading' && <p>Cargando…</p>}
      {step === 'pin' && <>
        <p>Introduce tu código de acceso</p>
        <div className="pin-dots" aria-label={digits.length + ' de 6 dígitos'}>{Array.from({ length: 6 }, (_, index) => <span key={index} data-filled={index < digits.length} />)}</div>
        <div className="keypad">
          {'123456789'.split('').map(n => <button disabled={busy || Boolean(retry)} key={n} onClick={() => void digit(n)}>{n}</button>)}
          <button className="key-extra" aria-label="Recuperar código de acceso" onClick={() => { go('login'); setError('Introduce las credenciales para configurar un nuevo código.'); }}><LockKeyhole size={20} /></button>
          <button disabled={busy || Boolean(retry)} onClick={() => void digit('0')}>0</button>
          <button className="key-extra" disabled={busy || Boolean(retry)} aria-label="Borrar último dígito" onClick={() => void digit('delete')}><Delete size={24} /></button>
        </div>
        {retry > 0 && <p role="status">Espera {Math.max(1, Math.ceil((retry - Date.now()) / 1000))} segundos.</p>}
      </>}
      {step === 'login' && (supabase ? <form className="stack" onSubmit={login}>
        <p>Acceso al dispositivo</p>
        <label>Correo electrónico<input name="email" type="email" autoComplete="username" required /></label>
        <label>Contraseña<input name="password" type="password" autoComplete="current-password" required /></label>
        <button className="primary" disabled={busy}>{busy ? 'Comprobando…' : 'Acceder'}</button>
        {identity.current && getPin(identity.current) && !mustSignIn(getPin(identity.current)!) && <button className="link" type="button" onClick={() => { setError(''); go('pin'); }}>Volver al código</button>}
      </form> : <p>La conexión todavía no está configurada.</p>)}
      {step === 'setup' && <><p>Configura el código para este dispositivo</p><PinSetup allowDefault action={async pin => {
        const generation = attempt.current;
        const record = await makePin(pin);
        if (generation !== attempt.current || document.hidden) return;
        putPin(identity.current, record);
        setRetry(0);
        go('pin');
      }} /></>}
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  </main>;
}
