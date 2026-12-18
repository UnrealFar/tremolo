import { AccountMenu } from './auth/AccountMenu';

export const hostedOrigin = window.location.protocol === 'file:' ? 'https://ttremolo.vercel.app' : '';

export function SiteHeader({ tool }: { tool: 'tuner' | 'fretboard' | 'metronome' | 'backing-tracks' }) {
  return (
    <header className="site-header">
      <div className="site-width header-content">
        <div className="brand"><span className="brand-mark" aria-hidden="true"><i/><i/><i/><i/><i/></span>Tremolo</div>
        <nav className="tool-nav" aria-label="Guitar tools">
          {tool !== 'tuner' && <a href="/">Tuner</a>}
          {tool !== 'fretboard' && <a href={`${hostedOrigin}/fretboard`}>Fretboard</a>}
          {tool !== 'metronome' && <a href={`${hostedOrigin}/metronome`}>Metronome</a>}
          {tool !== 'backing-tracks' && <a href={`${hostedOrigin}/backing-tracks`}>Backing tracks</a>}
        </nav>
        {!hostedOrigin && <AccountMenu returnTo={tool === 'backing-tracks' ? '/backing-tracks' : undefined} />}
      </div>
    </header>
  );
}
