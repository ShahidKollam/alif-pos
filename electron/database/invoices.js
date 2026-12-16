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
    priorOutstanding: row.prior_outstanding_paise == null ? null : fromPaise(row.prior_outstanding_paise),
    priorAdvance: row.prior_advance_paise == null ? null : fromPaise(row.prior_advance_paise),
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

  // Existing installs used separate wholesale/retail sequences. Seed the new shared
  // sequence from their highest value so the first prefix-free number stays unique.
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
  const db = getDb();
  const sourceItems = Array.isArray(data.items) ? data.items : [];
  if (data.billingMode && !['wholesale', 'retail', 'auto'].includes(data.billingMode)) throw new Error('Invalid billing mode');

  const validatedItems = [];
  const validatedReturns = [];
  let subtotalPaise = 0;
  let retailCount = 0;
  let wholesaleCount = 0;
  for (const item of sourceItems) {
    const product = db.prepare('SELECT * FROM products WHERE id = ? AND is_active = 1').get(item.productId);
    if (!product) throw new Error(`Product not found or inactive: ${item.productName || item.productId}`);
    if (item.quantity <= 0) throw new Error(`Invalid quantity for ${product.name}`);
    const lineMode = item.priceMode === 'retail' ? 'retail' : 'wholesale';
    if (lineMode === 'retail') retailCount += 1;
    else wholesaleCount += 1;
    let unitPricePaise = lineMode === 'wholesale'
      ? product.wholesale_price_paise
      : product.retail_price_paise;
    if (item.unitPrice != null && item.unitPrice !== '' && !Number.isNaN(Number(item.unitPrice))) {
      unitPricePaise = Math.round(Number(item.unitPrice) * 100);
    }
    const amountPaise = Math.round(unitPricePaise * item.quantity);
    subtotalPaise += amountPaise;
    validatedItems.push({
      productId: product.id,
      productName: product.name,
      quantity: item.quantity,
      unitPricePaise,
      amountPaise,
      wholesalePricePaise: product.wholesale_price_paise,
      retailPricePaise: product.retail_price_paise,
      purchaseCostPaise: product.purchase_cost_paise,
      priceMode: lineMode,
      verified: item.verified ? 1 : 0
    });
  }
  let returnPaise = 0;
  for (const item of (Array.isArray(data.returnItems) ? data.returnItems : [])) {
    const quantity = Number(item.quantity) || 0;
    if (quantity <= 0) continue;
    const product = db.prepare('SELECT * FROM products WHERE id = ? AND is_active = 1').get(item.productId);
    if (!product) throw new Error(`Returned product not found or inactive: ${item.productName || item.productId}`);
    let unitPricePaise = item.unitPrice != null && item.unitPrice !== '' && !Number.isNaN(Number(item.unitPrice)) ? Math.round(Number(item.unitPrice) * 100) : (data.billingMode === 'retail' ? product.retail_price_paise : product.wholesale_price_paise);
    if (unitPricePaise < 0) throw new Error(`Invalid return rate for ${product.name}`);
    const amountPaise = Math.round(unitPricePaise * quantity);
    returnPaise += amountPaise;
    validatedReturns.push({ productId: product.id, productName: product.name, quantity, unitPricePaise, amountPaise });
  }
  if (!data.billingMode || data.billingMode === 'auto') {
    data.billingMode = retailCount > 0 && wholesaleCount === 0 ? 'retail' : 'wholesale';
  }

  const discountPaise = toPaise(data.discount || 0);
  if (discountPaise < 0 || discountPaise > subtotalPaise) throw new Error('Invalid discount amount');
  // Round the sale total after discount, before applying returns. A return must
  // not change the round-off amount.
  const saleAfterDiscountPaise = Math.max(0, subtotalPaise - discountPaise);
  const roundedSalePaise = Math.round(saleAfterDiscountPaise / 100) * 100;
  const totalPaise = Math.max(0, roundedSalePaise - returnPaise);
  const amountReceivedPaise = toPaise(data.amountReceived || 0);
  if (amountReceivedPaise < 0) throw new Error('Amount received cannot be negative');
  if (!validatedItems.length && (!data.customerId || amountReceivedPaise <= 0)) {
    throw new Error('A payment-only bill requires a customer and a payment amount');
  }
  const balanceDuePaise = Math.max(0, totalPaise - amountReceivedPaise);
  const excessPaise = Math.max(0, amountReceivedPaise - totalPaise);
  const asAdvance = !!data.treatExcessAsAdvance;
  const invoiceDate = data.invoiceDate || new Date().toISOString().slice(0, 19).replace('T', ' ');
  const customerName = data.customerId ? (data.customerName?.trim() || null) : 'Walk-in';
  const existingId = data.invoiceId ? Number(data.invoiceId) : null;

  return db.transaction(() => {
    const insertItem = db.prepare(`
      INSERT INTO invoice_items (invoice_id, product_id, product_name, quantity, unit_price_paise, amount_paise, wholesale_price_paise, retail_price_paise, verified, purchase_cost_paise)
      VALUES (?,?,?,?,?,?,?,?,?,?)
    `);
    const updateStock = db.prepare(`UPDATE products SET current_stock = current_stock - ?, updated_at = datetime('now') WHERE id = ?`);
    const insertMovement = db.prepare(`
      INSERT INTO stock_movements (product_id, movement_type, quantity, reference_type, reference_id, notes)
      VALUES (?,?,?,?,?,?)
    `);
    const insertReturn = db.prepare('INSERT INTO invoice_return_lines (invoice_id, product_id, product_name, quantity, unit_price_paise, amount_paise) VALUES (?,?,?,?,?,?)');

    if (existingId) {
      const existing = db.prepare('SELECT * FROM invoices WHERE id = ?').get(existingId);
      if (!existing) throw new Error('Invoice not found');
      if (Number(existing.customer_id || 0) !== Number(data.customerId || 0)) {
        throw new Error('Changing the customer on a saved invoice is not supported. Create a new bill instead.');
      }
      const returnCount = db.prepare('SELECT COUNT(*) AS count FROM invoice_returns WHERE source_invoice_id = ?').get(existingId)?.count || 0;
      if (returnCount) throw new Error('This bill has saved returns and cannot be edited. Create a new bill for further sales.');
      const invoiceNumber = existing.invoice_number;
      const oldItems = db.prepare('SELECT * FROM invoice_items WHERE invoice_id = ?').all(existingId);
      for (const oi of oldItems) {
        db.prepare(`UPDATE products SET current_stock = current_stock + ?, updated_at = datetime('now') WHERE id = ?`).run(oi.quantity, oi.product_id);
        insertMovement.run(oi.product_id, 'adjustment', oi.quantity, 'invoice', existingId, `Reverse before update ${invoiceNumber}`);
      }
      const oldReturns = db.prepare('SELECT * FROM invoice_return_lines WHERE invoice_id = ?').all(existingId);
      for (const oldReturn of oldReturns) db.prepare("UPDATE products SET current_stock = current_stock - ?, updated_at = datetime('now') WHERE id = ?").run(oldReturn.quantity, oldReturn.product_id);
      db.prepare('DELETE FROM invoice_return_lines WHERE invoice_id = ?').run(existingId);
      db.prepare('DELETE FROM invoice_items WHERE invoice_id = ?').run(existingId);
      db.prepare(`DELETE FROM stock_movements WHERE reference_type = 'invoice' AND reference_id = ? AND movement_type = 'sale'`).run(existingId);

      db.prepare(`
        UPDATE invoices SET
          invoice_date = ?, customer_id = ?, customer_name = ?,
          subtotal_paise = ?, discount_paise = ?, total_paise = ?, return_credit_paise = ?,
          amount_received_paise = ?, balance_due_paise = ?, notes = ?,
          billing_mode = ?
        WHERE id = ?
      `).run(
        invoiceDate,
        data.customerId || null,
        customerName,
        subtotalPaise, discountPaise, totalPaise, returnPaise, amountReceivedPaise, balanceDuePaise,
        data.notes || null,
        data.billingMode,
        existingId
      );

      for (const item of validatedItems) {
        insertItem.run(existingId, item.productId, item.productName, item.quantity, item.unitPricePaise, item.amountPaise, item.wholesalePricePaise, item.retailPricePaise, item.verified, item.purchaseCostPaise);
        updateStock.run(item.quantity, item.productId);
        insertMovement.run(item.productId, 'sale', -item.quantity, 'invoice', existingId, `Sale ${invoiceNumber}`);
      }
      for (const item of validatedReturns) { insertReturn.run(existingId, item.productId, item.productName, item.quantity, item.unitPricePaise, item.amountPaise); db.prepare("UPDATE products SET current_stock = current_stock + ?, updated_at = datetime('now') WHERE id = ?").run(item.quantity, item.productId); insertMovement.run(item.productId, 'return', item.quantity, 'invoice', existingId, `Return on ${invoiceNumber}`); }

      // Reconcile only this invoice's change. Do not rebuild the customer's
      // account from scratch: later receipts and historical entries must stay.
      let customerOutstandingPaise = null;
      let customerAdvancePaise = null;
      if (existing.customer_id) {
        const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(existing.customer_id);
        if (customer) {
          let outstanding = Number(customer.outstanding_paise) || 0;
          let advance = Number(customer.advance_paise) || 0;
          const saleDelta = totalPaise - (Number(existing.total_paise) || 0);
          const paymentDelta = amountReceivedPaise - (Number(existing.amount_received_paise) || 0);
          let invoiceAdvanceCreatedPaise = Number(existing.advance_created_paise) || 0;
          // Older invoices predate the explicit snapshot. Their own advance is
          // still recoverable from the saved invoice totals when available.
          if (!invoiceAdvanceCreatedPaise && existing.prior_outstanding_paise != null) {
            const coveredBeforeAdvance = (Number(existing.prior_outstanding_paise) || 0)
              + (Number(existing.total_paise) || 0)
              - (Number(existing.advance_applied_paise) || 0);
            invoiceAdvanceCreatedPaise = Math.max(0, (Number(existing.amount_received_paise) || 0) - coveredBeforeAdvance);
          }

          if (saleDelta) {
            outstanding += saleDelta;
            if (outstanding < 0) { advance += -outstanding; outstanding = 0; }
            db.prepare(`INSERT INTO ledger_entries (customer_id, entry_type, amount_paise, balance_after_paise, reference_type, reference_id, notes)
              VALUES (?, 'sale_adjustment', ?, ?, 'invoice', ?, ?)`)
              .run(existing.customer_id, saleDelta, outstanding, existingId, `Invoice update ${invoiceNumber}`);
          }
          if (paymentDelta) {
            if (paymentDelta > 0) {
              const applied = Math.min(paymentDelta, outstanding);
              outstanding -= applied;
              const created = paymentDelta - applied;
              advance += created;
              invoiceAdvanceCreatedPaise += created;
            } else {
              // First reverse only advance created by this invoice. Any
              // remaining reduction restores this invoice's outstanding due.
              const reverseAdvance = Math.min(-paymentDelta, invoiceAdvanceCreatedPaise, advance);
              advance -= reverseAdvance;
              invoiceAdvanceCreatedPaise -= reverseAdvance;
              outstanding += -paymentDelta - reverseAdvance;
            }
            db.prepare(`INSERT INTO payments (customer_id, invoice_id, amount_paise, payment_type, notes)
              VALUES (?, ?, ?, ?, ?)`)
              .run(existing.customer_id, existingId, paymentDelta, data.paymentMethod || 'cash', `Payment adjustment for ${invoiceNumber}`);
            db.prepare(`INSERT INTO ledger_entries (customer_id, entry_type, amount_paise, balance_after_paise, reference_type, reference_id, notes, payment_method)
              VALUES (?, 'payment_adjustment', ?, ?, 'invoice', ?, ?, ?)`)
              .run(existing.customer_id, -paymentDelta, outstanding, existingId, `Payment adjustment ${invoiceNumber}`, data.paymentMethod || 'cash');
          }
          db.prepare('UPDATE customers SET outstanding_paise = ?, advance_paise = ?, updated_at = datetime(\'now\') WHERE id = ?')
            .run(outstanding, advance, existing.customer_id);
          db.prepare('UPDATE invoices SET advance_created_paise = ? WHERE id = ?')
            .run(invoiceAdvanceCreatedPaise, existingId);
          customerOutstandingPaise = outstanding;
          customerAdvancePaise = advance;
        }
      }

      return {
        id: existingId,
        invoiceNumber,
        invoiceDate,
        total: fromPaise(totalPaise),
        balanceDue: fromPaise(balanceDuePaise),
        updated: true,
        priorOutstanding: existing.prior_outstanding_paise == null ? null : fromPaise(existing.prior_outstanding_paise),
        priorAdvance: existing.prior_advance_paise == null ? null : fromPaise(existing.prior_advance_paise),
        customerOutstanding: customerOutstandingPaise == null ? undefined : fromPaise(customerOutstandingPaise),
        customerAdvance: customerAdvancePaise == null ? undefined : fromPaise(customerAdvancePaise)
      };
    }

    const invoiceNumber = allocateInvoiceNumber(db, data.billingMode, invoiceDate);
    const priorCustomer = data.customerId
      ? db.prepare('SELECT outstanding_paise, advance_paise FROM customers WHERE id = ?').get(data.customerId)
      : null;
    const priorOutstandingPaise = Number(priorCustomer?.outstanding_paise || 0);
    const priorAdvancePaise = Number(priorCustomer?.advance_paise || 0);

    const invResult = db.prepare(`
      INSERT INTO invoices (
        invoice_number, invoice_date, billing_mode, customer_id, customer_name,
        subtotal_paise, discount_paise, total_paise, return_credit_paise, amount_received_paise, balance_due_paise, prior_outstanding_paise, prior_advance_paise, notes, is_demo
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    `).run(
      invoiceNumber,
      invoiceDate,
      data.billingMode,
      data.customerId || null,
      customerName,
      subtotalPaise, discountPaise, totalPaise, returnPaise, amountReceivedPaise, balanceDuePaise, priorOutstandingPaise, priorAdvancePaise,
      data.notes || null,
      data.isDemo ? 1 : 0
    );
    const invoiceId = invResult.lastInsertRowid;

    for (const item of validatedItems) {
      insertItem.run(invoiceId, item.productId, item.productName, item.quantity, item.unitPricePaise, item.amountPaise, item.wholesalePricePaise, item.retailPricePaise, item.verified, item.purchaseCostPaise);
      updateStock.run(item.quantity, item.productId);
      insertMovement.run(item.productId, 'sale', -item.quantity, 'invoice', invoiceId, `Sale ${invoiceNumber}`);
    }
    for (const item of validatedReturns) { insertReturn.run(invoiceId, item.productId, item.productName, item.quantity, item.unitPricePaise, item.amountPaise); db.prepare("UPDATE products SET current_stock = current_stock + ?, updated_at = datetime('now') WHERE id = ?").run(item.quantity, item.productId); insertMovement.run(item.productId, 'return', item.quantity, 'invoice', invoiceId, `Return on ${invoiceNumber}`); }

    let customerOutstandingPaise = null;
    let customerAdvancePaise = null;
    let appliedAdvancePaise = 0;
    let advanceCreatedPaise = 0;

    if (data.customerId) {
      const cust = db.prepare('SELECT * FROM customers WHERE id = ?').get(data.customerId);
      if (cust) {
        let outstanding = cust.outstanding_paise || 0;
        let advance = cust.advance_paise || 0;
        outstanding += totalPaise;
        db.prepare(`
          INSERT INTO ledger_entries (customer_id, entry_type, amount_paise, balance_after_paise, reference_type, reference_id, notes)
          VALUES (?, 'sale', ?, ?, 'invoice', ?, ?)
        `).run(data.customerId, totalPaise, outstanding, invoiceId, `Invoice ${invoiceNumber}`);
        if (data.applyAdvance && advance > 0 && outstanding > 0) {
          const useAdv = Math.min(advance, outstanding);
          appliedAdvancePaise = useAdv;
          advance -= useAdv;
          outstanding -= useAdv;
          db.prepare(`
            INSERT INTO ledger_entries (customer_id, entry_type, amount_paise, balance_after_paise, reference_type, reference_id, notes)
            VALUES (?, 'advance_applied', ?, ?, 'invoice', ?, ?)
          `).run(data.customerId, -useAdv, outstanding, invoiceId, `Advance applied ${invoiceNumber}`);
        }
        if (amountReceivedPaise > 0) {
          const payAgainst = Math.min(amountReceivedPaise, outstanding);
          const excess = amountReceivedPaise - payAgainst;
          outstanding -= payAgainst;
          if (excess > 0 && asAdvance) {
            advance += excess;
            advanceCreatedPaise += excess;
            db.prepare(`
              INSERT INTO ledger_entries (customer_id, entry_type, amount_paise, balance_after_paise, reference_type, reference_id, notes)
              VALUES (?, 'advance', ?, ?, 'invoice', ?, ?)
            `).run(data.customerId, excess, outstanding, invoiceId, `Advance from ${invoiceNumber}`);
          }
          try {
            db.prepare(`
              INSERT INTO payments (customer_id, invoice_id, amount_paise, payment_type, notes)
              VALUES (?, ?, ?, ?, ?)
            `).run(data.customerId, invoiceId, amountReceivedPaise, data.paymentMethod || 'cash', `Payment for ${invoiceNumber}`);
          } catch (_) { }
          db.prepare(`
            INSERT INTO ledger_entries (customer_id, entry_type, amount_paise, balance_after_paise, reference_type, reference_id, notes, payment_method)
            VALUES (?, 'payment', ?, ?, 'invoice', ?, ?, ?)
          `).run(data.customerId, -amountReceivedPaise, outstanding, invoiceId, `Payment ${invoiceNumber}`, data.paymentMethod || 'cash');
        }
        db.prepare(`UPDATE customers SET outstanding_paise=?, advance_paise=?, updated_at=datetime('now') WHERE id=?`)
          .run(outstanding, advance, data.customerId);
        db.prepare('UPDATE invoices SET advance_applied_paise = ?, advance_created_paise = ? WHERE id = ?').run(appliedAdvancePaise, advanceCreatedPaise, invoiceId);
        customerOutstandingPaise = outstanding;
        customerAdvancePaise = advance;
      }
    }

    return {
      id: invoiceId,
      invoiceNumber,
      invoiceDate,
      total: fromPaise(totalPaise),
      balanceDue: fromPaise(balanceDuePaise),
      updated: false,
      priorOutstanding: fromPaise(priorOutstandingPaise),
      priorAdvance: fromPaise(priorAdvancePaise),
      customerOutstanding: customerOutstandingPaise != null ? fromPaise(customerOutstandingPaise) : undefined,
      customerAdvance: customerAdvancePaise != null ? fromPaise(customerAdvancePaise) : undefined
    };
  })();
}

