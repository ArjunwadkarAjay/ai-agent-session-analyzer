/**
 * Formatting helpers. Without a `locale` argument the output is compact English
 * (used by exports and tests); with a locale they use Intl for numbers, units and dates.
 */

const unit = (locale: string, u: string, v: number) => {
  try {
    return new Intl.NumberFormat(locale, { style: 'unit', unit: u, unitDisplay: 'narrow', maximumFractionDigits: 0 }).format(v);
  } catch {
    return `${v}${u[0]}`;
  }
};

export function fmtDuration(ms?: number, locale?: string): string {
  if (ms == null || !isFinite(ms) || ms <= 0) return '–';
  const s = Math.round(ms / 1000);
  const m = Math.floor(s / 60);
  const h = Math.floor(m / 60);
  if (!locale) {
    if (s < 60) return `${s}s`;
    if (m < 60) return `${m}m ${s % 60}s`;
    return `${h}h ${m % 60}m`;
  }
  if (s < 60) return unit(locale, 'second', s);
  if (m < 60) return `${unit(locale, 'minute', m)} ${unit(locale, 'second', s % 60)}`;
  return `${unit(locale, 'hour', h)} ${unit(locale, 'minute', m % 60)}`;
}

export function fmtTokens(n?: number, locale?: string): string {
  if (!n) return '0';
  if (locale) {
    try {
      return new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: n < 1e4 || (n >= 1e6 && n < 1e7) ? 1 : 0 }).format(n);
    } catch {
      /* fall through */
    }
  }
  if (n < 1000) return String(n);
  if (n < 1e6) return `${(n / 1000).toFixed(n < 1e4 ? 1 : 0)}k`;
  return `${(n / 1e6).toFixed(n < 1e7 ? 2 : 1)}M`;
}

export function fmtCost(n?: number, locale?: string): string {
  if (n == null || !isFinite(n)) return '–';
  if (locale) {
    try {
      const f = new Intl.NumberFormat(locale, { style: 'currency', currency: 'USD', maximumFractionDigits: n < 10 ? 2 : 0 });
      if (n > 0 && n < 0.01) return `<${f.format(0.01)}`;
      return f.format(n);
    } catch {
      /* fall through */
    }
  }
  if (n === 0) return '$0';
  if (n < 0.01) return '<$0.01';
  return `$${n.toFixed(n < 10 ? 2 : 0)}`;
}

export function fmtPct(n: number, locale?: string): string {
  if (locale) {
    try {
      return new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 0 }).format(n);
    } catch {
      /* fall through */
    }
  }
  return `${Math.round(n * 100)}%`;
}

export function fmtNumber(n: number, locale?: string): string {
  try {
    return new Intl.NumberFormat(locale).format(n);
  } catch {
    return String(n);
  }
}

export function fmtDate(ms?: number, locale?: string): string {
  if (!ms) return '–';
  return new Date(ms).toLocaleString(locale, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function fmtRelative(ms?: number, locale?: string): string {
  if (!ms) return '–';
  const d = Date.now() - ms;
  const m = Math.round(d / 60000);
  if (locale) {
    try {
      const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto', style: 'short' });
      if (Math.abs(m) < 60) return rtf.format(-m, 'minute');
      const h = Math.round(m / 60);
      if (h < 24) return rtf.format(-h, 'hour');
      const days = Math.round(h / 24);
      if (days < 30) return rtf.format(-days, 'day');
      return new Date(ms).toLocaleDateString(locale);
    } catch {
      /* fall through */
    }
  }
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  const days = Math.round(h / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(ms).toLocaleDateString();
}
