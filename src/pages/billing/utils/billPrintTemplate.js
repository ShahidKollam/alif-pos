import { api } from '../../../utils/api';

/**
 * Shared WhatsApp and thermal receipt template.
 * Existing billing calculations are preserved.
 */

function fmtNum(n) {
  return new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(n) || 0);
}

function formatSummaryColumns(label, value, width, labelWidth) {
  const left = `${String(label)} :`;
  const right = String(value);
  const visibleLabelLength = left.startsWith('*') && left.endsWith('*') ? left.length - 2 : left.length;
  return `  ${left}${' '.repeat(Math.max(0, labelWidth - visibleLabelLength))}${right.padStart(width - labelWidth - 6)}`;
}

function notesForOutput(notes) {
  return String(notes || '')
    .split(/\r?\n/)
    .filter((line) => line.trim().toLowerCase() !== 'payment: cash')
    .join('\n')
    .trim();
}

export function formatDrCr(amount) {
  const n = Number(amount) || 0;

  if (n > 0) return `${fmtNum(n)} Dr`;
  if (n < 0) return `${fmtNum(Math.abs(n))} Cr`;

  return fmtNum(0);
}

function amountInWords(amount) {
  const n = Math.round(Math.abs(Number(amount) || 0) * 100);
  const whole = Math.floor(n / 100);
  const paise = n % 100;

  const ones = [
    '', 'One', 'Two', 'Three', 'Four', 'Five',
    'Six', 'Seven', 'Eight', 'Nine', 'Ten',
    'Eleven', 'Twelve', 'Thirteen', 'Fourteen',
    'Fifteen', 'Sixteen', 'Seventeen',
    'Eighteen', 'Nineteen',
  ];

  const tens = [
    '', '', 'Twenty', 'Thirty', 'Forty',
    'Fifty', 'Sixty', 'Seventy', 'Eighty',
    'Ninety',
  ];

  function underThousand(x) {
    if (x === 0) return '';
    if (x < 20) return ones[x];

    if (x < 100) {
      return `${tens[Math.floor(x / 10)]}${x % 10 ? ` ${ones[x % 10]}` : ''
        }`;
    }

    const h = Math.floor(x / 100);
    const r = x % 100;

    return `${ones[h]} Hundred${r ? ` ${underThousand(r)}` : ''
      }`;
  }

  function toWords(x) {
    if (x === 0) return 'Zero';

    const crore = Math.floor(x / 10000000);
    const lakh = Math.floor((x % 10000000) / 100000);
    const thousand = Math.floor((x % 100000) / 1000);
    const rest = x % 1000;

    const parts = [];

    if (crore) parts.push(`${toWords(crore)} Crore`);
    if (lakh) parts.push(`${underThousand(lakh)} Lakh`);
    if (thousand) {
      parts.push(`${underThousand(thousand)} Thousand`);
    }

    if (rest) parts.push(underThousand(rest));

    return parts.join(' ');
  }

  let words = `Rupees ${toWords(whole)}`;

  if (paise > 0) {
    words += ` and ${toWords(paise)} Paise`;
  }

  return `${Number(amount) < 0 ? 'Minus ' : ''}${words} Only`;
}

/* --------------------------------------------------
   SHARED HELPERS
-------------------------------------------------- */

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function lineSep(ch = '-', width = 36) {
  return ch.repeat(width);
}

function getDateTime() {
  const now = new Date();

  return {
    dateStr: now
      .toLocaleDateString('en-GB')
      .replace(/\//g, '-'),

    timeStr: now.toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }),
  };
}

function getBillSummary(ctx) {
  const {
    tab = {},
    subtotal = 0,
    discountType,
    discountVal = 0,
    roundOff = 0,
    billAmount = 0,
    oldBalance = 0,
    totalAmount = 0,
    paidAmount = 0,
    balanceAmount = 0,
    appliedAdvance = 0,
    excess = 0,
  } = ctx;

  const discountNote =
    discountType === 'percent' && discountVal > 0
      ? ` (${Number(tab.discount) || 0}%)`
      : '';

  const paymentMethod = tab.payMethod || 'cash';

  return {
    subtotal,
    discountVal,
    discountNote,
    roundOff: Number(roundOff) || 0,
    billAmount,
    oldBalance: tab.customerId ? oldBalance : 0,
    returnCredit: Number(ctx.returnCredit ?? tab.returnCredit) || 0,
    returnAmount: Number(ctx.returnAmount) || 0,
    totalAmount,
    paidAmount,
    balanceAmount,
    appliedAdvance,
    excess,
    paymentMethod,
    cashAmount: Number(tab.cashAmount) || 0,
    upiAmount: Number(tab.upiAmount) || 0,
    treatExcessAsAdvance: tab.treatExcessAsAdvance,
  };
}

