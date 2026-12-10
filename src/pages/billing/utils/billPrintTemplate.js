import { api } from '../../../utils/api';

/**
 * Shared WhatsApp and thermal receipt template.
 * Existing billing calculations are preserved.
 */

function fmtNum(n) {
  return new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(n) || 0);
}

function notesForOutput(notes) {
  return String(notes || '')
    .split(/\r?\n/)
    .filter((line) => line.trim().toLowerCase() !== 'payment: cash')
    .join('\n')
    .trim();
}

export function formatDrCr(amount) {
  const n = Number(amount) || 0;

  if (n > 0) return `${fmtNum(n)} Dr`;
  if (n < 0) return `${fmtNum(Math.abs(n))} Cr`;

  return fmtNum(0);
}
