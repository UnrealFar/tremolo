import { useEffect, useState } from 'react';
import { api, message, send, useCommunitySession } from './api';
import { TabForm } from './TabForm';
import type { TabInput } from './TabForm';
import { ScoreView } from './ScoreView';

type TabSummary = Omit<TabInput, 'body'> & { id: string; uploader: string; rating: number; rating_count: number };
type TabDetail = TabSummary & TabInput & { uploader_id: string; uploader_avatar: string | null };
type SearchResult = { items: TabSummary[]; has_more: boolean };

function Rating({ tab }: { tab: TabSummary }) {
  return <span>{tab.rating_count ? `★ ${tab.rating.toFixed(1)} · ${tab.rating_count} ratings` : 'Unrated'}</span>;
}

export function TabsPage() {
  const session = useCommunitySession();
  const params = new URLSearchParams(window.location.search);
  const id = params.get('id');
  const query = params.get('q') ?? '';
  const uploader = params.get('uploader') ?? '';
  const page = Math.max(1, Math.min(1000, Number(params.get('page')) || 1));
  const [result, setResult] = useState<SearchResult>();
  const [tab, setTab] = useState<TabDetail>();
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const level = session?.access_level ?? 0;
  const canEdit = level === -1 || level >= 2;

  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    const load = id ? api<TabDetail>(`/api/tabs/${encodeURIComponent(id)}`, options).then(setTab)
      : api<SearchResult>(`/api/tabs?${new URLSearchParams({ q: query, page: String(page), uploader })}`, options).then(setResult);
    void load.catch((error) => { if (!controller.signal.aborted) setNotice(message(error)); });
    return () => controller.abort();
  }, [id, page, query, uploader]);

  async function act(operation: () => Promise<void>) {
    setBusy(true);
    setNotice('');
    try { await operation(); } catch (error) { setNotice(message(error)); } finally { setBusy(false); }
  }

  const pageLink = (number: number) => `/tabs?${new URLSearchParams({ q: query, page: String(number), uploader })}`;
  const uploaderLink = (name: string) => `/tabs?${new URLSearchParams({ uploader: name })}`;
  return <>
    <div className="intro"><h1>Tabs library<span>.</span></h1><p>Find community tabs and compare versions of a song.</p></div>
    {!id && <>
      <form className="community-search panel" action="/tabs">
        {uploader && <input type="hidden" name="uploader" value={uploader} />}
        <label className="field">Song or artist<input type="search" name="q" defaultValue={query} maxLength={120} /></label>
        <button type="submit">Search</button>
      </form>
      {result && <section className="community-stack" aria-label="Search results">
        <p className="community-muted">{uploader && <>Tabs by @{uploader} · <a href="/tabs">Show all uploaders</a> · </>}Highest rated first</p>
        {result.items.length === 0 && <p>{query ? 'No matching tabs.' : 'No tabs have been posted yet.'}</p>}
        {result.items.map((item) => <article className="panel community-item" key={item.id}>
          <h2><a href={`/tabs?id=${item.id}`}>{item.title}</a></h2>
          <p>{item.artist} · Uploaded by <a href={uploaderLink(item.uploader)}>@{item.uploader}</a></p><Rating tab={item} />
        </article>)}
        {(page > 1 || result.has_more) && <nav className="community-actions" aria-label="Results pages">
          {page > 1 && <a href={pageLink(page - 1)}>Previous</a>}
          {result.has_more && page < 1000 && <a href={pageLink(page + 1)}>Next</a>}
        </nav>}
      </section>}
      {canEdit ? <details className="panel community-item">
        <summary>Post a tab</summary>
        <p>Share tabs you wrote or have permission to publish, and credit the author and source.</p>
        <TabForm action="Publish tab" busy={busy} submit={(data) => void act(async () => {
          const posted = await send<{ id: string }>('/api/tabs', 'POST', data);
          window.location.assign(`/tabs?id=${posted.id}`);
        })} />
      </details> : <p className="community-muted">{session?.user ? 'Posting tabs requires access level 2 or higher.' : 'Sign in to rate or report tabs.'}</p>}
    </>}
    {id && <a href="/tabs">Back to tabs</a>}
    {tab && <article className="panel community-item">
      <h2>{tab.title} · {tab.artist}</h2>
      <div className="community-byline">
        {tab.uploader_avatar && <img className="community-avatar" src={tab.uploader_avatar} width={32} height={32} alt="" />}
        <p>Uploaded by <a href={uploaderLink(tab.uploader)}>@{tab.uploader}</a></p>
      </div>
      <p>Tab author: {tab.author_credit}</p>
      <p>Source: {tab.source}</p>
      <Rating tab={tab} />
      {tab.score ? <>
        <ScoreView score={tab.score} />
        <details><summary>Original text</summary><pre className="tab-text">{tab.body}</pre></details>
      </> : <pre className="tab-text" aria-label="Tab transcription">{tab.body}</pre>}
      {canEdit && (level === -1 || session?.user?.id === tab.uploader_id) && <details>
        <summary>Edit tab</summary>
        <TabForm key={tab.id} tab={tab} action="Save tab" busy={busy} submit={data => void act(async () => {
          setTab(await send<TabDetail>(`/api/tabs/${tab.id}`, 'PUT', data));
          setNotice('Tab updated.');
        })} />
      </details>}
      {session?.user && <div className="community-grid">
        {session.user.id !== tab.uploader_id && <form className="community-form" onSubmit={(event) => {
          event.preventDefault();
          const score = Number(new FormData(event.currentTarget).get('score'));
          void act(async () => { setTab(await send<TabDetail>(`/api/tabs/${tab.id}/rating`, 'PUT', { score })); setNotice('Rating saved.'); });
        }}>
          <label className="field">Your rating<select name="score">{[5, 4, 3, 2, 1].map((score) => <option key={score} value={score}>{score} / 5</option>)}</select></label>
          <button type="submit" disabled={busy}>Save rating</button>
        </form>}
        <details>
          <summary>Report tab</summary>
          <form className="community-form" onSubmit={(event) => {
            event.preventDefault();
            const reason = String(new FormData(event.currentTarget).get('reason'));
            void act(async () => { await send(`/api/tabs/${tab.id}/reports`, 'POST', { reason }); setNotice('Report sent for admin review.'); });
          }}>
            <label className="field">Reason<textarea name="reason" minLength={5} maxLength={2000} required /></label>
            <button type="submit" disabled={busy}>Send report</button>
          </form>
        </details>
      </div>}
      {!session?.user && <p>Sign in to rate or report this tab.</p>}
    </article>}
    {!notice && !result && !tab && <p role="status">Loading tabs…</p>}
    {notice && <p className="community-notice" role="status">{notice}</p>}
  </>;
}
