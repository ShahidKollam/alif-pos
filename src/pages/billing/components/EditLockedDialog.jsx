import { useEffect, useRef } from 'react';

export default function EditLockedDialog({ open, field, onClose }) {
  const closeRef = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const timer = setTimeout(() => closeRef.current?.focus(), 0);
    const key = (event) => { if (event.key === 'Escape' || event.key === 'Enter') { event.preventDefault(); onClose(); } };
    window.addEventListener('keydown', key, true);
    return () => { clearTimeout(timer); window.removeEventListener('keydown', key, true); };
  }, [open, onClose]);
  if (!open) return null;
  return <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/45 p-4" role="dialog" aria-modal="true" aria-labelledby="edit-locked-title"><section className="w-full max-w-sm rounded-xl border-2 border-[#1a1a1a] bg-white shadow-2xl"><div className="border-b-2 border-[#1a1a1a] px-5 py-4"><h2 id="edit-locked-title" className="font-bold text-black">Saved bill information</h2><p className="mt-2 text-sm font-semibold text-black">{field} cannot be changed after this bill is saved.</p></div><div className="px-5 py-3 text-right"><button ref={closeRef} type="button" className="btn" onClick={onClose}>Understood</button></div></section></div>;
}
