import { KIND_LABELS } from './helpers.js';

export function Credit({ photo }) {
  if (!photo) return null;
  const { author, licence, terms, source } = photo;
  return (
    <>
      {source ? <a href={source} target="_blank" rel="noopener noreferrer">{author}</a> : author}
      {', '}
      {terms ? <a href={terms} target="_blank" rel="noopener noreferrer">{licence}</a> : licence}
    </>
  );
}

export function KindPills({ kinds = {} }) {
  const items = KIND_LABELS.filter(([k]) => kinds[k]).map(([k, lbl]) => (
    <span key={k} className="kind-pill">{lbl} {kinds[k]}</span>
  ));
  const known = new Set(KIND_LABELS.map(([k]) => k));
  const other = Object.entries(kinds).filter(([k]) => !known.has(k)).reduce((s, [, n]) => s + n, 0);
  if (other) items.push(<span key="other" className="kind-pill">Other {other}</span>);
  return items.length ? <div className="kind-pills">{items}</div> : <span className="note">None</span>;
}
