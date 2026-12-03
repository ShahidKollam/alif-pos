import { getDb, toPaise, fromPaise } from './db.js';

// TEMP minimal restore marker - will be replaced
export function listInvoices(filters = {}) {
  const db = getDb();
  return db.prepare('SELECT * FROM invoices ORDER BY created_at DESC LIMIT 300').all().map((row) => ({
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
  }));
}