function getProductRows(ctx) {
  const {
    filledItems = [],
    rateOf,
    itemAmount,
  } = ctx;

  return filledItems.map((item, index) => ({
    no: index + 1,
    name: String(item.productName || '').trim(),
    mrp: fmtNum(item.mrp),
    rate: fmtNum(rateOf(item)),
    qty: String(Number(item.quantity) || 0),
    verified: !!item.verified,
    amount: fmtNum(itemAmount(item)),
  }));
}

/* --------------------------------------------------
   WHATSAPP BILL
-------------------------------------------------- */

export function buildWhatsAppText(ctx) {
  const { tab = {} } = ctx;
  const notes = notesForOutput(tab.notes);

  const { dateStr, timeStr } = getDateTime();
  const products = getProductRows(ctx);
  const summary = getBillSummary(ctx);
  const words = amountInWords(summary.billAmount);

  const WIDTH = 40;
  const separator = '-'.repeat(WIDTH);
  const lines = [];
  let inSummary = false;

  function addRow(label, value) {
    if (inSummary) {
      lines.push(formatSummaryColumns(label, value, WIDTH, 22));
      return;
    }
    const left = String(label);
    const right = String(value);

    const spaces = Math.max(
      1,
      WIDTH - left.length - right.length
    );

    lines.push(
      `${left}${' '.repeat(spaces)}${right}`
    );
  }

  // Bill header
  lines.push('              ESTIMATE');
  lines.push(separator);

  lines.push(`Estimate No   : ${tab.invoiceNo || ''}`);
  lines.push(`Date / Time   : ${dateStr} ${timeStr}`);
  lines.push(`Customer Name : ${tab.customerName || 'Walk-in'}`);
  if (String(tab.customerPhone || '').trim()) lines.push(`Mobile No     : ${tab.customerPhone}`);

  lines.push(separator);

  // Products
  if (!products.length) {
    lines.push('(No products - balance payment)');
  } else {
    lines.push('No     MRP     Item');
    products.forEach((product) => {
      const name = `${String(product.no).padEnd(6)}${product.mrp.padEnd(8)}${product.name}${product.verified ? ' ✓' : ''}`;

      const details = `Qty ${product.qty} = ${product.amount}`;

      lines.push(name);
      addRow('', details);
    });
  }

  lines.push(separator);

  // Bill summary
  inSummary = true;
  addRow('Subtotal', fmtNum(summary.subtotal));

  if (Number(summary.discountVal) > 0) addRow(`Discount${summary.discountNote}`, fmtNum(summary.discountVal));

  if (Math.abs(Number(summary.roundOff) || 0) > 0.0001) addRow('Rounded Off', fmtNum(summary.roundOff));

  lines.push(separator);

  lines.push(words);

  lines.push(separator);

  if (summary.returnAmount > 0) addRow('Return Amount', `- ${fmtNum(summary.returnAmount)}`);

  addRow(
    'Bill Amount',
    fmtNum(summary.billAmount)
  );

  // Customer account summary
  addRow(
    '*Old Balance*',
    formatDrCr(summary.oldBalance)
  );

  if (summary.returnCredit > 0) addRow('Return Credit', `- ${fmtNum(summary.returnCredit)}`);

  addRow(
    'Total Amount',
    fmtNum(summary.totalAmount)
  );

  if (summary.appliedAdvance > 0) {
    addRow(
      'Applied Advance',
      `- ${fmtNum(summary.appliedAdvance)}`
    );
  }

  lines.push(separator);

  addRow(
    'Paid Amount',
    fmtNum(summary.paidAmount)
  );

  if (summary.paymentMethod === 'both') {
    addRow('  Cash', fmtNum(summary.cashAmount));
    addRow('  UPI', fmtNum(summary.upiAmount));
  } else if (summary.paymentMethod === 'upi') {
    addRow('Payment Mode', 'UPI');
  }

  addRow(
    'Balance Amount',
    formatDrCr(summary.balanceAmount)
  );

  if (
    summary.excess > 0 &&
    summary.treatExcessAsAdvance
  ) {
    addRow(
      'Advance Paid',
      fmtNum(summary.excess)
    );
  }

  lines.push(separator);

  if (notes) {
    lines.push(`Note: ${notes}`);
  }

  lines.push('THANK YOU. VISIT US AGAIN.');
  lines.push(separator);

  return lines.join('\n');
}

