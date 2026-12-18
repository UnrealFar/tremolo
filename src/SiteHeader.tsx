import { ThemeToggle } from './ThemeToggle';
import { AccountMenu } from './auth/AccountMenu';

export const hostedOrigin = window.location.protocol === 'file:' ? 'https://ttremolo.vercel.app' : '';

export function SiteHeader({ tool }: { tool: 'home' | 'tuner' | 'fretboard' | 'metronome' | 'backing-tracks' | 'timing' }) {
  return (
    <header className="site-header">
      <div className="site-width header-content">
        <a className="brand" href={`${hostedOrigin}/`}><span className="brand-mark" aria-hidden="true"><i/><i/><i/><i/><i/></span>Tremolo</a>
        <nav className="tool-nav" aria-label="Guitar tools">
          {tool !== 'tuner' && <a href={`${hostedOrigin}/tuner`}>Tuner</a>}
          {tool !== 'fretboard' && <a href={`${hostedOrigin}/fretboard`}>Fretboard</a>}
          {tool !== 'metronome' && <a href={`${hostedOrigin}/metronome`}>Metronome</a>}
          {tool !== 'backing-tracks' && <a href={`${hostedOrigin}/backing-tracks`}>Backing tracks</a>}
          {tool !== 'timing' && <a href={`${hostedOrigin}/timing`}>Timing</a>}
        </nav>
        <ThemeToggle />
        {!hostedOrigin && <AccountMenu returnTo={tool === 'backing-tracks' ? '/backing-tracks' : tool === 'timing' ? '/timing' : undefined} />}
      </div>
    </header>
  );
}
