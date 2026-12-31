import { useEffect, useRef } from 'react';

/** A native dialog, so Escape, focus and the backdrop come from the browser. */
export function Dialog({ title, onClose, children }) {
  const ref = useRef(null);
  useEffect(() => { const d = ref.current, from = document.activeElement; d.showModal(); d.querySelector('form :is(input, select, button)')?.focus(); return () => { d.close(); from?.focus(); }; }, []);      // it leaves the page while it is open, so the browser cannot give the focus back
  return (
    <dialog ref={ref} aria-label={title} onCancel={e => { e.preventDefault(); onClose(); }}>
      <div className="dialog-head"><h2>{title}</h2><button type="button" className="quiet" onClick={onClose}>Close</button></div>
      {children}
    </dialog>
  );
}
