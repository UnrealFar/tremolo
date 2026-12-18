import { useEffect, useState } from 'react';
import { loadStatus, SIGNED_OUT } from './AccountMenu';

export function useToolAccess() {
  const [retryCount, setRetryCount] = useState(0);
  const [access, setAccess] = useState<'checking' | 'guest' | 'allowed' | 'unavailable'>('checking');
  useEffect(() => {
    let revision = 0;
    async function check() {
      const version = ++revision;
      try {
        const status = await loadStatus();
        if (version !== revision) return;
        if (!status.user) {
          setAccess('guest');
          return;
        }
        // The profile route checks the current account against the free access level.
        const response = await fetch('/api/auth/profile', { signal: AbortSignal.timeout(6000) });
        if (version !== revision) return;
        if (response.ok) setAccess('allowed');
        else if ([401, 403].includes(response.status)) setAccess('guest');
        else throw new Error('Session service temporarily unavailable');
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
    return { access, retry: () => setRetryCount((count) => count + 1) };
}
