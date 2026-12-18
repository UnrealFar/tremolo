import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { loadStatus, SIGNED_OUT } from '../auth/AccountMenu';
import { SiteHeader } from '../SiteHeader';
import { TrackPlayer } from './TrackPlayer';
import '../style.css';
import './backingTracks.css';

function BackingTracks() {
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
        setAccess(response.ok ? 'allowed' : [401, 403].includes(response.status) ? 'guest' : 'unavailable');
      } catch {
        if (version === revision) setAccess('unavailable');
      }
    }
    function signOut() {
      revision++;
      setAccess('guest');
    }
    void check();
    window.addEventListener('focus', check);
    window.addEventListener(SIGNED_OUT, signOut);
    return () => {
      revision++;
      window.removeEventListener('focus', check);
      window.removeEventListener(SIGNED_OUT, signOut);
    };
  }, []);

  return (
    <>
      <SiteHeader tool="backing-tracks" />
      <main className="site-width">
        <div className="intro"><h1>Backing tracks<span>.</span></h1><p>Loop a section or slow down a track without changing its pitch.</p></div>
        {access === 'allowed' ? <TrackPlayer /> : <section className="panel track-player" aria-label="Backing track access">
          {access === 'checking' && <p role="status">Checking sign-in…</p>}
          {access === 'guest' && <><h2>Sign in to play backing tracks</h2><p>Use <strong>Sign in</strong> in the header. Backing tracks are free with an account, and audio stays on this device.</p></>}
          {access === 'unavailable' && <p role="status">Could not check your account. Reload to try again.</p>}
        </section>}
        <footer><span>Tremolo</span><nav aria-label="Legal"><a href="/tos">Terms of Service</a><a href="/privacy-policy">Privacy Policy</a></nav></footer>
      </main>
    </>
  );
}

createRoot(document.getElementById('root')!).render(<StrictMode><BackingTracks /></StrictMode>);
