import { useEffect, useRef } from 'react';
import { Plus, X } from 'lucide-react';
import { tabLabel } from '../helpers';

export default function BillingTabs({ tabs, activeId, onSelect, onClose, onAdd }) {
  const tabRefs = useRef({});

  useEffect(() => {
    const focusActiveTab = () => tabRefs.current[activeId]?.focus();
    window.addEventListener('alif:focus-billing-tab', focusActiveTab);
    return () => window.removeEventListener('alif:focus-billing-tab', focusActiveTab);
  }, [activeId]);

  function onTabKeyDown(event, index) {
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
    requestAnimationFrame(() => tabRefs.current[nextTab.id]?.focus());
  }

  return (
    <div className="tab-bar shrink-0 bg-[#e8eef5]" role="tablist" aria-label="Billing tabs">
      {tabs.map((t, index) => (
        <button key={t.id} ref={(element) => { tabRefs.current[t.id] = element; }} type="button" role="tab" aria-selected={t.id === activeId} tabIndex={t.id === activeId ? 0 : -1} className={`tab ${t.id === activeId ? 'active' : ''}`} onClick={() => onSelect(t.id)} onKeyDown={(event) => onTabKeyDown(event, index)}>
          <span className="truncate">{tabLabel(t)}</span>
          <button type="button" className="close" onClick={(e) => onClose(t.id, e)} title="Close tab (Ctrl+W)" aria-label="Close tab"><X size={12} /></button>
        </button>
      ))}
      <button type="button" className="ml-1 px-2.5 py-1.5 text-slate-500 hover:text-blue-600 self-center rounded-lg hover:bg-white/80" title="New bill (Ctrl+T / F8)" onClick={onAdd}><Plus size={16} /></button>
    </div>
  );
}
