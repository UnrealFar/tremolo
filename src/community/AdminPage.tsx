import { useEffect, useState } from 'react';
import { api, message, send, useCommunitySession } from './api';
import { TabForm } from './TabForm';
import type { TabInput } from './TabForm';

type Report = { id: string; tab_id: string | null; tab_label: string; reporter: string; reason: string; status: string };
type Account = { id: string; username: string; display_name: string; access_level: number };
type Restriction = { id: string; action: string; reason: string; expires_at: string | null; lifted_at: string | null };
type EditableTab = TabInput & { id: string };

export function AdminPage() {
  const session = useCommunitySession();
  const allowed = session?.access_level === -1;
  const [reports, setReports] = useState<Report[]>([]);
  const [filter, setFilter] = useState('pending');
  const [users, setUsers] = useState<Account[]>([]);
  const [account, setAccount] = useState<Account>();
  const [restrictions, setRestrictions] = useState<Restriction[]>([]);
  const [tab, setTab] = useState<EditableTab>();
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [action, setAction] = useState('post');

  useEffect(() => {
    if (!allowed) return;
    const controller = new AbortController();
    void api<Report[]>(`/api/admin/reports?status=${filter}`, { signal: controller.signal }).then(setReports).catch((error) => {
      if (!controller.signal.aborted) setNotice(message(error));
    });
    return () => controller.abort();
  }, [allowed, filter]);

  async function work(operation: () => Promise<void>) {
    setBusy(true); setNotice('');
    try { await operation(); } catch (error) { setNotice(message(error)); } finally { setBusy(false); }
  }

  async function selectAccount(next: Account) {
    const history = await api<Restriction[]>(`/api/admin/users/${next.id}/restrictions`);
    setAccount(next); setRestrictions(history);
  }

  return <>
    <div className="intro"><h1>Admin panel<span>.</span></h1></div>
    {!allowed ? <p>{session === undefined ? 'Checking access…' : 'Admin access is required.'}</p> : <>
      <section className="panel community-item">
        <h2>Tab reports</h2>
        <label className="field">Report status<select value={filter} onChange={(event) => setFilter(event.target.value)}>
          <option value="pending">Pending</option><option value="approved">Approved</option><option value="dismissed">Dismissed</option>
        </select></label>
        {reports.length === 0 && <p>No reports in this view.</p>}
        {reports.map((report) => <div className="admin-row" key={report.id}>
          <strong>{report.tab_label}</strong><p>@{report.reporter}: {report.reason}</p>
          <div className="community-actions">
            {report.tab_id && <button type="button" disabled={busy} onClick={() => void work(async () => { setTab(await api(`/api/tabs/${report.tab_id}`)); })}>Open editor</button>}
            {report.status === 'pending' && ['approved', 'dismissed'].map((decision) => <button type="button" key={decision} disabled={busy}
              onClick={() => void work(async () => {
                await send(`/api/admin/reports/${report.id}`, 'PATCH', { decision });
                setReports((current) => current.filter((item) => item.id !== report.id)); setNotice(`Report ${decision}.`);
              })}>{decision === 'approved' ? 'Approve' : 'Dismiss'}</button>)}
          </div>
        </div>)}
      </section>
      <section className="panel community-item">
        <h2>Edit or delete a tab</h2>
        <form className="community-search" onSubmit={(event) => {
          event.preventDefault(); const id = String(new FormData(event.currentTarget).get('id')).trim();
          void work(async () => { setTab(await api(`/api/tabs/${encodeURIComponent(id)}`)); });
        }}><label className="field">Tab ID<input name="id" required placeholder="From the tab link" /></label><button disabled={busy}>Load tab</button></form>
        {tab && <>
          <TabForm key={tab.id} tab={tab} compact busy={busy} action="Save admin edit" submit={(data) => void work(async () => {
            setTab(await send(`/api/admin/tabs/${tab.id}`, 'PUT', data)); setNotice('Tab updated.');
          })} />
          <button type="button" className="danger" disabled={busy} onClick={() => {
            if (window.confirm(`Permanently delete ${tab.title}?`)) void work(async () => { await send(`/api/admin/tabs/${tab.id}`, 'DELETE'); setTab(undefined); setNotice('Tab deleted.'); });
          }}>Delete tab</button>
        </>}
      </section>
      <section className="panel community-item">
        <h2>Account moderation</h2>
        <form className="community-search" onSubmit={(event) => {
          event.preventDefault(); const query = String(new FormData(event.currentTarget).get('q')).trim();
          if (query) void work(async () => { setUsers(await api(`/api/admin/users?q=${encodeURIComponent(query)}`)); });
        }}><label className="field">Username or display name<input name="q" required maxLength={100} /></label><button disabled={busy}>Find account</button></form>
        <div className="community-actions">{users.map((user) => <button key={user.id} type="button" disabled={busy} onClick={() => void work(() => selectAccount(user))}>@{user.username} · {user.display_name}</button>)}</div>
        {account && <div className="community-stack">
          <h3>@{account.username}</h3>
          {restrictions.map((restriction) => {
            const active = !restriction.lifted_at && (!restriction.expires_at || Date.parse(restriction.expires_at) > Date.now());
            return <div key={restriction.id} className="admin-row"><p>{restriction.action} · {active ? 'Active' : 'Ended'} · {restriction.expires_at ? new Date(restriction.expires_at).toLocaleString() : 'Permanent'}</p><p>{restriction.reason}</p>
              {active && <button type="button" disabled={busy} onClick={() => void work(async () => { await send(`/api/admin/restrictions/${restriction.id}`, 'DELETE'); await selectAccount(account); })}>Lift restriction</button>}
            </div>;
          })}
          {account.access_level !== -1 && <form className="community-form" onSubmit={(event) => {
            event.preventDefault(); const values = new FormData(event.currentTarget); const until = String(values.get('until') ?? '');
            if (!window.confirm(`Apply this restriction to @${account.username}?`)) return;
            void work(async () => {
              await send(`/api/admin/users/${account.id}/restrictions`, 'POST', { action, until: until ? new Date(until).toISOString() : null, reason: values.get('reason') });
              await selectAccount(account); setNotice('Restriction applied.');
            });
          }}>
            <label className="field">Action<select value={action} onChange={(event) => setAction(event.target.value)}>
              <option value="post">Suspend posting</option><option value="rate">Suspend rating</option><option value="report">Suspend reporting</option><option value="ban">Ban account</option>
            </select></label>
            <label className="field">End (local time)<input name="until" type="datetime-local" required={action !== 'ban'} /></label>
            {action === 'ban' && <p>Leave the end date blank for a permanent ban.</p>}
            <label className="field">Reason<textarea name="reason" required minLength={3} maxLength={2000} /></label>
            <button type="submit" disabled={busy}>Apply restriction</button>
          </form>}
        </div>}
      </section>
    </>}
    {notice && <p className="community-notice" role="status">{notice}</p>}
  </>;
}