/**
 * Plain-text copy of the thermal receipt. It follows the same content order as
 * buildReceiptHtml while using fixed-width columns so clipboard output remains
 * readable when pasted into text-only applications.
 */
export function buildThermalReceiptText(ctx) {
  const { tab = {} } = ctx;
  const notes = notesForOutput(tab.notes);
  const { dateStr, timeStr } = getDateTime();
  const products = getProductRows(ctx);
  const summary = getBillSummary(ctx);
  const WIDTH = 46;
  const separator = '-'.repeat(WIDTH);
  const lines = [];

  const fit = (value, width, align = 'left') => {
    const raw = String(value ?? '');
    const clipped = raw.length > width ? `${raw.slice(0, Math.max(0, width - 1))}…` : raw;
    return align === 'right' ? clipped.padStart(width) : clipped.padEnd(width);
  };
  const addRow = (label, value) => {
    lines.push(formatSummaryColumns(label, value, WIDTH, 26));
  };

  lines.push('ESTIMATE'.padStart(Math.floor((WIDTH + 8) / 2)));
  lines.push(separator);
  lines.push(`Estimate No : ${tab.invoiceNo || ''}`);
  lines.push(`Date / Time : ${dateStr} ${timeStr}`);
  lines.push(`Customer Name : ${tab.customerName || 'Walk-in'}`);
  if (String(tab.customerPhone || '').trim()) lines.push(`Cust Mobile No : ${tab.customerPhone}`);
  lines.push(separator);

  if (!products.length) {
    lines.push('(No products - balance payment)');
  } else {
    lines.push(`${fit('No', 3)}     ${fit('MRP', 8, 'right')}     ${fit('Item', 15)} ${fit('Qty', 4, 'right')} ${fit('✓', 1)} ${fit('Amount', 10, 'right')}`);
    products.forEach((product) => {
      lines.push(`${fit(product.no, 3)}     ${fit(product.mrp, 8, 'right')}     ${fit(product.name, 15)} ${fit(product.qty, 4, 'right')} ${fit(product.verified ? '✓' : '', 1)} ${fit(product.amount, 10, 'right')}`);
    });
  }

  lines.push(separator);
  addRow('Subtotal', fmtNum(summary.subtotal));
  if (Number(summary.discountVal) > 0) addRow(`Discount${summary.discountNote}`, fmtNum(summary.discountVal));
  if (Math.abs(summary.roundOff) > 0.0001) addRow('Rounded Off', `${summary.roundOff >= 0 ? '+' : '-'}${fmtNum(Math.abs(summary.roundOff))}`);
  lines.push(separator);
  lines.push(amountInWords(summary.billAmount));
  lines.push(separator);
  if (summary.returnAmount > 0) addRow('Return Amount', `- ${fmtNum(summary.returnAmount)}`);
  addRow('Bill Amount', fmtNum(summary.billAmount));
  addRow('Old Balance', formatDrCr(summary.oldBalance));
  if (summary.returnCredit > 0) addRow('Return Credit', `- ${fmtNum(summary.returnCredit)}`);
  addRow('Total Amount', fmtNum(summary.totalAmount));
  if (summary.appliedAdvance > 0) addRow('Applied Advance', `- ${fmtNum(summary.appliedAdvance)}`);
  lines.push(separator);
  addRow('Paid Amount', fmtNum(summary.paidAmount));
  if (summary.paymentMethod === 'both') {
    addRow('  Cash', fmtNum(summary.cashAmount));
    addRow('  UPI', fmtNum(summary.upiAmount));
  } else if (summary.paymentMethod === 'upi') {
    addRow('Payment Mode', 'UPI');
  }
  addRow('Balance Amount', formatDrCr(summary.balanceAmount));
  if (summary.excess > 0 && summary.treatExcessAsAdvance) addRow('Advance Paid', fmtNum(summary.excess));
  lines.push(separator);
  if (notes) {
    lines.push(`Note: ${notes}`);
  }
  lines.push('THANK YOU. VISIT US AGAIN.');
  lines.push(separator);

  return lines.join('\n');
}
/* --------------------------------------------------
   THERMAL PRINT HTML
-------------------------------------------------- */

