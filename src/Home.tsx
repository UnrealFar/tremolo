import { createRoot } from 'react-dom/client';
import { SiteHeader } from './SiteHeader';
import './style.css';

const tools = [
  ['/tabs', 'Tabs library', 'Browse community tabs, compare versions, or share your own.'],
  ['/tuner', 'Tuner', 'Tune by ear or microphone with a real-time pitch and cents display.'],
  ['/fretboard', 'Fretboard', 'Explore the neck, listen to individual notes, and play chords and scales.'],
  ['/timing', 'Timing feedback', 'Play against a click and see how close each pick lands to the beat.'],
  ['/metronome', 'Metronome', 'Keep time with adjustable tempo, meter, and accented clicks.'],
  ['/backing-tracks', 'Backing tracks', 'Slow down an MP3 or WAV and loop the part you want to practice.'],
];

createRoot(document.getElementById('root')!).render(<>
  <SiteHeader tool="home" />
  <main className="site-width">
    <section className="home-intro"><h1>Your guitar practice toolkit<span>.</span></h1><p>Tune up, explore the fretboard, or settle into a practice session.</p></section>
    <nav className="home-tools" aria-label="Choose a guitar tool">{tools.map(([path, name, description]) =>
      <a className="panel home-tool" key={path} href={path}><h2>{name}</h2><p>{description}</p><span aria-hidden="true">↗</span></a>
    )}</nav>
    <footer><span>Tremolo</span><nav aria-label="Legal"><a href="/tos">Terms of Service</a><a href="/privacy-policy">Privacy Policy</a></nav></footer>
  </main>
</>);
