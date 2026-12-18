import type { FormEvent } from 'react';

export type TabInput = { title: string; artist: string; author_credit: string; source: string; body: string };

export function TabForm({ tab, action, busy, submit }: {
  tab?: TabInput; action: string; busy: boolean; submit: (data: TabInput) => void;
}) {
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    submit({ title: String(fields.get('title')), artist: String(fields.get('artist')),
      author_credit: String(fields.get('author_credit')), source: String(fields.get('source')), body: String(fields.get('body')) });
  }

  return <form className="community-form" onSubmit={onSubmit}>
    <div className="community-grid">
      <label className="field">Song title<input name="title" defaultValue={tab?.title} maxLength={140} required /></label>
      <label className="field">Artist<input name="artist" defaultValue={tab?.artist} maxLength={140} required /></label>
      <label className="field">Tab author credit<input name="author_credit" defaultValue={tab?.author_credit} maxLength={160} required /></label>
      <label className="field">Source or original location<input name="source" defaultValue={tab?.source} maxLength={500} required /></label>
    </div>
    <label className="field">Plain-text tab<textarea name="body" className="tab-editor" rows={13} defaultValue={tab?.body} maxLength={40000} required spellCheck={false} /></label>
    <button type="submit" disabled={busy}>{action}</button>
  </form>;
}