export function buildReceiptHtml(ctx) {
  const { tab = {} } = ctx;
  const notes = notesForOutput(tab.notes);

  const esc = escapeHtml;

  const { dateStr, timeStr } = getDateTime();
  const products = getProductRows(ctx);
  const summary = getBillSummary(ctx);
  const words = amountInWords(summary.billAmount);
  const wordsFontSize = Math.max(7, Math.min(10, 400 / Math.max(words.length, 1)));

  function summaryRow(label, value, className = '') {
    return `
      <div class="summary-row ${className}">
        <span class="summary-label">
          ${esc(label)} :
        </span>
        <span class="summary-value">
          ${esc(value)}
        </span>
      </div>
    `;
  }

  function metaRow(label, value) {
    return `
      <div class="meta-row">
        <span class="meta-label">
          ${esc(label)}
        </span>
        <span>:</span>
        <span class="meta-value">
          ${esc(value)}
        </span>
      </div>
    `;
  }

  const productBlock = products.length
    ? `
      <table class="products">
        <colgroup>
          <col class="col-no" />
          <col class="col-mrp" />
          <col class="col-name" />
          <col class="col-qty" />
          <col class="col-verified" />
          <col class="col-amount" />
        </colgroup>

        <thead>
          <tr>
            <th>No</th>
            <th class="right">MRP</th>
            <th class="left">Item</th>
            <th class="right">Qty</th>
            <th class="center" title="Verified">✓</th>
            <th class="right">Amount</th>
          </tr>
        </thead>

        <tbody>
          ${products.map((product) => `
            <tr>
              <td>${product.no}</td>

              <td class="right numeric">
                ${esc(product.mrp)}
              </td>

              <td class="product-name">
                ${esc(product.name)}
              </td>

              <td class="right numeric">
                ${esc(product.qty)}
              </td>

              <td class="center verified">
                ${product.verified ? '✓' : ''}
              </td>

              <td class="right numeric">
                ${esc(product.amount)}
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `
    : `
      <div class="empty">
        (No products — balance payment)
      </div>
    `;

  let paymentBlock = summaryRow(
    'Paid Amount',
    fmtNum(summary.paidAmount),
    'paid-amount'
  );

  if (summary.paymentMethod === 'both') {
    paymentBlock += summaryRow(
      'Cash',
      fmtNum(summary.cashAmount),
      'payment-detail'
    );

    paymentBlock += summaryRow(
      'UPI',
      fmtNum(summary.upiAmount),
      'payment-detail'
    );
  } else if (summary.paymentMethod === 'upi') {
    paymentBlock += summaryRow(
      'Payment Mode',
      'UPI',
      'payment-detail'
    );
  }

  const html = `
<!DOCTYPE html>
<html lang="en">

<head>
  <meta charset="utf-8" />

  <meta
    name="viewport"
    content="width=device-width, initial-scale=1"
  />

  <title>
    Estimate ${esc(tab.invoiceNo || '')}
  </title>

  <style>

    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
      color: #000000 !important;
    }

    html,
    body {
      background: #ffffff;
    }

    body {
      width: 72.1mm;
      max-width: 100%;
      margin: 0 auto;
      padding: 0;

      font-family: Arial, Helvetica, sans-serif;
      font-size: 11.5px;
      line-height: 1.4;

      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }

    .receipt {
      width: 100%;
    }

    /* Heading */

    .receipt-title {
      text-align: center;
      font-size: 19px;
      font-weight: 800;
      letter-spacing: 1px;
      margin-bottom: 10px;
    }

    /* Customer details */

    .meta-row {
      display: grid;
      grid-template-columns: 30mm 2mm minmax(0, 1fr);
      gap: 2px;
      margin-bottom: 3px;
      font-size: 11.5px;
    }

    .meta-label {
      font-weight: 500;
    }

    .meta-value {
      font-weight: 600;
      overflow-wrap: anywhere;
    }

    /* Separators */

    .separator {
      border-top: 1px dashed #000000;
      margin: 7px 0;
    }

    .solid-separator {
      border-top: 1px solid #000000;
      margin: 3px 0;
    }

    /* Product table */

    .products {
      width: 100%;
      border-collapse: collapse;
      table-layout: fixed;
      font-size: 11px;
      line-height: 1.2;
    }

    .col-no {
      width: 6%;
    }

    .col-mrp {
      width: 18%;
    }

    .col-name {
      width: 31%;
    }

    .col-qty {
      width: 10%;
    }

    .col-verified {
      width: 7%;
    }

    .col-amount {
      width: 29%;
    }

    .products th {
      font-size: 11px;
      font-weight: 700;
      padding: 2px 2px;
      border-bottom: 1px solid #000000;
      text-align: left;
      white-space: nowrap;
    }

    .products td {
      padding: 1.5px 2px;
      vertical-align: top;
      font-weight: 600;
    }

    .products td:last-child,
    .products th:last-child {
      overflow: hidden;
      white-space: nowrap;
    }

    .products td:last-child {
      font-size: 10px;
      letter-spacing: -0.1px;
    }

    /* Keep a clear visual break between the MRP and item-name columns. */
    .products th:nth-child(2),
    .products td:nth-child(2) {
      padding-right: 5px;
    }

    /* Keep No and MRP visually close without affecting the other columns. */
    .products th:first-child,
    .products td:first-child {
      padding-right: 5px;
    }

    .products th:nth-child(2),
    .products td:nth-child(2) {
      padding-left: 5px;
    }

    .products th:nth-child(3),
    .products td:nth-child(3) {
      padding-left: 5px;
    }

    .products tr {
      break-inside: avoid;
      page-break-inside: avoid;
    }

    .products thead {
      display: table-header-group;
    }

    .product-name {
      font-weight: 600;
      font-size: 11px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .numeric {
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }

    .products .right {
      text-align: right;
    }

    .products .left {
      text-align: left;
    }

    .products .center {
      text-align: center;
    }

    .verified {
      font-weight: 700;
    }

    .empty {
      padding: 6px 0;
      font-size: 11.5px;
      font-style: italic;
    }

    /* Bill summary */

    .summary-row {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 0.8fr);
      align-items: baseline;
      column-gap: 4px;
      width: 100%;
      max-width: none;
      margin: 0;
      padding: 0;
      font-size: 15px;
      font-weight: 800;
      line-height: 1.2;
    }

    .summary-label {
      flex: 1;
      min-width: 0;
    }

    .summary-value {
      text-align: right;
      padding-right: 4mm;
      font-variant-numeric: tabular-nums;
      overflow-wrap: anywhere;
      min-width: 0;
    }

    .strong {
      font-weight: 900;
    }

    .bill-amount,
    .total-amount,
    .paid-amount,
    .balance-amount {
      font-size: 15px;
      font-weight: 800;
      padding: 3px 0;
    }

    .subtotal {
      font-size: 11.5px;
      font-weight: 400;
    }

    .roundoff {
      font-size: 11.5px;
      font-weight: 400;
    }

    .payment-detail {
      font-size: 15px;
    }

    .amount-words {
      font-size: 10px;
      font-weight: 400;
      line-height: 1.2;
      margin-top: 2px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: clip;
      text-align: left;
    }

    .notes {
      font-size: 11.5px;
      font-weight: 700;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
      margin-top: 2px;
    }

    .thank-you {
      margin: 2px 0;
      font-size: 11.5px;
      font-weight: 700;
      line-height: 1.2;
      text-align: center;
    }

    /* Narrow paper */

    @media screen and (max-width: 240px) {
      .products {
        font-size: 9px;
      }

      .products th {
        font-size: 9px;
      }

      .meta-row {
        grid-template-columns:
          23mm 2mm minmax(0, 1fr);
        font-size: 10px;
      }

      .summary-row {
        font-size: 12px;
      }

      .payment-detail {
        font-size: 12px;
      }
    }

    /* Thermal printing */

    @media print {
      html,
      body {
        width: 72.1mm;
        max-width: none;
        padding: 0;
        margin: 0;
      }

      .receipt {
        width: 100%;
        max-width: 72.1mm;
        margin: 0 auto;
      }

      @page {
        size: auto;
        margin: 0;
      }
    }

  </style>
