import { useEffect, useState } from 'react';

const PROVIDERS = { google: 'Google', spotify: 'Spotify' } as const;
type Provider = keyof typeof PROVIDERS;

export type SessionStatus = {
  access_level: number;
  can_refresh: boolean;
  providers: Record<Provider, boolean>;
  user: { id: string; username: string; display_name: string; email: string | null; linked_providers: string[] } | null;
};

const CALLBACK_MESSAGES: Record<string, string> = {
  'signed-in': 'Signed in.',
  linked: 'Provider linked.',
  'already-linked': 'That provider is already linked to an account.',
  cancelled: 'Sign-in was cancelled.',
  'invalid-flow': 'The sign-in request expired or changed. Try again.',
  'provider-error': 'The provider could not complete sign-in. Try again.',
  unavailable: 'This sign-in provider is unavailable.',
  restricted: 'This account is currently banned.',
};

async function readStatus(): Promise<SessionStatus> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const response = await fetch('/api/auth/status', {
      cache: 'no-store', signal: AbortSignal.timeout(10000),
    }).catch(() => null);
    if (response?.ok && response.headers.get('content-type')?.includes('application/json')) {
      return response.json();
    }
    if (response && response.status < 500 && response.status !== 429) break;
    if (attempt === 0) await new Promise((resolve) => setTimeout(resolve, 350));
  }
  throw new Error('Sign-in is currently unavailable.');
}

let pendingStatus: Promise<SessionStatus> | undefined;

export function loadStatus() {
  if (pendingStatus) return pendingStatus;
  pendingStatus = (async () => {
    const status = await readStatus();
    if (status.user || !status.can_refresh) return status;
    const refresh = async () => {
      const latest = await readStatus();
      if (latest.user || !latest.can_refresh) return latest;
      const response = await fetch('/api/auth/refresh', { method: 'POST', signal: AbortSignal.timeout(6000) });
      if (!response.ok && response.status !== 401) throw new Error('Your session could not be refreshed.');
      return readStatus();
    };
    return navigator.locks ? navigator.locks.request('tremolo-session-refresh', refresh) : refresh();
  })().finally(() => { pendingStatus = undefined; });
  return pendingStatus;
}

function initialResult() {
  const result = new URLSearchParams(window.location.search).get('auth');
  return result && Object.hasOwn(CALLBACK_MESSAGES, result) ? result : null;
}

export const SIGNED_OUT = 'tremolo-signed-out';

export function AccountMenu({ returnTo }: { returnTo?: '/backing-tracks' | '/timing' | '/tabs' | '/settings' | '/admin' }) {
  const [result] = useState(initialResult);
  const [open, setOpen] = useState(result !== null);
  const [status, setStatus] = useState<SessionStatus | null>(null);
  const [notice, setNotice] = useState(result ? CALLBACK_MESSAGES[result] : '');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (result) {
      const url = new URL(window.location.href);
      url.searchParams.delete('auth');
      window.history.replaceState(window.history.state, '', url);
    }
  }, [result]);

  useEffect(() => {
    let current = true;
    function check() {
      void loadStatus().then((value) => {
        if (!current) return;
        setStatus(value);
        setNotice((notice) => notice === 'Sign-in is currently unavailable.' ? '' : notice);
      }).catch(() => {
        if (current && open) setNotice('Sign-in is currently unavailable.');
      });
    }
    check();
    window.addEventListener('online', check);
    return () => { current = false; window.removeEventListener('online', check); };
  }, [open]);

  async function start(provider: Provider) {
    setBusy(true);
    setNotice('');
    try {
      const latest = await loadStatus();
      if (status?.user && !latest.user) {
        setStatus(latest);
        throw new Error('Your session expired. Sign in before linking an account.');
      }
      const response = await fetch(`/api/auth/${provider}/start`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ intent: latest.user ? 'link' : 'sign-in', return_to: returnTo }),
        signal: AbortSignal.timeout(6000),
      });
      if (!response.ok) throw new Error(response.status === 409 ? 'This provider is already linked.' : 'Could not start sign-in.');
      window.location.assign((await response.json()).url);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not start sign-in.');
      setBusy(false);
    }
  }

  async function logout() {
    setBusy(true);
    try {
      const response = await fetch('/api/auth/logout', { method: 'POST', signal: AbortSignal.timeout(6000) });
      if (!response.ok) throw new Error('Could not sign out.');
      setStatus((previous) => previous && { ...previous, user: null, access_level: 0, can_refresh: false });
      window.dispatchEvent(new Event(SIGNED_OUT));
      setNotice('Signed out.');
    } catch {
      setNotice('Could not sign out. Try again.');
    } finally {
      setBusy(false);
    }
  }

  const user = status?.user;
  return (
    <details className="account-menu" open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>{user ? 'Profile settings' : 'Sign in'}</summary>
      <section className="account-panel" aria-label={user ? 'Profile settings' : 'Sign-in options'}>
        {user && <div className="account-profile"><strong>{user.display_name}</strong>{user.email && <span>{user.email}</span>}</div>}
        {user && <a href="/settings">Account settings</a>}
        {user && status?.access_level === -1 && <a href="/admin">Admin panel</a>}
        {notice && <p role="status">{notice}</p>}
        {status && !user && !Object.values(status.providers).some(Boolean) && <p>Sign-in is currently unavailable.</p>}
        {!status && !notice && <p>Checking sign-in options…</p>}
        {status && (Object.entries(PROVIDERS) as [Provider, string][]).map(([provider, label]) => {
          const linked = user?.linked_providers.includes(provider);
          if (!linked && !status.providers[provider]) return null;
          return linked ? <div className="linked-provider" key={provider}>{label}<span>Linked</span></div>
            : <button key={provider} disabled={busy} onClick={() => void start(provider)}>
              {user ? `Link ${label}` : `Continue with ${label}`}
            </button>;
        })}
        {user && <button disabled={busy} onClick={() => void logout()}>Sign out</button>}
      </section>
    </details>
  );
}
