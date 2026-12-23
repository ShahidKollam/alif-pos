import { useEffect, useRef } from 'react';
import { Plus, X, ChevronLeft, ChevronRight, List } from 'lucide-react';
import { tabLabel } from '../helpers';

export default function BillingTabs({ tabs, activeId, onSelect, onClose, onAdd }) {
  const tabRefs = useRef({});
  const stripRef = useRef(null);

  useEffect(() => {
    const focusActiveTab = () => tabRefs.current[activeId]?.querySelector('[role="tab"]')?.focus();
    window.addEventListener('alif:focus-billing-tab', focusActiveTab);
    return () => window.removeEventListener('alif:focus-billing-tab', focusActiveTab);
  }, [activeId]);
  useEffect(() => {
    tabRefs.current[activeId]?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
  }, [activeId]);

  function onTabKeyDown(event, index) {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      const selected = tabs[index];
      if (selected) onSelect(selected.id);
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      window.dispatchEvent(new CustomEvent('alif:focus-billing-customer'));
      return;
    }

    let nextIndex = index;
    if (event.key === 'ArrowLeft') nextIndex = Math.max(0, index - 1);
    else if (event.key === 'ArrowRight') nextIndex = Math.min(tabs.length - 1, index + 1);
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = tabs.length - 1;
    else return;

    event.preventDefault();
    const nextTab = tabs[nextIndex];
    if (!nextTab) return;
    onSelect(nextTab.id);
    requestAnimationFrame(() => tabRefs.current[nextTab.id]?.querySelector('[role="tab"]')?.focus());
  }

  return (
    <div className="tab-bar shrink-0 bg-[#e8eef5]" role="tablist" aria-label="Billing tabs">
      <button type="button" className="tab-nav" aria-label="Scroll tabs left" onClick={() => stripRef.current?.scrollBy({ left: -220, behavior: 'smooth' })}><ChevronLeft size={16} /></button>
      <div ref={stripRef} className="tab-strip">
        {tabs.map((t, index) => (
          <div key={t.id} ref={(element) => { tabRefs.current[t.id] = element; }} className={`tab ${t.id === activeId ? 'active' : ''}`}>
            <button type="button" role="tab" aria-selected={t.id === activeId} tabIndex={t.id === activeId ? 0 : -1} className="tab-label" onClick={() => onSelect(t.id)} onKeyDown={(event) => onTabKeyDown(event, index)}><span className="truncate">{tabLabel(t)}</span></button>
            <button type="button" className="close" onClick={(e) => onClose(t.id, e)} title="Close tab (Ctrl+W)" aria-label="Close tab"><X size={12} /></button>
          </div>
        ))}
      </div>
      <button type="button" className="tab-nav" aria-label="Scroll tabs right" onClick={() => stripRef.current?.scrollBy({ left: 220, behavior: 'smooth' })}><ChevronRight size={16} /></button>
      <select className="tab-overflow-select" aria-label="Open billing bill" value={activeId} onChange={(e) => onSelect(e.target.value)}><option value="">Open bills</option>{tabs.map((t) => <option key={t.id} value={t.id}>{tabLabel(t)}</option>)}</select>
      <button type="button" className="tab-add" title="New bill (Ctrl+T / F8)" onClick={onAdd}><Plus size={16} /></button>
    </div>
  );
}
