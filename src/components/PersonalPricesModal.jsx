import { useState, useEffect, useCallback, useRef } from 'react';
import { X, Plus, Trash2, Tag } from 'lucide-react';
import { api } from '../utils/api';
import { formatINR } from '../utils/money';

/**
 * Manage personal (customer-specific) product prices from the Customers screen.
 * Billing only *applies* these prices (yellow rate) — add/edit/delete lives here.
 */
export default function PersonalPricesModal({ open, customer, showToast, onClose }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [productQ, setProductQ] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [highlight, setHighlight] = useState(-1);
  const [showSug, setShowSug] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [price, setPrice] = useState('');
  const [saving, setSaving] = useState(false);
  const productInputRef = useRef(null);
  const priceInputRef = useRef(null);
  const suggestionListRef = useRef(null);

  const load = useCallback(async () => {
    if (!customer?.id) return;
    setLoading(true);
    try {
      const list = await api.personalPrices.list({ customerId: customer.id });
      setRows(Array.isArray(list) ? list : []);
    } catch (e) {
      showToast?.(e.message || 'Could not load personal prices', 'error');
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [customer?.id, showToast]);

  useEffect(() => {
    if (!open || !customer?.id) return;
    setProductQ('');
    setSelectedProduct(null);
    setPrice('');
    setSuggestions([]);
    setHighlight(-1);
    setShowSug(false);
    load();
    const t = setTimeout(() => productInputRef.current?.focus(), 50);
    return () => clearTimeout(t);
  }, [open, customer?.id, load]);

  useEffect(() => {
    if (!open || !showSug) return;
    const q = productQ.trim();
    if (!q) {
      setSuggestions([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const list = await api.products.search(q);
        if (!cancelled) {
          const matches = Array.isArray(list) ? list : [];
          setSuggestions(matches);
          setHighlight(matches.length ? 0 : -1);
        }
      } catch {
        if (!cancelled) setSuggestions([]);
      }
    }, 80);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [productQ, showSug, open]);

  useEffect(() => {
    if (!open) return undefined;
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') { event.preventDefault(); onClose(); }
    };
    window.addEventListener('keydown', closeOnEscape, true);
    return () => window.removeEventListener('keydown', closeOnEscape, true);
  }, [open, onClose]);

  useEffect(() => {
    if (highlight < 0 || !suggestionListRef.current) return;
    const option = suggestionListRef.current.querySelector(`[data-personal-price-sug-idx="${highlight}"]`);
    option?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [highlight]);

  if (!open || !customer) return null;

  function pickProduct(p) {
    if (!p) return;
    setSelectedProduct(p);
    setProductQ(p.name || '');
    setShowSug(false);
    setSuggestions([]);
    setHighlight(-1);
    const existing = rows.find((r) => Number(r.productId) === Number(p.id));
    if (existing) setPrice(String(existing.price));
    else setPrice('');
    requestAnimationFrame(() => priceInputRef.current?.focus());
  }

  async function savePrice() {
    if (!selectedProduct?.id) {
      showToast?.('Select a product', 'error');
      return;
    }
    const n = Number(price);
    if (Number.isNaN(n) || n < 0) {
      showToast?.('Enter a valid price', 'error');
      return;
    }
    setSaving(true);
    try {
      await api.personalPrices.upsert({
        customerId: customer.id,
        productId: selectedProduct.id,
        price: n,
      });
      showToast?.('Personal price saved', 'success');
      setProductQ('');
      setSelectedProduct(null);
      setPrice('');
      await load();
      productInputRef.current?.focus();
    } catch (e) {
      showToast?.(e.message || 'Could not save', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function removeRow(row) {
    if (!row?.id) return;
    if (!window.confirm(`Remove personal price for "${row.productName || 'product'}"?`)) return;
    try {
      await api.personalPrices.delete(row.id);
      showToast?.('Personal price removed', 'success');
      if (selectedProduct && Number(selectedProduct.id) === Number(row.productId)) {
        setSelectedProduct(null);
        setProductQ('');
        setPrice('');
      }
      await load();
    } catch (e) {
      showToast?.(e.message || 'Could not remove', 'error');
    }
  }

  function onProductKey(e) {
    if (e.key === 'Escape') {
      e.preventDefault();
      setShowSug(false);
      return;
    }
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && suggestions.length) {
      e.preventDefault();
      setHighlight((current) => {
        const direction = e.key === 'ArrowDown' ? 1 : -1;
        return Math.min(Math.max(current + direction, 0), suggestions.length - 1);
      });
      return;
    }
    if (e.key === 'Enter' && suggestions.length) {
      e.preventDefault();
      pickProduct(suggestions[highlight >= 0 ? highlight : 0]);
    }
  }

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-labelledby="personal-prices-title" onClick={onClose}>
      <div
        className="bg-white rounded-xl shadow-2xl w-full max-w-lg max-h-[90vh] flex flex-col border border-slate-200"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-amber-100 bg-amber-50 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Tag size={16} className="text-amber-700 shrink-0" />
            <div className="min-w-0">
              <h2 id="personal-prices-title" className="text-sm font-bold text-black truncate">Personal prices</h2>
              <p className="text-[11px] text-slate-600 truncate">{customer.name}{customer.phone ? ` · ${customer.phone}` : ''}</p>
            </div>
          </div>
          <button type="button" className="p-1.5 rounded-md hover:bg-amber-100 text-black" onClick={onClose} title="Close">
            <X size={16} />
          </button>
        </div>

        <div className="px-4 py-3 border-b border-slate-100 space-y-2 shrink-0">
          <p className="text-[11px] text-slate-500">Add or update a product rate for this customer. Billing will use the yellow personal rate automatically.</p>
          <div className="relative">
            <label className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">Product</label>
            <input
              ref={productInputRef}
              className="field mt-0.5"
              value={productQ}
              placeholder="Search product…"
              onChange={(e) => {
                setProductQ(e.target.value);
                setSelectedProduct(null);
                setShowSug(true);
              }}
              onFocus={() => setShowSug(true)}
              onBlur={() => setTimeout(() => setShowSug(false), 150)}
              onKeyDown={onProductKey}
            />
            {showSug && suggestions.length > 0 && (
              <div ref={suggestionListRef} className="absolute z-10 left-0 right-0 mt-0.5 max-h-40 overflow-auto rounded-lg border-2 border-[#1a1a1a] bg-white shadow-lg">
                {suggestions.map((p, index) => (
                  <button
                    key={p.id}
                    data-personal-price-sug-idx={index}
                    type="button"
                    className={`w-full text-left px-3 py-1.5 text-sm border-b border-slate-50 last:border-0 ${index === highlight ? 'bg-slate-950 [&_div]:!text-white' : 'hover:bg-slate-100'}`}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => pickProduct(p)}
                    onMouseEnter={() => setHighlight(index)}
                  >
                    <div className="font-medium text-black">{p.name}</div>
                    <div className="text-[11px] text-slate-500">
                      W {formatINR(p.wholesalePrice)} · R {formatINR(p.retailPrice)}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="flex items-end gap-2">
            <div className="flex-1 min-w-0">
              <label className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">Personal price ₹</label>
              <input
                ref={priceInputRef}
                type="number"
                min="0"
                step="0.01"
                className="field mt-0.5 bg-amber-50 border-amber-200"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="0.00"
                disabled={!selectedProduct}
              />
            </div>
            <button
              type="button"
              className="btn btn-primary shrink-0"
              disabled={saving || !selectedProduct}
              onClick={savePrice}
            >
              <Plus size={14} /> Save
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-auto min-h-0">
          {loading ? (
            <div className="px-4 py-8 text-center text-sm text-slate-400">Loading…</div>
          ) : rows.length === 0 ? (
            <div className="px-4 py-8 text-center text-sm text-slate-400">No personal prices for this customer yet.</div>
          ) : (
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="text-left px-4 py-2 text-[11px] font-bold text-slate-500 uppercase">Product</th>
                  <th className="text-right px-3 py-2 text-[11px] font-bold text-slate-500 uppercase">Price</th>
                  <th className="w-10" />
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-b border-slate-100 hover:bg-amber-50/40">
                    <td className="px-4 py-2 font-medium text-black">{r.productName || '—'}</td>
                    <td className="px-3 py-2 text-right tabular-nums font-semibold text-black bg-amber-50/60">{formatINR(r.price)}</td>
                    <td className="px-2 py-2 text-center">
                      <button
                        type="button"
                        title="Remove"
                        className="p-1.5 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50"
                        onClick={() => removeRow(r)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 flex justify-end shrink-0">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
