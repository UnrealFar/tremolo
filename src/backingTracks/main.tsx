import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { useToolAccess } from '../auth/useToolAccess';
import { SiteHeader } from '../SiteHeader';
import { TrackPlayer } from './TrackPlayer';
import '../style.css';
import './backingTracks.css';

function BackingTracks() {
  const { access, retry } = useToolAccess();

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
          {access === 'unavailable' && <div><p role="status">Could not check your account.</p><button type="button" onClick={retry}>Try again</button></div>}
        </section>}
        <footer><span>Tremolo</span><nav aria-label="Legal"><a href="/tos">Terms of Service</a><a href="/privacy-policy">Privacy Policy</a></nav></footer>
      </main>
    </>
  );
}

createRoot(document.getElementById('root')!).render(<StrictMode><BackingTracks /></StrictMode>);
