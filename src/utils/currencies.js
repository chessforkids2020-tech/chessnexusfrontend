// utils/currencies.js
//
// Every currency a coach can price their lessons in, and one formatter used
// wherever a coach's rate is shown (profile, public page, directory, admin).
//
// The list comes from the browser (Intl.supportedValuesOf — every ISO 4217
// code, ~300) with names from Intl.DisplayNames, so nothing is hard-coded or
// goes stale. Older browsers fall back to a short list of common ones.

const FALLBACK = [
  'INR', 'USD', 'EUR', 'GBP', 'AED', 'AUD', 'CAD', 'SGD', 'NZD', 'CHF', 'JPY',
  'CNY', 'HKD', 'BRL', 'MXN', 'ARS', 'COP', 'CLP', 'PEN', 'ZAR', 'NGN', 'KES',
  'EGP', 'SAR', 'QAR', 'KWD', 'BHD', 'OMR', 'PKR', 'BDT', 'LKR', 'NPR', 'IDR',
  'MYR', 'THB', 'PHP', 'VND', 'KRW', 'TRY', 'RUB', 'UAH', 'PLN', 'CZK', 'HUF',
  'RON', 'SEK', 'NOK', 'DKK', 'ILS',
];

// Shown first in the dropdown: where most coaches are.
export const POPULAR_CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'AED', 'CAD', 'AUD', 'SGD', 'BRL'];

function allCodes() {
  try {
    if (typeof Intl.supportedValuesOf === 'function') {
      const list = Intl.supportedValuesOf('currency');
      if (list && list.length) return list;
    }
  } catch { /* old browser */ }
  return FALLBACK;
}

let namesCache = null;
function displayNames() {
  if (namesCache !== null) return namesCache;
  try { namesCache = new Intl.DisplayNames(['en'], { type: 'currency' }); } catch { namesCache = false; }
  return namesCache;
}

export function currencyName(code) {
  const dn = displayNames();
  try { return (dn && dn.of(code)) || code; } catch { return code; }
}

// Narrow symbol: ₹, $, €, R$, … — or the code itself when there is none.
export function currencySymbol(code) {
  try {
    const part = new Intl.NumberFormat('en', { style: 'currency', currency: code, currencyDisplay: 'narrowSymbol' })
      .formatToParts(0).find(p => p.type === 'currency');
    return part ? part.value : code;
  } catch { return code; }
}

// [{ code, label }] — popular first, then every other currency A→Z.
export function currencyOptions() {
  const codes = allCodes();
  const rest = codes.filter(c => !POPULAR_CURRENCIES.includes(c)).sort();
  const popular = POPULAR_CURRENCIES.filter(c => codes.includes(c) || FALLBACK.includes(c));
  const label = (c) => {
    const sym = currencySymbol(c);
    return `${c} — ${currencyName(c)}${sym && sym !== c ? ` (${sym})` : ''}`;
  };
  return {
    popular: popular.map(code => ({ code, label: label(code) })),
    rest: rest.map(code => ({ code, label: label(code) })),
  };
}

// "₹200", "$25", "R$80", "CHF 50" — whole amounts stay whole, decimals kept.
export function formatRate(amount, code = 'INR') {
  const cur = /^[A-Z]{3}$/.test(code || '') ? code : 'INR';
  try {
    return new Intl.NumberFormat('en', {
      style: 'currency', currency: cur, currencyDisplay: 'narrowSymbol',
      minimumFractionDigits: 0, maximumFractionDigits: 2,
    }).format(Number(amount));
  } catch {
    return `${cur} ${amount}`;
  }
}
