import { useEffect, useCallback, useRef, useState } from 'react';
import { X, Calculator } from 'lucide-react';

/**
 * Simple rate calculator modal for Billing.
 * Opens on a bill line; "Use rate" writes the result into that row's rate.
 */
export default function RateCalculatorModal({
  open,
  productName,
  initialValue,
  onApply,
  onClose,
}) {
  const [display, setDisplay] = useState('0');
  const [prev, setPrev] = useState(null);
  const [op, setOp] = useState(null);
  const [fresh, setFresh] = useState(true);
  const keyRefs = useRef([]);
  const actionRefs = useRef([]);

  useEffect(() => {
    if (!open) return;
    const n = Number(initialValue);
    const start = Number.isFinite(n) && n >= 0 ? String(n) : '0';
    setDisplay(start);
    setPrev(null);
    setOp(null);
    setFresh(true);
    const focusFirstKey = setTimeout(() => keyRefs.current[0]?.focus(), 0);
    return () => clearTimeout(focusFirstKey);
  }, [open, initialValue]);

  const applyOp = useCallback((a, b, operator) => {
    const x = Number(a);
    const y = Number(b);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return '0';
    let r = 0;
    if (operator === '+') r = x + y;
    else if (operator === '-') r = x - y;
    else if (operator === '*') r = x * y;
    else if (operator === '/') r = y === 0 ? NaN : x / y;
    else r = y;
    if (!Number.isFinite(r)) return 'Error';
    const rounded = Math.round(r * 10000) / 10000;
    return String(rounded);
  }, []);

  const inputDigit = useCallback((d) => {
    setDisplay((cur) => {
      if (cur === 'Error') return d;
      if (fresh) return d;
      if (cur === '0' && d !== '.') return d;
      if (d === '.' && cur.includes('.')) return cur;
      if (cur.replace('.', '').length >= 12) return cur;
      return cur + d;
    });
    setFresh(false);
  }, [fresh]);

  const inputOp = useCallback((nextOp) => {
    setDisplay((cur) => {
      if (cur === 'Error') {
        setPrev(null);
        setOp(nextOp);
        setFresh(true);
        return '0';
      }
      if (prev != null && op && !fresh) {
        const result = applyOp(prev, cur, op);
        setPrev(result === 'Error' ? null : result);
        setOp(nextOp);
        setFresh(true);
        return result;
      }
      setPrev(cur);
      setOp(nextOp);
      setFresh(true);
      return cur;
    });
  }, [prev, op, fresh, applyOp]);

  const equals = useCallback(() => {
    setDisplay((cur) => {
      if (cur === 'Error' || prev == null || !op) return cur;
      const result = applyOp(prev, cur, op);
      setPrev(null);
      setOp(null);
      setFresh(true);
      return result;
    });
  }, [prev, op, applyOp]);

  const clearAll = useCallback(() => {
    setDisplay('0');
    setPrev(null);
    setOp(null);
    setFresh(true);
  }, []);

  const backspace = useCallback(() => {
    setDisplay((cur) => {
      if (cur === 'Error' || fresh) return '0';
      if (cur.length <= 1) return '0';
      return cur.slice(0, -1);
    });
    setFresh(false);
  }, [fresh]);

  const handleApply = useCallback(() => {
    if (display === 'Error') return;
    let value = Number(display);
    if (!Number.isFinite(value) || value < 0) {
      value = 0;
    }
    const clean = String(Math.round(value * 100) / 100);
    onApply?.(clean);
  }, [display, onApply]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose?.();
        return;
      }
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        e.stopPropagation();
        handleApply();
        return;
      }
      if (e.key === 'Enter' && e.target.closest?.('[data-rate-calc-action]')) return;
      if (e.key === 'Enter' && keyRefs.current.includes(document.activeElement)) {
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        equals();
        return;
      }
      if (e.key === 'Backspace') {
        e.preventDefault();
        backspace();
        return;
      }
      if (e.key === 'Delete' || e.key.toLowerCase() === 'c') {
        if (e.key === 'Delete' || (!e.ctrlKey && !e.metaKey)) {
          e.preventDefault();
          clearAll();
        }
        return;
      }
      if (/^[0-9.]$/.test(e.key)) {
        e.preventDefault();
        inputDigit(e.key);
        return;
      }
      if (e.key === '+') { e.preventDefault(); inputOp('+'); return; }
      if (e.key === '-') { e.preventDefault(); inputOp('-'); return; }
      if (e.key === '*') { e.preventDefault(); inputOp('*'); return; }
      if (e.key === '/') { e.preventDefault(); inputOp('/'); return; }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, onClose, handleApply, equals, backspace, clearAll, inputDigit, inputOp]);

  if (!open) return null;

  const btn =
    'h-[56px] min-h-[56px] rounded-lg font-bold text-lg transition-colors select-none active:scale-[0.98]';
  const numBtn = `${btn} bg-white border border-slate-300 text-black hover:bg-slate-50`;
  const opBtn = `${btn} bg-slate-100 border border-slate-300 text-slate-900 hover:bg-slate-200 text-xl`;
  const fnBtn = `${btn} bg-slate-50 border border-slate-300 text-slate-700 hover:bg-slate-100`;

  const keys = [
    [
      { label: 'C', action: clearAll, className: fnBtn },
      { label: '⌫', action: backspace, className: fnBtn },
      { label: '÷', action: () => inputOp('/'), className: opBtn },
      { label: '×', action: () => inputOp('*'), className: opBtn },
    ],
    [
      { label: '7', action: () => inputDigit('7'), className: numBtn },
      { label: '8', action: () => inputDigit('8'), className: numBtn },
      { label: '9', action: () => inputDigit('9'), className: numBtn },
      { label: '−', action: () => inputOp('-'), className: opBtn },
    ],
    [
      { label: '4', action: () => inputDigit('4'), className: numBtn },
      { label: '5', action: () => inputDigit('5'), className: numBtn },
      { label: '6', action: () => inputDigit('6'), className: numBtn },
      { label: '+', action: () => inputOp('+'), className: opBtn },
    ],
    [
      { label: '1', action: () => inputDigit('1'), className: numBtn },
      { label: '2', action: () => inputDigit('2'), className: numBtn },
      { label: '3', action: () => inputDigit('3'), className: numBtn },
      { label: '=', action: equals, className: numBtn },
    ],
    [
      { label: '0', action: () => inputDigit('0'), className: `${numBtn} col-span-2`, span: 2 },
      { label: '.', action: () => inputDigit('.'), className: numBtn },
      { label: '=', action: equals, className: 'hidden', hidden: true },
    ],
  ];
  const keypadKeys = keys.flat().filter((key) => !key.hidden);

  function moveKeyFocus(index, direction) {
    if (direction === 'ArrowDown' && index >= keypadKeys.length - 4) {
      actionRefs.current[0]?.focus();
      return;
    }
    const step = direction === 'ArrowLeft' ? -1
      : direction === 'ArrowRight' ? 1
        : direction === 'ArrowUp' ? -4 : 4;
    const nextIndex = (index + step + keypadKeys.length) % keypadKeys.length;
    keyRefs.current[nextIndex]?.focus();
  }

  function moveActionFocus(index, direction) {
    if (direction === 'ArrowRight' && index === 0) actionRefs.current[1]?.focus();
    if (direction === 'ArrowLeft' && index === 1) actionRefs.current[0]?.focus();
    if (direction === 'ArrowUp') keyRefs.current[keypadKeys.length - 1]?.focus();
  }


  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-end bg-black/55 py-4 pl-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rate-calc-title"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose?.(); }}
    >
      <div className="bg-white rounded-l-xl shadow-2xl border border-slate-200 w-[300px] xl:w-[320px] max-w-[calc(100vw-1rem)] overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 bg-slate-50 flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div id="rate-calc-title" className="text-sm font-bold text-black flex items-center gap-1.5">
              <Calculator size={15} className="text-slate-600 shrink-0" />
              Rate calculator
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5 truncate" title={productName || ''}>
              {productName ? productName : 'Bill line rate'}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-200 shrink-0"
            title="Close (Esc)"
          >
            <X size={16} />
          </button>
        </div>

        <div className="px-4 pt-3 pb-2">
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-right">
            <div className="text-[10px] uppercase tracking-wide text-slate-400 font-semibold mb-0.5">
              {op && prev != null ? `${prev} ${op === '*' ? '×' : op === '/' ? '÷' : op}` : 'Value'}
            </div>
            <div className="text-[2rem] font-bold tabular-nums text-black tracking-tight break-all leading-none">
              {display}
            </div>
          </div>
        </div>

        <div className="px-4 pb-3 grid grid-cols-4 gap-1.5">
          {keypadKeys.map((k, i) => (
            <button
              key={`${k.label}-${i}`}
              type="button"
              data-rate-calc-action="use"
              ref={(element) => { keyRefs.current[i] = element; }}
              onClick={k.action}
              onKeyDown={(event) => {
                if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
                event.preventDefault();
                event.stopPropagation();
                moveKeyFocus(i, event.key);
              }}
              className={`${k.className}${k.span === 2 ? ' col-span-2' : ''}`}
            >
              {k.label}
            </button>
          ))}
        </div>

        <div className="px-4 py-3 border-t border-slate-100 bg-slate-50 flex items-center justify-between gap-2">
          <span className="text-[10px] text-slate-400 leading-tight">
            Esc close · Enter = · Ctrl+Enter use rate
          </span>
          <div className="flex gap-2 shrink-0">
            <button
              ref={(element) => { actionRefs.current[0] = element; }}
              type="button"
              data-rate-calc-action="cancel"
              onClick={handleApply}
              disabled={display === 'Error'}
              className="btn btn-primary min-w-[96px] py-2"
              title="Insert result as rate"
              onKeyDown={(event) => {
                if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
                  event.preventDefault();
                  moveActionFocus(0, event.key);
                  return;
                }
                if (event.key !== 'Enter') return;
                event.preventDefault();
                handleApply();
              }}
            >
              Use rate
            </button>
            <button
              ref={(element) => { actionRefs.current[1] = element; }}
              type="button"
              onClick={onClose}
              className="btn min-w-[72px] py-2 bg-white border border-slate-200 text-slate-700 hover:bg-slate-100"
              onKeyDown={(event) => {
                if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
                  event.preventDefault();
                  moveActionFocus(1, event.key);
                  return;
                }
                if (event.key !== 'Enter') return;
                event.preventDefault();
                onClose?.();
              }}
            >
              Cancel
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
