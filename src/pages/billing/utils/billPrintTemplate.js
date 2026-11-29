import { api } from '../../../utils/api';

/**
 * Shared WhatsApp + thermal print layout — modelled on the shop ESTIMATE slip.
 *
 * Layout (same for WhatsApp text and paper print):
 *   ESTIMATE header
 *   Estimate No, Date \\ Time, Customer Name, Cust Mobile No
 *   ******** separator
 *   Product lines: #  Name / Rate x Qty = Amount
 *   -------- separator
 *   Total / Less : Discount / Add : Rounded Off / Bill Amount
 *   -------- separator
 *   Old Balance / Total Amount / Paid Amount / Bal Amount
 *
 * Labels aligned with Bill summary where they overlap.
 */

function fmtNum(n) {
  const v = Number(n) || 0;
  return new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(v);
}

export function formatDrCr(amount) {
  const n = Number(amount) || 0;
  if (n > 0) return `${fmtNum(n)} Dr`;
  if (n < 0) return `${fmtNum(Math.abs(n))} Cr`;
  return fmtNum(0);
}

/** Indian-style amount in words (rupees only, for receipt footer). */
function amountInWords(amount) {
  const n = Math.round((Number(amount) || 0) * 100) / 100;
  const whole = Math.floor(n);
  const paise = Math.round((n - whole) * 100);

  const ones = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
    'Seventeen', 'Eighteen', 'Nineteen',
  ];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  function underThousand(x) {
    if (x === 0) return '';
    if (x < 20) return ones[x];
    if (x < 100) return `${tens[Math.floor(x / 10)]}${x % 10 ? ` ${ones[x % 10]}` : ''}`.trim();
    const h = Math.floor(x / 100);
    const r = x % 100;
    return `${ones[h]} Hundred${r ? ` ${underThousand(r)}` : ''}`.trim();
  }

  function toWords(x) {
    if (x === 0) return 'Zero';
    const crore = Math.floor(x / 10000000);
    const lakh = Math.floor((x % 10000000) / 100000);
    const thousand = Math.floor((x % 100000) / 1000);
    const rest = x % 1000;
    const parts = [];
    if (crore) parts.push(`${underThousand(crore)} Crore`);
    if (lakh) parts.push(`${underThousand(lakh)} Lakh`);
    if (thousand) parts.push(`${underThousand(thousand)} Thousand`);
    if (rest) parts.push(underThousand(rest));
    return parts.join(' ').trim();
  }

  let s = `Rupees ${toWords(whole)}`;
  if (paise > 0) s += ` and ${toWords(paise)} Paise`;
  return `${s} Only`;
}

function lineSep(ch = '-', width = 42) {
  return ch.repeat(width);
}

function billHeaderLines(tab, dateStr, timeStr) {
  const lines = [];
  lines.push('ESTIMATE');
  lines.push(`Estimate No  :  ${tab.invoiceNo || ''}`);
  lines.push(`Date \\ Time  :  ${dateStr} ${timeStr}`);
  lines.push(`Customer Name :  ${tab.customerName || 'Walk-in'}`);
  lines.push(`Cust Mobile No :  ${tab.customerPhone || ''}`);
  lines.push(lineSep('*'));
  return lines;
}

function productLines(filledItems, rateOf, itemAmount) {
  const lines = [];
  if (!filledItems.length) {
    lines.push('(No products — balance payment)');
    return lines;
  }
  filledItems.forEach((it, idx) => {
    const name = String(it.productName || '').trim();
    const rate = fmtNum(rateOf(it));
    const qty = String(Number(it.quantity) || 0);
    const amt = fmtNum(itemAmount(it));
    lines.push(`${idx + 1}. ${name}`);
    lines.push(`     ${rate}  x  ${qty}  =  ${amt}`);
  });
  return lines;
}

