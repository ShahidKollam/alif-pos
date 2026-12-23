import { useState, useEffect, useLayoutEffect, useCallback, useMemo, useRef } from 'react';
import { Eye, Search, ChevronLeft, ChevronRight } from 'lucide-react';
import DateRangeFilter from '../components/DateRangeFilter';
import { api } from '../utils/api';
import { formatINR } from '../utils/money';
import { rangePreset, dayStart, dayEnd, formatDateTime12 } from '../utils/dateRange';
import { useTableKeyboardNav } from '../utils/useTableKeyboardNav';

const initialRange = rangePreset('month');
const PAGE_SIZE = 50;

export default function Sales({ showToast }) {
  const [rows, setRows] = useState([]);
  const [total, setTotal] = useState(0);
  const [todayTotal, setTodayTotal] = useState(0);
  const [customerSearch, setCustomerSearch] = useState('');
  const [debouncedCustomerSearch, setDebouncedCustomerSearch] = useState('');
  const [customerId, setCustomerId] = useState(null);
  const [customers, setCustomers] = useState([]);
  const [showCustomers, setShowCustomers] = useState(false);
  const [customerHighlight, setCustomerHighlight] = useState(0);
  const customerListRef = useRef(null);
  const customerSearchRef = useRef(null);
  const tableBodyRef = useRef(null);
  const focusRowRef = useRef(null);

  useLayoutEffect(() => {
    const id = requestAnimationFrame(() => {
      customerSearchRef.current?.focus?.();
      customerSearchRef.current?.select?.();
    });
    return () => cancelAnimationFrame(id);
  }, []);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [mode, setMode] = useState('');
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState(null);
  const [datePreset, setDatePreset] = useState(initialRange.id);
  const [fromDate, setFromDate] = useState(initialRange.from);
  const [toDate, setToDate] = useState(initialRange.to);
  const searchDebounceRef = useRef(null);
  const custDebounceRef = useRef(null);
  const editingRef = useRef(null);

  function salesNavigationKeyDown(event) {
    if (event.defaultPrevented) return;
    const target = event.target;
    const root = event.currentTarget;
    // Keep the Sales toolbar sequence explicit; geometric fallback must not
    // send Customer directly to the table.
    if (event.key === 'ArrowDown' && target.matches?.('[data-sales-customer-search]') && (!showCustomers || customerId || customerMatches.length === 0)) {
      event.preventDefault();
      event.stopPropagation();
      root.querySelector('[data-sales-mode]')?.focus();
      return;
    }
    if (event.key === 'ArrowDown' && target.matches?.('[data-sales-mode]')) {
      event.preventDefault();
      event.stopPropagation();
      root.querySelector('.date-preset-btn')?.focus();
      return;
    }
    if (event.key === 'ArrowDown' && target.matches?.('.date-preset-btn')) {
      event.preventDefault();
      event.stopPropagation();
      focusRowRef.current?.(0);
      root.querySelector('[data-row-index="0"] button')?.focus();
      return;
    }
    if (event.key === 'ArrowUp' && target.closest?.('[data-row-index="0"]')) {
      event.preventDefault();
      event.stopPropagation();
      root.querySelector('[data-sales-product-search]')?.focus();
      return;
    }
    const isEditable = target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement;
    if (target.matches?.('.date-preset-btn')) {
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        root.querySelector('[data-sales-product-search]')?.focus();
        return;
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        root.querySelector('[data-sales-mode]')?.focus();
        return;
      }
    }
    if (isEditable && editingRef.current === target) {
      if (event.key === 'Escape') {
        event.preventDefault();
        editingRef.current = null;
        target.blur();
      } else if (event.key === 'Enter' && !(target instanceof HTMLSelectElement)) {
        event.preventDefault();
        editingRef.current = null;
        const controls = Array.from(root.querySelectorAll('input, select, textarea, button')).filter((el) => el.offsetParent !== null && !el.disabled);
        const next = controls[controls.indexOf(target) + 1];
        (next || target).focus();
      }
      return;
    }
    if (isEditable && event.key === 'Enter') {
      event.preventDefault();
      editingRef.current = target;
      target.focus();
      if (target.select) target.select();
      return;
    }
    if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    const controls = Array.from(root.querySelectorAll('input, select, textarea, button')).filter((el) => el.offsetParent !== null && !el.disabled);
    const current = controls.indexOf(target);
    if (current < 0) return;
    const rect = target.getBoundingClientRect();
    const horizontal = event.key === 'ArrowLeft' || event.key === 'ArrowRight';
    const direction = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1;
    const candidates = controls.filter((el, index) => {
      if (index === current) return false;
      const r = el.getBoundingClientRect();
      if (horizontal) return direction > 0 ? r.left >= rect.right - 2 : r.right <= rect.left + 2;
      return direction > 0 ? r.top >= rect.bottom - 2 : r.bottom <= rect.top + 2;
    });
    if (!candidates.length) return;
    const next = candidates.sort((a, b) => {
      const ar = a.getBoundingClientRect();
      const br = b.getBoundingClientRect();
      const aPrimary = horizontal ? Math.abs((direction > 0 ? ar.left - rect.right : rect.left - ar.right)) : Math.abs((direction > 0 ? ar.top - rect.bottom : rect.top - ar.bottom));
      const bPrimary = horizontal ? Math.abs((direction > 0 ? br.left - rect.right : rect.left - br.right)) : Math.abs((direction > 0 ? br.top - rect.bottom : rect.top - br.bottom));
      const aCross = horizontal ? Math.abs(ar.top - rect.top) : Math.abs(ar.left - rect.left);
      const bCross = horizontal ? Math.abs(br.top - rect.top) : Math.abs(br.left - rect.left);
      return (aPrimary + aCross * 0.35) - (bPrimary + bCross * 0.35);
    })[0];
    event.preventDefault();
    next.focus();
  }

  // Register before the shared table navigator so toolbar arrows cannot jump
  // directly into the table. This routing is intentionally scoped to Sales.
  useEffect(() => {
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    searchDebounceRef.current = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(0);
    }, 280);
    return () => { if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current); };
  }, [search]);

  useEffect(() => {
    if (custDebounceRef.current) clearTimeout(custDebounceRef.current);
    custDebounceRef.current = setTimeout(() => {
      setDebouncedCustomerSearch(customerSearch);
      if (!customerId) setPage(0);
    }, 280);
    return () => { if (custDebounceRef.current) clearTimeout(custDebounceRef.current); };
  }, [customerSearch, customerId]);

  useEffect(() => { setPage(0); }, [customerId, mode, fromDate, toDate]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await api.invoices.list({
        customerId: customerId || undefined,
        customerSearch: (!customerId && debouncedCustomerSearch.trim()) ? debouncedCustomerSearch.trim() : undefined,
        search: debouncedSearch.trim() || undefined,
        mode: mode || undefined,
        fromDate: fromDate ? dayStart(fromDate) : undefined,
        toDate: toDate ? dayEnd(toDate) : undefined,
        limit: PAGE_SIZE,
        offset: page * PAGE_SIZE
      });
      if (result && typeof result === 'object' && Array.isArray(result.items)) {
        setRows(result.items);
        setTotal(Number(result.total) || 0);
      } else {
        const list = Array.isArray(result) ? result : [];
        setRows(list);
        setTotal(list.length);
      }
    } catch (e) {
      showToast(e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [debouncedCustomerSearch, customerId, debouncedSearch, mode, fromDate, toDate, page, showToast]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const today = rangePreset('today');
    api.invoices.list({ fromDate: dayStart(today.from), toDate: dayEnd(today.to), limit: 10000, offset: 0 })
      .then((result) => {
        const list = Array.isArray(result) ? result : (result?.items || []);
        setTodayTotal(list.reduce((sum, invoice) => sum + (Number(invoice.total) || 0), 0));
      }).catch(() => setTodayTotal(0));
  }, []);

  useEffect(() => { api.customers.list({ activeOnly: true }).then((r) => setCustomers(Array.isArray(r) ? r : (r?.items || []))).catch(() => {}); }, []);
  const customerMatches = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    return customers.filter((c) => !q || (c.name || '').toLowerCase().includes(q) || (c.phone || '').toLowerCase().includes(q)).slice(0, 20);
  }, [customers, customerSearch]);
  useEffect(() => {
    customerListRef.current?.querySelector(`[data-customer-index="${customerHighlight}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [customerHighlight]);
  useEffect(() => {
    if (!detail) return undefined;
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') { event.preventDefault(); setDetail(null); }
    };
    window.addEventListener('keydown', closeOnEscape, true);
    return () => window.removeEventListener('keydown', closeOnEscape, true);
  }, [detail]);

  useEffect(() => {
    const focusSearch = () => {
      requestAnimationFrame(() => {
        customerSearchRef.current?.focus();
        customerSearchRef.current?.select?.();
      });
    };
    window.addEventListener('alif:focus-sales-customer-search', focusSearch);
    return () => window.removeEventListener('alif:focus-sales-customer-search', focusSearch);
  }, []);

  const open = async (id) => {
    try {
      setDetail({ ...(await api.invoices.get(id)), productSearch: search.trim() });
    } catch (e) {
      showToast(e.message, 'error');
    }
  };

  function onDateChange({ preset, from, to }) {
    setDatePreset(preset);
    setFromDate(from);
    setToDate(to);
  }

  function highlightProductName(name, q) {
    if (!q) return name;
    const lower = (name || '').toLowerCase();
    const idx = lower.indexOf(q.toLowerCase());
    if (idx < 0) return name;
    return (
      <>
        {name.slice(0, idx)}
        <mark className="bg-yellow-200 rounded px-0.5">{name.slice(idx, idx + q.length)}</mark>
        {name.slice(idx + q.length)}
      </>
    );
  }

  useLayoutEffect(() => {
    const routeToolbarArrows = (event) => {
      if (event.defaultPrevented || !event.target.closest?.('.sales-history')) return;
      const root = event.target.closest('.sales-history');
      const target = event.target;
      let next = null;
      if (target.matches?.('[data-sales-customer-search]') && event.key === 'ArrowDown' && editingRef.current !== target) next = root.querySelector('[data-sales-mode]');
      if (target.matches?.('[data-sales-mode]')) {
        if (event.key === 'ArrowDown') next = root.querySelector('.date-preset-btn');
        if (event.key === 'ArrowUp') next = root.querySelector('[data-sales-customer-search]');
      }
      if (target.matches?.('.date-preset-btn')) {
        if (event.key === 'ArrowDown') {
          focusRowRef.current?.(0);
          next = root.querySelector('[data-row-index="0"] button');
        }
        if (event.key === 'ArrowUp') next = root.querySelector('[data-sales-mode]');
      }
      if (!next) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      next.focus();
    };
    window.addEventListener('keydown', routeToolbarArrows, true);
    return () => window.removeEventListener('keydown', routeToolbarArrows, true);
  }, [showCustomers, customerMatches.length, customerId]);

  const activateRow = useCallback((rowIdx) => {
    const r = rows[rowIdx];
    if (r) open(r.id);
  }, [rows]);

  const { rowIndex, actionIndex, rowClassName, actionClassName, focusRow } = useTableKeyboardNav({
    rowCount: rows.length,
    actionCount: 1,
    enabled: !detail,
    onActivate: activateRow,
    searchRef: customerSearchRef,
    tableBodyRef
  });
  focusRowRef.current = focusRow;

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const from = total === 0 ? 0 : page * PAGE_SIZE + 1;
  const to = Math.min(total, (page + 1) * PAGE_SIZE);

  return (
    <div className="sales-history flex flex-col h-full" onKeyDownCapture={salesNavigationKeyDown}>
      <div className="sales-history-toolbar page-toolbar flex-wrap gap-2">
        <h1>Sales History</h1>
        <div className="relative">
          <input
            ref={customerSearchRef}
            data-sales-customer-search
            className="field w-48"
            placeholder="Customer name or mobile…"
            value={customerSearch}
            onChange={(e) => {
              const value = e.target.value;
              const exact = customers.filter((c) => (c.name || '').trim().toLowerCase() === value.trim().toLowerCase());
              setCustomerSearch(value);
              if (value.trim() && exact.length === 1) {
                setCustomerId(exact[0].id);
                setCustomerSearch(exact[0].name);
                setShowCustomers(false);
                return;
              }
              setCustomerId(null);
              setShowCustomers(true);
              setCustomerHighlight(0);
            }}
            // Focusing is navigation-only; Enter activates the search.
            onFocus={() => {}}
            onBlur={() => setTimeout(() => setShowCustomers(false), 150)}
            onKeyDown={(e) => {
              const editing = editingRef.current === e.currentTarget;
              if (e.key === 'ArrowDown' && !editing) {
                e.preventDefault();
                e.stopPropagation();
                e.currentTarget.closest('.sales-history')?.querySelector('[data-sales-mode]')?.focus();
                return;
              }
              if (!editing) return;
              if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && (!showCustomers || customerMatches.length === 0)) {
                e.preventDefault();
                (e.key === 'ArrowDown'
                  ? e.currentTarget.closest('.sales-history')?.querySelector('[data-sales-mode]')
                  : e.currentTarget.closest('.sales-history')?.querySelector('[data-sales-product-search]'))?.focus();
                return;
              }
              if (!showCustomers || customerMatches.length === 0) return;
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setCustomerHighlight((h) => Math.min(customerMatches.length - 1, h + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setCustomerHighlight((h) => Math.max(0, h - 1));
              } else if (e.key === 'Enter' && customerMatches[customerHighlight]) {
                e.preventDefault();
                const c = customerMatches[customerHighlight];
                setCustomerId(c.id);
                setCustomerSearch(c.name);
                setShowCustomers(false);
              }
            }}
          />
          {showCustomers && customerMatches.length > 0 && !customerId && (
            <div ref={customerListRef} className="absolute z-20 top-full left-0 right-0 mt-1 bg-white border border-slate-200 rounded-lg shadow-lg max-h-48 overflow-auto">
              {customerMatches.map((c, i) => (
                <button
                  key={c.id}
                  type="button"
                  data-customer-index={i}
                  className={`w-full text-left px-3 py-2 text-sm border-b border-slate-100 last:border-0 ${
                    i === customerHighlight ? 'bg-blue-50' : 'hover:bg-slate-50'
                  }`}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    setCustomerId(c.id);
                    setCustomerSearch(c.name);
                    setShowCustomers(false);
                  }}
                >
                  <div className="font-medium">{c.name}</div>
                  <div className="text-xs text-slate-500">{c.phone || '—'}</div>
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="relative">
          <Search size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            data-sales-product-search
            className="field pr-8 w-44"
            placeholder="Invoice or product…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <select data-sales-mode className="field w-32" value={mode} onChange={(e) => setMode(e.target.value)} onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); e.currentTarget.closest('.sales-history')?.querySelector('.date-preset-btn')?.focus(); }
          if (e.key === 'ArrowUp') { e.preventDefault(); e.currentTarget.closest('.sales-history')?.querySelector('[data-billing-customer-search], input[placeholder="Customer name or mobile…"]')?.focus(); }
        }}>
          <option value="">All modes</option>
          <option value="wholesale">Wholesale</option>
          <option value="retail">Retail</option>
        </select>
        <DateRangeFilter preset={datePreset} from={fromDate} to={toDate} onChange={onDateChange} />
      </div>

      <div className="flex-1 overflow-auto px-4 pb-4">
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <table className="pos-table">
            <thead>
              <tr>
                <th className="w-12 text-center">#</th>
                <th>Invoice</th>
                <th>Date</th>
                <th>Mode</th>
                <th>Customer</th>
                <th className="text-right">Total</th>
                <th className="text-right">Paid</th>
                <th className="text-right">Balance</th>
                <th className="w-12"></th>
              </tr>
            </thead>
            <tbody ref={tableBodyRef}>
              {loading ? (
                <tr><td colSpan={9} className="text-center text-slate-400 py-10">Loading sales…</td></tr>
              ) : rows.length === 0 ? (
                <tr><td colSpan={9} className="text-center text-slate-400 py-10">No invoices</td></tr>
              ) : rows.map((r, idx) => (
                <tr key={r.id} data-row-index={idx} className={`${rowClassName(idx)} cursor-default`}>
                  <td className="text-center text-slate-500 font-medium">{page * PAGE_SIZE + idx + 1}</td>
                  <td className="font-mono font-medium text-black">{r.invoiceNumber}</td>
                  <td className="text-xs text-slate-500 whitespace-nowrap">{formatDateTime12(r.invoiceDate)}</td>
                  <td>
                    <span className={`badge ${r.billingMode === 'wholesale' ? 'badge-blue' : 'badge-slate'}`}>{r.billingMode}</span>
                  </td>
                  <td>{r.customerName || 'Walk-in'}</td>
                  <td className="text-right font-medium">{formatINR(r.total)}</td>
                  <td className="text-right text-emerald-700">{formatINR(r.amountReceived)}</td>
                  <td className="text-right text-amber-700">{formatINR(r.balanceDue)}</td>
                  <td>
                    <button type="button" className={`p-1 text-slate-400 hover:text-blue-600 ${actionClassName(idx, 0)}`} onClick={() => open(r.id)}>
                      <Eye size={14} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="sales-today-total px-4 py-2 border-t border-slate-200 bg-white">Today’s total sales: {formatINR(todayTotal)}</div>

      {!loading && total > 0 && (
        <div className="flex items-center justify-between px-4 py-2 border-t border-slate-100 bg-white text-sm text-slate-600">
          <span>{from}–{to} of {total}</span>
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

      {detail && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/40" role="dialog" aria-modal="true" aria-labelledby="sale-detail-title" onClick={() => setDetail(null)}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg mx-4 overflow-hidden" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-between items-center px-5 py-3 border-b">
              <div>
                <div id="sale-detail-title" className="font-semibold">{detail.invoiceNumber}</div>
                <div className="text-xs text-slate-500">
                  {formatDateTime12(detail.invoiceDate)} · {detail.billingMode}
                  {detail.customerName ? ` · ${detail.customerName}` : ''}
                </div>
              </div>
              <button type="button" className="btn btn-ghost" onClick={() => setDetail(null)}>Close</button>
            </div>
            <div className="px-5 py-3 max-h-72 overflow-auto">
              <table className="pos-table">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th className="text-right">Qty</th>
                    <th className="text-right">Rate</th>
                    <th className="text-right">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {(detail.items || []).map((it) => (
                    <tr key={it.id}>
                      <td>{highlightProductName(it.productName, detail.productSearch)}</td>
                      <td className="text-right">{it.quantity}</td>
                      <td className="text-right">{formatINR(it.unitPrice)}</td>
                      <td className="text-right font-medium">{formatINR(it.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t text-sm space-y-1">
              <div className="flex justify-between"><span>Bill Amount</span><strong>{formatINR(detail.total)}</strong></div>
              <div className="flex justify-between text-emerald-700"><span>Paid</span><strong>{formatINR(detail.amountReceived)}</strong></div>
              <div className="flex justify-between text-amber-700"><span>Balance</span><strong>{formatINR(detail.balanceDue)}</strong></div>
              {detail.notes ? <div className="text-xs text-slate-500 pt-1">Notes: {detail.notes}</div> : null}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
