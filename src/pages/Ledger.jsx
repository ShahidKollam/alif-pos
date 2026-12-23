import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import DateRangeFilter from '../components/DateRangeFilter';
import { api } from '../utils/api';
import { formatINR } from '../utils/money';
import { rangePreset, isInRange, formatDateTime12 } from '../utils/dateRange';
import { useTableKeyboardNav } from '../utils/useTableKeyboardNav';

const PAGE_SIZE = 50;

/**
 * Customer Ledger — view only.
 * Record payment lives on Customers (Receive payment / F9).
 */
export default function Ledger({ showToast }) {
  const [customers, setCustomers] = useState([]);
  const [customerId, setCustomerId] = useState('');
  const [customerQuery, setCustomerQuery] = useState('');
  const [showCustList, setShowCustList] = useState(false);
  const [custHighlight, setCustHighlight] = useState(0);
  const [entries, setEntries] = useState([]);
  const [totalEntries, setTotalEntries] = useState(0);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(false);
  const [customer, setCustomer] = useState(null);
  const [summary, setSummary] = useState(null);
  const initialRange = rangePreset('all');
  const [datePreset, setDatePreset] = useState(initialRange.id);
  const [fromDate, setFromDate] = useState(initialRange.from);
  const [toDate, setToDate] = useState(initialRange.to);
  const custInputRef = useRef(null);
  const tableBodyRef = useRef(null);
  const editingRef = useRef(null);
  const ledgerRootRef = useRef(null);
  const custListRef = useRef(null);

  useEffect(() => {
    const id = requestAnimationFrame(() => {
      custInputRef.current?.focus?.();
      custInputRef.current?.select?.();
    });
    return () => cancelAnimationFrame(id);
  }, []);

  useEffect(() => {
    api.customers.list({ activeOnly: true }).then((r) => setCustomers(Array.isArray(r) ? r : (r?.items || []))).catch(() => {});
  }, []);

  useEffect(() => { setPage(0); }, [customerId]);

  useEffect(() => {
    if (!customerId) {
      setEntries([]);
      setTotalEntries(0);
      setCustomer(null);
      setSummary(null);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    Promise.all([
      api.customers.get(Number(customerId)),
      api.customers.ledger(Number(customerId), { limit: PAGE_SIZE, offset: page * PAGE_SIZE }),
      api.customers.summary(Number(customerId))
    ])
      .then(([c, led, totals]) => {
        if (cancelled) return;
        setCustomer(c);
        if (led && typeof led === 'object' && Array.isArray(led.items)) {
          setEntries(led.items);
          setTotalEntries(Number(led.total) || 0);
        } else {
          const list = Array.isArray(led) ? led : [];
          setEntries(list);
          setTotalEntries(list.length);
        }
        setSummary(totals);
      })
      .catch((e) => { if (!cancelled) showToast(e.message, 'error'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [customerId, page, showToast]);

  const q = (customerQuery || '').trim().toLowerCase();
  const matches = customers
    .filter((c) => {
      if (!q) return true;
      return (c.name || '').toLowerCase().includes(q) || (c.phone || '').toLowerCase().includes(q);
    })
    .slice(0, 20);

  useEffect(() => {
    if (!showCustList) return;
    custListRef.current?.querySelector(`[data-ledger-customer-index="${custHighlight}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [showCustList, custHighlight]);

  const filteredEntries = useMemo(
    () => entries.filter((e) => isInRange(e.entryDate || e.createdAt || e.date, fromDate || '', toDate || '')),
    [entries, fromDate, toDate]
  );

  function onDateChange({ preset, from, to }) {
    setDatePreset(preset);
    setFromDate(from || '');
    setToDate(to || '');
  }

  function selectCustomer(c) {
    editingRef.current = null;
    if (!c) {
      setCustomerId('');
      setCustomerQuery('');
      setCustomer(null);
      setSummary(null);
      setEntries([]);
      setTotalEntries(0);
      return;
    }
    setCustomerId(String(c.id));
    setCustomerQuery(c.name || '');
    setShowCustList(false);
  }

  const { rowIndex, rowClassName } = useTableKeyboardNav({
    rowCount: filteredEntries.length,
    actionCount: 0,
    enabled: true,
    searchRef: custInputRef,
    tableBodyRef
  });

  const totalPages = Math.max(1, Math.ceil(totalEntries / PAGE_SIZE));
  const from = totalEntries === 0 ? 0 : page * PAGE_SIZE + 1;
  const to = Math.min(totalEntries, (page + 1) * PAGE_SIZE);

  function ledgerKeyDown(event) {
    if (event.defaultPrevented) return;
    const target = event.target;
    if (event.key === 'ArrowUp' && target.closest?.('[data-row-index="0"]')) {
      event.preventDefault();
      event.stopPropagation();
      ledgerRootRef.current?.querySelector('[data-ledger-date] .date-preset-btn')?.focus();
      return;
    }
    if (event.key === 'ArrowLeft' && target.matches?.('[data-ledger-date] .date-preset-btn:first-of-type')) {
      event.preventDefault();
      event.stopPropagation();
      ledgerRootRef.current?.querySelector('input[placeholder="Search customer…"]')?.focus();
      return;
    }
    if ((target instanceof HTMLInputElement || target instanceof HTMLSelectElement) && event.key === 'Enter' && editingRef.current !== target) {
      event.preventDefault();
      editingRef.current = target;
      target.select?.();
    } else if (editingRef.current === target && event.key === 'Escape') {
      event.preventDefault();
      editingRef.current = null;
      target.blur();
    }
  }

  return (
    <div ref={ledgerRootRef} className="customer-ledger flex flex-col h-full" onKeyDownCapture={ledgerKeyDown}>
        <div className="customer-ledger-toolbar page-toolbar">
        <h1>Customer Ledger</h1>
        <div className="relative w-64">
          <input
            ref={custInputRef}
            type="text"
            className="field bg-white w-full"
            placeholder="Search customer…"
            value={customerQuery}
            onChange={(e) => {
              editingRef.current = e.currentTarget;
              setCustomerQuery(e.target.value);
              setCustomerId('');
              setCustomer(null);
              setEntries([]);
              setShowCustList(true);
              setCustHighlight(0);
            }}
            onFocus={() => {}}
            onBlur={() => setTimeout(() => setShowCustList(false), 160)}
            onKeyDown={(e) => {
              if (editingRef.current !== e.currentTarget) {
                if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
                  e.preventDefault();
                  e.currentTarget.closest('.customer-ledger')?.querySelector('[data-ledger-date] .date-preset-btn')?.focus();
                }
                return;
              }
              if (e.key === 'Enter' && !showCustList) {
                e.preventDefault();
                setShowCustList(true);
                setCustHighlight(0);
                return;
              }
              if (!showCustList && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
                setShowCustList(true);
                e.preventDefault();
                return;
              }
              if (!showCustList) return;
              const max = Math.max(0, matches.length - 1);
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setCustHighlight((h) => Math.min(h + 1, max));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setCustHighlight((h) => Math.max(h - 1, 0));
              } else if (e.key === 'Enter') {
                e.preventDefault();
                const c = matches[custHighlight] || matches[0];
                editingRef.current = null;
                if (c) selectCustomer(c);
                else setShowCustList(false);
              } else if (e.key === 'Escape') {
                editingRef.current = null;
                setShowCustList(false);
              }
            }}
          />
          {showCustList && (
            <div ref={custListRef} className="absolute left-0 right-0 top-full mt-1 z-50 bg-white border border-slate-200 rounded-xl shadow-xl max-h-56 overflow-auto">
              {matches.length === 0 ? (
                <div className="px-3 py-2 text-xs text-slate-500">No customers match</div>
              ) : (
                matches.map((c, i) => (
                  <button
                    key={c.id}
                    data-ledger-customer-index={i}
                    type="button"
                    className={`w-full text-left px-3 py-2 text-sm border-b border-slate-50 last:border-0 ${
                      i === custHighlight ? 'bg-blue-100' : 'hover:bg-blue-50'
                    }`}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      selectCustomer(c);
                    }}
                    onMouseEnter={() => setCustHighlight(i)}
                  >
                    <div className="font-medium text-black">{c.name}</div>
                    <div className="text-[11px] text-slate-500">
                      {c.phone || '—'}
                      {c.outstanding > 0 ? ` · Old Balance ${formatINR(c.outstanding)}` : ''}
                      {c.advance > 0 ? ` · Advance ${formatINR(c.advance)}` : ''}
                    </div>
                  </button>
                ))
              )}
            </div>
          )}
        </div>
        {customer && (
          <>
            <span className="badge badge-amber">Old Balance {formatINR(customer.outstanding)}</span>
            <span className="badge badge-green">Advance {formatINR(customer.advance)}</span>
          </>
        )}
      </div>
      {customerId && (
        <div className="px-4 py-2 border-b border-slate-200 bg-white shrink-0 flex flex-wrap items-center gap-2">
          <div data-ledger-date><DateRangeFilter preset={datePreset} from={fromDate} to={toDate} onChange={onDateChange} /></div>
          <span className="text-[11px] text-slate-400 ml-auto">
            {loading ? 'Loading…' : `${filteredEntries.length} entr${filteredEntries.length === 1 ? 'y' : 'ies'} on this page`}
          </span>
        </div>
      )}

      <div className="flex-1 overflow-auto p-4">
        {!customerId ? (
          <div className="text-center text-slate-400 py-16 text-sm">Search and select a customer to view ledger</div>
        ) : loading ? (
          <div className="text-center text-slate-400 py-16 text-sm">Loading ledger…</div>
        ) : (
          <>
          {summary && <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 mb-4">
            {[['Total Sales', formatINR(summary.totalSales), 'text-blue-700'], ['Total Paid', formatINR(summary.totalPaid), 'text-emerald-700'], ['Outstanding', formatINR(summary.outstanding), 'text-amber-700'], ['Total Profit', formatINR(summary.totalProfit), 'text-violet-700'], ['Total Invoices', summary.totalInvoices, 'text-slate-800']].map(([label, value, color]) => <div key={label} className="rounded-xl border border-slate-200 bg-white px-4 py-3"><div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</div><div className={`mt-1 text-xl font-bold tabular-nums ${color}`}>{value}</div></div>)}
          </div>}
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <table className="pos-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Type</th>
                  <th className="text-right num">Amount (₹)</th>
                  <th className="text-right num">Balance (₹)</th>
                  <th>Method</th>
                  <th>Reference</th>
                  <th>Notes</th>
                </tr>
              </thead>
              <tbody ref={tableBodyRef}>
                {filteredEntries.map((e, idx) => (
                  <tr key={e.id} data-row-index={idx} className={`${rowClassName(idx)} cursor-default`}>
                    <td className="text-slate-600 text-xs whitespace-nowrap">
                      {formatDateTime12(e.createdAt || e.entryDate || e.date)}
                    </td>
                    <td className="font-medium text-black capitalize">{(e.entryType || e.type || '—').replace(/_/g, ' ')}</td>
                    <td className="text-right num font-semibold">{formatINR(e.amount)}</td>
                    <td className="text-right num text-slate-600">{formatINR(e.balanceAfter ?? e.balance)}</td>
                    <td className="text-xs font-semibold uppercase text-slate-600">{e.paymentMethod || '—'}</td>
                    <td className="text-xs text-slate-500">{e.reference || e.referenceType || '—'}</td>
                    <td className="text-xs text-slate-500 max-w-[200px] truncate">{e.notes || '—'}</td>
                  </tr>
                ))}
                {!filteredEntries.length && (
                  <tr>
                    <td colSpan={7} className="text-center text-slate-400 py-10">
                      No ledger entries
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          </>
        )}
      </div>

      {customerId && !loading && totalEntries > 0 && (
        <div className="flex items-center justify-between px-4 py-2 border-t border-slate-100 bg-white text-sm text-slate-600">
          <span>{from}–{to} of {totalEntries}</span>
          <div className="flex items-center gap-1">
            <button type="button" disabled={page <= 0} onClick={() => setPage((p) => Math.max(0, p - 1))} className="btn btn-ghost py-1 px-2 disabled:opacity-40">
              <ChevronLeft size={16} /> Prev
            </button>
            <span className="px-2 tabular-nums">Page {page + 1} / {totalPages}</span>
            <button type="button" disabled={page + 1 >= totalPages} onClick={() => setPage((p) => p + 1)} className="btn btn-ghost py-1 px-2 disabled:opacity-40">
              Next <ChevronRight size={16} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