export function getInvoice(id) {
  const db = getDb();
  const row = db.prepare('SELECT * FROM invoices WHERE id = ?').get(id);
  if (!row) return null;
  const items = db.prepare(`
    SELECT ii.*, p.category AS product_category
    FROM invoice_items ii
    LEFT JOIN products p ON p.id = ii.product_id
    WHERE ii.invoice_id = ?
  `).all(id).map((it) => ({
    id: it.id,
    productId: it.product_id,
    productName: it.product_name,
    category: (it.product_category && String(it.product_category).trim()) || null,
    quantity: it.quantity,
    unitPrice: fromPaise(it.unit_price_paise),
    amount: fromPaise(it.amount_paise),
    wholesalePrice: fromPaise(it.wholesale_price_paise),
    retailPrice: fromPaise(it.retail_price_paise),
    verified: !!it.verified,
    returnedQty: Number(db.prepare(`
      SELECT COALESCE(SUM(iri.quantity), 0) AS quantity
      FROM invoice_return_items iri JOIN invoice_returns ir ON ir.id = iri.return_id
      WHERE ir.source_invoice_id = ? AND iri.invoice_item_id = ?
    `).get(id, it.id)?.quantity || 0)
  }));
  const returnItems = db.prepare('SELECT * FROM invoice_return_lines WHERE invoice_id = ?').all(id).map((it) => ({ productId: it.product_id, productName: it.product_name, quantity: it.quantity, unitPrice: fromPaise(it.unit_price_paise), amount: fromPaise(it.amount_paise) }));
  return { ...mapInvoice(row), items, returnItems };
}

