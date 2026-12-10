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

function amountInWords(amount) {
  const n = Math.round(Math.abs(Number(amount) || 0) * 100);
  const whole = Math.floor(n / 100);
  const paise = n % 100;

  const ones = [
    '', 'One', 'Two', 'Three', 'Four', 'Five',
    'Six', 'Seven', 'Eight', 'Nine', 'Ten',
    'Eleven', 'Twelve', 'Thirteen', 'Fourteen',
    'Fifteen', 'Sixteen', 'Seventeen',
    'Eighteen', 'Nineteen',
  ];

  const tens = [
    '', '', 'Twenty', 'Thirty', 'Forty',
    'Fifty', 'Sixty', 'Seventy', 'Eighty',
    'Ninety',
  ];

  function underThousand(x) {
    if (x === 0) return '';
    if (x < 20) return ones[x];

    if (x < 100) {
      return `${tens[Math.floor(x / 10)]}${x % 10 ? ` ${ones[x % 10]}` : ''}`;
    }

    const h = Math.floor(x / 100);
    const r = x % 100;

    return `${ones[h]} Hundred${r ? ` ${underThousand(r)}` : ''}`;
  }

  function toWords(x) {
    if (x === 0) return 'Zero';

    const crore = Math.floor(x / 10000000);
    const lakh = Math.floor((x % 10000000) / 100000);
    const thousand = Math.floor((x % 100000) / 1000);
    const rest = x % 1000;

    const parts = [];

    if (crore) parts.push(`${toWords(crore)} Crore`);
    if (lakh) parts.push(`${underThousand(lakh)} Lakh`);
    if (thousand) {
      parts.push(`${underThousand(thousand)} Thousand`);
    }

    if (rest) parts.push(underThousand(rest));

    return parts.join(' ');
  }

  let words = `Rupees ${toWords(whole)}`;

  if (paise > 0) {
    words += ` and ${toWords(paise)} Paise`;
  }

  return `${Number(amount) < 0 ? 'Minus ' : ''}${words} Only`;
}
