import { useState } from 'react';
import { X, Printer, MessageCircle, Copy, Check } from 'lucide-react';
import { buildWhatsAppText, formatDrCr } from '../utils/billPrintTemplate';

function fmt(n) {
  const v = Number(n) || 0;
  return new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(v);
}

/**
 * On-screen bill preview — normal font, pure black, clean alignment (no table borders).
 * Items on one line; totals/discount aligned. Copy copies the same text as WhatsApp.
 */
export default function BillPreviewModal({ open, ctx, onClose, onPrint, onWhatsApp }) {
  const [copied, setCopied] = useState(false);

  if (!open || !ctx) return null;

  const {
    tab,
    filledItems = [],
    subtotal = 0,
    discountType,
    discountVal = 0,
    billAmount = 0,
    oldBalance = 0,
    totalAmount = 0,
    paidAmount = 0,
    balanceAmount = 0,
    appliedAdvance = 0,
    excess = 0,
    rateOf,
    itemAmount,
  } = ctx;

  const now = new Date();
  const dateStr = now.toLocaleDateString('en-GB').replace(/\//g, '-');
  const timeStr = now.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });

  const beforeRound = Math.round((subtotal - discountVal) * 100) / 100;
  const roundOff = Math.round((billAmount - beforeRound) * 100) / 100;
  const discNote =
    discountType === 'percent' && discountVal > 0
      ? ` (${Number(tab?.discount) || 0}%)`
      : '';

  const pm = tab?.payMethod || 'cash';
  let paidLabel = fmt(paidAmount);
  if (pm === 'both') {
    paidLabel = `Cash ${fmt(Number(tab?.cashAmount) || 0)} + UPI ${fmt(Number(tab?.upiAmount) || 0)}`;
  } else if (pm === 'upi') {
    paidLabel = `${fmt(paidAmount)} (UPI)`;
  }

  const text = buildWhatsAppText(ctx);

  async function copyBill() {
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
        document.execCommand('copy');
        document.body.removeChild(ta);
        setCopied(true);
        setTimeout(() => setCopied(false), 1800);
      } catch (_) {}
    }
  }

  const Row = ({ label, value, strong }) => (
    <div className="flex justify-between items-baseline gap-3 py-[3px]">
      <span className={`text-[13px] text-black ${strong ? 'font-bold' : 'font-medium'}`}>{label}</span>
      <span className={`text-[13px] tabular-nums text-black text-right shrink-0 ${strong ? 'font-bold' : 'font-semibold'}`}>
        {value}
      </span>
    </div>
  );

  const Sep = () => <div className="border-t border-black/15 my-2" />;

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div
        className="bg-white rounded-xl shadow-2xl w-full max-w-[420px] max-h-[90vh] flex flex-col border border-slate-200"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 shrink-0">
          <h2 className="text-sm font-bold text-black">Bill preview</h2>
          <button type="button" className="p-1.5 rounded-md hover:bg-slate-100 text-black" onClick={onClose} title="Close">
            <X size={16} />
          </button>
        </div>

        <div
          className="flex-1 overflow-auto p-4 bg-white"
          style={{
            color: '#000000',
            fontFamily:
              'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
          }}
        >
          <div className="text-center font-bold text-[15px] tracking-wide text-black mb-3">ESTIMATE</div>

          <div className="space-y-0.5 text-[13px] text-black mb-2">
            <div className="flex gap-2">
              <span className="min-w-[7.5rem] font-medium text-black">Estimate No</span>
              <span className="font-semibold text-black">:  {tab?.invoiceNo || '—'}</span>
            </div>
            <div className="flex gap-2">
              <span className="min-w-[7.5rem] font-medium text-black">Date / Time</span>
              <span className="font-semibold text-black">:  {dateStr} {timeStr}</span>
            </div>
            <div className="flex gap-2">
              <span className="min-w-[7.5rem] font-medium text-black">Customer Name</span>
              <span className="font-semibold text-black">:  {tab?.customerName || 'Walk-in'}</span>
            </div>
            <div className="flex gap-2">
              <span className="min-w-[7.5rem] font-medium text-black">Cust Mobile No</span>
              <span className="font-semibold text-black">:  {tab?.customerPhone || '—'}</span>
            </div>
          </div>

          <Sep />

          <div className="space-y-1.5 mb-1">
            {filledItems.length === 0 ? (
              <div className="text-[13px] text-black italic py-1">(No products — balance payment)</div>
            ) : (
              filledItems.map((it, idx) => {
                const name = String(it.productName || '').trim();
                const rate = fmt(typeof rateOf === 'function' ? rateOf(it) : 0);
                const qty = String(Number(it.quantity) || 0);
                const amt = fmt(typeof itemAmount === 'function' ? itemAmount(it) : 0);
                return (
                  <div key={it.rowKey || idx} className="flex items-baseline gap-2 text-[13px] text-black">
                    <span className="flex-1 min-w-0 font-semibold text-black leading-snug">
                      {idx + 1}. {name}
                    </span>
                    <span className="shrink-0 tabular-nums text-black text-right whitespace-nowrap font-medium">
                      {rate} × {qty} = <span className="font-bold">{amt}</span>
                    </span>
                  </div>
                );
              })
            )}
          </div>

          <Sep />

          <div className="text-black">
            <Row label="Total" value={fmt(subtotal)} />
            <Row label={`Less : Discount${discNote}`} value={fmt(discountVal)} />
            <Row label="Total" value={fmt(beforeRound)} />
            <Row
              label={`Add  : Rounded Off(${roundOff >= 0 ? '+' : '-'})`}
              value={fmt(Math.abs(roundOff))}
            />
          </div>

          <Sep />

          <Row label="Bill Amount" value={fmt(billAmount)} strong />
          <div className="text-[12px] text-black font-medium py-1 leading-snug">
            {(() => {
              const lines = text.split('\n');
              const words = lines.find((l) => /^Rupees /i.test(l.trim()));
              return words || '';
            })()}
          </div>

          <Sep />

          <Row
            label="Old Balance"
            value={tab?.customerId ? formatDrCr(oldBalance) : fmt(0)}
          />

          <Sep />

          <Row label="Total Amount" value={fmt(totalAmount)} strong />
          {appliedAdvance > 0 ? (
            <Row label="Applied Advance" value={`− ${fmt(appliedAdvance)}`} />
          ) : null}

          <Sep />

          <Row label="Paid Amount" value={paidLabel} />
          <Row label="Bal Amount" value={formatDrCr(balanceAmount)} strong />
          {excess > 0 && tab?.treatExcessAsAdvance ? (
            <Row label="Extra as advance" value={fmt(excess)} />
          ) : null}

          {tab?.notes ? (
            <>
              <Sep />
              <div className="text-[12px] text-black whitespace-pre-wrap leading-snug">{tab.notes}</div>
            </>
          ) : null}
        </div>

        <div className="flex flex-wrap gap-2 px-4 py-3 border-t border-slate-200 shrink-0 bg-slate-50">
          <button type="button" className="btn btn-ghost flex-1 min-w-[72px]" onClick={onClose}>
            Close
          </button>
          <button
            type="button"
            className="btn btn-ghost flex-1 min-w-[72px]"
            onClick={copyBill}
            title="Copy bill text"
          >
            {copied ? <Check size={14} /> : <Copy size={14} />}
            {copied ? 'Copied' : 'Copy'}
          </button>
          <button
            type="button"
            className="btn btn-ghost flex-1 min-w-[72px]"
            onClick={() => { onWhatsApp?.(); }}
            title="Send on WhatsApp"
          >
            <MessageCircle size={14} /> WhatsApp
          </button>
          <button
            type="button"
            className="btn btn-primary flex-1 min-w-[72px]"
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