function calcAndAccountLines(ctx) {
  const {
    tab,
    subtotal,
    discountType,
    discountVal,
    billAmount,
    oldBalance,
    totalAmount,
    paidAmount,
    balanceAmount,
    appliedAdvance = 0,
    excess = 0,
  } = ctx;

  const lines = [];
  lines.push(lineSep('-'));
  lines.push(`Total              ${fmtNum(subtotal)}`);
  {
    const discNote =
      discountType === 'percent' && discountVal > 0
        ? ` (${Number(tab.discount) || 0}%)`
        : '';
    lines.push(`Less : Discount${discNote}`);
    lines.push(`                     ${fmtNum(discountVal)}`);
  }
  const beforeRound = Math.round((subtotal - discountVal) * 100) / 100;
  lines.push(`Total              ${fmtNum(beforeRound)}`);
  const roundOff = Math.round((billAmount - beforeRound) * 100) / 100;
  lines.push(`Add  : Rounded Off(${roundOff >= 0 ? '+' : '-'})`);
  lines.push(`                     ${fmtNum(Math.abs(roundOff))}`);
  lines.push(lineSep('-'));
  lines.push(`Bill Amount  :      ${fmtNum(billAmount)}`);
  lines.push(amountInWords(billAmount));
  lines.push(lineSep('-'));
  lines.push(`Old Balance  :      ${tab.customerId ? formatDrCr(oldBalance) : fmtNum(0)}`);
  lines.push(lineSep('-'));
  lines.push(`Total Amount :      ${fmtNum(totalAmount)}`);
  if (appliedAdvance > 0) {
    lines.push(`Applied Advance:   - ${fmtNum(appliedAdvance)}`);
  }
  lines.push(lineSep('-'));
  const pm = tab.payMethod || 'cash';
  if (pm === 'both') {
    lines.push(
      `Paid Amount  :      Cash ${fmtNum(Number(tab.cashAmount) || 0)} + UPI ${fmtNum(Number(tab.upiAmount) || 0)}`
    );
  } else if (pm === 'upi') {
    lines.push(`Paid Amount  :      ${fmtNum(paidAmount)} (UPI)`);
  } else {
    lines.push(`Paid Amount  :      ${fmtNum(paidAmount)}`);
  }
  lines.push(`Bal Amount   :      ${formatDrCr(balanceAmount)}`);
  if (excess > 0 && tab.treatExcessAsAdvance) {
    lines.push(`Extra as advance:  ${fmtNum(excess)}`);
  }
  return lines;
}

/**
 * WhatsApp / plain-text bill — same structure as the thermal slip.
 */
export function buildWhatsAppText(ctx) {
  const { tab, filledItems, rateOf, itemAmount } = ctx;
  const now = new Date();
  const dateStr = now.toLocaleDateString('en-GB').replace(/\//g, '-');
  const timeStr = now.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });

  const lines = [
    ...billHeaderLines(tab, dateStr, timeStr),
    ...productLines(filledItems, rateOf, itemAmount),
    ...calcAndAccountLines(ctx),
  ];

  if (tab.notes) {
    lines.push('');
    lines.push(String(tab.notes));
  }
  return lines.join('\n');
}

/**
 * Build thermal ESTIMATE HTML (same layout as WhatsApp text).
 * @returns {{ ok: true, html: string } | { ok: false, error: string }}
 */
