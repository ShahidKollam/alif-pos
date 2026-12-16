import { useEffect, useRef } from 'react';
import { Save, MessageCircle, Printer, Eye } from 'lucide-react';
import { formatINR } from '../utils/money';

const PAY_METHODS = [
  { id: 'cash', label: 'Cash', activeClass: 'seg-pay-cash' },
  { id: 'upi', label: 'UPI', activeClass: 'seg-pay-upi' },
  { id: 'both', label: 'Both', activeClass: 'seg-pay-both' }
];

/**
 * Right-hand bill summary: totals, discount ₹/%, pay method, actions.
 * Pure presentation — all state and save/print logic stay in Billing.
 * Keyboard: Arrow Left/Right (or Up/Down) on discount / pay segments to switch;
 * Tab moves through inputs and action buttons normally.
 */
export default function BillSummaryPanel({
  tab,
  subtotal,
  discountVal,
  roundOff,
  billAmount,
  oldBalance,
  totalAmount,
  received,
  stillDue,
  excess,
  customerAdvance = 0,
  appliedAdvance = 0,
  returnAmount = 0,
  saving,
  hasItems,
  onUpdateTab,
  onSave,
  onWhatsApp,
  onPrint,
  onPreview,
  onLockedEdit
}) {
  const actionRefs = useRef([]);
  const summaryRef = useRef(null);

  useEffect(() => {
    const focusNextControl = () => {
      const controls = Array.from(summaryRef.current?.querySelectorAll('[data-billing-summary-focus]') || [])
        .filter((control) => !control.disabled);
      if (!controls.length) return;
      const activeIndex = controls.indexOf(document.activeElement);
      controls[Math.min(activeIndex + 1, controls.length - 1)]?.focus();
    };
    window.addEventListener('alif:focus-next-billing-summary-control', focusNextControl);
    return () => window.removeEventListener('alif:focus-next-billing-summary-control', focusNextControl);
  }, []);

  if (!tab) return null;

  const payMethod = tab.payMethod || 'cash';
  const discountType = tab.discountType || 'amount';

  function summaryControls() {
    return Array.from(summaryRef.current?.querySelectorAll('[data-billing-summary-focus]') || [])
      .filter((control) => !control.disabled);
  }

  function moveSummaryFocus(target, direction) {
    const controls = summaryControls();
    const current = controls.indexOf(target);
    if (current < 0) return;
    const next = direction === 'previous'
      ? Math.max(0, current - 1)
      : Math.min(controls.length - 1, current + 1);
    controls[next]?.focus();
  }

  function onActionKeyDown(event, index) {
    if (event.defaultPrevented) return;
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    event.preventDefault();
    const next = event.key === 'ArrowUp' ? Math.max(0, index - 1) : Math.min(3, index + 1);
    actionRefs.current[next]?.focus();
  }

  function onSummaryKeyDown(event) {
    const target = event.target;
    const isSummaryControl = target?.matches?.('[data-billing-summary-focus]');
    if (!isSummaryControl || event.defaultPrevented) return;

    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault();
      moveSummaryFocus(target, event.key === 'ArrowUp' ? 'previous' : 'next');
      return;
    }

    if (event.key !== 'Enter') return;
    // Let action buttons retain their normal Enter activation. For editable
    // summary controls, Enter behaves like an efficient forward Tab.
    if (target instanceof HTMLButtonElement) return;
    event.preventDefault();
    // Advance checkboxes use Enter only to toggle. Tab and F2 retain their
    // normal responsibility for moving through Bill Summary controls.
    if (target instanceof HTMLInputElement && target.type === 'checkbox') {
      target.click();
      return;
    }
    const controls = summaryControls();
    const current = controls.indexOf(target);
    controls[current + 1]?.focus();
  }

  function setPayMethod(id) {
    if (id === 'both') {
      const half = received > 0 ? String(received) : (tab.amountReceived || '');
      onUpdateTab({
        payMethod: 'both',
        cashAmount: tab.cashAmount !== '' ? tab.cashAmount : half,
        upiAmount: tab.upiAmount !== '' ? tab.upiAmount : '',
        amountEdited: true
      });
    } else {
      onUpdateTab({ payMethod: id, amountEdited: true });
    }
  }

  function onDiscountSegKey(e) {
    if (e.defaultPrevented) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      onUpdateTab({ discountType: 'amount', amountEdited: false });
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
      onUpdateTab({ discountType: 'percent', amountEdited: false });
    } else if (e.key === '%' || e.key === 'p' || e.key === 'P') {
      e.preventDefault();
      onUpdateTab({ discountType: 'percent', amountEdited: false });
    } else if (e.key === 'r' || e.key === 'R' || e.key === '$') {
      e.preventDefault();
      onUpdateTab({ discountType: 'amount', amountEdited: false });
    }
  }

  function onPaySegKey(e) {
    if (e.defaultPrevented) return;
    const order = ['cash', 'upi', 'both'];
    const idx = order.indexOf(payMethod);
    if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      setPayMethod(order[Math.max(0, idx - 1)]);
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
      setPayMethod(order[Math.min(order.length - 1, idx + 1)]);
    } else {
      const k = e.key.toLowerCase();
      if (k === 'c') { e.preventDefault(); setPayMethod('cash'); }
      else if (k === 'u') { e.preventDefault(); setPayMethod('upi'); }
      else if (k === 'b') { e.preventDefault(); setPayMethod('both'); }
    }
  }

  function onSplitPaymentKey(e) {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    moveSummaryFocus(e.currentTarget, e.key === 'ArrowLeft' ? 'previous' : 'next');
  }

  return (
    <aside ref={summaryRef} onKeyDownCapture={onSummaryKeyDown} className="billing-summary-panel w-[300px] xl:w-[320px] shrink-0 border-l border-[#1a1a1a] bg-white flex flex-col overflow-hidden">
      <div className="px-3 py-1.5 border-b border-[#1a1a1a] bg-[#dbe7f8]">
        <div className="text-[11px] font-bold text-black uppercase tracking-wide">Bill summary</div>
        <div className="text-xs text-black font-bold truncate">
          {tab.savedInvoiceId ? (tab.invoiceNo || 'Saved') : 'Draft'} · {tab.billMode === 'retail' ? 'Retail' : 'Wholesale'}
        </div>
      </div>
      <div className="flex-1 overflow-y-auto">
        <div className="totals-card border-0 rounded-none shadow-none">
          <div className="t-row"><span className="t-label">Subtotal</span><span className="t-value">{formatINR(subtotal)}</span></div>
          <div className="t-row items-center gap-1">
            <span className="t-label">Discount</span>
            <div className="flex items-center gap-1 flex-1 justify-end">
              <div
                role="group"
                aria-label="Discount type"
                tabIndex={0}
                data-billing-summary-focus
                onKeyDown={onDiscountSegKey}
                className="flex rounded-md border border-slate-200 overflow-hidden h-[26px] bg-white shrink-0 outline-none focus:ring-2 focus:ring-blue-300"
                title="← → or ↑ ↓ to switch · ₹ / %"
              >
                <button
                  type="button"
                  tabIndex={-1}
                  className={`px-2 text-[10px] font-bold ${discountType === 'amount' ? 'seg-active' : 'bg-white text-black'}`}
                  onClick={() => onUpdateTab({ discountType: 'amount', amountEdited: false })}
                >₹</button>
                <button
                  type="button"
                  tabIndex={-1}
                  className={`px-2 text-[10px] font-bold ${discountType === 'percent' ? 'seg-active' : 'bg-white text-black'}`}
                  onClick={() => onUpdateTab({ discountType: 'percent', amountEdited: false })}
                >%</button>
              </div>
              <input
                type="number"
                min="0"
                max={discountType === 'percent' ? 100 : undefined}
                step="0.01"
                data-billing-summary-focus
                value={tab.discount}
                onFocus={(e) => e.target.select()}
                onChange={(e) => onUpdateTab({ discount: e.target.value, amountEdited: false })}
                className="field rounded-md w-[88px] text-right"
                placeholder="0"
              />
            </div>
          </div>
          {discountVal > 0 ? (
            <div className="t-row">
              <span className="t-label text-slate-500">Discount amount</span>
              <span className="t-value text-slate-600">− {formatINR(discountVal)}</span>
            </div>
          ) : null}
          {Math.abs(Number(roundOff) || 0) > 0.0001 ? (
            <div className="t-row">
              <span className="t-label">Round Off</span>
              <span className="t-value">{roundOff >= 0 ? '+' : '−'} {formatINR(Math.abs(roundOff))}</span>
            </div>
          ) : null}
          {returnAmount > 0 && <div className="t-row bg-rose-50"><span className="t-label text-rose-800">Return Amount</span><span className="t-value text-rose-800">− {formatINR(returnAmount)}</span></div>}
          <div className="t-row"><span className="t-label">Bill Amount</span><span className="t-value">{formatINR(billAmount)}</span></div>
          <div className="t-row">
            <span className="t-label">Old Balance</span>
            <span className="t-value">{tab.customerId ? formatINR(oldBalance) : '—'}</span>
          </div>
          <div className="t-row t-grand">
            <span className="t-label">Total Amount</span>
            <span className="t-value">{formatINR(totalAmount)}</span>
          </div>
          <div className="t-row items-center">
            <span className="t-label">Pay by</span>
            <div
              role="group"
              aria-label="Pay method"
              tabIndex={0}
              data-billing-summary-focus
              onKeyDown={onPaySegKey}
              className="flex rounded-md border border-slate-200 overflow-hidden h-[26px] bg-white shrink-0 outline-none focus:ring-2 focus:ring-blue-300"
              title="← → or ↑ ↓ · C cash · U UPI · B both"
            >
              {PAY_METHODS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  tabIndex={-1}
                  onClick={() => setPayMethod(m.id)}
                  className={`px-2.5 text-[11px] font-bold ${payMethod === m.id ? m.activeClass : 'bg-white text-black'}`}
                >{m.label}</button>
              ))}
            </div>
          </div>
          {payMethod !== 'both' ? (
            <>
            {customerAdvance > 0 ? (
              <div className="t-row">
                <label className="flex items-center gap-2 text-xs text-black font-medium flex-1">
                  <input
                    type="checkbox"
                    data-billing-summary-focus
                    checked={!!tab.applyAdvance}
                    onChange={(e) => { if (tab.savedInvoiceId) { onLockedEdit?.('Apply Advance', e.currentTarget); return; } onUpdateTab({ applyAdvance: e.target.checked, amountEdited: false }); }}
                  />
                  Apply advance {formatINR(customerAdvance)}{tab.applyAdvance && appliedAdvance > 0 ? ' · Applied ✓' : ''}
                </label>
                {tab.applyAdvance && appliedAdvance > 0 ? <span className="t-value text-emerald-700 font-semibold">− {formatINR(appliedAdvance)}</span> : null}
              </div>
            ) : null}
            <div className="t-row">
              <span className="t-label">Paid Amount</span>
              <input
                type="number"
                min="0"
                data-billing-summary-focus
                value={tab.amountReceived}
                onFocus={(e) => e.target.select()}
                onChange={(e) => onUpdateTab({ amountReceived: e.target.value, amountEdited: true })}
                className="field"
              />
            </div>
            </>
          ) : (
            <>
              <div className="t-row !grid-cols-2 gap-2 bg-slate-50/70 py-1.5">
                <label className="min-w-0">
                  <span className="mb-1 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-emerald-700"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />Cash</span>
                  <input
                    type="number"
                    min="0"
                    data-billing-summary-focus
                    value={tab.cashAmount ?? ''}
                    onFocus={(e) => e.target.select()}
                    onKeyDown={onSplitPaymentKey}
                    onChange={(e) => {
                      const cashAmount = e.target.value;
                      const total = (Number(cashAmount) || 0) + (Number(tab.upiAmount) || 0);
                      onUpdateTab({ cashAmount, amountReceived: String(total), amountEdited: true });
                    }}
                    className="field !w-full"
                    placeholder="0"
                  />
                </label>
                <label className="min-w-0">
                  <span className="mb-1 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-blue-700"><span className="h-1.5 w-1.5 rounded-full bg-blue-500" />UPI</span>
                  <input
                    type="number"
                    min="0"
                    data-billing-summary-focus
                    value={tab.upiAmount ?? ''}
                    onFocus={(e) => e.target.select()}
                    onKeyDown={onSplitPaymentKey}
                    onChange={(e) => {
                      const upiAmount = e.target.value;
                      const total = (Number(tab.cashAmount) || 0) + (Number(upiAmount) || 0);
                      onUpdateTab({ upiAmount, amountReceived: String(total), amountEdited: true });
                    }}
                    className="field !w-full"
                    placeholder="0"
                  />
                </label>
              </div>
              {customerAdvance > 0 ? (
                <div className="t-row">
                  <label className="flex items-center gap-2 text-xs text-black font-medium flex-1">
                    <input
                      type="checkbox"
                    data-billing-summary-focus
                      checked={!!tab.applyAdvance}
                      onChange={(e) => { if (tab.savedInvoiceId) { onLockedEdit?.('Apply Advance', e.currentTarget); return; } onUpdateTab({ applyAdvance: e.target.checked, amountEdited: false }); }}
                    />
                    Apply advance {formatINR(customerAdvance)}{tab.applyAdvance && appliedAdvance > 0 ? ' · Applied ✓' : ''}
                  </label>
                  {tab.applyAdvance && appliedAdvance > 0 ? (
                    <span className="t-value text-emerald-700 font-semibold">− {formatINR(appliedAdvance)}</span>
                  ) : null}
                </div>
              ) : null}
              <div className="t-row">
                <span className="t-label">Paid Amount</span>
                <span className="t-value font-bold">{formatINR(received)}</span>
              </div>
            </>
          )}
          <div className="t-row">
            <span className="t-label">Balance Amount</span>
            <span className="t-value">{formatINR(stillDue)}</span>
          </div>
          {excess > 0 ? (
            <div className="t-row">
              <span className="t-label">Change / Excess</span>
              <span className="t-value text-emerald-700">{formatINR(excess)}</span>
            </div>
          ) : null}
          {excess > 0 ? (
            <div className="t-row">
              <label className="flex items-center gap-2 text-xs text-black font-medium">
                <input
                  type="checkbox"
                  data-billing-summary-focus
                  checked={!!tab.treatExcessAsAdvance}
                  onChange={(e) => onUpdateTab({ treatExcessAsAdvance: e.target.checked })}
                />
                Keep excess as advance
              </label>
            </div>
          ) : null}
        </div>
      </div>
      <div className="p-1.5 border-t border-[#1a1a1a] space-y-1 bg-[#f8fafc]">
        <button
          ref={(el) => { actionRefs.current[0] = el; }}
          type="button"
          data-billing-summary-focus
          className="btn btn-ghost btn-billing-action w-full"
          onClick={onSave}
          disabled={saving || !hasItems}
          onKeyDown={(e) => onActionKeyDown(e, 0)}
        >
          <Save size={14} /> {tab.savedInvoiceId ? 'Update Bill' : 'Save Bill'}
        </button>
        <button
          ref={(el) => { actionRefs.current[1] = el; }}
          type="button"
          data-billing-summary-focus
          className="btn btn-ghost btn-billing-action w-full"
          onClick={onPreview}
          disabled={!hasItems}
          title="Preview bill before print or WhatsApp"
          onKeyDown={(e) => onActionKeyDown(e, 1)}
        >
          <Eye size={14} /> Preview Bill
        </button>
        <button
          ref={(el) => { actionRefs.current[2] = el; }}
          type="button"
          data-billing-summary-focus
          className="btn btn-ghost btn-billing-action w-full"
          onClick={onWhatsApp}
          disabled={!hasItems}
          onKeyDown={(e) => onActionKeyDown(e, 2)}
        >
          <MessageCircle size={14} /> WhatsApp Bill
        </button>
        <button
          ref={(el) => { actionRefs.current[3] = el; }}
          type="button"
          data-billing-summary-focus
          className="btn btn-ghost btn-billing-action w-full"
          disabled={!hasItems}
          onClick={onPrint}
          onKeyDown={(e) => onActionKeyDown(e, 3)}
        >
          <Printer size={14} /> Print Bill
        </button>
      </div>
    </aside>
  );
}
