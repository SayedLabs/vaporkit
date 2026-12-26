// Small helpers shared by the tracker, the Insights window and the library card.

export const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export const asObj = <T = any>(v: unknown): T | undefined => {
	if (typeof v === 'string') {
		try {
			return v ? (JSON.parse(v) as T) : undefined;
		} catch {
			return undefined;
		}
	}
	return (v ?? undefined) as T | undefined;
};

const pad = (n: number) => String(n).padStart(2, '0');

/** Local calendar day as "YYYY-MM-DD". */
export const dayKey = (t: number | Date) => {
	const d = typeof t === 'number' ? new Date(t) : t;
	return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
export const parseDay = (k: string) => {
	const [y, m, d] = k.split('-').map(Number);
	return new Date(y, m - 1, d);
};
export const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
export const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

/** Seconds -> "12h 30m", "45m", "0m". Long values drop the minutes. */
export function dur(sec: number, exact = true): string {
	const m = Math.round((sec || 0) / 60);
	if (m < 60) return `${m}m`;
	const h = Math.floor(m / 60);
	const r = m % 60;
	if ((!exact && h >= 10) || h >= 100 || !r) return `${h.toLocaleString('en-US')}h`;
	return `${h}h ${r}m`;
}

/** Hours with one decimal for charts: 1.5h */
export const hrs = (sec: number) => {
	const h = sec / 3600;
	return h >= 10 ? `${Math.round(h)}h` : h >= 1 ? `${h.toFixed(1).replace(/\.0$/, '')}h` : `${Math.round(sec / 60)}m`;
};

export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** First day of the week: from settings, or from the computer's language. */
export function firstDay(setting: number): number {
	if (setting >= 0 && setting <= 6) return setting;
	try {
		const loc: any = new (Intl as any).Locale(navigator.language || 'en-US');
		const fd = (loc.getWeekInfo?.() ?? loc.weekInfo)?.firstDay; // 1 = Monday ... 7 = Sunday
		if (fd) return fd % 7;
	} catch {}
	return 1;
}

// month first, like the dates everywhere else in Vaporkit ("Nov 22, 2026")
export const shortDate = (d: Date) => `${MONTHS[d.getMonth()]} ${d.getDate()}`;
export const longDate = (d: Date) => `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;

/** Decimals a currency is written with: 3 for the dinars and rials Steam shows as "2.900 KD", else 2. Takes the ISO code or Steam's symbol. */
export const decimalsOf = (cur: string) => (/^(KWD|KD|BHD|BD|OMR|RO)$/i.test(cur) ? 3 : 2);

/** "1,299.00", "1.299,00", "249", "29,49" -> number. With decimals = 3, "2.900" and "1,234.500" end in decimals too. */
export function parseAmount(text: string, decimals = 2): number | undefined {
	const t = text.replace(/[^\d.,]/g, '').replace(/[.,]+$/, '');
	if (!/\d/.test(t)) return undefined;
	let cut = t.match(/[.,]\d{1,2}$/)?.[0].length ?? 0;
	if (!cut && decimals === 3) {
		const m = t.match(/([.,])\d{3}$/);
		// "1,234,500" is thousands; one "." or "," before the last three digits is the decimal mark
		if (m && t.split(m[1]).length === 2) cut = 4;
	}
	const v = cut ? Number(`${t.slice(0, t.length - cut).replace(/[.,]/g, '')}.${t.slice(t.length - cut + 1)}`) : Number(t.replace(/[.,]/g, ''));
	return Number.isFinite(v) ? v : undefined;
}

/** Money formatted like Steam formats it in that currency. */
export function money(v: number, currency: string): string {
	const digits = decimalsOf(currency);
	try {
		return new Intl.NumberFormat('en-US', { style: 'currency', currency, currencyDisplay: 'narrowSymbol', minimumFractionDigits: digits === 3 ? 3 : undefined, maximumFractionDigits: digits }).format(v);
	} catch {
		return `${v.toFixed(digits)} ${currency}`;
	}
}

/** Names compared loosely: case, ™®©, punctuation and spaces ignored. */
export const normName = (s: string) =>
	String(s || '')
		.toLowerCase()
		.replace(/[™®©]/g, '')
		.replace(/&/g, 'and')
		.replace(/[^\p{L}\p{N}]+/gu, '');
