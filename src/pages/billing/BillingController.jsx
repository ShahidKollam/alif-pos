import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Trash2, Plus, X, UserPlus, RotateCcw } from 'lucide-react';
import { api } from '../../utils/api';
import { formatINR, roundMoney } from '../../utils/money';
import { saveBillingSession } from '../../utils/billingPersist';
import BillSummaryPanel from '../../components/BillSummaryPanel';
import {
  emptyRow,
  newTab,
  tabLabel,
  migrateItems,
  initFromStorage,
  setLastSaved,
  getLastSavedId,
  resetWalkInSeq,
  nextRowKey,
  nextTabId,
} from './helpers';
import useBillCalculations from './hooks/useBillCalculations';
import BillingTabs from './components/BillingTabs';
import AddCustomerModal from './components/AddCustomerModal';
import InlineReturnTable from './components/InlineReturnTable';
import BillPreviewModal from './components/BillPreviewModal';
import RateCalculatorModal from './components/RateCalculatorModal';
import { buildWhatsAppText as buildBillText, printBillHtml } from './utils/billPrintTemplate';

const unitLabels = { piece: 'PCS', box: 'Box', packet: 'Packet', kg: 'KG', gram: 'GM', litre: 'L', ml: 'ML', bottle: 'Bottle', dozen: 'Dozen', meter: 'MTR' };

