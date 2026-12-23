import { useState, useEffect, useCallback, useRef } from 'react';

/**
 * Keyboard navigation for list tables (Products, Stock, Customers, Sales, Ledger).
 * - Tab / Shift+Tab: normal browser focus order (never intercepted)
 * - Up/Down: move between rows (from page or after leaving search with ↓)
 * - Left/Right: move between row action buttons (when a row is selected)
 * - Enter / Space: activate selected action
 * - Page open: caller focuses search; ↓ from search enters the table
 */
export function useTableKeyboardNav({
  rowCount = 0,
  actionCount = 0,
  enabled = true,
  onActivate,
  searchRef,
  tableBodyRef
}) {
  const [rowIndex, setRowIndex] = useState(-1);
  const [actionIndex, setActionIndex] = useState(0);
  const rowIndexRef = useRef(-1);
  const actionIndexRef = useRef(0);

  useEffect(() => {
    rowIndexRef.current = rowIndex;
  }, [rowIndex]);
  useEffect(() => {
    actionIndexRef.current = actionIndex;
  }, [actionIndex]);

  // Clamp when data changes
  useEffect(() => {
    if (rowCount <= 0) {
      setRowIndex(-1);
      setActionIndex(0);
      return;
    }
    setRowIndex((i) => (i >= rowCount ? rowCount - 1 : i));
    setActionIndex((a) => {
      if (actionCount <= 0) return 0;
      return Math.min(a, actionCount - 1);
    });
  }, [rowCount, actionCount]);

  // Scroll active row into view
  useEffect(() => {
    if (rowIndex < 0 || !tableBodyRef?.current) return;
    const el = tableBodyRef.current.querySelector(`[data-row-index="${rowIndex}"]`);
    el?.scrollIntoView({ block: 'nearest' });
  }, [rowIndex, tableBodyRef]);

  const focusRow = useCallback((index) => {
    if (rowCount <= 0) return;
    const next = Math.max(0, Math.min(rowCount - 1, index));
    setRowIndex(next);
    setActionIndex(0);
    // Blur inputs so further arrows are handled here (not caret movement)
    const ae = document.activeElement;
    if (ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.tagName === 'SELECT')) {
      ae.blur();
    }
  }, [rowCount]);

  const handleKeyDown = useCallback((e) => {
    if (!enabled || rowCount <= 0) return;
    if (e.defaultPrevented) return;

    const target = e.target;
    // Sales History owns the toolbar route (Customer → Mode → Date → Search).
    // Do not let the shared table handler jump directly to a row from those
    // controls; other pages retain their existing behavior.
    if (target?.closest?.('.sales-history-toolbar, .customer-ledger-toolbar')) return;
    const tag = target?.tagName;
    const isField = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable;
    const key = e.key;

    // Never steal Tab / Shift+Tab — normal page focus order
    if (key === 'Tab') return;

    // Inside a modal/dialog: leave keys alone
    if (target?.closest?.('.fixed.inset-0, [role="dialog"]')) return;

    // From search/filter fields: only ↓ starts table navigation
    if (isField) {
      if (key === 'ArrowDown') {
        e.preventDefault();
        focusRow(rowIndexRef.current >= 0 ? rowIndexRef.current : 0);
        return;
      }
      // Typing, ←/→ caret, etc. stay in the field
      return;
    }

    // Page / table / buttons: arrow navigation
    if (key === 'ArrowDown') {
      e.preventDefault();
      focusRow(rowIndexRef.current < 0 ? 0 : rowIndexRef.current + 1);
      return;
    }
    if (key === 'ArrowUp') {
      e.preventDefault();
      if (rowIndexRef.current <= 0) {
        setRowIndex(-1);
        setActionIndex(0);
        searchRef?.current?.focus?.();
        searchRef?.current?.select?.();
        return;
      }
      focusRow(rowIndexRef.current - 1);
      return;
    }
    if (key === 'ArrowRight' && actionCount > 0 && rowIndexRef.current >= 0) {
      e.preventDefault();
      setActionIndex((a) => Math.min(actionCount - 1, a + 1));
      return;
    }
    if (key === 'ArrowLeft' && actionCount > 0 && rowIndexRef.current >= 0) {
      e.preventDefault();
      setActionIndex((a) => Math.max(0, a - 1));
      return;
    }
    if ((key === 'Enter' || key === ' ') && rowIndexRef.current >= 0) {
      // Don't steal Space when a real button/link is focused
      if (tag === 'BUTTON' || tag === 'A') return;
      e.preventDefault();
      onActivate?.(rowIndexRef.current, actionIndexRef.current);
      return;
    }
  }, [enabled, rowCount, actionCount, focusRow, onActivate, searchRef]);

  useEffect(() => {
    if (!enabled) return undefined;
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [enabled, handleKeyDown]);

  return {
    rowIndex,
    actionIndex,
    setRowIndex,
    setActionIndex,
    focusRow,
    // Full-row selection class (paired with .pos-table CSS so every cell is highlighted)
    rowClassName: (i) =>
      i === rowIndex
        ? 'table-row-selected'
        : '',
    actionClassName: (i, a) =>
      i === rowIndex && actionCount > 0 && a === actionIndex
        ? 'ring-2 ring-blue-500 rounded bg-blue-100 text-blue-700'
        : ''
  };
}
