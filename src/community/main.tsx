import { createRoot } from 'react-dom/client';
import { SiteHeader } from '../SiteHeader';
import { AdminPage } from './AdminPage';
import { SettingsPage } from './SettingsPage';
import { TabsPage } from './TabsPage';
import '../style.css';
import './community.css';

const path = window.location.pathname.replace(/\.html$/, '').replace(/\/$/, '');
const tool = path === '/settings' ? 'settings' : path === '/admin' ? 'admin' : 'tabs';

createRoot(document.getElementById('root')!).render(<>
  <SiteHeader tool={tool} />
  <main className="site-width community-stack">
    {tool === 'tabs' ? <TabsPage /> : tool === 'settings' ? <SettingsPage /> : <AdminPage />}
    <footer><span>Tremolo</span><nav aria-label="Legal"><a href="/tos">Terms of Service</a><a href="/privacy-policy">Privacy Policy</a></nav></footer>
  </main>
</>);
