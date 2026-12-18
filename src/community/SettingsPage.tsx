import { useEffect, useState } from 'react';
import { ThemeToggle } from '../ThemeToggle';
import { api, message, send, useCommunitySession } from './api';

type Settings = { username: string; avatar: string | null; identities: { id: string; provider: string; provider_email: string | null }[]; providers: string[] };

async function compressedJpeg(file: File) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 20 * 1024 * 1024) throw new Error('Choose a JPEG, PNG, or WebP under 20 MB.');
  const bitmap = await createImageBitmap(file, { resizeWidth: 320, resizeQuality: 'high' });
  try {
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 320 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('This browser could not prepare the image.');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const prefix = 'data:image/jpeg;base64,';
    for (const quality of [0.85, 0.65, 0.45]) {
      const encoded = canvas.toDataURL('image/jpeg', quality);
      if (encoded.startsWith(prefix) && encoded.length - prefix.length <= 200000) return encoded.slice(prefix.length);
    }
    throw new Error('Could not compress this picture under 150 KB.');
  } finally { bitmap.close(); }
}

export function SettingsPage() {
  const session = useCommunitySession();
  const [settings, setSettings] = useState<Settings>();
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const userId = session?.user?.id;
  useEffect(() => {
    if (!userId) { setSettings(undefined); return; }
    const controller = new AbortController();
    void api<Settings>('/api/settings', { signal: controller.signal }).then(setSettings).catch((error) => {
      if (!controller.signal.aborted) setNotice(message(error));
    });
    return () => controller.abort();
  }, [userId]);

  async function act(operation: () => Promise<void>) {
    setNotice(''); setBusy(true);
    try { await operation(); } catch (error) { setNotice(message(error)); } finally { setBusy(false); }
  }
  return <>
    <div className="intro"><h1>Settings<span>.</span></h1></div>
    <section className="panel community-item"><h2>Appearance</h2><ThemeToggle /></section>
    {!session?.user && <p>{session === undefined ? 'Checking sign-in…' : 'Sign in to manage your account.'}</p>}
    {session?.user && settings && <>
      <section className="panel community-item">
        <h2>Public profile</h2>
        {settings.avatar && <img className="community-avatar" src={settings.avatar} width={72} height={72} alt="Your profile picture" />}
        <label className="field">Profile picture<input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void act(async () => {
            const { avatar } = await send<Pick<Settings, 'avatar'>>('/api/settings/avatar', 'PUT', { jpeg: await compressedJpeg(file) });
            setSettings({ ...settings, avatar }); setNotice('Picture saved.');
          });
        }} /></label>
        <form className="community-form" onSubmit={(event) => {
          event.preventDefault();
          const username = String(new FormData(event.currentTarget).get('username'));
          void act(async () => { const saved = await send<Pick<Settings, 'username'>>('/api/settings/username', 'PUT', { username }); setSettings({ ...settings, ...saved }); setNotice('Username saved.'); });
        }}>
          <label className="field">Username<input name="username" key={settings.username} defaultValue={settings.username} minLength={3} maxLength={30} pattern="[A-Za-z0-9][A-Za-z0-9_\-]{2,29}" required /></label>
          <button disabled={busy}>Save username</button>
        </form>
      </section>
      <section className="panel community-item">
        <h2>Sign-in connections</h2><p>Keep at least one connection to sign in.</p>
        {settings.identities.map((identity) => <div key={identity.id} className="community-actions">
          <span>{identity.provider} {identity.provider_email && `· ${identity.provider_email}`}</span>
          <button type="button" disabled={busy || settings.identities.length <= 1} onClick={() => {
            if (!window.confirm(`Remove the ${identity.provider} sign-in connection?`)) return;
            void act(async () => { await send(`/api/settings/identities/${identity.id}`, 'DELETE'); setSettings(await api('/api/settings')); });
          }}>Remove {identity.provider}</button>
        </div>)}
        {settings.providers.filter((provider) => !settings.identities.some((identity) => identity.provider === provider)).map((provider) =>
          <button key={provider} type="button" disabled={busy} onClick={() => void act(async () => {
            const { url } = await send<{ url: string }>(`/api/auth/${provider}/start`, 'POST', { intent: 'link', return_to: '/settings' });
            window.location.assign(url);
          })}>Link {provider}</button>)}
      </section>
    </>}
    {notice && <p className="community-notice" role="status">{notice}</p>}
  </>;
}
