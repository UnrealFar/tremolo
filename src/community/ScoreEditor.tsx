import { useRef, useState } from 'react';
import { ScoreView } from './ScoreView';
import { newBlock, newSection, readVoicing } from './tabScore';
import type { BlockKind, Score, Section } from './tabScore';

const kinds: BlockKind[] = ['chord', 'lyric', 'tab', 'instruction', 'legend', 'pattern'];

export function ScoreEditor({ score, change }: { score: Score; change: (score: Score) => void }) {
  const [label, setLabel] = useState('');
  const [shape, setShape] = useState('');
  const [error, setError] = useState('');
  const [preview, setPreview] = useState(false);
  const sectionList = useRef<HTMLDivElement>(null);
  function toggleSections(open: boolean) {
    sectionList.current?.querySelectorAll<HTMLDetailsElement>('.score-editor-section').forEach(section => {
      section.open = open;
    });
  }
  const patchSection = (index: number, patch: Partial<Section>) => change({
    ...score, sections: score.sections.map((section, i) => i === index ? { ...section, ...patch } : section),
  });
  function addVoicing() {
    const frets = readVoicing(shape);
    if (!label.trim() || !frets) { setError('Enter a chord label and six frets, using x for muted strings.'); return; }
    change({ ...score, voicings: { ...score.voicings, [label.trim()]: frets } });
    setLabel(''); setShape(''); setError('');
  }
  return <div className="community-stack">
    <div className="community-grid">
      <fieldset className="community-stack"><legend>Tuning, low to high</legend>
        <div className="community-actions">{score.tuning.map((note, i) => <input key={i} className="score-note"
          aria-label={'String ' + (6 - i)} value={note} required pattern="[A-G][#b]?[0-8]" maxLength={3}
          onChange={event => change({ ...score, tuning: score.tuning.map((old, j) => i === j ? event.target.value : old) })} />)}</div>
      </fieldset>
      <label className="field">Capo fret<input type="number" min={0} max={24} value={score.capo}
        onChange={event => change({ ...score, capo: Number(event.target.value) })} /></label>
      <label className="field">Key<input placeholder="E or Eb minor" value={score.key} maxLength={8}
        onChange={event => change({ ...score, key: event.target.value })} /></label>
    </div>
    <details><summary>Custom chord voicings</summary>
      <p>Enter frets low to high, for example x-x-x-11-0-0. A custom shape replaces the generated shape for that label.</p>
      {Object.entries(score.voicings).map(([name, frets]) => <div className="community-actions" key={name}>
        <span>{name} · {frets.map(fret => fret ?? 'x').join('-')}</span>
        <button type="button" onClick={() => { setLabel(name); setShape(frets.map(fret => fret ?? 'x').join('-')); }}>Edit {name}</button>
        <button type="button" onClick={() => change({ ...score, voicings: Object.fromEntries(Object.entries(score.voicings).filter(([key]) => key !== name)) })}>Remove {name}</button>
      </div>)}
      <div className="community-actions"><label>Chord label <input maxLength={40} value={label} onChange={event => setLabel(event.target.value)} /></label>
        <label>Frets <input maxLength={20} value={shape} onChange={event => setShape(event.target.value)} /></label>
        <button type="button" onClick={addVoicing}>Save voicing</button></div>
      {error && <p role="status">{error}</p>}
    </details>
    <details open>
    <summary>Sections ({score.sections.length})</summary>
    <div className="community-actions">
      <button type="button" onClick={() => toggleSections(true)}>Expand all sections</button>
      <button type="button" onClick={() => toggleSections(false)}>Collapse all sections</button>
    </div>
    <div ref={sectionList} className="community-stack">
    {score.sections.map((section, si) => <details className="score-section score-editor-section" key={si}>
      <summary>{section.name || `Section ${si + 1}`} · {section.bpm} BPM · {section.blocks.length} blocks</summary>
      <div className="community-stack">
      <div className="community-grid">
        <label className="field">Name<input required maxLength={40} value={section.name}
          onChange={event => patchSection(si, { name: event.target.value })} /></label>
        <label className="field">BPM<input required type="number" min={30} max={300} value={section.bpm}
          onChange={event => patchSection(si, { bpm: Number(event.target.value) })} /></label>
        <label className="field">Pattern per beat<input maxLength={64} value={section.pattern}
          onChange={event => patchSection(si, { pattern: event.target.value })} />
          <small>D down, U up, x rest, 1–6 pick a string (1 is highest).</small></label>
      </div>
      {section.blocks.map((block, bi) => {
        const update = (patch: Partial<typeof block>) => patchSection(si, { blocks: section.blocks.map((old, i) => i === bi ? { ...old, ...patch } : old) });
        const timed = block.kind === 'chord' || block.kind === 'lyric' || block.kind === 'tab';
        return <div className="score-block community-stack" key={bi}>
          <div className="community-actions">
            <label>Block {bi + 1} <select value={block.kind} onChange={event => update({ kind: event.target.value as BlockKind })}>
              {kinds.map(kind => <option key={kind}>{kind}</option>)}</select></label>
            {(block.kind === 'chord' || block.kind === 'lyric') &&
              <label>Chord <input maxLength={40} required={block.kind === 'chord'} value={block.chord}
                onChange={event => update({ chord: event.target.value })} /></label>}
            {timed && <label>Beats <input className="score-note" type="number" min={0.25} max={32} step={0.25} value={block.beats}
              onChange={event => update({ beats: Number(event.target.value) })} /></label>}
            <button type="button" disabled={!bi} onClick={() => {
              const blocks = [...section.blocks];
              [blocks[bi - 1], blocks[bi]] = [blocks[bi], blocks[bi - 1]];
              patchSection(si, { blocks });
            }}>Move up</button>
            <button type="button" onClick={() => patchSection(si, { blocks: section.blocks.filter((_, i) => i !== bi) })}>Remove block</button>
          </div>
          {block.kind === 'tab' && <details>
            <summary>Playback timing</summary>
            <div className="community-actions">
              <label>Sustain in beats <input type="number" min={0.125} max={8} step={0.125} placeholder="Auto"
                value={block.sustain_beats ?? ''} onChange={event => update({ sustain_beats: event.target.value === '' ? null : Number(event.target.value) })} /></label>
              <label>Pitch move in beats <input type="number" min={0.0625} max={4} step={0.0625} placeholder="Auto"
                value={block.move_beats ?? ''} onChange={event => update({ move_beats: event.target.value === '' ? null : Number(event.target.value) })} /></label>
              <label>Downward move in beats <input type="number" min={0.0625} max={4} step={0.0625} placeholder="Same as pitch move"
                value={block.down_move_beats ?? ''} onChange={event => update({ down_move_beats: event.target.value === '' ? null : Number(event.target.value) })} /></label>
            </div>
            <small>Applies to this block. Set a separate downward duration for releases and descending slides.</small>
          </details>}
          {block.kind !== 'chord' && <textarea aria-label={block.kind + ' text'} className={block.kind === 'tab' ? 'tab-editor' : undefined}
            wrap={block.kind === 'tab' ? 'off' : undefined} rows={block.kind === 'tab' ? 7 : 2}
            value={block.text} onChange={event => update({ text: event.target.value })} />}
        </div>;
      })}
      <div className="community-actions">
        <button type="button" onClick={() => patchSection(si, { blocks: [...section.blocks, newBlock('lyric')] })}>Add block</button>
        <button type="button" onClick={() => patchSection(si, { blocks: [...section.blocks,
          newBlock('tab', 'e|----------------|\nB|----------------|\nG|----------------|\nD|----------------|\nA|----------------|\nE|----------------|')] })}>Add tablature</button>
        <button type="button" disabled={!si} onClick={() => {
          const sections = [...score.sections];
          [sections[si - 1], sections[si]] = [sections[si], sections[si - 1]];
          change({ ...score, sections });
        }}>Move section up</button>
        <button type="button" disabled={score.sections.length === 1}
          onClick={() => change({ ...score, sections: score.sections.filter((_, i) => i !== si) })}>Remove section</button>
      </div>
      </div>
    </details>)}
    </div>
    </details>
    <div className="community-actions">
      <button type="button" onClick={() => change({ ...score, sections: [...score.sections, newSection('Verse')] })}>Add section</button>
      <button type="button" aria-expanded={preview} onClick={() => setPreview(!preview)}>{preview ? 'Hide preview' : 'Preview and play'}</button>
    </div>
    {preview && <ScoreView score={score} />}
  </div>;
}
