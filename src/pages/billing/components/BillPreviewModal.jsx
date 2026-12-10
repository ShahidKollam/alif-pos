import { useEffect, useRef, useState } from 'react';
import {
  X,
  Printer,
  MessageCircle,
  Copy,
  Check,
} from 'lucide-react';

import {
  buildWhatsAppText,
  formatDrCr,
} from '../utils/billPrintTemplate';

function fmt(n) {
  return new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(n) || 0);
}

function Row({ label, value, strong = false }) {
  return (
    <div
      className={`flex justify-between items-baseline gap-3 py-[3px] text-[13px] text-black ${
        strong ? 'font-bold' : 'font-normal'
      }`}
    >
      <span>{label}</span>

      <span className="tabular-nums text-right shrink-0">
        {value}
      </span>
    </div>
  );
}

function Sep() {
  return (
    <div className="border-t border-dashed border-black/40 my-2" />
  );
}

function MetaRow({ label, value }) {
  return (
    <div className="grid grid-cols-[112px_8px_minmax(0,1fr)] gap-1 text-[12px] text-black">
      <span>{label}</span>
      <span>:</span>
      <span className="break-words">{value}</span>
    </div>
  );
}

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

  const {
    tab = {},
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
    returnAmount = 0,
    excess = 0,
    itemAmount,
  } = ctx;

  const now = new Date();

  const dateStr = now
    .toLocaleDateString('en-GB')
    .replace(/\//g, '-');

  const timeStr = now.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });

  const beforeRound =
    Math.round(
      (Number(subtotal) - Number(discountVal)) * 100
    ) / 100;

  const roundOff =
    Math.round(
      (Number(billAmount) - beforeRound) * 100
    ) / 100;

  const discNote =
    discountType === 'percent' && discountVal > 0
      ? ` (${Number(tab.discount) || 0}%)`
      : '';

  const paymentMethod = tab.payMethod || 'cash';

  const text = buildWhatsAppText(ctx);

  const amountWords =
    text
      .split('\n')
      .find((line) =>
        /^(Minus )?Rupees /i.test(line.trim())
      ) || '';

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
      onClick={onClose}
    >
      <div
        className="bg-white rounded-xl shadow-2xl w-full max-w-[460px] max-h-[90vh] flex flex-col border border-slate-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal header */}

        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 shrink-0">
          <h2 className="text-sm font-bold text-black">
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

        <div
          className="flex-1 overflow-auto p-4 bg-white text-black"
          style={{
            fontFamily:
              'system-ui, -apple-system, "Segoe UI", Arial, sans-serif',
          }}
        >
          {/* Receipt heading */}

          <div className="text-center font-bold text-[17px] tracking-wider mb-3">
            ESTIMATE
          </div>

          <div className="space-y-1">
            <MetaRow
              label="Estimate No"
              value={tab.invoiceNo || '—'}
            />

            <MetaRow
              label="Date / Time"
              value={`${dateStr} ${timeStr}`}
            />

            <MetaRow
              label="Customer Name"
              value={tab.customerName || 'Walk-in'}
            />

            {String(tab.customerPhone || '').trim() ? (
              <MetaRow label="Mobile No" value={tab.customerPhone} />
            ) : null}
          </div>

          <Sep />

          {/* Products */}

          {filledItems.length === 0 ? (
            <div className="text-[12px] italic py-2">
              (No products — balance payment)
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[410px] text-[12px] border-collapse">
                <thead>
                  <tr className="border-b border-black/40">
                    <th className="text-left font-semibold pb-2 pr-2 w-[25px]">
                      No
                    </th>

                    <th className="text-left font-semibold pb-2 pr-2">
                      MRP
                    </th>

                    <th className="text-left font-semibold pb-2 pr-2">
                      Item
                    </th>

                    <th className="text-right font-semibold pb-2 px-1">
                      Qty
                    </th>

                    <th className="text-center font-semibold pb-2 px-1 w-[24px]" title="Verified">
                      ✓
                    </th>

                    <th className="text-right font-semibold pb-2 pl-2">
                      Amount
                    </th>
                  </tr>
                </thead>

                <tbody>
                  {filledItems.map((it, idx) => {
                    const name = String(
                      it.productName || ''
                    ).trim();

                    const mrp = fmt(it.mrp);

                    const qty = String(
                      Number(it.quantity) || 0
                    );

                    const amount = fmt(itemAmount(it));

                    return (
                      <tr
                        key={it.rowKey || idx}
                        className="align-top"
                      >
                        <td className="py-[5px] pr-2 tabular-nums">
                          {idx + 1}
                        </td>

                        <td className="py-[5px] pr-2 whitespace-nowrap">
                          {mrp}
                        </td>

                        <td className="py-[5px] pr-2 whitespace-nowrap">
                          {name}
                        </td>

                        <td className="py-[5px] px-1 text-right tabular-nums whitespace-nowrap">
                          {qty}
                        </td>

                        <td className="py-[5px] px-1 text-center">
                          {it.verified ? <Check size={13} strokeWidth={3} className="inline text-emerald-700" aria-label="Verified" /> : null}
                        </td>

                        <td className="py-[5px] pl-2 text-right tabular-nums whitespace-nowrap">
                          {amount}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <Sep />

          {/* Bill summary */}

          <Row
            label="Subtotal"
            value={fmt(subtotal)}
          />

          {Number(discountVal) > 0 ? <Row label={`Discount${discNote}`} value={fmt(discountVal)} /> : null}

          {Math.abs(Number(roundOff) || 0) > 0.0001 ? <Row label="Rounded Off" value={fmt(roundOff)} /> : null}

          <Sep />

          <Row
            label="Bill Amount"
            value={fmt(billAmount)}
            strong
          />

          <div className="text-[11px] leading-snug py-1">
            {amountWords}
          </div>

          <Sep />

          {/* Customer account summary */}

          <Row
            label="Old Balance"
            value={
              tab.customerId
                ? formatDrCr(oldBalance)
                : fmt(0)
            }
          />
          {returnAmount > 0 && <Row label="Return Amount" value={`- ${fmt(returnAmount)}`} />}

          <Row
            label="Total Amount"
            value={fmt(totalAmount)}
            strong
          />

          {appliedAdvance > 0 && (
            <Row
              label="Applied Advance"
              value={`- ${fmt(appliedAdvance)}`}
            />
          )}

          <Row
            label="Paid Amount"
            value={fmt(paidAmount)}
          />

          {/* Payment breakdown */}

          {paymentMethod === 'both' && (
            <div className="pl-3">
              <Row
                label="Cash"
                value={fmt(tab.cashAmount)}
              />

              <Row
                label="UPI"
                value={fmt(tab.upiAmount)}
              />
            </div>
          )}

          {paymentMethod === 'upi' && (
            <div className="pl-3">
              <Row
                label="Payment Mode"
                value="UPI"
              />
            </div>
          )}

          <Row
            label="Balance Amount"
            value={formatDrCr(balanceAmount)}
            strong
          />

          {excess > 0 && tab.treatExcessAsAdvance && (
            <Row
              label="Extra as Advance"
              value={fmt(excess)}
            />
          )}

          <Sep />

          {/* Notes */}

          {tab.notes && (
            <div className="text-[12px] whitespace-pre-wrap leading-snug">
              {tab.notes}
            </div>
          )}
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
            title="Copy bill text"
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
