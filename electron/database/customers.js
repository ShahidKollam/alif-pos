import { getDb, toPaise, fromPaise } from './db.js';

function mapCustomer(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    phone: row.phone,
    address: row.address,
    outstanding: fromPaise(row.outstanding_paise),
    advance: fromPaise(row.advance_paise),
    isActive: !!row.is_active,
    isDemo: !!row.is_demo,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

export function listCustomers(filters = {}) {
  const db = getDb();
  let whereSql = ' FROM customers WHERE 1=1';
  const params = [];
  if (filters.activeOnly !== false) whereSql += ' AND is_active = 1';
  if (filters.search) {
    whereSql += ' AND (name LIKE ? OR phone LIKE ?)';
    const q = `%${filters.search}%`;
    params.push(q, q);
  }
  const orderSql = ' ORDER BY name ASC';

  if (filters.limit != null) {
    const limit = Math.max(1, Math.min(500, Number(filters.limit) || 50));
    const offset = Math.max(0, Number(filters.offset) || 0);
    const total = Number(db.prepare(`SELECT COUNT(*) AS c${whereSql}`).get(...params)?.c || 0);
    const items = db.prepare(`SELECT *${whereSql}${orderSql} LIMIT ? OFFSET ?`).all(...params, limit, offset).map(mapCustomer);
    return { items, total };
  }

  return db.prepare(`SELECT *${whereSql}${orderSql}`).all(...params).map(mapCustomer);
}

export function getCustomer(id) {
  return mapCustomer(getDb().prepare('SELECT * FROM customers WHERE id = ?').get(id));
}

export function createCustomer(data) {
  const db = getDb();
  if (!data.name?.trim()) throw new Error('Customer name is required');
  const result = db.prepare(`
    INSERT INTO customers (name, phone, address, outstanding_paise, advance_paise, is_active, is_demo)
    VALUES (?, ?, ?, ?, ?, 1, ?)
  `).run(
    data.name.trim(),
    data.phone?.trim() || null,
    data.address?.trim() || null,
    toPaise(data.outstanding || 0),
    toPaise(data.advance || 0),
    data.isDemo ? 1 : 0
  );
  const id = result.lastInsertRowid;
  if ((data.outstanding || 0) > 0) {
    db.prepare(`
      INSERT INTO ledger_entries (customer_id, entry_type, amount_paise, balance_after_paise, reference_type, notes)
      VALUES (?, 'opening', ?, ?, 'opening', 'Opening outstanding')
    `).run(id, toPaise(data.outstanding), toPaise(data.outstanding));
  }
  return getCustomer(id);
}

export function updateCustomer(id, data) {
  const db = getDb();
  const current = getCustomer(id);
  if (!current) throw new Error('Customer not found');
  if (!data.name?.trim()) throw new Error('Customer name is required');
  return db.transaction(() => {
    const nextOutstanding = data.outstanding === undefined ? current.outstanding : Number(data.outstanding) || 0;
    const nextAdvance = data.advance === undefined ? current.advance : Number(data.advance) || 0;
    if (nextOutstanding < 0 || nextAdvance < 0) throw new Error('Balances cannot be negative');
    const outstandingDelta = toPaise(nextOutstanding) - toPaise(current.outstanding);
    const advanceDelta = toPaise(nextAdvance) - toPaise(current.advance);
    db.prepare(`
      UPDATE customers SET name=?, phone=?, address=?, outstanding_paise=?, advance_paise=?, updated_at=datetime('now') WHERE id=?
    `).run(data.name.trim(), data.phone?.trim() || null, data.address?.trim() || null, toPaise(nextOutstanding), toPaise(nextAdvance), id);
    if (outstandingDelta !== 0) {
      db.prepare(`INSERT INTO ledger_entries (customer_id, entry_type, amount_paise, balance_after_paise, reference_type, notes)
        VALUES (?, 'balance_adjustment', ?, ?, 'customer', ?)`)
        .run(id, outstandingDelta, toPaise(nextOutstanding), `Manual balance correction: ${outstandingDelta > 0 ? '+' : ''}${fromPaise(outstandingDelta)}`);
    }
    if (advanceDelta !== 0) {
      db.prepare(`INSERT INTO ledger_entries (customer_id, entry_type, amount_paise, balance_after_paise, reference_type, notes)
        VALUES (?, 'advance_adjustment', ?, ?, 'customer', ?)`)
        .run(id, advanceDelta, toPaise(nextOutstanding), `Manual advance correction: ${advanceDelta > 0 ? '+' : ''}${fromPaise(advanceDelta)}`);
    }
    return getCustomer(id);
  })();
}

export function setCustomerActive(id, active) {
  getDb().prepare(`UPDATE customers SET is_active=?, updated_at=datetime('now') WHERE id=?`).run(active ? 1 : 0, id);
  return getCustomer(id);
}

export function getLedger(customerId, limitOrOpts = 100) {
  const db = getDb();
  let limit = 100;
  let offset = 0;
  let withTotal = false;
  if (limitOrOpts && typeof limitOrOpts === 'object') {
    limit = Math.max(1, Math.min(500, Number(limitOrOpts.limit) || 100));
    offset = Math.max(0, Number(limitOrOpts.offset) || 0);
    withTotal = true;
  } else {
    limit = Number(limitOrOpts) || 100;
  }
  const mapEntry = (r) => ({
    id: r.id,
    customerId: r.customer_id,
    entryType: r.entry_type,
    amount: fromPaise(r.amount_paise),
    balanceAfter: fromPaise(r.balance_after_paise),
    referenceType: r.reference_type,
    referenceId: r.reference_id,
    notes: r.notes,
    paymentMethod: r.payment_method || '',
    entryDate: r.entry_date,
    createdAt: r.created_at
  });
  if (withTotal) {
    const total = Number(db.prepare('SELECT COUNT(*) AS c FROM ledger_entries WHERE customer_id = ?').get(customerId)?.c || 0);
    const items = db.prepare(`
      SELECT * FROM ledger_entries WHERE customer_id = ? ORDER BY id DESC LIMIT ? OFFSET ?
    `).all(customerId, limit, offset).map(mapEntry);
    return { items, total };
  }
  return db.prepare(`
    SELECT * FROM ledger_entries WHERE customer_id = ? ORDER BY id DESC LIMIT ?
  `).all(customerId, limit).map(mapEntry);
}

export function getCustomerSummary(customerId) {
  const db = getDb();
  const customer = getCustomer(customerId);
  if (!customer) throw new Error('Customer not found');
  const totals = db.prepare(`SELECT COALESCE(SUM(total_paise), 0) AS sales, COUNT(*) AS invoices FROM invoices WHERE customer_id = ?`).get(customerId);
  const paid = db.prepare(`SELECT COALESCE(SUM(amount_paise), 0) AS paid FROM payments WHERE customer_id = ?`).get(customerId);
  const profit = db.prepare(`SELECT COALESCE(SUM(ii.amount_paise - (ii.quantity * CASE WHEN ii.purchase_cost_paise > 0 THEN ii.purchase_cost_paise ELSE COALESCE(p.purchase_cost_paise, 0) END)), 0) AS profit FROM invoice_items ii JOIN invoices i ON i.id = ii.invoice_id LEFT JOIN products p ON p.id = ii.product_id WHERE i.customer_id = ?`).get(customerId);
  return { totalSales: fromPaise(totals.sales), totalPaid: fromPaise(paid.paid), outstanding: customer.outstanding, totalInvoices: Number(totals.invoices) || 0, totalProfit: fromPaise(profit.profit) };
}

/** Collect payment against outstanding (independent of a new sale). */
export function collectPayment(data) {
  const db = getDb();
  const customer = getCustomer(data.customerId);
  if (!customer) throw new Error('Customer not found');
  const amountPaise = toPaise(data.amount);
  if (amountPaise <= 0) throw new Error('Payment amount must be positive');

  return db.transaction(() => {
    const cust = db.prepare('SELECT * FROM customers WHERE id = ?').get(data.customerId);
    let outstanding = cust.outstanding_paise || 0;
    let advance = cust.advance_paise || 0;
    let applied = Math.min(amountPaise, outstanding);
    let toAdvance = amountPaise - applied;
    outstanding -= applied;
    advance += toAdvance;

    db.prepare(`UPDATE customers SET outstanding_paise=?, advance_paise=?, updated_at=datetime('now') WHERE id=?`)
      .run(outstanding, advance, data.customerId);

    const pay = db.prepare(`
      INSERT INTO payments (customer_id, amount_paise, payment_type, notes, payment_date)
      VALUES (?, ?, 'receipt', ?, datetime('now'))
    `).run(data.customerId, amountPaise, data.notes || 'Payment collection');

    db.prepare(`
      INSERT INTO ledger_entries (customer_id, entry_type, amount_paise, balance_after_paise, reference_type, reference_id, notes)
      VALUES (?, 'payment', ?, ?, 'payment', ?, ?)
    `).run(data.customerId, -amountPaise, outstanding, pay.lastInsertRowid, data.notes || 'Payment received');

    return {
      paymentId: pay.lastInsertRowid,
      applied: fromPaise(applied),
      advanceAdded: fromPaise(toAdvance),
      outstanding: fromPaise(outstanding),
      advance: fromPaise(advance)
    };
  })();
}