export function getInvoiceByNumber(invoiceNumber) {
  const db = getDb();
  const num = String(invoiceNumber || '').trim();
  if (!num) return null;
  let row = db.prepare(
    'SELECT * FROM invoices WHERE lower(invoice_number) = lower(?) ORDER BY created_at DESC LIMIT 1'
  ).get(num);
  if (!row) {
    row = db.prepare(
      'SELECT * FROM invoices WHERE invoice_number LIKE ? ORDER BY created_at DESC LIMIT 1'
    ).get(`%${num}%`);
  }
  if (!row) return null;
  return getInvoice(row.id);
}

export function listInvoices(filters = {}) {
  const db = getDb();
  let whereSql = ' FROM invoices WHERE 1=1';
  const params = [];
  if (filters.mode) { whereSql += ' AND billing_mode = ?'; params.push(filters.mode); }
  if (filters.customerId) { whereSql += ' AND customer_id = ?'; params.push(Number(filters.customerId)); }
  // Dedicated customer name filter (Sales History customer box)
  const customerQ = String(filters.customerSearch || filters.customer || '').trim();
  if (customerQ) {
    whereSql += ' AND customer_name LIKE ?';
    params.push(`%${customerQ}%`);
  }

  // Invoice number OR product on the bill (not customer)
  const searchQ = String(filters.search || '').trim();
  if (searchQ) {
    whereSql += ` AND (invoice_number LIKE ? OR id IN (
      SELECT invoice_id FROM invoice_items WHERE product_name LIKE ?
    ))`;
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

  // Pagination: when limit is provided return { items, total }
  if (filters.limit != null) {
    const limit = Math.max(1, Math.min(500, Number(filters.limit) || 50));
    const offset = Math.max(0, Number(filters.offset) || 0);
    const total = Number(db.prepare(`SELECT COUNT(*) AS c${whereSql}`).get(...params)?.c || 0);
    const items = db.prepare(`SELECT *${whereSql}${orderSql} LIMIT ? OFFSET ?`).all(...params, ...orderParams, limit, offset).map(mapInvoice);
    return { items, total };
  }

  // Default: keep previous behaviour (cap at 300)
  const sql = `SELECT *${whereSql}${orderSql} LIMIT 300`;
  return db.prepare(sql).all(...params, ...orderParams).map(mapInvoice);
}

export function getReturnableInvoice(id) {
  const invoice = getInvoice(id);
  if (!invoice) return null;
  const db = getDb();
  const returned = db.prepare(`
    SELECT iri.invoice_item_id, COALESCE(SUM(iri.quantity), 0) AS quantity
    FROM invoice_return_items iri
    JOIN invoice_returns ir ON ir.id = iri.return_id
    WHERE ir.source_invoice_id = ? GROUP BY iri.invoice_item_id
  `).all(id);
  const returnedByItem = new Map(returned.map((r) => [Number(r.invoice_item_id), Number(r.quantity) || 0]));
  return {
    ...invoice,
    items: invoice.items.map((item) => ({ ...item, returnedQty: returnedByItem.get(Number(item.id)) || 0 }))
  };
}

export function searchReturnableInvoices(filters = {}) {
  const db = getDb();
  const q = String(filters.search || '').trim();
  let sql = `SELECT DISTINCT i.* FROM invoices i
    LEFT JOIN invoice_items ii ON ii.invoice_id = i.id
    WHERE 1=1`;
  const params = [];
  if (filters.customerId) { sql += ' AND i.customer_id = ?'; params.push(Number(filters.customerId)); }
  if (q) {
    const like = `%${q}%`;
    sql += ` AND (i.invoice_number LIKE ? OR i.customer_name LIKE ? OR ii.product_name LIKE ?)
      ORDER BY CASE WHEN i.invoice_number LIKE ? THEN 0 WHEN i.customer_name LIKE ? THEN 1 ELSE 2 END, i.created_at DESC LIMIT 300`;
    params.push(like, like, like, like, like);
  } else sql += ' ORDER BY i.created_at DESC LIMIT 300';
  return db.prepare(sql).all(...params).map(mapInvoice);
}

export function saveReturn(data) {
  const db = getDb();
  const invoiceId = Number(data?.invoiceId);
  const customerId = Number(data?.customerId);
  if (!invoiceId || !customerId || !Array.isArray(data?.items) || !data.items.length) throw new Error('A customer and returned items are required');
  return db.transaction(() => {
    const invoice = db.prepare('SELECT * FROM invoices WHERE id = ? AND customer_id = ?').get(invoiceId, customerId);
    if (!invoice) throw new Error('Bill not found for this customer');
    const validated = [];
    let totalPaise = 0;
    for (const requested of data.items) {
      const qty = Number(requested.quantity) || 0;
      if (qty <= 0) continue;
      const item = db.prepare('SELECT * FROM invoice_items WHERE id = ? AND invoice_id = ?').get(Number(requested.invoiceItemId), invoiceId);
      if (!item) throw new Error('Returned item no longer exists on this bill');
      const used = db.prepare('SELECT COALESCE(SUM(iri.quantity), 0) AS quantity FROM invoice_return_items iri JOIN invoice_returns ir ON ir.id = iri.return_id WHERE ir.source_invoice_id = ? AND iri.invoice_item_id = ?').get(invoiceId, item.id).quantity || 0;
      if (qty > Number(item.quantity) - Number(used)) throw new Error(`Return quantity exceeds sold quantity for ${item.product_name}`);
      const amountPaise = Math.round(item.unit_price_paise * qty);
      totalPaise += amountPaise;
      validated.push({ item, qty, amountPaise });
    }
    if (!validated.length) throw new Error('Enter at least one return quantity');
    const ret = db.prepare('INSERT INTO invoice_returns (source_invoice_id, customer_id, total_paise, notes) VALUES (?,?,?,?)').run(invoiceId, customerId, totalPaise, data.notes || `Return from ${invoice.invoice_number}`);
    const returnId = ret.lastInsertRowid;
    db.prepare('UPDATE invoices SET return_credit_paise = COALESCE(return_credit_paise, 0) + ? WHERE id = ?').run(totalPaise, invoiceId);
    for (const entry of validated) {
      db.prepare('INSERT INTO invoice_return_items (return_id, invoice_item_id, product_id, quantity, unit_price_paise, amount_paise) VALUES (?,?,?,?,?,?)').run(returnId, entry.item.id, entry.item.product_id, entry.qty, entry.item.unit_price_paise, entry.amountPaise);
      db.prepare("UPDATE products SET current_stock = current_stock + ?, updated_at = datetime('now') WHERE id = ?").run(entry.qty, entry.item.product_id);
      db.prepare("INSERT INTO stock_movements (product_id, movement_type, quantity, reference_type, reference_id, notes) VALUES (?, 'return', ?, 'return', ?, ?)").run(entry.item.product_id, entry.qty, returnId, `Return from ${invoice.invoice_number}`);
    }
    const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(customerId);
    const advance = (customer.advance_paise || 0) + totalPaise;
    db.prepare("UPDATE customers SET advance_paise = ?, updated_at = datetime('now') WHERE id = ?").run(advance, customerId);
    db.prepare("INSERT INTO ledger_entries (customer_id, entry_type, amount_paise, balance_after_paise, reference_type, reference_id, notes) VALUES (?, 'return_credit', ?, ?, 'return', ?, ?)").run(customerId, totalPaise, customer.outstanding_paise || 0, returnId, `Return credit from ${invoice.invoice_number}`);
    return { id: returnId, customerId, amount: fromPaise(totalPaise), customerAdvance: fromPaise(advance) };
  })();
}
