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
import PostSavePrintDialog from './components/PostSavePrintDialog';
import DuplicateBillItemDialog from './components/DuplicateBillItemDialog';
import EditLockedDialog from './components/EditLockedDialog';
import { buildWhatsAppText as buildBillText, printBillHtml } from './utils/billPrintTemplate';

const unitLabels = { piece: 'Pcs.', unit: 'Units', kg: 'Kgs.', gm: 'Gms.', NOS: 'Nos.', meter: 'Metre', dozen: 'Dozen', tonne: 'Tonne', 'N.A.': 'N.A.', box: 'box', packet: 'packet', gram: 'gram', litre: 'litre', ml: 'ml', bottle: 'bottle', 'Pcs.': 'Pcs.', Units: 'Units', 'Kgs.': 'Kgs.', 'Gms.': 'Gms.', 'Nos.': 'Nos.', Metre: 'Metre', Tonne: 'Tonne' };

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
  const previewButtonRef = useRef(null);
  const [calcOpen, setCalcOpen] = useState(false);
  const [calcRowKey, setCalcRowKey] = useState(null);
  const [postSavePrint, setPostSavePrint] = useState(null);
  const [postSavePrintBusy, setPostSavePrintBusy] = useState(false);
  const [duplicateItemPrompt, setDuplicateItemPrompt] = useState(null);
  const [lockedEditField, setLockedEditField] = useState('');
  const lockedEditReturnRef = useRef(null);
  const duplicateItemPromptRef = useRef(null);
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
  const returnToggleRef = useRef(null);
  const notesRef = useRef(null);
  const billNoInputRef = useRef(null);
  const focusTargetRef = useRef('customer'); // 'customer' | 'billNo' — set before activating a new tab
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
  // Keep highlighted customer option visible while arrowing in the dropdown
  useEffect(() => {
    if (!showCust || !custListRef.current) return;
    const el = custListRef.current.querySelector(`[data-cust-idx="${custHighlight}"]`);
    if (el) el.scrollIntoView({ block: 'nearest' });
  }, [custHighlight, showCust]);
  useEffect(() => { saveBillingSession(tabs, activeId); }, [tabs, activeId]);

  const updateTab = useCallback((id, patch) => { setTabs((prev) => prev.map((t) => (t.id === id ? { ...t, ...patch } : t))); }, []);

  // Bill number is assigned only by backend on successful save — never pre-generate in UI
  useEffect(() => { api.customers.list({ activeOnly: true }).then(setCustomers).catch(() => {}); }, []);
  useEffect(() => {
    const prepare = async () => {
      const active = document.activeElement;
      const input = active?.matches?.('[data-billing-product-row]') ? active : null;
      if (!input) { window.__alifFocusedProductEdit = null; return; }
      const row = (tab.items || []).find((item) => productInputRefs.current[item.rowKey] === input);
      if (!row) return;
      window.__alifFocusedProductEdit = row.productId ? { id: row.productId } : { name: row.productName || '' };
    };
    window.addEventListener('alif:prepare-focused-product-edit', prepare);
    return () => window.removeEventListener('alif:prepare-focused-product-edit', prepare);
  }, [tab.items]);
  useEffect(() => {
    if (!tab?.customerId) { setPpMap({}); return; }
    let cancelled = false;
    api.personalPrices.mapForCustomer(tab.customerId).then((m) => {
      if (!cancelled) setPpMap(m && typeof m === 'object' ? m : {});
    }).catch(() => { if (!cancelled) setPpMap({}); });
    return () => { cancelled = true; };
  }, [tab?.customerId]);
  // Focus only when requested (new tab / F4 / initial). Do not steal focus on normal tab switch.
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
    const onPrint = () => printBill({ silent: true });
    const onPrintDialog = () => printBill({ silent: false });
    const onAddCust = () => openAddCustomer();
    const onFocusCustomer = () => customerInputRef.current?.focus();
    const onLast = () => openLastSavedBill();
    const onReturn = () => {
      const id = activeIdRef.current;
      setTabs((previous) => previous.map((current) => {
        if (current.id !== id) return current;
        const next = !current.returnOpen;
        if (next) setTimeout(() => returnProductInputRef.current?.focus(), 0);
        return { ...current, returnOpen: next };
      }));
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
    window.addEventListener('alif:print-bill-dialog', onPrintDialog);
    window.addEventListener('alif:open-add-customer', onAddCust);
    window.addEventListener('alif:focus-billing-customer', onFocusCustomer);
    window.addEventListener('alif:open-last-bill', onLast);
    window.addEventListener('alif:open-return', onReturn);
    window.addEventListener('alif:remove-current-billing-item', onRemoveCurrentItem);
    const key = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 't') { e.preventDefault(); addTab(); }
      if (e.key === 'F7' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        if (filledItems.length || (tab.customerId && oldBalance > 0)) setPreviewOpen(true);
        else showToast('Add a product or select a customer with an old balance', 'error');
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); window.dispatchEvent(new CustomEvent('alif:save-bill')); }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'w') {
        e.preventDefault();
        closeTab(activeIdRef.current);
      }
      if (e.altKey && e.key.toLowerCase() === 't') {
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
      window.removeEventListener('alif:print-bill-dialog', onPrintDialog);
      window.removeEventListener('alif:open-add-customer', onAddCust);
      window.removeEventListener('alif:focus-billing-customer', onFocusCustomer);
      window.removeEventListener('alif:open-last-bill', onLast);
      window.removeEventListener('alif:open-return', onReturn);
      window.removeEventListener('alif:remove-current-billing-item', onRemoveCurrentItem);
      window.removeEventListener('keydown', key, true);
    };
  }, [tab?.id, tab?.items, saving, activeId, tabs.length]);

  useEffect(() => {
    if (!showSug) return;
    const q = (rowQuery || '').trim();
    if (!q) { setSuggestions([]); setHighlight(-1); return; }
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const list = await api.products.search(q);
        if (cancelled) return;
        const rows = Array.isArray(list) ? list : [];
        setSuggestions(rows);
        setHighlight(rows.length ? 0 : -1);
      } catch { if (!cancelled) { setSuggestions([]); setHighlight(-1); } }
    }, 80);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [rowQuery, showSug, activeRowKey]);

  function addTab(opts) {
    const focus = opts?.focus === 'billNo' ? 'billNo' : 'customer';
    focusTargetRef.current = focus;
    const t = newTab();
    setTabs((prev) => [...prev, t]);
    setActiveId(t.id);
  }

  function replaceSavedTabWithNewBill(tabId) {
    focusTargetRef.current = 'customer';
    const nextTab = newTab();
    setTabs((previous) => {
      const index = previous.findIndex((current) => current.id === tabId);
      if (index < 0) return [...previous, nextTab];
      return [...previous.slice(0, index), nextTab, ...previous.slice(index + 1)];
    });
    setActiveId(nextTab.id);
  }

  function closeTab(id, e) {
    e?.preventDefault?.();
    e?.stopPropagation?.();
    const closing = tabs.find((x) => x.id === id);
    const hasBillItems = !!(closing?.items || []).some((i) => i.productId);
    const notSaved = !closing?.savedInvoiceId;
    if (hasBillItems && notSaved) {
      const ok = window.confirm('This bill is not saved and has items. Close this tab anyway?');
      if (!ok) return;
    }
    setTabs((prev) => {
      const idx = prev.findIndex((x) => x.id === id);
      if (idx < 0) return prev;
      const next = prev.filter((x) => x.id !== id);
      if (next.length === 0) {
        // Fresh blank bill after closing last tab — reset Walk-in numbering
        focusTargetRef.current = 'customer';
        resetWalkInSeq();
        const t = newTab();
        queueMicrotask(() => setActiveId(t.id));
        return [t];
      }
      const closingActive = (activeIdRef.current === id) || (activeId === id);
      if (closingActive) {
        const newIdx = Math.min(idx, next.length - 1);
        const nextId = next[newIdx].id;
        queueMicrotask(() => setActiveId(nextId));
      }
      return next;
    });
  }

  function selectCustomer(c, moveFocus = true) {
    if (!c) {
      updateTab(tab.id, { customerId: null, customerName: '', customerQuery: '', customerPhone: '', customerOutstanding: 0, customerAdvance: 0 });
      if (moveFocus) setTimeout(() => wrRef.current?.focus(), 40);
      return;
    }
    updateTab(tab.id, { customerId: c.id, customerName: c.name, customerQuery: c.name, customerPhone: c.phone || '', customerOutstanding: c.outstanding || 0, customerAdvance: c.advance || 0 });
    if (moveFocus) setTimeout(() => wrRef.current?.focus(), 40);
  }

  async function loadInvoiceIntoTab(inv, preferTabId) {
    if (!inv || !inv.id) { showToast('Bill not found', 'error'); return; }
    const existing = tabs.find((x) => x.savedInvoiceId === inv.id);
    if (existing) { setActiveId(existing.id); showToast(`Opened ${inv.invoiceNumber}`, 'success'); return; }
    const items = (inv.items || []).map((it) => ({
      rowKey: nextRowKey(), productId: it.productId, productName: it.productName || '', category: (it.category && String(it.category).trim()) || null, unit: it.unit || null, stock: null,
      wholesalePrice: it.wholesalePrice || 0, retailPrice: it.retailPrice || 0, mrp: it.mrp || 0, quantity: it.quantity,
      rateOverride: it.unitPrice != null ? String(it.unitPrice) : '', verified: !!it.verified, hasPersonalPrice: false
    }));
    items.push(...Array.from({ length: 15 }, () => emptyRow()));
    const returnItems = (inv.returnItems || []).map((it) => ({ rowKey: nextRowKey(), productId: it.productId, productName: it.productName || '', quantity: it.quantity, wholesalePrice: 0, retailPrice: 0, rateOverride: it.unitPrice != null ? String(it.unitPrice) : '', verified: false, hasPersonalPrice: false }));
    returnItems.push({ ...emptyRow(), quantity: 0 });
    let phone = '';
    let outstanding = 0;
    let advance = 0;
    if (inv.customerId) {
      const fromList = customers.find((c) => Number(c.id) === Number(inv.customerId));
      if (fromList) {
        phone = fromList.phone || '';
        outstanding = fromList.outstanding || 0;
        advance = fromList.advance || 0;
      } else {
        try {
          const c = await api.customers.get(inv.customerId);
          if (c) {
            phone = c.phone || '';
            outstanding = c.outstanding || 0;
            advance = c.advance || 0;
          }
        } catch (_) {}
      }
    }
    const invoiceOldBalance = inv.priorOutstanding == null ? outstanding : inv.priorOutstanding;
    const patch = {
      savedInvoiceId: inv.id, invoiceNo: inv.invoiceNumber, invoiceDate: inv.invoiceDate || null, billMode: inv.billingMode === 'retail' ? 'retail' : 'wholesale',
      customerId: inv.customerId || null, customerName: inv.customerName || '', customerQuery: inv.customerName || '',
      customerPhone: phone, customerOutstanding: invoiceOldBalance, customerAdvance: inv.priorAdvance == null ? (inv.advanceApplied || advance) : inv.priorAdvance, discount: inv.discount || 0, discountType: 'amount',
      amountReceived: inv.amountReceived != null ? String(inv.amountReceived) : '', amountEdited: true, applyAdvance: Number(inv.advanceApplied) > 0, notes: inv.notes || '', items,
      payMethod: 'cash', cashAmount: '', upiAmount: '', returnItems
    };
    if (preferTabId) { updateTab(preferTabId, patch); setActiveId(preferTabId); }
    else {
      const nt = { ...newTab(), ...patch, id: nextTabId() };
      setTabs((prev) => [...prev, nt]);
      setActiveId(nt.id);
    }
    showToast(`Loaded ${inv.invoiceNumber}`, 'success');
  }

  async function resolveInvoiceByNumber(q) {
    try {
      if (api.invoices.getByNumber) {
        const inv = await api.invoices.getByNumber(q);
        if (inv) return inv;
      }
    } catch (e) {
      console.warn('getByNumber failed, falling back to list', e?.message || e);
    }
    const list = await api.invoices.list({ search: q });
    if (!list?.length) return null;
    const lower = q.toLowerCase();
    const exact = list.find((i) => String(i.invoiceNumber || '').toLowerCase() === lower)
      || list.find((i) => String(i.invoiceNumber || '').toLowerCase().includes(lower))
      || list[0];
    if (!exact?.id) return null;
    return api.invoices.get(exact.id);
  }

  async function searchBillByNumber(raw) {
    const q = String(raw || '').trim();
    if (!q) return;
    try {
      const inv = await resolveInvoiceByNumber(q);
      if (!inv) { showToast('No bill found for that number', 'error'); return; }
      const existing = tabs.find((x) => x.savedInvoiceId === inv.id);
      if (existing) {
        setActiveId(existing.id);
        showToast(`Opened ${inv.invoiceNumber}`, 'success');
        return;
      }
      const hasLineItems = (tab.items || []).some((i) => i.productId);
      const isSavedThis = tab.savedInvoiceId && Number(tab.savedInvoiceId) === Number(inv.id);
      if (hasLineItems && !isSavedThis) {
        await loadInvoiceIntoTab(inv, null);
      } else {
        await loadInvoiceIntoTab(inv, tab.id);
      }
    } catch (e) {
      showToast(e.message || 'Could not load bill', 'error');
    }
  }

  async function openLastSavedBill() {
    const focusBillNumberAtEnd = () => {
      // Wait for the selected/opened tab to render before placing a plain caret
      // at the end of the bill number (do not select the number).
      setTimeout(() => {
        const input = billNoInputRef.current;
        if (!input) return;
        input.focus();
        const end = input.value.length;
        input.setSelectionRange?.(end, end);
      }, 80);
    };
    let id = getLastSavedId();
    try { if (!id) id = Number(sessionStorage.getItem('alif_last_bill_id')) || null; } catch (_) {}
    if (!id) {
      try { const list = await api.invoices.list({}); if (list?.length) id = list[0].id; } catch (_) {}
    }
    if (!id) { showToast('No previous bill to open', 'error'); return; }
    const existing = tabs.find((x) => x.savedInvoiceId === id);
    if (existing) { setActiveId(existing.id); focusBillNumberAtEnd(); showToast('Switched to last bill', 'success'); return; }
    try {
      const inv = await api.invoices.get(id);
      if (!inv) { showToast('Last bill not found', 'error'); return; }
      await loadInvoiceIntoTab(inv, null);
      focusBillNumberAtEnd();
    } catch (e) { showToast(e.message || 'Could not open last bill', 'error'); }
  }

  function openAddCustomer(prefillName) {
    setAddCustName(prefillName || (tab.customerQuery || '').trim() || '');
    setAddCustPhone('');
    setAddCustOpen(true);
    setShowCust(false);
  }

  async function saveNewCustomer() {
    const name = (addCustName || '').trim();
    if (!name) { showToast('Name required', 'error'); return; }
    setAddCustSaving(true);
    try {
      const created = await api.customers.create({ name, phone: (addCustPhone || '').trim() || null });
      const list = await api.customers.list({ activeOnly: true });
      setCustomers(list);
      selectCustomer(created || list.find((c) => c.name === name) || { id: created?.id, name, phone: addCustPhone, outstanding: 0, advance: 0 });
      setAddCustOpen(false);
      showToast('Customer added', 'success');
    } catch (e) { showToast(e.message || 'Could not add customer', 'error'); }
    finally { setAddCustSaving(false); }
  }

  function setItems(items) {
    const emptyCount = items.filter((item) => !item.productId).length;
    updateTab(tab.id, { items: emptyCount >= 15 ? items : [...items, ...Array.from({ length: 15 - emptyCount }, () => emptyRow())] });
  }
  function updateRow(rowKey, patch) {
    const items = tab.items.map((r) => (r.rowKey === rowKey ? { ...r, ...patch } : r));
    const hasEmpty = items.some((r) => !r.productId);
    setItems(hasEmpty ? items : [...items, emptyRow()]);
  }

  function applyProductToRow(rowKey, product, allowDuplicate = false) {
    if (!product) return;
    if (!allowDuplicate && (tab.items || []).some((r) => r.productId === product.id && r.rowKey !== rowKey)) {
      duplicateItemPromptRef.current = { rowKey, product };
      setDuplicateItemPrompt({ rowKey, product });
      return;
    }
    const pp = ppMap[product.id] ?? ppMap[String(product.id)];
    const hasPP = pp != null && !Number.isNaN(Number(pp));
    const items = tab.items.map((r) => r.rowKey === rowKey ? {
      ...r, productId: product.id, productName: product.name, category: (product.category && String(product.category).trim()) || null, unit: product.unit || null,
      stock: product.currentStock, wholesalePrice: product.wholesalePrice, retailPrice: product.retailPrice, mrp: product.mrp,
      quantity: r.quantity === '' || r.quantity == null ? 1 : r.quantity,
      rateOverride: hasPP ? String(pp) : '',
      hasPersonalPrice: hasPP,
      verified: r.verified
    } : r);
    const hasEmpty = items.some((r) => !r.productId);
    setItems(hasEmpty ? items : [...items, emptyRow()]);
    setShowSug(false); setSuggestions([]); setHighlight(-1); setActiveRowKey(null); setRowQuery('');
    requestAnimationFrame(() => { qtyInputRefs.current[rowKey]?.focus(); qtyInputRefs.current[rowKey]?.select?.(); });
  }

  function removeRow(rowKey) {
    let items = tab.items.filter((r) => r.rowKey !== rowKey);
    if (!items.length || items.every((r) => r.productId)) items = [...items, emptyRow()];
    setItems(items);
  }

  function cancelDuplicateItem() {
    const pending = duplicateItemPrompt;
    duplicateItemPromptRef.current = null;
    setDuplicateItemPrompt(null);
    if (pending?.rowKey) requestAnimationFrame(() => productInputRefs.current[pending.rowKey]?.focus());
  }

  function discardInvalidProductRow(rowKey, focusNewRow = false) {
    const products = (tab.items || []).filter((item) => item.rowKey !== rowKey && item.productId);
    const next = [...products, emptyRow()];
    setItems(next);
    setShowSug(false); setSuggestions([]); setHighlight(-1); setActiveRowKey(null); setRowQuery('');
    if (focusNewRow) requestAnimationFrame(() => productInputRefs.current[next[next.length - 1].rowKey]?.focus());
  }

  function updateReturnRow(rowKey, patch) {
    const rows = (tab.returnItems || []).map((r) => r.rowKey === rowKey ? { ...r, ...patch } : r);
    updateTab(tab.id, { returnItems: rows.some((r) => !r.productId) ? rows : [...rows, { ...emptyRow(), quantity: 0 }] });
  }
  function pickReturnProduct(rowKey, product) {
    if ((tab.returnItems || []).some((r) => r.productId === product.id && r.rowKey !== rowKey)) { showToast('Item already in returns', 'error'); return; }
    updateReturnRow(rowKey, { productId: product.id, productName: product.name, category: product.category || null, unit: product.unit || null, stock: product.currentStock, wholesalePrice: product.wholesalePrice, retailPrice: product.retailPrice, mrp: product.mrp, quantity: 0, rateOverride: '' });
  }
  function removeReturnRow(rowKey) {
    let rows = (tab.returnItems || []).filter((r) => r.rowKey !== rowKey);
    if (!rows.length || rows.every((r) => r.productId)) rows = [...rows, { ...emptyRow(), quantity: 0 }];
    updateTab(tab.id, { returnItems: rows });
  }

  const rateOf = (item) => {
    if (item.rateOverride !== '' && item.rateOverride != null && !Number.isNaN(Number(item.rateOverride))) return Number(item.rateOverride);
    return tab.billMode === 'retail' ? item.retailPrice : item.wholesalePrice;
  };
  const {
    itemAmount,
    filledItems,
    filledIds,
    subtotal,
    discountType,
    discountVal,
    roundOff,
    billAmount,
    oldBalance,
    totalAmount,
    paidAmount,
    customerAdvance,
    appliedAdvance,
    balanceAmount,
    previousBalance,
    grandTotal,
    received,
    stillDue,
    excess,
    returnCredit,
    returnItems,
    returnAmount,
  } = useBillCalculations(tab, rateOf);

  useEffect(() => {
    if (!tab || tab.amountEdited) return;
    const amountDueAfterAdvance = roundMoney(Math.max(0, totalAmount - appliedAdvance));
    const next = amountDueAfterAdvance > 0 || tab.applyAdvance ? String(amountDueAfterAdvance) : '';
    if (tab.payMethod === 'both') {
      const upiAmount = roundMoney(Math.min(Math.max(0, Number(tab.upiAmount) || 0), amountDueAfterAdvance));
      const cashAmount = roundMoney(amountDueAfterAdvance - upiAmount);
      if (String(tab.amountReceived ?? '') !== next || Number(tab.cashAmount) !== cashAmount || Number(tab.upiAmount) !== upiAmount) {
        updateTab(tab.id, { amountReceived: next, cashAmount: String(cashAmount), upiAmount: String(upiAmount) });
      }
    } else if (String(tab.amountReceived ?? '') !== next) {
      updateTab(tab.id, { amountReceived: next });
    }
  }, [totalAmount, appliedAdvance, tab?.id, tab?.amountEdited, tab?.applyAdvance, tab?.payMethod, tab?.amountReceived, tab?.cashAmount, tab?.upiAmount]);

  async function saveBill() {
    const isBalanceOnlyBill = !filledItems.length && !!tab.customerId && oldBalance > 0;
    if (!filledItems.length && !isBalanceOnlyBill) { showToast('Add a product, or select a customer with an old balance', 'error'); return; }
    if (saving || postSavePrint) return;
    setSaving(true);
    try {
      let notesOut = tab.notes || '';
      const pm = tab.payMethod || 'cash';
      if (pm === 'both') {
        const cAmt = Number(tab.cashAmount) || 0;
        const uAmt = Number(tab.upiAmount) || 0;
        const payLine = `Payment: Cash ${formatINR(cAmt)} + UPI ${formatINR(uAmt)}`;
        if (!notesOut.includes('Payment: Cash')) notesOut = notesOut ? `${notesOut}\n${payLine}` : payLine;
      } else if (pm === 'upi') {
        const payLine = 'Payment: UPI';
        if (!notesOut.includes('Payment: UPI') && !notesOut.includes('Payment: Cash')) notesOut = notesOut ? `${notesOut}\n${payLine}` : payLine;
      }
      const result = await api.invoices.save({
        invoiceId: tab.savedInvoiceId || undefined,
        invoiceDate: tab.invoiceDate || undefined,
        billingMode: tab.billMode === 'retail' ? 'retail' : 'wholesale',
        customerId: tab.customerId, customerName: tab.customerName, discount: discountVal, amountReceived: received,
        paymentMethod: tab.payMethod || 'cash',
        treatExcessAsAdvance: tab.treatExcessAsAdvance,
        applyAdvance: !!tab.applyAdvance,
        notes: notesOut,
        items: filledItems.map((i) => ({
          productId: i.productId, productName: i.productName, quantity: Number(i.quantity) || 0,
          priceMode: tab.billMode === 'retail' ? 'retail' : 'wholesale',
          unitPrice: i.rateOverride !== '' && i.rateOverride != null ? Number(i.rateOverride) : undefined,
          verified: !!i.verified
        })),
        returnItems: returnItems.map((i) => ({ productId: i.productId, productName: i.productName, quantity: Number(i.quantity) || 0, unitPrice: i.rateOverride !== '' && i.rateOverride != null ? Number(i.rateOverride) : undefined }))
      });
      setLastSaved(result.id, result.invoiceNumber);
      try { sessionStorage.setItem('alif_last_bill_id', String(result.id)); sessionStorage.setItem('alif_last_bill_no', result.invoiceNumber); } catch (_) {}
      showToast(`${result.updated ? 'Updated' : 'Saved'} ${result.invoiceNumber}`, 'success');
      // An invoice's old balance is the balance before this sale, never the
      // customer's new outstanding (which includes this invoice's own due).
      const balPatch = {
        savedInvoiceId: result.id,
        invoiceNo: result.invoiceNumber,
        invoiceDate: result.invoiceDate || tab.invoiceDate || null
      };
      if (result.priorOutstanding != null) balPatch.customerOutstanding = result.priorOutstanding;
      // Keep the advance that existed before this bill. A new advance created
      // by an overpayment on this bill must not be offered back to this bill.
      if (result.priorAdvance != null) balPatch.customerAdvance = result.priorAdvance;
      updateTab(tab.id, balPatch);
      try {
        const list = await api.customers.list({ activeOnly: true });
        setCustomers(list);
      } catch (_) {}

      setPostSavePrint({
        tabId: tab.id,
        invoiceNumber: result.invoiceNumber,
        updated: !!result.updated,
        printContext: { ...billPrintCtx(), tab: { ...tab, ...balPatch } },
      });
    } catch (err) { showToast(err.message || 'Save failed', 'error'); }
    finally { setSaving(false); }
  }

  async function resolvePostSavePrint(action) {
    const prompt = postSavePrint;
    if (!prompt || postSavePrintBusy) return;
    setPostSavePrintBusy(true);
    try {
      if (action === 'print') {
        const printResult = await printBillHtml(
          prompt.printContext,
          (html) => api.printHtml(html, { silent: true })
        );
        if (printResult?.ok === false) showToast(printResult.error || 'Print failed', 'error');
      }
      if (action === 'whatsapp') {
        await shareWhatsAppContext(prompt.printContext);
        return;
      }
      replaceSavedTabWithNewBill(prompt.tabId);
      setPostSavePrint(null);
    } finally {
      setPostSavePrintBusy(false);
    }
  }

  function billPrintCtx() {
    return {
      tab,
      filledItems,
      subtotal,
      discountType,
      discountVal,
      roundOff,
      billAmount,
      oldBalance,
      totalAmount,
      paidAmount,
      balanceAmount,
      appliedAdvance,
      returnCredit,
      returnAmount,
      excess,
      rateOf,
      itemAmount,
    };
  }

  function normalizeWhatsAppPhone(raw) {
    let d = String(raw || '').replace(/\D/g, '');
    if (!d) return '';
    if (d.length === 10) d = '91' + d;
    if (d.length === 11 && d.startsWith('0')) d = '91' + d.slice(1);
    return d;
  }

  /** Print Bill button — direct silent print. Ctrl+P uses silent: false (dialog). */
  async function printBill(opts = {}) {
    const silent = opts.silent !== false;
    if (!tab?.savedInvoiceId) { showToast('Save the bill first, then print', 'error'); return; }
    try {
      const res = await printBillHtml(
        billPrintCtx(),
        (html) => api.printHtml(html, { silent })
      );
      if (res && res.ok === false) showToast(res.error || 'Print failed', 'error');
      else if (res?.silent) showToast('Sent to printer', 'success');
    } catch (err) {
      showToast(err?.message || 'Print failed', 'error');
    }
  }

  async function shareWhatsAppContext(ctx) {
    const isBalanceOnlyBill = !ctx.filledItems.length && !!ctx.tab.customerId && Number(ctx.oldBalance) > 0;
    if (!ctx.filledItems.length && !isBalanceOnlyBill) { showToast('Add items or select a customer with an old balance', 'error'); return; }
    if (!ctx.tab.savedInvoiceId) { showToast('Save the bill first, then share on WhatsApp', 'error'); return; }

    let phoneRaw = ctx.tab.customerPhone || '';
    if (!phoneRaw && ctx.tab.customerId) {
      const fromList = customers.find((c) => Number(c.id) === Number(ctx.tab.customerId));
      if (fromList?.phone) phoneRaw = fromList.phone;
      else {
        try {
          const c = await api.customers.get(ctx.tab.customerId);
          if (c?.phone) {
            phoneRaw = c.phone;
            updateTab(ctx.tab.id, { customerPhone: c.phone });
          }
        } catch (_) {}
      }
    }

    const phone = normalizeWhatsAppPhone(phoneRaw);
    const text = encodeURIComponent(buildBillText(ctx));
    const url = phone
      ? `https://wa.me/${phone}?text=${text}`
      : `https://wa.me/?text=${text}`;
    try {
      if (api.openExternal) await api.openExternal(url);
      else window.open(url, '_blank');
    } catch {
      window.open(url, '_blank');
    }
  }

  function shareWhatsApp() {
    return shareWhatsAppContext(billPrintCtx());
  }

  function placeDropdown(rowKey) {
    try {
      const input = productInputRefs.current[rowKey];
      if (!input) { setDropdownPosition(null); return; }
      const rect = input.getBoundingClientRect();
      const gutter = 8;
      const viewportWidth = window.innerWidth;
      const viewportHeight = window.innerHeight;
      const width = Math.min(Math.max(rect.width, 520), viewportWidth - gutter * 2);
      const left = Math.min(Math.max(gutter, rect.left), viewportWidth - width - gutter);
      const spaceBelow = viewportHeight - rect.bottom - gutter;
      const spaceAbove = rect.top - gutter;
      const opensUp = spaceBelow < 260 && spaceAbove > spaceBelow;
      setDropdownPosition({
        left,
        width,
        maxHeight: Math.max(96, Math.min(320, opensUp ? spaceAbove : spaceBelow)),
        ...(opensUp
          ? { bottom: viewportHeight - rect.top + 4 }
          : { top: rect.bottom + 4 }),
      });
    } catch { setDropdownPosition(null); }
  }

  function focusFirstProduct() {
    const items = tab.items || [];
    const first = items.find((i) => !i.productId) || items[0];
    if (first) productInputRefs.current[first.rowKey]?.focus();
  }

  function focusCell(kind, idx) {
    const items = tab.items || [];
    if (idx < 0 || idx >= items.length) return;
    const row = items[idx];
    const key = row.rowKey;
    let control = null;
    if (kind === 'product') control = productInputRefs.current[key];
    else if (kind === 'qty') {
      control = qtyInputRefs.current[key];
    } else if (kind === 'verify') control = verifyRefs.current[key];
    else if (kind === 'rate') {
      control = rateInputRefs.current[key];
    }
    if (!control) return;
    control.focus();
    control.select?.();
    requestAnimationFrame(() => {
      const viewport = tableWrapRef.current;
      if (!viewport) return;
      const header = viewport.querySelector('thead');
      const viewportRect = viewport.getBoundingClientRect();
      const controlRect = control.getBoundingClientRect();
      const headerHeight = header?.getBoundingClientRect().height || 0;
      const visibleTop = viewportRect.top + headerHeight + 2;
      const visibleBottom = viewportRect.bottom - 2;
      if (controlRect.top < visibleTop) {
        viewport.scrollTop -= visibleTop - controlRect.top;
      } else if (controlRect.bottom > visibleBottom) {
        viewport.scrollTop += controlRect.bottom - visibleBottom;
      }
    });
  }

  function focusReturnSection() {
    if (tab.returnOpen) {
      setTimeout(() => returnProductInputRef.current?.focus(), 0);
      return;
    }
    setTimeout(() => returnToggleRef.current?.focus(), 0);
  }

  function focusNotes() {
    requestAnimationFrame(() => notesRef.current?.focus());
  }

  function focusLastBillItem() {
    const lastIndex = Math.max(0, (tab.items || []).length - 1);
    focusCell('product', lastIndex);
  }

  function focusReturnOrLastBillItem() {
    if (tab.returnOpen) {
      window.dispatchEvent(new CustomEvent('alif:focus-last-return-item'));
      return;
    }
    setTimeout(() => returnToggleRef.current?.focus(), 0);
  }

  /** Block number-input spinner; arrows navigate only. */
  function blockNumberSpin(e) {
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      return true;
    }
    return false;
  }

  function onProductKey(e, row, idx) {
    const list = suggestionsRef.current || [];
    const selectable = () => list.map((p, i) => ({ p, i }));
    if (showSug && (e.key === 'ArrowDown' || e.key === 'ArrowUp') && list.length > 0) {
      const opts = selectable();
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setShowSug(true);
        setHighlight((h) => (opts.find(({ i }) => i > h) || opts[opts.length - 1]).i);
      } else {
        e.preventDefault();
        setShowSug(true);
        setHighlight((h) => ([...opts].reverse().find(({ i }) => i < h) || opts[0]).i);
      }
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (idx >= (tab.items || []).length - 1) focusReturnSection();
      else focusCell('product', idx + 1);
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (idx <= 0) {
        customerInputRef.current?.focus();
        return;
      }
      focusCell('product', idx - 1);
      return;
    }
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      if (row.productId) focusCell('qty', idx);
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      if (row.productId && !showSug) {
        qtyInputRefs.current[row.rowKey]?.focus();
        qtyInputRefs.current[row.rowKey]?.select?.();
        return;
      }
      const hi = highlightRef.current;
      let product = (hi >= 0 && list[hi]) || null;
      if (!product) product = selectable()[0]?.p || list[0];
      if (product) applyProductToRow(row.rowKey, product);
      else discardInvalidProductRow(row.rowKey, true);
    } else if (e.key === 'Escape') {
      setShowSug(false);
      setHighlight(-1);
    } else if (e.key === 'Tab' && !e.shiftKey && row.productId) {
      e.preventDefault();
      qtyInputRefs.current[row.rowKey]?.focus();
    }
  }

  function onQtyKey(e, row, idx) {
    if (blockNumberSpin(e)) {
      if (e.key === 'ArrowDown') {
        const next = idx + 1;
        if (next < (tab.items || []).length && tab.items[next].productId) focusCell('qty', next);
        else if (next < (tab.items || []).length) focusCell('product', next);
        else focusReturnSection();
      }
      else if (e.key === 'ArrowUp') {
        if (idx <= 0) customerInputRef.current?.focus();
        else if (tab.items[idx - 1]?.productId) focusCell('qty', idx - 1);
        else focusCell('product', idx - 1);
      }
      return;
    }
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      focusCell('product', idx);
      return;
    }
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      if (row.productId) focusCell('verify', idx);
      return;
    }
    if (e.key === 'Tab' && !e.shiftKey && row.productId) {
      e.preventDefault();
      rateInputRefs.current[row.rowKey]?.focus();
      rateInputRefs.current[row.rowKey]?.select?.();
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      rateInputRefs.current[row.rowKey]?.focus();
      rateInputRefs.current[row.rowKey]?.select?.();
    }
  }

  function advanceFromRateRow(idx) {
    const items = tab.items;
    let next = items[idx + 1];
    if (!next) {
      const withEmpty = [...items, emptyRow()];
      setItems(withEmpty);
      next = withEmpty[withEmpty.length - 1];
    }
    requestAnimationFrame(() => { productInputRefs.current[next.rowKey]?.focus(); });
  }

  function openRateCalculator(row) {
    if (!row?.productId) return;
    setCalcRowKey(row.rowKey);
    setCalcOpen(true);
  }

  function applyCalculatorRate(value) {
    if (!calcRowKey) return;
    const key = calcRowKey;
    const row = tab.items.find((r) => r.rowKey === key);
    updateRow(key, {
      rateOverride: value,
      hasPersonalPrice: row?.hasPersonalPrice,
    });
    setCalcOpen(false);
    setCalcRowKey(null);
    requestAnimationFrame(() => {
      rateInputRefs.current[key]?.focus();
      rateInputRefs.current[key]?.select?.();
    });
  }

  function closeRateCalculator() {
    const key = calcRowKey;
    setCalcOpen(false);
    setCalcRowKey(null);
    if (key) {
      requestAnimationFrame(() => rateInputRefs.current[key]?.focus());
    }
  }

  function onRateKey(e, row, idx) {
    if (blockNumberSpin(e)) {
      if (e.key === 'ArrowDown') {
        const next = idx + 1;
        if (next < (tab.items || []).length && tab.items[next].productId) focusCell('rate', next);
        else if (next < (tab.items || []).length) focusCell('product', next);
        else focusReturnSection();
      }
      else if (e.key === 'ArrowUp') {
        if (idx <= 0) customerInputRef.current?.focus();
        else if (tab.items[idx - 1]?.productId) focusCell('rate', idx - 1);
        else focusCell('product', idx - 1);
      }
      return;
    }
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      focusCell('verify', idx);
      return;
    }
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      advanceFromRateRow(idx);
      return;
    }
    if (e.key === 'F10') {
      e.preventDefault();
      openRateCalculator(row);
      return;
    }
    if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault();
      advanceFromRateRow(idx);
    }
  }

  function onVerifyKey(e, row, idx) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      for (let i = idx + 1; i < tab.items.length; i++) {
        if (tab.items[i].productId) {
          verifyRefs.current[tab.items[i].rowKey]?.focus();
          return;
        }
      }
      focusReturnSection();
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      for (let i = idx - 1; i >= 0; i--) {
        if (tab.items[i].productId) {
          verifyRefs.current[tab.items[i].rowKey]?.focus();
          return;
        }
      }
      if (idx <= 0) customerInputRef.current?.focus();
      return;
    }
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      focusCell('qty', idx);
      return;
    }
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      focusCell('rate', idx);
      return;
    }
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      if (!row.productId) return;
      updateRow(row.rowKey, { verified: !row.verified });
      if (e.key === 'Enter') {
        for (let i = idx + 1; i < tab.items.length; i++) {
          if (tab.items[i].productId) {
            requestAnimationFrame(() => verifyRefs.current[tab.items[i].rowKey]?.focus());
            break;
          }
        }
      }
    }
  }

  function onWrKey(e) {
    if (savedBillHeaderLocked && ['w', 'r'].includes(e.key.toLowerCase())) {
      e.preventDefault();
      setLockedEditField('Wholesale/Retail mode');
      return;
    }
    const k = e.key.toLowerCase();
    if (k === 'w') { e.preventDefault(); updateTab(tab.id, { billMode: 'wholesale' }); }
    else if (k === 'r') { e.preventDefault(); updateTab(tab.id, { billMode: 'retail' }); }
    else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      customerInputRef.current?.focus();
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      billNoInputRef.current?.focus();
      billNoInputRef.current?.select?.();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      focusFirstProduct();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      focusFirstProduct();
    }
  }


  if (!tab) return null;
  const savedBillHeaderLocked = !!tab.savedInvoiceId;
  const closeLockedEdit = () => {
    const source = lockedEditReturnRef.current;
    lockedEditReturnRef.current = null;
    setLockedEditField('');
    requestAnimationFrame(() => {
      const scope = source?.closest?.('.billing-summary-panel') || document.querySelector('.billing-summary-panel');
      const controls = Array.from(scope?.querySelectorAll('[data-billing-summary-focus], button, input, select, textarea') || [])
        .filter((control) => !control.disabled && control.offsetParent !== null);
      const index = source ? controls.indexOf(source) : -1;
      (controls[index + 1] || controls[0])?.focus();
    });
  };

  const custQ = (tab.customerQuery || '').trim().toLowerCase();
  const custMatches = customers.filter((c) => {
    if (!custQ) return true;
    return (c.name || '').toLowerCase().includes(custQ) || (c.phone || '').toLowerCase().includes(custQ);
  });
  const showAddCustInList = custQ.length > 0 && !custMatches.some((c) => (c.name || '').toLowerCase() === custQ);
  const custOptions = (() => {
    const opts = [{ kind: 'walkin' }];
    for (const c of custMatches) opts.push({ kind: 'customer', c });
    if (showAddCustInList) opts.push({ kind: 'add' });
    return opts;
  })();
  const invoiceDate = (() => {
    const value = tab.invoiceDate ? new Date(String(tab.invoiceDate).replace(' ', 'T')) : new Date();
    return Number.isNaN(value.getTime()) ? new Date().toLocaleDateString('en-GB') : value.toLocaleDateString('en-GB');
  })();

  return (
    <div className="billing-page flex flex-col h-full bg-[#eef2f7] min-h-0">
      <BillingTabs tabs={tabs} activeId={activeId} onSelect={setActiveId} onClose={closeTab} onAdd={addTab} />
      <div className="flex-1 min-h-0 flex overflow-hidden">
        <div className="flex-1 min-w-0 flex flex-col min-h-0 px-3 py-2">
          <div className="grid grid-cols-12 gap-2 mb-2 shrink-0">
            <div className="col-span-12 md:col-span-4">
              <label className="block text-[11px] font-bold text-black mb-0.5">Customer</label>
              <div className="relative">
                <input ref={customerInputRef} data-billing-customer-search type="text" readOnly={savedBillHeaderLocked} className="field bg-white pr-9" placeholder="Search name or phone…"
                  value={tab.customerQuery != null ? tab.customerQuery : tab.customerName || ''}
                  onChange={(e) => {
                    if (savedBillHeaderLocked) { setLockedEditField('Customer details'); return; }
                    const query = e.target.value;
                    const exactMatches = customers.filter((customer) => (customer.name || '').trim().toLowerCase() === query.trim().toLowerCase());
                    if (query.trim() && exactMatches.length === 1) {
                      selectCustomer(exactMatches[0], false);
                      setShowCust(false);
                    } else {
                      updateTab(tab.id, { customerQuery: query, customerId: null, customerName: '', customerPhone: '', customerOutstanding: 0, customerAdvance: 0 });
                      setShowCust(query.trim().length > 0);
                    }
                    setCustHighlight(0);
                  }}
                  onFocus={(e) => e.target.select()} onBlur={() => setTimeout(() => setShowCust(false), 180)}
                  onKeyDown={(e) => {
                    if (savedBillHeaderLocked && (e.key.length === 1 || e.key === 'Backspace' || e.key === 'Delete')) { e.preventDefault(); setLockedEditField('Customer details'); return; }
                    if (e.key === 'Tab' && !e.shiftKey) { setShowCust(false); setTimeout(() => wrRef.current?.focus(), 0); return; }
                    if (!showCust && e.key === 'ArrowRight') {
                      e.preventDefault();
                      setShowCust(false);
                      wrRef.current?.focus();
                      return;
                    }
                    if (!showCust && e.key === 'ArrowDown') {
                      e.preventDefault();
                      setShowCust(false);
                      focusFirstProduct();
                      return;
                    }
                    if (!showCust && e.key === 'ArrowUp') {
                      e.preventDefault();
                      window.dispatchEvent(new CustomEvent('alif:focus-billing-tab'));
                      return;
                    }
                    if (!showCust && e.key === 'Enter') {
                      e.preventDefault();
                      wrRef.current?.focus();
                      return;
                    }
                    if (!showCust) return;
                    const max = Math.max(0, custOptions.length - 1);
                    if (e.key === 'ArrowDown') { e.preventDefault(); setCustHighlight((h) => Math.min(h + 1, max)); }
                    else if (e.key === 'ArrowUp') { e.preventDefault(); setCustHighlight((h) => Math.max(h - 1, 0)); }
                    else if (e.key === 'Enter') {
                      e.preventDefault();
                      const opt = custOptions[custHighlight] || custOptions[0];
                      if (!opt) return;
                      if (opt.kind === 'walkin') { selectCustomer(null); setShowCust(false); }
                      else if (opt.kind === 'customer') { selectCustomer(opt.c); setShowCust(false); }
                      else if (opt.kind === 'add') { openAddCustomer(tab.customerQuery); }
                    } else if (e.key === 'Escape') setShowCust(false);
                    else if (e.key === 'ArrowRight') { e.preventDefault(); setShowCust(false); wrRef.current?.focus(); }
                  }} />
                <button type="button" title="Add customer" className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-500 hover:text-blue-600 hover:bg-blue-50" onMouseDown={(e) => { e.preventDefault(); openAddCustomer(); }}><UserPlus size={16} /></button>
                {showCust && (
                  <div ref={custListRef} className="absolute left-0 right-0 top-full mt-1 z-50 bg-white border-2 border-[#1a1a1a] rounded-xl shadow-xl max-h-52 overflow-auto">
                    {custOptions.map((opt, oi) => {
                      const active = oi === custHighlight;
                      const base = `w-full text-left px-3 py-1.5 text-sm border-b border-slate-50 last:border-0 ${active ? 'bg-slate-950 [&_*]:!text-white' : 'hover:bg-slate-100'}`;
                      if (opt.kind === 'walkin') return (<button key="walkin" type="button" data-cust-idx={oi} className={`${base} text-slate-600`} onMouseDown={(e) => { e.preventDefault(); selectCustomer(null); setShowCust(false); }} onMouseEnter={() => setCustHighlight(oi)}>Walk-in / none</button>);
                      if (opt.kind === 'add') return (<button key="add" type="button" data-cust-idx={oi} className={`${base} font-semibold text-blue-700`} onMouseDown={(e) => { e.preventDefault(); openAddCustomer(tab.customerQuery); }} onMouseEnter={() => setCustHighlight(oi)}><span className="inline-flex items-center gap-2"><Plus size={14} /> Add this customer “{(tab.customerQuery || '').trim()}”</span></button>);
                      const c = opt.c;
                      return (<button key={c.id} type="button" data-cust-idx={oi} className={base} onMouseDown={(e) => { e.preventDefault(); selectCustomer(c); setShowCust(false); }} onMouseEnter={() => setCustHighlight(oi)}><div className="font-medium text-black">{c.name}</div><div className="text-[11px] text-slate-500">{c.phone || '—'}{c.outstanding > 0 ? ` · Old Balance ${formatINR(c.outstanding)}` : ''}</div></button>);
                    })}
                  </div>
                )}
              </div>
            </div>
            <div className="col-span-4 md:col-span-2">
              <label className="block text-[11px] font-bold text-black mb-0.5">W / R</label>
              <div ref={wrRef} tabIndex={0} onKeyDown={(e) => {
                onWrKey(e);
                if (e.key === 'Tab' && !e.shiftKey) {
                  e.preventDefault();
                  const first = (tab.items || []).find((i) => !i.productId) || tab.items?.[0];
                  if (first) productInputRefs.current[first.rowKey]?.focus();
                }
              }} className="flex items-center justify-center rounded-md border border-slate-200 h-[34px] bg-white text-xs font-bold text-black focus:ring-2 focus:ring-blue-200 outline-none" title="Press W or R · Tab → products" aria-label={`Billing mode: ${tab.billMode === 'retail' ? 'retail' : 'wholesale'}`}>
                {tab.billMode === 'retail' ? 'R' : 'W'}
              </div>
            </div>
            <div className="col-span-4 md:col-span-3"><label className="block text-[11px] font-bold text-black mb-0.5">Bill date</label><input className="field bg-white" value={invoiceDate} readOnly /></div>
            <div className="col-span-4 md:col-span-3"><label className="block text-[11px] font-bold text-black mb-0.5">Bill no.</label>
              <input ref={billNoInputRef} className="field bg-white font-mono font-semibold text-slate-700" value={tab.invoiceNo || ''} placeholder="Empty until save · or search saved bill" title="Type an existing bill number and press Enter to open it · F4 new tab here"
                onFocus={(e) => e.target.select()}
                onChange={(e) => updateTab(tab.id, { invoiceNo: e.target.value })}
                onBeforeInput={(e) => { if (e.data === '☺' || e.data === '\u0001') e.preventDefault(); }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    const q = (tab.invoiceNo || '').trim();
                    if (q) searchBillByNumber(q);
                    return;
                  }
                  if (e.key === 'ArrowLeft') {
                    e.preventDefault();
                    wrRef.current?.focus();
                    return;
                  }
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    focusFirstProduct();
                  }
                }}
                onBlur={() => { /* bill no assigned on save only */ }} />
            </div>
          </div>


          <div ref={tableWrapRef} className="pos-table-wrap flex-1 min-h-0 overflow-auto mb-2 relative">
            <table className="pos-table">
              <thead className="sticky top-0 z-10"><tr>
                <th className="text-center" style={{ width: 36 }}>#</th>
                <th style={{ width: 240, minWidth: 180 }}>Product</th>
                <th className="text-center" style={{ width: 64 }}>Unit</th>
                <th className="text-center" style={{ width: 72 }}>Qty</th>
                <th className="text-center" style={{ width: 36 }} title="Verified">✓</th>
                <th className="text-right num" style={{ width: 100 }}>Rate (₹)</th>
                <th className="text-right num" style={{ width: 110 }}>Amount (₹)</th>
                <th className="text-center" style={{ width: 40 }}></th>
              </tr></thead>
              <tbody>
                {tab.items.map((row, idx) => {
                  const isActive = activeRowKey === row.rowKey && showSug && (rowQuery || '').trim().length > 0;
                  const serial = idx + 1;
                  return (
                    <tr key={row.rowKey}>
                      <td className="text-center text-black font-bold">{serial}</td>
                      <td className="relative">
                        <input data-billing-product-row ref={(el) => { if (el) productInputRefs.current[row.rowKey] = el; }}
                          className="w-full bg-transparent border-0 outline-none font-bold text-black text-[13.5px] py-0.5 px-0"
                          value={activeRowKey === row.rowKey && showSug ? rowQuery : row.productName || ''}
                          onChange={(e) => { const v = e.target.value; setActiveRowKey(row.rowKey); setRowQuery(v); setShowSug(v.trim().length > 0); placeDropdown(row.rowKey); if (v.trim().length > 0) window.dispatchEvent(new CustomEvent('alif:collapse-sidebar')); if (row.productId) updateRow(row.rowKey, { productId: null, productName: v, unit: null, stock: null }); else updateRow(row.rowKey, { productName: v }); }}
                          onFocus={(e) => { e.target.select(); setActiveRowKey(row.rowKey); setRowQuery(row.productName || ''); setShowSug(false); setSuggestions([]); }}
                          onBlur={() => setTimeout(() => { setShowSug(false); if (!row.productId && row.productName.trim() && !duplicateItemPromptRef.current) discardInvalidProductRow(row.rowKey); }, 160)}
                          onKeyDown={(e) => onProductKey(e, row, idx)} />
                        {isActive && dropdownPosition && createPortal(
                          <div ref={listBoxRef} role="listbox" className="fixed z-[9999] overflow-y-auto rounded-lg border-2 border-[#1a1a1a] bg-white shadow-xl" style={dropdownPosition}>
                            {suggestions.length === 0 ? <div className="px-3 py-2 text-xs text-slate-500">No match</div> : suggestions.map((p, si) => {
                              const onBill = filledIds.has(p.id);
                              return (
                                <button key={p.id} type="button" data-sug-idx={si}
                                  className={`w-full text-left px-2 py-0.5 text-[13px] border-b border-slate-100 last:border-0 flex items-center gap-2 ${si === highlight ? 'bg-slate-950 [&_span]:!text-white' : 'hover:bg-slate-100'}`}
                                  onMouseDown={(e) => { e.preventDefault(); applyProductToRow(row.rowKey, p); }}
                                  onMouseEnter={() => setHighlight(si)}>
                                  <span className="font-bold text-black flex-1 min-w-0 truncate">{p.name}</span>
                                  {onBill && <span className="text-[10px] font-semibold text-black shrink-0">On bill</span>}
                                  <span className="text-[11px] text-black font-bold shrink-0 tabular-nums">Stk {p.currentStock}</span>
                                  <span className="text-[11px] text-black font-bold shrink-0 tabular-nums w-[72px] text-right">W {formatINR(p.wholesalePrice)}</span>
                                  <span className="text-[11px] text-black font-bold shrink-0 tabular-nums w-[72px] text-right">R {formatINR(p.retailPrice)}</span>
                                </button>
                              );
                            })}
                          </div>
                        , document.body)}
                      </td>
                      <td className="text-center text-[13px] text-black font-bold">{row.productId ? (unitLabels[row.unit] || row.unit || '—') : '—'}</td>
                      <td className="text-center">
                        <input ref={(el) => { if (el) qtyInputRefs.current[row.rowKey] = el; }} type="number" min="0" step="1" disabled={!row.productId} value={row.quantity}
                          onFocus={(e) => e.target.select()}
                          onChange={(e) => updateRow(row.rowKey, { quantity: e.target.value })} onKeyDown={(e) => onQtyKey(e, row, idx)}
                          className="w-14 text-center bg-transparent border-0 outline-none font-semibold text-black py-0.5 mx-auto" />
                      </td>
                      <td className="text-center">
                        <input ref={(el) => { if (el) verifyRefs.current[row.rowKey] = el; }} type="checkbox" className="w-4 h-4 accent-blue-600" disabled={!row.productId} checked={!!row.verified} onChange={(e) => updateRow(row.rowKey, { verified: e.target.checked })} onKeyDown={(e) => onVerifyKey(e, row, idx)} title="Verified · ↑↓ · Space" />
                      </td>
                      <td className="text-right num">
                        {row.productId ? (
                          <div className="flex flex-col items-end gap-0.5 py-0.5">
                            <div className="flex items-center justify-end gap-0.5">
                              <input
                                ref={(el) => { if (el) rateInputRefs.current[row.rowKey] = el; }}
                                type="number"
                                min="0"
                                step="0.01"
                                value={row.rateOverride !== '' && row.rateOverride != null ? row.rateOverride : rateOf(row)}
                                onFocus={(e) => e.target.select()}
                                onChange={(e) => updateRow(row.rowKey, {
                                  rateOverride: e.target.value,
                                  hasPersonalPrice: row.hasPersonalPrice
                                })}
                                onKeyDown={(e) => onRateKey(e, row, idx)}
                                className={row.hasPersonalPrice
                                  ? 'w-20 text-right rounded px-1.5 py-0.5 font-semibold text-black outline-none border border-amber-200 bg-amber-100'
                                  : 'w-20 text-right bg-transparent border-0 outline-none font-semibold text-black py-0.5'}
                                title={row.hasPersonalPrice ? 'Personal price (editable) · F10 calculator' : 'Rate · F10 calculator'}
                              />
                            </div>
                            {row.hasPersonalPrice ? (
                              <span className="text-[11px] text-black font-bold tabular-nums leading-none" title="List rate (W/R)">
                                {formatINR(tab.billMode === 'retail' ? row.retailPrice : row.wholesalePrice)}
                              </span>
                            ) : null}
                          </div>
                        ) : <span className="text-slate-300">—</span>}
                      </td>
                      <td className="text-right num font-bold text-black">{row.productId ? formatINR(itemAmount(row)) : '—'}</td>
                      <td className="text-center">{row.productId ? (<button type="button" title="Remove" onClick={() => removeRow(row.rowKey)} className="inline-flex p-1 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50"><Trash2 size={14} /></button>) : null}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <button ref={returnToggleRef} type="button" onClick={() => { const next = !tab.returnOpen; updateTab(tab.id, { returnOpen: next }); if (next) setTimeout(() => returnProductInputRef.current?.focus(), 0); }} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (!tab.returnOpen) { updateTab(tab.id, { returnOpen: true }); setTimeout(() => returnProductInputRef.current?.focus(), 0); } } else if (e.key === 'ArrowUp' && !tab.returnOpen) { e.preventDefault(); focusLastBillItem(); } else if (e.key === 'ArrowDown' && !tab.returnOpen) { e.preventDefault(); focusNotes(); } }} className={`shrink-0 mb-2 w-full rounded-lg border px-3 py-2 text-left text-xs font-bold transition ${tab.returnOpen ? 'border-rose-400 bg-rose-50 text-rose-800' : 'border-slate-300 bg-white text-slate-700 hover:border-rose-300 hover:bg-rose-50'}`} title="Add return items (Alt+R)"><RotateCcw size={14} className="mr-2 inline" /> Return Items <span className="font-normal text-rose-700">— returned stock is added back on save</span><span className="float-right">{tab.returnOpen ? '▲' : '▼'}</span></button>
          {tab.returnOpen && <InlineReturnTable items={tab.returnItems || [{ ...emptyRow(), quantity: 0 }]} billMode={tab.billMode} onPick={pickReturnProduct} onChange={updateReturnRow} onRemove={removeReturnRow} search={(q) => api.products.search(q)} inputRef={returnProductInputRef} onArrowDownPastLast={focusNotes} onArrowUpPastFirst={focusLastBillItem} />}
          <div className="shrink-0 mb-1">
            <label className="block text-[11px] font-bold text-black mb-0.5">Notes</label>
            <textarea ref={notesRef} className="field bg-white min-h-[48px] resize-y" placeholder="Thank you for your business!" value={tab.notes || ''} onFocus={(e) => e.target.select()} onChange={(e) => updateTab(tab.id, { notes: e.target.value })} onKeyDown={(e) => { if (e.key === 'ArrowUp') { e.preventDefault(); focusReturnOrLastBillItem(); } }} />
          </div>
          <p className="text-[10px] text-black/45 shrink-0 pb-1">Bill no. Enter to load · F4 bill no. / new tab when items exist · Ctrl+T / F8 new → customer · Ctrl+W close · Alt+1 last bill · F1 help</p>
        </div>

        <DuplicateBillItemDialog
          open={!!duplicateItemPrompt}
          productName={duplicateItemPrompt?.product?.name || ''}
          onConfirm={() => { const pending = duplicateItemPrompt; duplicateItemPromptRef.current = null; setDuplicateItemPrompt(null); if (pending) applyProductToRow(pending.rowKey, pending.product, true); }}
          onCancel={cancelDuplicateItem}
        />
        <EditLockedDialog open={!!lockedEditField} field={lockedEditField} onClose={closeLockedEdit} />

        <BillSummaryPanel
            tab={tab}
            subtotal={subtotal}
            discountVal={discountVal}
            roundOff={roundOff}
            billAmount={billAmount}
            oldBalance={oldBalance}
            totalAmount={totalAmount}
            received={received}
            stillDue={stillDue}
            excess={excess}
            customerAdvance={customerAdvance}
            appliedAdvance={appliedAdvance}
            returnCredit={returnCredit}
            returnAmount={returnAmount}
            saving={saving}
            hasItems={filledItems.length > 0 || (!!tab.customerId && oldBalance > 0)}
            onUpdateTab={(patch) => updateTab(tab.id, patch)}
            onSave={saveBill}
            onWhatsApp={shareWhatsApp}
            onPrint={printBill}
            onPreview={() => setPreviewOpen(true)}
            previewButtonRef={previewButtonRef}
            onLockedEdit={(field, source) => { lockedEditReturnRef.current = source || null; setLockedEditField(field); }}
          />
      </div>

      <BillPreviewModal
        open={previewOpen}
        ctx={billPrintCtx()}
        onClose={() => {
          setPreviewOpen(false);
          requestAnimationFrame(() => previewButtonRef.current?.focus());
        }}
        onSave={saveBill}
        onPrint={() => { setPreviewOpen(false); printBill(); }}
        onWhatsApp={() => { setPreviewOpen(false); shareWhatsApp(); }}
      />

      <AddCustomerModal
        open={addCustOpen}
        addCustName={addCustName}
        addCustPhone={addCustPhone}
        addCustSaving={addCustSaving}
        onChangeName={setAddCustName}
        onChangePhone={setAddCustPhone}
        onClose={() => setAddCustOpen(false)}
        onSave={saveNewCustomer}
      />

      <PostSavePrintDialog
        open={!!postSavePrint}
        invoiceNumber={postSavePrint?.invoiceNumber || ''}
        updated={!!postSavePrint?.updated}
        busy={postSavePrintBusy}
        onPrint={() => resolvePostSavePrint('print')}
        onWhatsApp={() => resolvePostSavePrint('whatsapp')}
        onSkip={() => resolvePostSavePrint('close')}
      />

      <RateCalculatorModal
        open={calcOpen}
        productName={
          calcRowKey
            ? (tab.items.find((r) => r.rowKey === calcRowKey)?.productName || '')
            : ''
        }
        initialValue={
          calcRowKey
            ? (() => {
                const row = tab.items.find((r) => r.rowKey === calcRowKey);
                if (!row) return 0;
                return row.rateOverride !== '' && row.rateOverride != null
                  ? row.rateOverride
                  : rateOf(row);
              })()
            : 0
        }
        onApply={applyCalculatorRate}
        onClose={closeRateCalculator}
      />
    </div>
  );
}
