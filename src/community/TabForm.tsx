import { useState } from 'react';
import type { FormEvent } from 'react';
import { ScoreEditor } from './ScoreEditor';
import { parseScore } from './tabScore';
import type { Score } from './tabScore';

export type TabInput = { title: string; artist: string; author_credit: string; source: string; body: string; score?: Score | null };

export function TabForm({ tab, action, busy, submit, compact = false }: {
  tab?: TabInput; action: string; busy: boolean; submit: (data: TabInput) => void; compact?: boolean;
}) {
  const [body, setBody] = useState(tab?.body ?? '');
  const [score, setScore] = useState<Score | undefined>(tab?.score ?? (tab ? undefined : parseScore('')));
  const [importPending, setImportPending] = useState(false);
  const [showContent, setShowContent] = useState(!compact);
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const rendered = score?.sections.map(section => [`[${section.name}]`,
      ...section.blocks.map(block => [block.chord, block.text].filter(Boolean).join(' '))].join('\n')).join('\n\n') ?? '';
    submit({ title: String(fields.get('title')), artist: String(fields.get('artist')),
      author_credit: String(fields.get('author_credit')), source: String(fields.get('source')), body: body.trim() ? body : rendered.slice(0, 40000), score });
  }

  return <form className="community-form" onSubmit={onSubmit} onInvalidCapture={event => {
    let panel = (event.target as HTMLElement).closest('details');
    while (panel) {
      panel.open = true;
      panel = panel.parentElement?.closest('details') ?? null;
    }
  }}>
    <div className="community-grid">
      <label className="field">Song title<input name="title" defaultValue={tab?.title} maxLength={140} required /></label>
      <label className="field">Artist<input name="artist" defaultValue={tab?.artist} maxLength={140} required /></label>
      <label className="field">Tab author credit<input name="author_credit" defaultValue={tab?.author_credit} maxLength={160} required /></label>
      <label className="field">Source or original location<input name="source" defaultValue={tab?.source} maxLength={500} required /></label>
    </div>
    {compact && <button type="button" aria-expanded={showContent} onClick={() => setShowContent(!showContent)}>
      {showContent ? 'Hide arrangement editor' : 'Edit arrangement content'}
    </button>}
    {showContent && <><details open={!tab || !score || undefined}>
      <summary>Paste or import a tab</summary>
      <label className="field">Original tab text<textarea className="tab-editor" rows={10} value={body}
        wrap="off" onPaste={event => {
          if (body || score?.sections.some(section => section.blocks.length)) return;
          const pasted = event.clipboardData.getData('text');
          if (!pasted.trim() || pasted.length > 40000) return;
          event.preventDefault();
          setBody(pasted);
          setScore(parseScore(pasted));
        }}
        onChange={event => setBody(event.target.value)} maxLength={40000} required={!score} spellCheck={false} /></label>
      <button type="button" disabled={!body.trim()} onClick={() => {
        if (score?.sections.some(section => section.blocks.length) && !importPending) { setImportPending(true); return; }
        setScore(parseScore(body)); setImportPending(false);
      }}>{importPending ? 'Replace structured blocks with imported text' : 'Import text into editor'}</button>
      {importPending && <button type="button" onClick={() => setImportPending(false)}>Cancel import</button>}
    </details>
    {score && <ScoreEditor score={score} change={setScore} />}</>}
    <button type="submit" disabled={busy}>{action}</button>
  </form>;
}
