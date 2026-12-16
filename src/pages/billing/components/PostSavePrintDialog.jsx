import { useEffect, useRef } from 'react';
import { CheckCircle2, FilePlus, Printer } from 'lucide-react';

export default function PostSavePrintDialog({ open, invoiceNumber, updated, busy, onPrint, onSkip }) {
  const printRef = useRef(null);
  const skipRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const focusTimer = setTimeout(() => printRef.current?.focus(), 0);
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        if (!busy) onSkip();
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        skipRef.current?.focus();
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        printRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open, busy, onSkip]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/45 p-4" role="presentation">
      <section className="w-full max-w-sm overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl" role="dialog" aria-modal="true" aria-labelledby="post-save-print-title">
        <div className="flex items-start gap-3 border-b border-slate-100 bg-gradient-to-r from-emerald-50 to-white px-5 py-4">
          <div className="mt-0.5 rounded-full bg-emerald-100 p-2 text-emerald-700"><CheckCircle2 size={20} strokeWidth={2.5} /></div>
          <div className="min-w-0">
            <h2 id="post-save-print-title" className="text-base font-bold text-slate-950">Bill {updated ? 'updated' : 'saved'}</h2>
            <p className="mt-0.5 text-sm text-slate-600">{invoiceNumber}</p>
          </div>
        </div>
        <div className="px-5 py-5">
          <p className="text-sm font-medium text-slate-800">Would you like to print this bill now?</p>
          <p className="mt-1.5 text-xs leading-5 text-slate-500">After your choice, this bill will close and a fresh bill will open.</p>
        </div>
        <div className="flex gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3">
          <button ref={printRef} type="button" className="btn btn-primary flex-1" disabled={busy} onClick={onPrint}><Printer size={15} /> {busy ? 'Printing…' : 'Print now'}</button>
          <button ref={skipRef} type="button" className="btn btn-ghost flex-1" disabled={busy} onClick={onSkip}><FilePlus size={15} /> No, new bill</button>
        </div>
        <p className="bg-slate-50 px-5 pb-3 text-center text-[11px] text-slate-500">Enter: print · Esc: new bill</p>
      </section>
    </div>
  );
}
