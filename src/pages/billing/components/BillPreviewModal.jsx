import { X, Printer, MessageCircle } from 'lucide-react';
import { buildWhatsAppText } from '../utils/billPrintTemplate';

/**
 * On-screen bill preview (does not print or save).
 * Same structure as print / WhatsApp — items on one line.
 * Text is pure black (#000) for strong visibility.
 */
export default function BillPreviewModal({ open, ctx, onClose, onPrint, onWhatsApp }) {
  if (!open || !ctx) return null;

  const text = buildWhatsAppText(ctx);

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div
        className="bg-white rounded-xl shadow-2xl w-full max-w-md max-h-[90vh] flex flex-col border border-slate-200"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 shrink-0">
          <h2 className="text-sm font-bold text-black">Bill preview</h2>
          <button type="button" className="p-1.5 rounded-md hover:bg-slate-100 text-black" onClick={onClose} title="Close">
            <X size={16} />
          </button>
        </div>
        <div className="flex-1 overflow-auto p-4 bg-white">
          <pre
            className="font-mono text-[12px] leading-relaxed whitespace-pre-wrap break-words m-0"
            style={{ color: '#000000' }}
          >
            {text}
          </pre>
        </div>
        <div className="flex gap-2 px-4 py-3 border-t border-slate-200 shrink-0 bg-slate-50">
          <button type="button" className="btn btn-ghost flex-1" onClick={onClose}>
            Close
          </button>
          <button
            type="button"
            className="btn btn-ghost flex-1"
            onClick={() => { onWhatsApp?.(); }}
            title="Send on WhatsApp"
          >
            <MessageCircle size={14} /> WhatsApp
          </button>
          <button
            type="button"
            className="btn btn-primary flex-1"
            onClick={() => { onPrint?.(); }}
            title="Print now"
          >
            <Printer size={14} /> Print
          </button>
        </div>
      </div>
    </div>
  );
}
