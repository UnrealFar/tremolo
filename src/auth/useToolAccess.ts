import { useEffect, useState } from 'react';
import { loadStatus, SIGNED_OUT } from './AccountMenu';

export function useToolAccess() {
  const [access, setAccess] = useState<'checking' | 'guest' | 'allowed' | 'unavailable'>('checking');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let revision = 0;
    async function check() {
      const version = ++revision;
      try {
        const status = await loadStatus();
        if (version !== revision) return;
        if (!status.user) { setAccess('guest'); return; }
        const response = await fetch('/api/auth/profile', { cache: 'no-store', signal: AbortSignal.timeout(10000) });
        if (version !== revision) return;
        if (response.ok) setAccess('allowed');
        else if (response.status === 401 || response.status === 403) setAccess('guest');
        else throw new Error('Account service temporarily unavailable');
      } catch {
        if (version === revision) setAccess((previous) => previous === 'allowed' ? previous : 'unavailable');
      }
    }
    function signOut() {
      revision++;
      setAccess('guest');
    }
    void check();
    window.addEventListener('focus', check);
    window.addEventListener('online', check);
    window.addEventListener(SIGNED_OUT, signOut);
    return () => {
      revision++;
      window.removeEventListener('focus', check);
      window.removeEventListener('online', check);
      window.removeEventListener(SIGNED_OUT, signOut);
    };
  }, [attempt]);
  return { access, retry: () => setAttempt((count) => count + 1) };
}
