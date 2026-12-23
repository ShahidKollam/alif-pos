import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Trash2 } from 'lucide-react';
import { formatINR } from '../../../utils/money';

export default function InlineReturnTable({ items, billMode, onPick, onChange, onRemove, search, inputRef, onArrowDownPastLast, onArrowUpPastFirst }) {
  const [activeKey, setActiveKey] = useState(null);
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [highlight, setHighlight] = useState(-1);
  const [menuPosition, setMenuPosition] = useState(null);
  const menuListRef = useRef(null);
  const inputEls = useRef({});
  const qtyEls = useRef({});
  const rateEls = useRef({});
  const rateOf = (row) => Number(row.rateOverride !== '' && row.rateOverride != null ? row.rateOverride : (billMode === 'retail' ? row.retailPrice : row.wholesalePrice)) || 0;

  useEffect(() => {
    const focusLastReturnItem = () => {
      const last = items[items.length - 1];
      if (last) inputEls.current[last.rowKey]?.focus();
    };
    window.addEventListener('alif:focus-last-return-item', focusLastReturnItem);
    return () => window.removeEventListener('alif:focus-last-return-item', focusLastReturnItem);
  }, [items]);

  useEffect(() => {
    const removeFocusedReturnItem = () => {
      const focusedElement = document.activeElement;
      const index = items.findIndex((item) => (
        inputEls.current[item.rowKey] === focusedElement
        || qtyEls.current[item.rowKey] === focusedElement
        || rateEls.current[item.rowKey] === focusedElement
      ));
      const row = index >= 0 ? items[index] : null;
      if (!row?.productId) return;

      const nextRow = items[index + 1] || items[index - 1] || items[0];
      onRemove(row.rowKey);
      requestAnimationFrame(() => {
        inputEls.current[nextRow?.rowKey]?.focus()
          || Object.values(inputEls.current).find(Boolean)?.focus();
      });
    };

    window.addEventListener('alif:remove-current-billing-item', removeFocusedReturnItem);
    return () => window.removeEventListener('alif:remove-current-billing-item', removeFocusedReturnItem);
  }, [items, onRemove]);

  useEffect(() => {
    if (!activeKey || !query.trim()) { setSuggestions([]); setHighlight(-1); return undefined; }
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const rows = await search(query);
        if (!cancelled) { const list = Array.isArray(rows) ? rows : []; setSuggestions(list); setHighlight(list.length ? 0 : -1); }
      } catch { if (!cancelled) { setSuggestions([]); setHighlight(-1); } }
    }, 80);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [activeKey, query, search]);

  useEffect(() => {
    if (!activeKey || !query.trim()) return undefined;
    const updatePosition = () => positionMenu(activeKey);
    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [activeKey, query]);

  useEffect(() => {
    if (highlight < 0 || !menuListRef.current) return;
    const option = menuListRef.current.querySelector(`[data-return-sug-idx="${highlight}"]`);
    option?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [highlight]);

  function choose(row, product) {
    if (!product) return;
    onPick(row.rowKey, product);
    setActiveKey(null); setQuery(''); setSuggestions([]); setHighlight(-1);
    requestAnimationFrame(() => qtyEls.current[row.rowKey]?.focus());
  }

  function focusCell(kind, index) {
    const row = items[index];
    if (!row) return;
    if (kind === 'product') inputEls.current[row.rowKey]?.focus();
    else if (kind === 'qty') {
      qtyEls.current[row.rowKey]?.focus();
      qtyEls.current[row.rowKey]?.select?.();
    } else if (kind === 'rate') {
      rateEls.current[row.rowKey]?.focus();
      rateEls.current[row.rowKey]?.select?.();
    }
  }

  function keyDown(event, row, index) {
    const sugOpen = activeKey === row.rowKey && suggestions.length > 0 && query.trim();
    if (sugOpen && event.key === 'ArrowDown') {
      event.preventDefault();
      setHighlight((h) => Math.min(h + 1, suggestions.length - 1));
      return;
    }
    if (sugOpen && event.key === 'ArrowUp') {
      event.preventDefault();
      setHighlight((h) => Math.max(h - 1, 0));
      return;
    }
    if (event.key === 'Enter' && sugOpen) {
      event.preventDefault();
      choose(row, suggestions[highlight >= 0 ? highlight : 0]);
      return;
    }
    if (event.key === 'Enter' && row.productId) {
      event.preventDefault();
      qtyEls.current[row.rowKey]?.focus();
      qtyEls.current[row.rowKey]?.select?.();
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      setActiveKey(null);
      setSuggestions([]);
      return;
    }
    if (event.key === 'ArrowDown' && !sugOpen) {
      event.preventDefault();
      if (index >= items.length - 1) onArrowDownPastLast?.();
      else focusCell('product', index + 1);
      return;
    }
    if (event.key === 'ArrowUp' && !sugOpen) {
      event.preventDefault();
      if (index <= 0) onArrowUpPastFirst?.();
      else focusCell('product', index - 1);
      return;
    }
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      if (row.productId) focusCell('qty', index);
      return;
    }
  }

  function onQtyKey(event, row, index) {
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault();
      if (event.key === 'ArrowDown') {
        const next = items.findIndex((item, itemIndex) => itemIndex > index && item.productId);
        if (next >= 0) focusCell('qty', next);
        else onArrowDownPastLast?.();
      }
      else {
        const previous = [...items].map((item, itemIndex) => ({ item, itemIndex })).reverse().find(({ item, itemIndex }) => itemIndex < index && item.productId)?.itemIndex;
        if (previous != null) focusCell('qty', previous);
        else onArrowUpPastFirst?.();
      }
      return;
    }
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      focusCell('product', index);
      return;
    }
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      if (row.productId) focusCell('rate', index);
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      rateEls.current[row.rowKey]?.focus();
      rateEls.current[row.rowKey]?.select?.();
    }
  }

  function onRateKey(event, row, index) {
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault();
      if (event.key === 'ArrowDown') {
        const next = items.findIndex((item, itemIndex) => itemIndex > index && item.productId);
        if (next >= 0) focusCell('rate', next);
        else onArrowDownPastLast?.();
      }
      else {
        const previous = [...items].map((item, itemIndex) => ({ item, itemIndex })).reverse().find(({ item, itemIndex }) => itemIndex < index && item.productId)?.itemIndex;
        if (previous != null) focusCell('rate', previous);
        else onArrowUpPastFirst?.();
      }
      return;
    }
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      focusCell('qty', index);
      return;
    }
    if (event.key === 'ArrowRight' || event.key === 'Enter') {
      event.preventDefault();
      focusNextProduct(index);
    }
  }

  function openSearch(row) {
    setQuery(row.productName || '');
    setSuggestions([]);
    setHighlight(-1);
    positionMenu(row.rowKey);
  }
  function positionMenu(rowKey) {
    const rect = inputEls.current[rowKey]?.getBoundingClientRect();
    if (!rect) { setMenuPosition(null); return; }
    const gutter = 8;
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const width = Math.min(Math.max(rect.width, 520), viewportWidth - gutter * 2);
    const left = Math.min(Math.max(gutter, rect.left), viewportWidth - width - gutter);
    const spaceBelow = viewportHeight - rect.bottom - gutter;
    const spaceAbove = rect.top - gutter;
    const opensUp = spaceBelow < 260 && spaceAbove > spaceBelow;
    setMenuPosition({
      left,
      width,
      maxHeight: Math.max(96, Math.min(320, opensUp ? spaceAbove : spaceBelow)),
      ...(opensUp
        ? { bottom: viewportHeight - rect.top + 4 }
        : { top: rect.bottom + 4 }),
    });
  }
  function focusNextProduct(index) {
    const next = items[index + 1] || items.find((item) => !item.productId);
    if (next) requestAnimationFrame(() => inputEls.current[next.rowKey]?.focus());
  }

  return <section className="return-items-table shrink-0 mb-2 overflow-visible rounded-lg border border-red-300 bg-red-50 shadow-sm ring-1 ring-red-100">
    <table className="pos-table bg-transparent"><thead><tr className="bg-rose-100 text-black [&_th]:border-rose-300 [&_th]:text-black"><th>#</th><th style={{ width: 240, minWidth: 180 }}>Product</th><th className="text-center">Qty</th><th className="text-right">Rate (₹)</th><th className="text-right">Amount (₹)</th><th /></tr></thead>
      <tbody>{items.map((row, index) => <tr key={row.rowKey}>
        <td className="text-center text-slate-500">{row.productId ? index + 1 : '·'}</td>
        <td className="relative"><input ref={(el) => { inputEls.current[row.rowKey] = el; if (index === 0 && inputRef) inputRef.current = el; }} className="w-full bg-transparent border-0 outline-none font-bold text-[13px] py-0.5" value={activeKey === row.rowKey ? query : (row.productName || '')} placeholder="Search product to return…" onFocus={(e) => { e.target.select(); setActiveKey(null); openSearch(row); }} onBlur={() => setTimeout(() => setActiveKey(null), 160)} onChange={(e) => { const value = e.target.value; setActiveKey(row.rowKey); setQuery(value); onChange(row.rowKey, { productName: value, productId: null }); }} onKeyDown={(e) => keyDown(e, row, index)} />
          {activeKey === row.rowKey && query.trim() && menuPosition && createPortal(<div ref={menuListRef} role="listbox" className="fixed z-[9999] overflow-y-auto rounded-lg border-2 border-[#1a1a1a] bg-white shadow-xl" style={menuPosition}>{suggestions.length ? suggestions.map((product, i) => <button key={product.id} data-return-sug-idx={i} type="button" role="option" className={`w-full border-b border-slate-100 px-2 py-0.5 text-left text-[13px] last:border-0 flex gap-2 ${highlight === i ? 'bg-slate-950 [&_span]:!text-white' : 'hover:bg-slate-100'}`} onMouseDown={(e) => { e.preventDefault(); choose(row, product); }} onMouseEnter={() => setHighlight(i)}><span className="flex-1 truncate font-bold text-black">{product.name}</span><span className="text-[11px] text-black font-bold tabular-nums">Stk {product.currentStock}</span><span className="text-[11px] text-black font-bold tabular-nums">W {formatINR(product.wholesalePrice)}</span><span className="text-[11px] text-black font-bold tabular-nums">R {formatINR(product.retailPrice)}</span></button>) : <div className="px-2 py-0.5 text-xs font-bold text-black">No match</div>}</div>, document.body)}</td>
        <td className="text-center"><input ref={(el) => { qtyEls.current[row.rowKey] = el; }} type="number" min="0" step="1" disabled={!row.productId} value={row.quantity} onFocus={(e) => e.target.select()} onChange={(e)=>onChange(row.rowKey,{quantity: e.target.value})} onKeyDown={(e) => onQtyKey(e, row, index)} className="w-14 text-center bg-transparent border-0 outline-none font-semibold" /></td>
        <td className="text-right"><input ref={(el) => { rateEls.current[row.rowKey] = el; }} type="number" min="0" step="0.01" disabled={!row.productId} value={row.rateOverride !== '' ? row.rateOverride : rateOf(row)} onFocus={(e) => e.target.select()} onChange={(e)=>onChange(row.rowKey,{rateOverride:e.target.value})} onKeyDown={(e) => onRateKey(e, row, index)} className="w-24 text-right bg-transparent border-0 outline-none font-semibold" /></td>
        <td className="text-right font-bold">{row.productId ? formatINR(rateOf(row) * (Number(row.quantity)||0)) : '—'}</td>
        <td>{row.productId && <button type="button" onClick={()=>onRemove(row.rowKey)} className="p-1 text-slate-400 hover:text-red-600"><Trash2 size={14}/></button>}</td>
      </tr>)}</tbody></table>
  </section>;
}
