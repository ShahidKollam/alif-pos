import { useEffect, useRef, useState } from 'react';
import {
  X,
  Printer,
  MessageCircle,
  Copy,
  Check,
} from 'lucide-react';

import {
  buildReceiptHtml,
  buildThermalReceiptText,
} from '../utils/billPrintTemplate';

export default function BillPreviewModal({
  open,
  ctx,
  onClose,
  onSave,
  onPrint,
  onWhatsApp,
}) {
  const [copied, setCopied] = useState(false);
  const actionRefs = useRef([]);

  useEffect(() => {
    if (!open) return undefined;
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') { event.preventDefault(); onClose(); }
    };
    window.addEventListener('keydown', closeOnEscape, true);
    return () => window.removeEventListener('keydown', closeOnEscape, true);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return undefined;
    const focusSave = setTimeout(() => actionRefs.current[0]?.focus(), 0);
    return () => clearTimeout(focusSave);
  }, [open]);

  if (!open || !ctx) return null;

  const receipt = buildReceiptHtml(ctx);

  function fitReceiptHeight(event) {
    const doc = event.currentTarget.contentDocument;
    const height = Math.max(
      doc?.body?.scrollHeight || 0,
      doc?.documentElement?.scrollHeight || 0,
      480,
    );
    event.currentTarget.style.height = `${height + 2}px`;
  }

  async function copyBill() {
    const text = buildThermalReceiptText(ctx);

    if (!text) return;

    try {
      await navigator.clipboard.writeText(text);

      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      try {
        const ta = document.createElement('textarea');

        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';

        document.body.appendChild(ta);

        ta.select();

        const success = document.execCommand('copy');

        document.body.removeChild(ta);

        if (success) {
          setCopied(true);
          setTimeout(() => setCopied(false), 1800);
        }
      } catch (_) {}
    }
  }

  async function saveAndFocusPrint() {
    await onSave?.();
    requestAnimationFrame(() => actionRefs.current[4]?.focus());
  }

  function onActionKeyDown(event, index) {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
    event.preventDefault();
    const step = event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 1;
    const next = Math.min(Math.max(index + step, 0), 4);
    actionRefs.current[next]?.focus();
  }

  return (
    <div
      className="bill-preview-modal fixed inset-0 z-[80] flex items-center justify-center bg-black/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bill-preview-title"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-xl shadow-2xl w-full max-w-[460px] max-h-[90vh] flex flex-col border border-slate-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal header */}

        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 shrink-0">
          <h2 id="bill-preview-title" className="text-sm font-bold text-black">
            Bill preview
          </h2>

          <button
            type="button"
            className="p-1.5 rounded-md hover:bg-slate-100 text-black"
            onClick={onClose}
            title="Close"
          >
            <X size={16} />
          </button>
        </div>

        {/* Receipt content */}

        <div className="flex-1 overflow-auto bg-white text-black">
          <iframe
            title="Receipt preview"
            srcDoc={receipt.html}
            onLoad={fitReceiptHeight}
            className="block w-full min-h-[480px] border-0"
          />
        </div>

        {/* Footer actions */}

        <div className="flex flex-wrap gap-2 px-4 py-3 border-t border-slate-200 shrink-0 bg-slate-50 rounded-b-xl">
          <button
            ref={(element) => { actionRefs.current[0] = element; }}
            type="button"
            className="btn btn-ghost btn-billing-action flex-1 min-w-[88px]"
            onClick={saveAndFocusPrint}
            onKeyDown={(event) => onActionKeyDown(event, 0)}
          >
            Save Bill
          </button>

          <button
            ref={(element) => { actionRefs.current[1] = element; }}
            type="button"
            className="btn btn-ghost btn-billing-action flex-1 min-w-[72px]"
            onClick={onClose}
            onKeyDown={(event) => onActionKeyDown(event, 1)}
          >
            Close
          </button>

          <button
            ref={(element) => { actionRefs.current[2] = element; }}
            type="button"
            className="btn btn-ghost btn-billing-action flex-1 min-w-[72px]"
            onClick={copyBill}
            title="Copy printed receipt text"
            onKeyDown={(event) => onActionKeyDown(event, 2)}
          >
            {copied ? (
              <Check size={14} />
            ) : (
              <Copy size={14} />
            )}

            {copied ? 'Copied' : 'Copy'}
          </button>

          <button
            ref={(element) => { actionRefs.current[3] = element; }}
            type="button"
            className="btn btn-ghost btn-billing-action flex-1 min-w-[72px]"
            onClick={() => onWhatsApp?.()}
            title="Send on WhatsApp"
            onKeyDown={(event) => onActionKeyDown(event, 3)}
          >
            <MessageCircle size={14} />
            WhatsApp
          </button>

          <button
            ref={(element) => { actionRefs.current[4] = element; }}
            type="button"
            className="btn btn-ghost btn-billing-action flex-1 min-w-[72px]"
            onClick={() => onPrint?.()}
            title="Print now"
            onKeyDown={(event) => onActionKeyDown(event, 4)}
          >
            <Printer size={14} />
            Print
          </button>
        </div>
      </div>
    </div>
  );
}
