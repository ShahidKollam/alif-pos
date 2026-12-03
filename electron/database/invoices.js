import { getDb, toPaise, fromPaise } from './db.js';

function mapInvoice(row) {
  if (!row) return null;
  return {
    id: row.id,
    invoiceNumber: row.invoice_number,
    invoiceDate: row.invoice_date,
    billingMode: row.billing_mode,
    customerId: row.customer_id,
    customerName: row.customer_name,
    subtotal: fromPaise(row.subtotal_paise),
    discount: fromPaise(row.discount_paise),
    total: fromPaise(row.total_paise),
    amountReceived: fromPaise(row.amount_received_paise),
    balanceDue: fromPaise(row.balance_due_paise),
    advanceApplied: fromPaise(row.advance_applied_paise),
    returnCredit: fromPaise(row.return_credit_paise),
    notes: row.notes,
    isDemo: !!row.is_demo,
    createdAt: row.created_at
  };
}

export function periodFromDate(invoiceDate) {
  let d;
  if (invoiceDate) {
    const s = String(invoiceDate).replace(' ', 'T');
    d = new Date(s);
    if (Number.isNaN(d.getTime())) d = new Date();
  } else {
    d = new Date();
  }
  const yy = String(d.getFullYear()).slice(-2);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  return { yy, mm, period: `${yy}-${mm}` };
}

export function incrementSeries(series) {
  const arr = String(series || 'AA').split('').map((c) => c.charCodeAt(0) - 65);
  let i = arr.length - 1;
  while (i >= 0) {
    arr[i] += 1;
    if (arr[i] < 26) break;
    arr[i] = 0;
    i -= 1;
  }
  if (i < 0) return 'A'.repeat(arr.length + 1);
  return arr.map((n) => String.fromCharCode(65 + n)).join('');
}

function formatInvoiceNumber(yy, mm, series, num) {
  return `${yy}-${mm}-${series}-${String(num).padStart(3, '0')}`;
}

function compareSequence(a, b) {
  const seriesCompare = String(a.series || '').localeCompare(String(b.series || ''));
  return seriesCompare || (Number(a.last_number) - Number(b.last_number));
}

function getSharedSequence(db, period) {
  const shared = db
    .prepare('SELECT series, last_number FROM invoice_period_sequences WHERE mode = ? AND period = ?')
    .get('all', period);
  if (shared) return shared;

  const legacy = db
    .prepare('SELECT series, last_number FROM invoice_period_sequences WHERE period = ? AND mode IN (?, ?)')
    .all(period, 'wholesale', 'retail');
  return legacy.reduce((highest, row) => (!highest || compareSequence(row, highest) > 0 ? row : highest), null);
}

function nextSequence(row) {
  if (!row) return { series: 'AA', num: 1 };
  if (Number(row.last_number) < 999) return { series: row.series, num: Number(row.last_number) + 1 };
  return { series: incrementSeries(row.series), num: 1 };
}

export function getNextInvoiceNumber(mode, invoiceDate) {
  const { yy, mm, period } = periodFromDate(invoiceDate);
  const db = getDb();
  const next = nextSequence(getSharedSequence(db, period));
  return formatInvoiceNumber(yy, mm, next.series, next.num);
}

function allocateInvoiceNumber(db, mode, invoiceDate) {
  const { yy, mm, period } = periodFromDate(invoiceDate);
  const existingShared = db
    .prepare('SELECT series, last_number FROM invoice_period_sequences WHERE mode = ? AND period = ?')
    .get('all', period);
  const next = nextSequence(existingShared || getSharedSequence(db, period));
  if (existingShared) {
    db.prepare(
      'UPDATE invoice_period_sequences SET series = ?, last_number = ? WHERE mode = ? AND period = ?'
    ).run(next.series, next.num, 'all', period);
  } else {
    db.prepare(
      'INSERT INTO invoice_period_sequences (mode, period, series, last_number) VALUES (?,?,?,?)'
    ).run('all', period, next.series, next.num);
  }
  const invoiceNumber = formatInvoiceNumber(yy, mm, next.series, next.num);
  if (db.prepare('SELECT id FROM invoices WHERE invoice_number = ?').get(invoiceNumber)) {
    throw new Error('Invoice number conflict. Please try again.');
  }
  return invoiceNumber;
}

export function saveInvoice(data) {
  throw new Error('invoices.js temporarily incomplete - restore in progress');
}

export function getInvoice(id) { return null; }
export function getInvoiceByNumber(n) { return null; }

export function listInvoices(filters = {}) {
  const db = getDb();
  let whereSql = ' FROM invoices WHERE 1=1';
  const params = [];
  if (filters.mode) { whereSql += ' AND billing_mode = ?'; params.push(filters.mode); }
  if (filters.customerId) { whereSql += ' AND customer_id = ?'; params.push(Number(filters.customerId)); }
  const customerQ = String(filters.customerSearch || filters.customer || '').trim();
  if (customerQ) {
    whereSql += ' AND customer_name LIKE ?';
    params.push(`%${customerQ}%`);
  }
  const searchQ = String(filters.search || '').trim();
  if (searchQ) {
    whereSql += ` AND (invoice_number LIKE ? OR id IN (SELECT invoice_id FROM invoice_items WHERE product_name LIKE ?))`;
    const q = `%${searchQ}%`;
    params.push(q, q);
  }
  if (filters.fromDate) { whereSql += ' AND invoice_date >= ?'; params.push(filters.fromDate); }
  if (filters.toDate) { whereSql += ' AND invoice_date <= ?'; params.push(filters.toDate); }
  let orderSql;
  const orderParams = [];
  if (searchQ) {
    const q = `%${searchQ}%`;
    orderSql = ' ORDER BY CASE WHEN invoice_number LIKE ? THEN 0 ELSE 1 END, created_at DESC';
    orderParams.push(q);
  } else {
    orderSql = ' ORDER BY created_at DESC';
  }
  if (filters.limit != null) {
    const limit = Math.max(1, Math.min(500, Number(filters.limit) || 50));
    const offset = Math.max(0, Number(filters.offset) || 0);
    const total = Number(db.prepare(`SELECT COUNT(*) AS c${whereSql}`).get(...paramsparams)?.c || 0);
    const items = db.prepare(`SELECT *${whereSql}${orderSql} LIMIT ? OFFSET ?`).all(...params, ...orderParams, limit, offset).map(mapInvoice);
    return { items, total };
  }
  const sql = `SELECT *${whereSql}${orderSql} LIMIT 300`;
  return db.prepare(sql).all(...params, ...orderParams).map(mapInvoice);
}

export function getReturnableInvoice(id) { return null; }
export function searchReturnableInvoices() { return []; }
export function saveReturn() { throw new Error('invoices.js temporarily incomplete - restore in progress'); }
