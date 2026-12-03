import { useState, useEffect, useCallback, useRef } from 'react';

/**
 * Keyboard navigation for list tables (Products, Stock, Customers, Sales, Ledger).
 * - Up/Down: move between rows
 * - Left/Right: move between row action buttons
 * - Enter / Space: activate selected action (or primary action)
 * - Tab from search focuses first row
 * - Does nothing while a modal/dialog is open (enabled=false)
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
    // Move focus off inputs so arrows are captured by document handler
    if (document.activeElement && (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'TEXTAREA' || document.activeElement.tagName === 'SELECT')) {
      document.activeElement.blur();
    }
  }, [rowCount]);

  const handleKeyDown = useCallback((e) => {
    if (!enabled || rowCount <= 0) return;
    // Ignore when typing in a modal field (enabled should already be false, but double-check contenteditable)
    if (e.defaultPrevented) return;

    const target = e.target;
    const tag = target?.tagName;
    const isField = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable;
    const key = e.key;

    // From search/filter fields: Tab or ArrowDown moves into table
    if (isField) {
      if (key === 'ArrowDown' || (key === 'Tab' && !e.shiftKey)) {
        // Only intercept if this is the page search (not modal)
        const inModal = target.closest?.('.fixed.inset-0, [role="dialog"]');
        if (inModal) return;
        e.preventDefault();
        focusRow(rowIndexRef.current >= 0 ? rowIndexRef.current : 0);
        return;
      }
      // Allow normal typing / left-right in fields
      return;
    }

    if (key === 'ArrowDown') {
      e.preventDefault();
      focusRow(rowIndexRef.current < 0 ? 0 : rowIndexRef.current + 1);
      return;
    }
    if (key === 'ArrowUp') {
      e.preventDefault();
      if (rowIndexRef.current <= 0) {
        // Return focus to search
        setRowIndex(-1);
        searchRef?.current?.focus?.();
        searchRef?.current?.select?.();
        return;
      }
      focusRow(rowIndexRef.current - 1);
      return;
    }
    if (key === 'ArrowRight' && actionCount > 0) {
      e.preventDefault();
      setActionIndex((a) => Math.min(actionCount - 1, a + 1));
      return;
    }
    if (key === 'ArrowLeft' && actionCount > 0) {
      e.preventDefault();
      setActionIndex((a) => Math.max(0, a - 1));
      return;
    }
    if ((key === 'Enter' || key === ' ') && rowIndexRef.current >= 0) {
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
    rowClassName: (i) =>
      i === rowIndex
        ? 'bg-blue-50 ring-1 ring-inset ring-blue-200'
        : '',
    actionClassName: (i, a) =>
      i === rowIndex && actionCount > 0 && a === actionIndex
        ? 'ring-2 ring-blue-500 rounded bg-blue-100 text-blue-700'
        : ''
  };
}
