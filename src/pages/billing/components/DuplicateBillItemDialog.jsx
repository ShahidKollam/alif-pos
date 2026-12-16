import { useEffect, useRef, useState } from 'react';

export default function DuplicateBillItemDialog({ open, productName, onConfirm, onCancel }) {
  const [choice, setChoice] = useState(0);
  const yesRef = useRef(null);
  const noRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    setChoice(0);
    const timer = setTimeout(() => yesRef.current?.focus(), 0);
    const onKeyDown = (event) => {
      if (event.key === 'Escape') { event.preventDefault(); onCancel(); return; }
      if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') { event.preventDefault(); setChoice(0); yesRef.current?.focus(); return; }
      if (event.key === 'ArrowRight' || event.key === 'ArrowDown') { event.preventDefault(); setChoice(1); noRef.current?.focus(); }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => { clearTimeout(timer); window.removeEventListener('keydown', onKeyDown, true); };
  }, [open, onCancel]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/45 p-4" role="dialog" aria-modal="true" aria-labelledby="duplicate-item-title">
      <section className="w-full max-w-sm overflow-hidden rounded-xl border border-[#1a1a1a] bg-white shadow-2xl">
        <div className="border-b border-[#1a1a1a] px-5 py-4">
          <h2 id="duplicate-item-title" className="text-base font-bold text-black">Item already on this bill</h2>
          <p className="mt-1 text-sm font-semibold text-black">“{productName}” is already added.</p>
        </div>
        <div className="px-5 py-4 text-sm font-medium text-black">Add it again as a separate bill item?</div>
        <div className="flex gap-2 border-t border-[#1a1a1a] bg-white px-5 py-3">
          <button ref={yesRef} type="button" className={`btn flex-1 ${choice === 0 ? 'bg-slate-950 !text-white' : ''}`} onFocus={() => setChoice(0)} onClick={onConfirm}>Yes, add item</button>
          <button ref={noRef} type="button" className={`btn flex-1 ${choice === 1 ? 'bg-slate-950 !text-white' : ''}`} onFocus={() => setChoice(1)} onClick={onCancel}>No, cancel</button>
        </div>
        <p className="px-5 pb-3 text-center text-[11px] font-medium text-black">← → choose · Enter confirm · Esc cancel</p>
      </section>
    </div>
  );
}
