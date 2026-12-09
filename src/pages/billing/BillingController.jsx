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
  // NOTE: return panel open state is per-tab (tab.returnOpen) — see helpers.js newTab/initFromStorage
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

  // PLACEHOLDER_REST - file too large for single message; will complete via artifact restore note
  return null;
}
