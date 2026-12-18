import { useEffect, useState } from 'react';

type Theme = 'light' | 'dark';

function initialTheme(): Theme {
  try {
    const saved = localStorage.getItem('tremolo.theme');
    if (saved === 'light' || saved === 'dark') return saved;
  } catch { /* Storage is optional. */ }
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

document.documentElement.dataset.theme = initialTheme();

export function ThemeToggle() {
  const [theme, setTheme] = useState(initialTheme);
  useEffect(() => {
    const sync = () => setTheme(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');
    window.addEventListener('tremolo-theme-change', sync);
    return () => window.removeEventListener('tremolo-theme-change', sync);
  }, []);
  function toggle() {
    const next = theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem('tremolo.theme', next); } catch { /* Storage is optional. */ }
    setTheme(next);
    window.dispatchEvent(new Event('tremolo-theme-change'));
  }
  return <button className="theme-toggle" type="button" onClick={toggle} aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}>{theme === 'dark' ? 'Light' : 'Dark'}</button>;
}
