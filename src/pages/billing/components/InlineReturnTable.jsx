import { useEffect, useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { formatINR } from '../../../utils/money';

export default function InlineReturnTable({ items, billMode, onPick, onChange, onRemove, search, inputRef }) {
  const [activeKey, setActiveKey] = useState(null);
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [highlight, setHighlight] = useState(-1);
  const [openUp, setOpenUp] = useState(false);
  const inputEls = useRef({});
  const qtyEls = useRef({});
  const rateEls = useRef({});
  const rateOf = (row) => Number(row.rateOverride !== '' && row.rateOverride != null ? row.rateOverride : (billMode === 'retail' ? row.retailPrice : row.wholesalePrice)) || 0;

  useEffect(() => {
    if (!activeKey || !query.trim()) { setSuggestions([]); setHighlight(-1); return undefined; }
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const rows = await search(query);
        if (!cancelled) { const list = Array.isArray(rows) ? rows.slice(0, 20) : []; setSuggestions(list); setHighlight(list.length ? 0 : -1); }
      } catch { if (!cancelled) { setSuggestions([]); setHighlight(-1); } }
    }, 80);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [activeKey, query, search]);

  function choose(row, product) {
    if (!product) return;
    onPick(row.rowKey, product);
    setActiveKey(null); setQuery(''); setSuggestions([]); setHighlight(-1);
    requestAnimationFrame(() => qtyEls.current[row.rowKey]?.focus());
  }
  function keyDown(event, row) {
    if (event.key === 'ArrowDown' && suggestions.length) { event.preventDefault(); setHighlight((h) => (h + 1) % suggestions.length); }
    else if (event.key === 'ArrowUp' && suggestions.length) { event.preventDefault(); setHighlight((h) => (h - 1 + suggestions.length) % suggestions.length); }
    else if (event.key === 'Enter' && suggestions.length) { event.preventDefault(); choose(row, suggestions[highlight >= 0 ? highlight : 0]); }
    else if (event.key === 'Enter' && row.productId) { event.preventDefault(); qtyEls.current[row.rowKey]?.focus(); }
    else if (event.key === 'Escape') { event.preventDefault(); setActiveKey(null); setSuggestions([]); }
  }
  function openSearch(row) {
    setQuery(row.productName || '');
    setSuggestions([]);
    setHighlight(-1);
    // Prefer opening upward near the bottom so choices are never clipped.
    const rect = inputEls.current[row.rowKey]?.getBoundingClientRect();
    setOpenUp(!!rect && window.innerHeight - rect.bottom < 220 && rect.top > 220);
  }
  function focusNextProduct(index) {
    const next = items[index + 1] || items.find((item) => !item.productId);
    if (next) requestAnimationFrame(() => inputEls.current[next.rowKey]?.focus());
  }

  return <section className="return-items-table shrink-0 mb-2 overflow-visible rounded-lg border border-red-300 bg-red-50 shadow-sm ring-1 ring-red-100">
    <table className="pos-table bg-transparent"><thead><tr className="bg-red-600 text-white [&_th]:border-red-500 [&_th]:text-white"><th>#</th><th>Product</th><th className="text-center">Qty</th><th className="text-right">Rate (₹)</th><th className="text-right">Amount (₹)</th><th /></tr></thead>
      <tbody>{items.map((row, index) => <tr key={row.rowKey}>
        <td className="text-center text-slate-500">{row.productId ? index + 1 : '·'}</td>
        <td className="relative"><input ref={(el) => { inputEls.current[row.rowKey] = el; if (index === 0 && inputRef) inputRef.current = el; }} className="w-full bg-transparent border-0 outline-none font-bold text-[13px] py-0.5" value={activeKey === row.rowKey ? query : (row.productName || '')} placeholder="Search product to return…" onFocus={() => { setActiveKey(null); openSearch(row); }} onBlur={() => setTimeout(() => setActiveKey(null), 160)} onChange={(e) => { const value = e.target.value; setActiveKey(row.rowKey); setQuery(value); onChange(row.rowKey, { productName: value, productId: null }); }} onKeyDown={(e) => keyDown(e, row)} />
          {activeKey === row.rowKey && query.trim() && <div role="listbox" className={`absolute left-0 right-0 z-30 max-h-48 overflow-y-auto rounded-lg border border-rose-200 bg-white shadow-xl ${openUp ? 'bottom-full mb-0.5' : 'top-full mt-0.5'}`}>{suggestions.length ? suggestions.map((product, i) => <button key={product.id} type="button" role="option" className={`w-full border-b border-slate-50 px-3 py-1.5 text-left text-sm last:border-0 flex gap-2 ${highlight === i ? 'bg-rose-100' : 'hover:bg-rose-50'}`} onMouseDown={(e) => { e.preventDefault(); choose(row, product); }} onMouseEnter={() => setHighlight(i)}><span className="flex-1 truncate font-bold">{product.name}</span><span className="text-[11px] text-slate-500">Stk {product.currentStock}</span><span className="text-[11px] text-slate-600">W {formatINR(product.wholesalePrice)}</span><span className="text-[11px] text-slate-600">R {formatINR(product.retailPrice)}</span></button>) : <div className="px-3 py-2 text-xs text-slate-500">No match</div>}</div>}</td>
        <td className="text-center"><input ref={(el) => { qtyEls.current[row.rowKey] = el; }} type="number" min="0" step="1" disabled={!row.productId} value={row.quantity} onChange={(e)=>onChange(row.rowKey,{quantity: e.target.value})} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); rateEls.current[row.rowKey]?.focus(); rateEls.current[row.rowKey]?.select?.(); } }} className="w-14 text-center bg-transparent border-0 outline-none font-semibold" /></td>
        <td className="text-right"><input ref={(el) => { rateEls.current[row.rowKey] = el; }} type="number" min="0" step="0.01" disabled={!row.productId} value={row.rateOverride !== '' ? row.rateOverride : rateOf(row)} onChange={(e)=>onChange(row.rowKey,{rateOverride:e.target.value})} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); focusNextProduct(index); } }} className="w-24 text-right bg-transparent border-0 outline-none font-semibold" /></td>
        <td className="text-right font-bold">{row.productId ? formatINR(rateOf(row) * (Number(row.quantity)||0)) : '—'}</td>
        <td>{row.productId && <button type="button" onClick={()=>onRemove(row.rowKey)} className="p-1 text-slate-400 hover:text-red-600"><Trash2 size={14}/></button>}</td>
      </tr>)}</tbody></table>
  </section>;
}
