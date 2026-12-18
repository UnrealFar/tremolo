import { useEffect, useState } from 'react';
import { loadStatus, SIGNED_OUT } from '../auth/AccountMenu';
import type { SessionStatus } from '../auth/AccountMenu';

export async function api<T>(path: string, options?: RequestInit): Promise<T> {
  if (options?.method && options.method !== 'GET') await loadStatus();
  const response = await fetch(path, { cache: 'no-store', ...options });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    const issue = Array.isArray(body.detail) ? body.detail[0]?.msg : body.detail;
    throw new Error(typeof issue === 'string' ? issue : `Request failed (${response.status}). Try again.`);
  }
  return response.status === 204 || response.headers.get('content-length') === '0' ? undefined as T : response.json();
}

export function send<T>(path: string, method: string, value?: unknown) {
  return api<T>(path, { method, ...(value === undefined ? {} : {
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(value),
  }) });
}

export function useCommunitySession() {
  const [session, setSession] = useState<SessionStatus | null>();
  useEffect(() => {
    let revision = 0;
    const refresh = () => {
      const request = ++revision;
      void loadStatus().then((value) => { if (request === revision) setSession(value); }).catch(() => {
        if (request === revision) setSession((previous) => previous ?? null);
      });
    };
    const signOut = () => { revision++; setSession(null); };
    refresh();
    window.addEventListener('online', refresh);
    window.addEventListener(SIGNED_OUT, signOut);
    return () => {
      revision++;
      window.removeEventListener('online', refresh);
      window.removeEventListener(SIGNED_OUT, signOut);
    };
  }, []);
  return session;
}

export function message(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong. Try again.';
}