</head>

<body>

  <div class="receipt">

    <div class="receipt-title">
      ESTIMATE
    </div>

    ${metaRow('Estimate No', tab.invoiceNo || '')}

    ${metaRow(
    'Date / Time',
    `${dateStr} ${timeStr}`
  )}

    ${metaRow(
    'Customer Name',
    tab.customerName || 'Walk-in'
  )}

    ${String(tab.customerPhone || '').trim() ? metaRow('Cust Mobile No', tab.customerPhone) : ''}

    <div class="separator"></div>

    ${productBlock}

    <div class="separator"></div>

    ${summaryRow('Subtotal', fmtNum(summary.subtotal), 'subtotal')}

    ${Number(summary.discountVal) > 0 ? summaryRow(`Discount${summary.discountNote}`, fmtNum(summary.discountVal)) : ''}

    ${Math.abs(Number(summary.roundOff) || 0) > 0.0001 ? summaryRow('Rounded Off', `${summary.roundOff >= 0 ? '+' : '-'}${fmtNum(Math.abs(summary.roundOff))}`, 'roundoff') : ''}

    <div class="solid-separator"></div>

    <div class="amount-words" style="font-size: ${wordsFontSize}px">
      ${esc(words)}
    </div>

    <div class="solid-separator"></div>

    ${summary.returnAmount > 0 ? summaryRow('Return Amount', `- ${fmtNum(summary.returnAmount)}`) : ''}

    ${summaryRow(
    'Bill Amount',
    fmtNum(summary.billAmount),
    'bill-amount'
  )}

    ${summaryRow(
    'Old Balance',
    formatDrCr(summary.oldBalance),
    'strong'
  )}

    ${summary.returnCredit > 0 ? summaryRow('Return Credit', `- ${fmtNum(summary.returnCredit)}`) : ''}

    ${summaryRow(
    'Total Amount',
    fmtNum(summary.totalAmount),
    'total-amount'
  )}

    ${summary.appliedAdvance > 0
      ? summaryRow(
        'Applied Advance',
        `- ${fmtNum(summary.appliedAdvance)}`
      )
      : ''
    }

    <div class="solid-separator"></div>

    ${paymentBlock}

    ${summaryRow(
      'Balance Amount',
      formatDrCr(summary.balanceAmount),
      'balance-amount'
    )}

    ${summary.excess > 0 &&
      summary.treatExcessAsAdvance
      ? summaryRow(
        'Advance Paid',
        fmtNum(summary.excess)
      )
      : ''
    }

    <div class="solid-separator"></div>

    ${notes
      ? `<div class="notes">
            ${esc(notes)}
           </div>`
      : ''
    }

    <div class="thank-you">THANK YOU. VISIT US AGAIN.</div>

    <div class="solid-separator"></div>

  </div>