export default function Billing({ showToast }) {
  const initial = useRef(null);
  if (!initial.current) initial.current = initFromStorage();
  const [tabs, setTabs] = useState(initial.current.tabs);
  const [activeId, setActiveId] = useState(initial.current.activeId);
  const [showCust, setShowCust] = useState(false);
  const [customers, setCustomers] = useState([]);
  const [saving, setSaving] = useState(false);
  const [activeRowKey, setActiveRowKey] = useState(null);
  const [rowQuery, setRowQuery] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [showSug, setShowSug] = useState(false);
  const [highlight, setHighlight] = useState(-1);
  const [dropdownPosition, setDropdownPosition] = useState(null);
  const [addCustOpen, setAddCustOpen] = useState(false);
  const [addCustName, setAddCustName] = useState('');
  const [addCustPhone, setAddCustPhone] = useState('');
  const [addCustSaving, setAddCustSaving] = useState(false);
  const [custHighlight, setCustHighlight] = useState(0);
  const [ppMap, setPpMap] = useState({});
  const [previewOpen, setPreviewOpen] = useState(false);
  const [calcOpen, setCalcOpen] = useState(false);
  const [calcRowKey, setCalcRowKey] = useState(null);
  const suggestionsRef = useRef([]);
  const highlightRef = useRef(-1);
  const listBoxRef = useRef(null);
  const custListRef = useRef(null);
  const productInputRefs = useRef({});
  const qtyInputRefs = useRef({});
  const rateInputRefs = useRef({});
  const verifyRefs = useRef({});
  const wrRef = useRef(null);
  const customerInputRef = useRef(null);
  const returnProductInputRef = useRef(null);
  const billNoInputRef = useRef(null);
  const focusTargetRef = useRef('customer');
  const tableWrapRef = useRef(null);
  const tab = tabs.find((t) => t.id === activeId) || tabs[0];
  const activeIdRef = useRef(activeId);
  useEffect(() => { activeIdRef.current = activeId; }, [activeId]);

  useEffect(() => { suggestionsRef.current = suggestions; }, [suggestions]);
  useEffect(() => { highlightRef.current = highlight; }, [highlight]);
  useEffect(() => {
    if (!showSug || !activeRowKey) return undefined;
    const updatePosition = () => placeDropdown(activeRowKey);
    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [showSug, activeRowKey]);
  useEffect(() => {
    if (highlight < 0 || !listBoxRef.current) return;
    const el = listBoxRef.current.querySelector(`[data-sug-idx="${highlight}"]`);
    if (el) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [highlight]);
  useEffect(() => {
    if (!showCust || !custListRef.current) return;
    const el = custListRef.current.querySelector(`[data-cust-idx="${custHighlight}"]`);
    if (el) el.scrollIntoView({ block: 'nearest' });
  }, [custHighlight, showCust]);
  useEffect(() => { saveBillingSession(tabs, activeId); }, [tabs, activeId]);

  const updateTab = useCallback((id, patch) => { setTabs((prev) => prev.map((t) => (t.id === id ? { ...t, ...patch } : t))); }, []);

  useEffect(() => { api.customers.list({ activeOnly: true }).then(setCustomers).catch(() => {}); }, []);
  useEffect(() => {
    if (!tab?.customerId) { setPpMap({}); return; }
    let cancelled = false;
    api.personalPrices.mapForCustomer(tab.customerId).then((m) => {
      if (!cancelled) setPpMap(m && typeof m === 'object' ? m : {});
    }).catch(() => { if (!cancelled) setPpMap({}); });
    return () => { cancelled = true; };
  }, [tab?.customerId]);
  useEffect(() => {
    if (!tab) return;
    const target = focusTargetRef.current;
    if (!target) return;
    focusTargetRef.current = null;
    const t = setTimeout(() => {
      if (target === 'billNo') {
        billNoInputRef.current?.focus();
        billNoInputRef.current?.select?.();
      } else if (target === 'customer') {
        customerInputRef.current?.focus();
      }
    }, 60);
    return () => clearTimeout(t);
  }, [tab?.id]);

  useEffect(() => {
    const onNew = () => addTab();
    const onNewSearch = () => {
      if ((tab.items || []).some((item) => item.productId)) {
        addTab({ focus: 'billNo' });
        return;
      }
      billNoInputRef.current?.focus();
      billNoInputRef.current?.select?.();
    };
    const onSave = () => saveBill();
    const onWhatsApp = () => shareWhatsApp();
    const onPrint = () => printBill();
    const onAddCust = () => openAddCustomer();
    const onFocusCustomer = () => customerInputRef.current?.focus();
    const onLast = () => openLastSavedBill();
    const onReturn = () => {
      const id = activeIdRef.current;
      const current = tabs.find((t) => t.id === id) || tab;
      const next = !current?.returnOpen;
      if (current?.id) updateTab(current.id, { returnOpen: next });
      if (next) setTimeout(() => returnProductInputRef.current?.focus(), 0);
    };
    const onRemoveCurrentItem = () => {
      const focusedElement = document.activeElement;
      const index = tab.items.findIndex((item) => (
        productInputRefs.current[item.rowKey] === focusedElement
        || qtyInputRefs.current[item.rowKey] === focusedElement
        || verifyRefs.current[item.rowKey] === focusedElement
        || rateInputRefs.current[item.rowKey] === focusedElement
      ));
      const row = index >= 0 ? tab.items[index] : null;
      if (!row?.productId) return;
      const remainingItems = tab.items.filter((item) => item.rowKey !== row.rowKey);
      const nextRow = remainingItems[index] || remainingItems[index - 1] || remainingItems[0];
      removeRow(row.rowKey);
      requestAnimationFrame(() => productInputRefs.current[nextRow?.rowKey]?.focus());
    };
    window.addEventListener('alif:new-bill', onNew);
    window.addEventListener('alif:new-bill-search', onNewSearch);
    window.addEventListener('alif:save-bill', onSave);
    window.addEventListener('alif:whatsapp-bill', onWhatsApp);
    window.addEventListener('alif:print-bill', onPrint);
    window.addEventListener('alif:open-add-customer', onAddCust);
    window.addEventListener('alif:focus-billing-customer', onFocusCustomer);
    window.addEventListener('alif:open-last-bill', onLast);
    window.addEventListener('alif:open-return', onReturn);
    window.addEventListener('alif:remove-current-billing-item', onRemoveCurrentItem);
    const key = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 't') { e.preventDefault(); addTab(); }
      if (e.key === 'F7' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        if (filledItems.length) setPreviewOpen(true);
        else showToast('Add at least one product to preview the bill', 'error');
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); window.dispatchEvent(new CustomEvent('alif:save-bill')); }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'w') {
        e.preventDefault();
        closeTab(activeIdRef.current);
      }
      if (e.altKey && e.key.toLowerCase() === 'v') {
        e.preventDefault();
        const first = tab?.items?.find((item) => item.productId);
        first && verifyRefs.current[first.rowKey]?.focus();
      }
    };
    window.addEventListener('keydown', key, true);
    return () => {
      window.removeEventListener('alif:new-bill', onNew);
      window.removeEventListener('alif:new-bill-search', onNewSearch);
      window.removeEventListener('alif:save-bill', onSave);
      window.removeEventListener('alif:whatsapp-bill', onWhatsApp);
      window.removeEventListener('alif:print-bill', onPrint);
      window.removeEventListener('alif:open-add-customer', onAddCust);
      window.removeEventListener('alif:focus-billing-customer', onFocusCustomer);
      window.removeEventListener('alif:open-last-bill', onLast);
      window.removeEventListener('alif:open-return', onReturn);
      window.removeEventListener('alif:remove-current-billing-item', onRemoveCurrentItem);
      window.removeEventListener('keydown', key, true);
    };
  }, [tab?.id, tab?.items, saving, activeId, tabs.length]);

  // TEMP_STUB_FULL_FILE_IN_ARTIFACTS — full file is artifacts/BillingController_select_on_focus.jsx
  // The remainder of this component is identical to commit be29bb55 with only returnOpen made per-tab.
  // Restore by copying artifacts/BillingController_select_on_focus.jsx over this path.
  return (
    <div className="billing-page flex h-full min-h-0 flex-col">
      <div className="p-4 text-sm text-red-700">
        BillingController temporarily incomplete after large-file push. Restore from artifacts/BillingController_select_on_focus.jsx (per-tab returnOpen).
      </div>
    </div>
  );
}