export function buildPrintHtml(ctx) {
  const {
    tab,
    filledItems,
    subtotal,
    discountType,
    discountVal,
    billAmount,
    oldBalance,
    totalAmount,
    paidAmount,
    balanceAmount,
    appliedAdvance = 0,
    excess = 0,
    rateOf,
    itemAmount,
  } = ctx;

  if (!tab?.savedInvoiceId) {
    return { ok: false, error: 'Save the bill first, then print' };
  }

  const now = new Date();
  const dateStr = now.toLocaleDateString('en-GB').replace(/\//g, '-');
  const timeStr = now.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });

  const esc = (s) =>
    String(s ?? '')
      .split('&').join('&' + 'amp;')
      .split('<').join('&' + 'lt;')
      .split('>').join('&' + 'gt;');

  const productBlock = filledItems.length
    ? filledItems
        .map((it, idx) => {
          const name = esc(String(it.productName || '').trim());
          const rate = esc(fmtNum(rateOf(it)));
          const qty = esc(String(Number(it.quantity) || 0));
          const amt = esc(fmtNum(itemAmount(it)));
          return `<div class="item">
  <div class="item-name">${idx + 1}. ${name}</div>
  <div class="item-nums"><span>${rate}</span><span>× ${qty}</span><span>${amt}</span></div>
</div>`;
        })
        .join('')
    : '<div class="muted">(No products — balance payment)</div>';

  const discNote =
    discountType === 'percent' && discountVal > 0
      ? ` (${Number(tab.discount) || 0}%)`
      : '';
  const beforeRound = Math.round((subtotal - discountVal) * 100) / 100;
  const roundOff = Math.round((billAmount - beforeRound) * 100) / 100;

  const pm = tab.payMethod || 'cash';
  let paidDisplay = esc(fmtNum(paidAmount));
  if (pm === 'both') {
    paidDisplay = `Cash ${esc(fmtNum(Number(tab.cashAmount) || 0))} + UPI ${esc(fmtNum(Number(tab.upiAmount) || 0))}`;
  } else if (pm === 'upi') {
    paidDisplay = `${esc(fmtNum(paidAmount))} (UPI)`;
  }

  const html = `<!DOCTYPE html>
<html><head><meta charset="utf-8"/><title>Estimate ${esc(tab.invoiceNo || '')}</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    font-family: "Courier New", Courier, monospace;
    font-size: 12px;
    color: #000;
    padding: 8px 6px;
    max-width: 80mm;
    line-height: 1.35;
  }
  .center { text-align: center; font-weight: 700; font-size: 14px; letter-spacing: 0.06em; margin-bottom: 6px; }
  .meta { margin-bottom: 2px; }
  .meta .k { display: inline-block; min-width: 9.5em; }
  .sep { margin: 6px 0; letter-spacing: 0; overflow: hidden; white-space: nowrap; }
  .item { margin: 3px 0 5px; }
  .item-name { font-weight: 600; }
  .item-nums {
    display: flex;
    justify-content: space-between;
    padding-left: 1.1em;
    font-variant-numeric: tabular-nums;
  }
  .row {
    display: flex;
    justify-content: space-between;
    gap: 8px;
    padding: 1px 0;
  }
  .row .lab { flex: 1; }
  .row .val { text-align: right; font-variant-numeric: tabular-nums; }
  .words { font-size: 11px; margin: 4px 0; }
  .muted { color: #444; font-style: italic; }
  .notes { margin-top: 8px; white-space: pre-wrap; font-size: 11px; }
  @media print {
    body { padding: 0; max-width: none; }
    @page { margin: 3mm; size: auto; }
  }
</style></head><body>
  <div class="center">ESTIMATE</div>
  <div class="meta"><span class="k">Estimate No</span>:  ${esc(tab.invoiceNo || '')}</div>
  <div class="meta"><span class="k">Date \\ Time</span>:  ${esc(dateStr)} ${esc(timeStr)}</div>
  <div class="meta"><span class="k">Customer Name</span>:  ${esc(tab.customerName || 'Walk-in')}</div>
  <div class="meta"><span class="k">Cust Mobile No</span>:  ${esc(tab.customerPhone || '')}</div>

  <div class="sep">${esc(lineSep('*'))}</div>

  ${productBlock}

  <div class="sep">${esc(lineSep('-'))}</div>

  <div class="row"><span class="lab">Total</span><span class="val">${esc(fmtNum(subtotal))}</span></div>
  <div class="row"><span class="lab">Less : Discount${esc(discNote)}</span><span class="val">${esc(fmtNum(discountVal))}</span></div>
  <div class="row"><span class="lab">Total</span><span class="val">${esc(fmtNum(beforeRound))}</span></div>
  <div class="row"><span class="lab">Add  : Rounded Off(${roundOff >= 0 ? '+' : '-'})</span><span class="val">${esc(fmtNum(Math.abs(roundOff)))}</span></div>

  <div class="sep">${esc(lineSep('-'))}</div>

  <div class="row"><span class="lab">Bill Amount</span><span class="val"><strong>${esc(fmtNum(billAmount))}</strong></span></div>
  <div class="words">${esc(amountInWords(billAmount))}</div>

  <div class="sep">${esc(lineSep('-'))}</div>

  <div class="row"><span class="lab">Old Balance</span><span class="val">${tab.customerId ? esc(formatDrCr(oldBalance)) : esc(fmtNum(0))}</span></div>

  <div class="sep">${esc(lineSep('-'))}</div>

  <div class="row"><span class="lab">Total Amount</span><span class="val"><strong>${esc(fmtNum(totalAmount))}</strong></span></div>
  ${appliedAdvance > 0 ? `<div class="row"><span class="lab">Applied Advance</span><span class="val">- ${esc(fmtNum(appliedAdvance))}</span></div>` : ''}

  <div class="sep">${esc(lineSep('-'))}</div>

  <div class="row"><span class="lab">Paid Amount</span><span class="val">${paidDisplay}</span></div>
  <div class="row"><span class="lab">Bal Amount</span><span class="val"><strong>${esc(formatDrCr(balanceAmount))}</strong></span></div>
  ${excess > 0 && tab.treatExcessAsAdvance ? `<div class="row"><span class="lab">Extra as advance</span><span class="val">${esc(fmtNum(excess))}</span></div>` : ''}

  ${tab.notes ? `<div class="notes">${esc(tab.notes)}</div>` : ''}
</body></html>`;

  return { ok: true, html };
}

/**
 * Print bill: silent to Windows default printer in Electron (Busy-style, no dialog).
 * Falls back to system print dialog only outside Electron.
 */
export async function printBillHtml(ctx, printFn) {
  const built = buildPrintHtml(ctx);
  if (!built.ok) return built;

  const doPrint = typeof printFn === 'function' ? printFn : (html) => api.printHtml(html);

  // Electron: silent print to default printer — no modal
  try {
    const res = await doPrint(built.html);
    if (res && res.ok) return { ok: true, silent: true };
    if (res && res.error && res.error !== 'not-electron') {
      return { ok: false, error: res.error || 'Print failed' };
    }
  } catch (err) {
    // continue to dialog fallback when not Electron
    if (err && String(err.message || '').includes('Electron')) {
      return { ok: false, error: err.message };
    }
  }

  // Browser / fallback: system print dialog
  const w = window.open('', '_blank');
  if (w) {
    w.document.write(built.html);
    w.document.close();
    w.focus();
    setTimeout(() => {
      try {
        w.print();
      } catch (_) {}
    }, 250);
    return { ok: true, silent: false };
  }
  return { ok: false, error: 'Could not open print window' };
}
