import { useState, useEffect, useCallback } from 'react';
import { Maximize2, Minimize2 } from 'lucide-react';
import Sidebar from './components/Sidebar';
import Billing from './pages/Billing';
import Products from './pages/Products';
import Stock from './pages/Stock';
import Customers from './pages/Customers';
import Ledger from './pages/Ledger';
import Sales from './pages/Sales';
import Reports from './pages/Reports';
import Settings from './pages/Settings';
import HelpModal from './components/HelpModal';
import Toast from './components/Toast';
import { api } from './utils/api';

export default function App() {
  const [page, setPage] = useState('billing');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(true);
  const [sidebarPinned, setSidebarPinned] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [toast, setToast] = useState(null);
  const [ready, setReady] = useState(false);

  const showToast = useCallback((message, type = 'info') => {
    setToast({ message, type, id: Date.now() });
  }, []);

  useEffect(() => {
    (async () => {
      try {
        if (!api.isElectron) {
          showToast('Open with npm run electron:dev — browser-only mode cannot save data', 'error');
        } else {
          const products = await api.products.list({ activeOnly: false });
          if (!products || products.length === 0) {
            const res = await api.demo.load();
            showToast(res.alreadyLoaded ? 'Database ready' : `Demo data loaded (${res.count} products)`, 'success');
          }
        }
      } catch (e) {
        console.warn(e);
        showToast(e.message || 'Startup warning', 'error');
      } finally {
        setReady(true);
      }
    })();
  }, [showToast]);

  const [isFullscreen, setIsFullscreen] = useState(!!document.fullscreenElement);

  useEffect(() => {
    const onFs = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  useEffect(() => {
    if (!ready) return undefined;
    const restorePageFocus = () => {
      const main = document.querySelector('main');
      if (!main) return;
      const active = document.activeElement;
      if (active && active !== document.body && active !== document.documentElement && main.contains(active)) return;

      if (page === 'billing') {
        const customer = main.querySelector('[data-billing-customer-search]');
        if (customer && !customer.value.trim()) { customer.focus(); return; }
        const nextProduct = main.querySelector('[data-billing-product-row]:not(:disabled)');
        if (nextProduct) { nextProduct.focus(); return; }
        customer?.focus();
        return;
      }

      main.querySelector('input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), button:not([disabled]), [tabindex="0"]')?.focus();
    };
    const timer = window.setTimeout(restorePageFocus, 0);
    const onWindowFocus = () => window.setTimeout(restorePageFocus, 0);
    window.addEventListener('focus', onWindowFocus);
    document.addEventListener('visibilitychange', onWindowFocus);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('focus', onWindowFocus);
      document.removeEventListener('visibilitychange', onWindowFocus);
    };
  }, [page, ready]);

  useEffect(() => {
    const nonSelectableInputTypes = new Set([
      'button', 'checkbox', 'color', 'date', 'datetime-local', 'file',
      'hidden', 'image', 'radio', 'range', 'reset', 'submit', 'time', 'week',
    ]);
    const selectFocusedValue = (event) => {
      const target = event.target;
      const isTextArea = target instanceof HTMLTextAreaElement;
      const isEditableInput = target instanceof HTMLInputElement
        && !target.readOnly
        && !nonSelectableInputTypes.has(target.type);
      if (!isTextArea && !isEditableInput) return;
      requestAnimationFrame(() => {
        if (document.activeElement === target) target.select();
      });
    };
    document.addEventListener('focusin', selectFocusedValue);
    return () => document.removeEventListener('focusin', selectFocusedValue);
  }, []);

  useEffect(() => {
    const collapse = () => {
      setSidebarPinned(false);
      setSidebarCollapsed(true);
    };
    window.addEventListener('alif:collapse-sidebar', collapse);
    return () => window.removeEventListener('alif:collapse-sidebar', collapse);
  }, []);

  useEffect(() => {
    const toggle = () => {
      setSidebarCollapsed((value) => !value);
      setSidebarPinned(false);
    };
    window.addEventListener('alif:toggle-sidebar', toggle);
    return () => window.removeEventListener('alif:toggle-sidebar', toggle);
  }, []);

  const toggleFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch (err) {
      showToast('Fullscreen not available', 'error');
    }
  }, [showToast]);

  useEffect(() => {
    const nonNavigableInputTypes = new Set([
      'button', 'checkbox', 'color', 'date', 'datetime-local', 'file',
      'hidden', 'image', 'radio', 'range', 'reset', 'submit', 'time', 'week',
    ]);
    const getNavigationScope = (target) => target.closest('[role="dialog"], [aria-modal="true"]')
      || target.closest('main')
      || document.body;
    const getNavigableControls = (scope) => Array.from(scope.querySelectorAll(
      'input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), button:not([disabled]), [tabindex="0"]'
    )).filter((control) => control.offsetParent !== null && !control.hasAttribute('readonly'));
    const focusControl = (control) => {
      control?.focus();
      if (control instanceof HTMLInputElement || control instanceof HTMLTextAreaElement) control.select?.();
    };
    const moveFormFocus = (target, direction) => {
      const controls = getNavigableControls(getNavigationScope(target));
      const currentIndex = controls.indexOf(target);
      if (currentIndex < 0) return false;
      const nextIndex = currentIndex + direction;
      if (nextIndex < 0 || nextIndex >= controls.length) return false;
      focusControl(controls[nextIndex]);
      return true;
    };
    const handler = (e) => {
      // Component and modal handlers run first. Respect their shortcuts and
      // only provide a fallback when they did not handle the key.
      if (e.defaultPrevented) return;
      if (e.key === 'Escape') {
        if (page !== 'billing') {
          e.preventDefault();
          setPage('billing');
        }
        return;
      }
      const target = e.target;
      const isEditableInput = target instanceof HTMLInputElement
        && !target.readOnly
        && !nonNavigableInputTypes.has(target.type);
      // Native datalist-backed inputs (for example Product Category) own
      // Up/Down navigation so the browser can open and move through options.
      const isDropdownInput = target instanceof HTMLInputElement && !!target.list;
      if (!e.ctrlKey && !e.metaKey && !e.altKey && isEditableInput) {
        if (e.key === 'Enter' && moveFormFocus(target, 1)) {
          e.preventDefault();
          return;
        }
        if (e.key === 'ArrowDown' && !isDropdownInput && moveFormFocus(target, 1)) {
          e.preventDefault();
          return;
        }
        if (e.key === 'ArrowUp' && !isDropdownInput && moveFormFocus(target, -1)) {
          e.preventDefault();
          return;
        }
      }
      if (e.key === 'F1') { e.preventDefault(); setShowHelp(true); return; }
      if (e.key === 'F2') {
        if (page === 'billing') {
          e.preventDefault();
          window.dispatchEvent(new CustomEvent('alif:focus-billing-paid-amount'));
        }
        return;
      }
      if (e.key === 'F3') {
        e.preventDefault();
        if (page === 'billing') {
          if (document.activeElement?.matches('[data-billing-customer-search]')) {
            window.dispatchEvent(new CustomEvent('alif:open-add-customer'));
          } else {
            window.dispatchEvent(new CustomEvent('alif:focus-billing-customer'));
          }
        }
        else { setPage('customers'); window.dispatchEvent(new CustomEvent('alif:open-add-customer')); }
        return;
      }
      if (e.altKey && (e.key === '0' || e.code === 'Digit0')) {
        e.preventDefault();
        setPage('products');
        setTimeout(() => window.dispatchEvent(new CustomEvent('alif:open-add-product')), 50);
        return;
      }
      if (e.altKey && e.key.toLowerCase() === 'm') {
        e.preventDefault();
        setPage('products');
        if (page === 'billing') {
          window.dispatchEvent(new CustomEvent('alif:prepare-focused-product-edit'));
          setTimeout(() => window.dispatchEvent(new CustomEvent('alif:open-focused-product-edit')), 80);
        }
        return;
      }
      if (e.altKey && (e.key === '1' || e.code === 'Digit1' || e.code === 'Numpad1')) {
        e.preventDefault();
        setPage('billing');
        setTimeout(() => window.dispatchEvent(new CustomEvent('alif:open-last-bill')), 50);
        return;
      }
      if (e.altKey && (e.key === '2' || e.code === 'Digit2')) {
        e.preventDefault();
        setPage('sales');
        setTimeout(() => window.dispatchEvent(new CustomEvent('alif:focus-sales-customer-search')), 100);
        return;
      }
      if (e.altKey && e.key.toLowerCase() === 'r') {
        e.preventDefault();
        setPage('billing');
        setTimeout(() => window.dispatchEvent(new CustomEvent('alif:open-return')), 50);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.code === 'Space') {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent('alif:toggle-sidebar'));
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        setPage('ledger');
        return;
      }
      if (e.key === 'F4') {
        e.preventDefault();
        if (page === 'billing') {
          window.dispatchEvent(new CustomEvent('alif:new-bill-search'));
        } else {
          setPage('billing');
          setTimeout(() => window.dispatchEvent(new CustomEvent('alif:new-bill-search')), 50);
        }
        return;
      }
      if (e.altKey && e.key === 'F8') {
        e.preventDefault();
        if (page === 'billing') window.dispatchEvent(new CustomEvent('alif:new-bill'));
        else setPage('billing');
        return;
      }
      if (!e.altKey && e.key === 'F8') { e.preventDefault(); setPage('billing'); window.dispatchEvent(new CustomEvent('alif:new-bill')); return; }
      if (e.key === 'F9') {
        e.preventDefault();
        if (page === 'billing') {
          window.dispatchEvent(new CustomEvent('alif:remove-current-billing-item'));
          return;
        }
        setPage('customers');
        setTimeout(() => window.dispatchEvent(new CustomEvent('alif:open-receive-payment')), 50);
        return;
      }
      if (e.key === 'F11') { e.preventDefault(); toggleFullscreen(); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (page === 'billing') window.dispatchEvent(new CustomEvent('alif:save-bill'));
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') {
        // Native print dialog (silent: false) for printer/paper diagnostics — not the silent Print Bill path
        e.preventDefault();
        e.stopPropagation();
        if (page === 'billing') window.dispatchEvent(new CustomEvent('alif:print-bill-dialog'));
        return;
      }
      if (e.altKey && e.key.toLowerCase() === 'w') {
        e.preventDefault();
        if (page === 'billing') window.dispatchEvent(new CustomEvent('alif:whatsapp-bill'));
        return;
      }
    };
    window.addEventListener('keydown', handler);
    const blockAltNumpadCharacter = (e) => {
      if (e.altKey && (e.code === 'Numpad1' || e.key === '☺' || e.key === '\u0001')) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener('keypress', blockAltNumpadCharacter, true);
    return () => {
      window.removeEventListener('keydown', handler);
      window.removeEventListener('keypress', blockAltNumpadCharacter, true);
    };
  }, [toggleFullscreen, page]);

  if (!ready) {
    return (
      <div className="h-full flex items-center justify-center bg-[#0b1220] text-white">
        <div className="text-center">
          <div className="text-2xl font-semibold mb-1">Alif POS</div>
          <div className="text-slate-400 text-sm">Starting…</div>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full flex bg-slate-100">
      <Sidebar
        current={page}
        onNavigate={setPage}
        collapsed={sidebarCollapsed && !sidebarPinned}
        onToggleCollapse={() => {
          setSidebarPinned((p) => {
            const next = !p;
            setSidebarCollapsed(!next);
            return next;
          });
        }}
        onOpenHelp={() => setShowHelp(true)}
      />
      <main className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {page === 'billing' && <Billing showToast={showToast} />}
        {page === 'products' && <Products showToast={showToast} />}
        {page === 'stock' && <Stock showToast={showToast} />}
        {page === 'customers' && <Customers showToast={showToast} />}
        {page === 'ledger' && <Ledger showToast={showToast} />}
        {page === 'sales' && <Sales showToast={showToast} />}
        {page === 'reports' && <Reports />}
        {page === 'settings' && <Settings showToast={showToast} />}
      </main>
      <button
        type="button"
        onClick={toggleFullscreen}
        title={isFullscreen ? 'Exit full screen (F11)' : 'Full screen (F11)'}
        className="fixed top-3 right-3 z-50 w-10 h-10 rounded-xl bg-[#0b1220] text-white shadow-lg border border-white/20 flex items-center justify-center hover:bg-[#162032] opacity-100"
      >
        {isFullscreen ? <Minimize2 size={18} className="text-white" /> : <Maximize2 size={18} className="text-white" />}
      </button>
      {showHelp && <HelpModal page={page} onClose={() => setShowHelp(false)} />}
      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
    </div>
  );
}