</body>
</html>`;

  return {
    ok: true,
    html,
  };
}

export function buildPrintHtml(ctx) {
  if (!ctx?.tab?.savedInvoiceId) {
    return {
      ok: false,
      error: 'Save the bill first, then print',
    };
  }

  return buildReceiptHtml(ctx);
}

/* --------------------------------------------------
   ELECTRON / BROWSER PRINT
-------------------------------------------------- */

export async function printBillHtml(ctx, printFn) {
  const built = buildPrintHtml(ctx);

  if (!built.ok) return built;

  const doPrint =
    typeof printFn === 'function'
      ? printFn
      : (html) => api.printHtml(html);

  try {
    const res = await doPrint(built.html);

    if (res && res.ok) {
      return {
        ok: true,
        silent: res.silent !== false,
      };
    }

    if (
      res &&
      res.error &&
      res.error !== 'not-electron'
    ) {
      return {
        ok: false,
        error: res.error || 'Print failed',
        silent: res.silent,
      };
    }
  } catch (err) {
    if (
      err &&
      String(err.message || '').includes('Electron')
    ) {
      return {
        ok: false,
        error: err.message,
      };
    }
  }

  const w = window.open('', '_blank');

  if (!w) {
    return {
      ok: false,
      error: 'Could not open print window',
    };
  }

  w.document.write(built.html);
  w.document.close();
  w.focus();

  setTimeout(() => {
    try {
      w.print();
    } catch (_) { }
  }, 250);

  return {
    ok: true,
    silent: false,
  };
}
