import { useState, useEffect, useCallback, useRef } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import PageToolbar from '../components/PageToolbar';
import { api } from '../utils/api';
import { useTableKeyboardNav } from '../utils/useTableKeyboardNav';

const PAGE_SIZE = 50;

export default function Stock({ showToast }) {
  const [rows, setRows] = useState([]);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [lowOnly, setLowOnly] = useState(false);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [adjust, setAdjust] = useState(null);
  const [qty, setQty] = useState('');
  const [notes, setNotes] = useState('');
  const debounceRef = useRef(null);
  const searchInputRef = useRef(null);
  const tableBodyRef = useRef(null);

  useEffect(() => {
    const id = requestAnimationFrame(() => {
      searchInputRef.current?.focus?.();
      searchInputRef.current?.select?.();
    });
    return () => cancelAnimationFrame(id);
  }, []);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(0);
    }, 280);
    return () => { if (debounceRef.current) clearTimeout(debounceRef.current); };
  }, [search]);

  useEffect(() => { setPage(0); }, [lowOnly]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await api.stock.list({
        search: debouncedSearch || undefined,
        lowOnly,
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
    } catch (e) { showToast(e.message, 'error'); }
    finally { setLoading(false); }
  }, [debouncedSearch, lowOnly, page, showToast]);

  useEffect(() => { load(); }, [load]);

  const doAdjust = async () => {
    const n = Number(qty);
    if (!Number.isFinite(n) || n === 0) { showToast('Enter a non-zero quantity', 'error'); return; }
    try {
      await api.stock.adjust({ productId: adjust.id, quantityChange: n, notes });
      showToast('Stock adjusted', 'success');
      setAdjust(null); setQty(''); setNotes('');
      load();
    } catch (e) { showToast(e.message, 'error'); }
  };

  const activateRow = useCallback((rowIdx) => {
    const r = rows[rowIdx];
    if (!r) return;
    setAdjust(r);
    setQty('');
    setNotes('');
  }, [rows]);

  const { rowIndex, actionIndex, rowClassName, actionClassName } = useTableKeyboardNav({
    rowCount: rows.length,
    actionCount: 1,
    enabled: !adjust,
    onActivate: activateRow,
    searchRef: searchInputRef,
    tableBodyRef
  });

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const from = total === 0 ? 0 : page * PAGE_SIZE + 1;
  const to = Math.min(total, (page + 1) * PAGE_SIZE);

  return (
    <div className="flex flex-col h-full">
      <PageToolbar title="Stock" search={search} onSearchChange={setSearch} searchPlaceholder="Search products…" searchInputRef={searchInputRef}>
        <label className="flex items-center gap-1.5 text-sm text-slate-600">
          <input type="checkbox" checked={lowOnly} onChange={(e) => setLowOnly(e.target.checked)} /> Low stock only
        </label>
      </PageToolbar>
      <div className="flex-1 overflow-auto px-4 pb-4">
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <table className="pos-table">
          <thead>
            <tr>
              <th className="w-12 text-center">#</th>
              <th>Product</th>
              <th className="text-right">Stock</th>
              <th className="text-right">Min</th>
              <th className="w-28"></th>
            </tr>
          </thead>
          <tbody ref={tableBodyRef}>
            {loading ? (
              <tr><td colSpan={5} className="text-center text-slate-400 py-10">Loading stock…</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={5} className="text-center text-slate-400 py-10">No items</td></tr>
            ) : rows.map((r, idx) => (
              <tr key={r.id} data-row-index={idx} className={`${rowClassName(idx)} cursor-default`}>
                <td className="text-center text-slate-500 font-medium">{page * PAGE_SIZE + idx + 1}</td>
                <td className="font-medium text-black">{r.name}{r.isLowStock && <span className="badge badge-amber ml-2">Low</span>}</td>
                <td className="text-right font-semibold">{r.currentStock}</td>
                <td className="text-right text-slate-500">{r.minStockLevel}</td>
                <td><button type="button" className={`btn btn-ghost text-xs py-1 ${actionClassName(idx, 0)}`} onClick={() => { setAdjust(r); setQty(''); setNotes(''); }}>Adjust</button></td>
              </tr>
            ))}
          </tbody>
        </table></div>
      </div>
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
      {adjust && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/40" role="dialog" aria-modal="true" aria-labelledby="stock-adjust-title" onClick={() => setAdjust(null)}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm mx-4 p-5" onClick={(e) => e.stopPropagation()}>
            <h2 id="stock-adjust-title" className="font-semibold mb-1">Adjust stock</h2>
            <p className="text-sm text-slate-500 mb-3">{adjust.name} · current {adjust.currentStock}</p>
            <label className="text-xs text-slate-500">Change (+ increase / − decrease)</label>
            <input type="number" className="field mt-1 mb-2" value={qty} onChange={(e) => setQty(e.target.value)} autoFocus />
            <label className="text-xs text-slate-500">Notes</label>
            <input className="field mt-1 mb-4" value={notes} onChange={(e) => setNotes(e.target.value)} />
            <div className="flex justify-end gap-2">
              <button className="btn btn-primary" onClick={doAdjust}>Apply</button>
              <button className="btn btn-ghost" onClick={() => setAdjust(null)}>Cancel</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
