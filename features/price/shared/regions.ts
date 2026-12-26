// Region price compare: what a game (and each of its editions) costs in other Steam regions,
// converted to one currency so the prices can be compared.
//
// Sources (public, no key, nothing scraped):
//   - Steam IStoreBrowseService/GetItems: one request per country gives the price of the game
//     AND every edition / bundle on the page at once.
//   - Steam store /api/appdetails: only to double-check which currency a country uses, at most
//     once a month per country, in the background, never retried.
//   - open.er-api.com daily exchange rates (fallback: fawazahmed0 currency-api on jsDelivr), kept 12 hours.
import { asObject, pub } from './sources';
import type { Target } from './sources';
import { be } from './net';

export interface RegionItem {
	final: number;
	initial: number;
	cut: number;
	formatted: string;
}

export interface RegionRow {
	country: string;
	currency: string;
	/** price per edition key ("app_1", "sub_2", "bundle_3"); null = not sold in that country */
	items: Record<string, RegionItem | null>;
	/** the request failed (network / Steam busy); never cached */
	failed?: boolean;
}

export interface Rates {
	/** units of each currency for 1 USD */
	rates: Record<string, number>;
	/** when the rates were published (ms) */
	at: number;
	source: string;
}

export const REGION_PRESETS: { id: string; label: string; cc: string[] }[] = [
	{ id: 'popular', label: 'Popular', cc: ['US', 'GB', 'DE', 'BR', 'IN', 'TR', 'UA', 'KZ', 'CN', 'JP'] },
	{ id: 'cheap', label: 'Cheapest regions', cc: ['IN', 'UA', 'KZ', 'BR', 'ID', 'VN', 'CN', 'PH', 'ZA', 'TR', 'AR', 'PK'] },
	{ id: 'gulf', label: 'Gulf & Middle East', cc: ['SA', 'AE', 'KW', 'QA', 'BH', 'OM', 'EG', 'IL', 'TR'] },
	{ id: 'europe', label: 'Europe', cc: ['GB', 'DE', 'PL', 'NO', 'CH', 'UA', 'TR'] },
	{ id: 'americas', label: 'Americas', cc: ['US', 'CA', 'MX', 'BR', 'AR', 'CL', 'CO', 'PE'] },
	{ id: 'asia', label: 'Asia & Pacific', cc: ['JP', 'KR', 'CN', 'IN', 'ID', 'PH', 'SG', 'TW', 'AU', 'NZ'] },
];

/** Currency of each Steam region. Steam itself is asked once a month in case a region changes. */
const CURRENCY: Record<string, string> = {
	SA: 'SAR', AE: 'AED', KW: 'KWD', QA: 'QAR', BH: 'USD', OM: 'USD', EG: 'USD', US: 'USD', GB: 'GBP', DE: 'EUR', FR: 'EUR',
	PL: 'PLN', NO: 'NOK', CH: 'CHF', TR: 'USD', AR: 'USD', BR: 'BRL', MX: 'MXN', CL: 'CLP', CO: 'COP', PE: 'PEN', CA: 'CAD',
	IN: 'INR', PK: 'USD', RU: 'RUB', UA: 'UAH', KZ: 'KZT', CN: 'CNY', JP: 'JPY', KR: 'KRW', ID: 'IDR', PH: 'PHP', VN: 'VND',
	SG: 'SGD', TW: 'TWD', AU: 'AUD', NZ: 'NZD', ZA: 'ZAR', IL: 'ILS', HK: 'HKD', TH: 'THB', MY: 'MYR',
};

/** Currency of a Steam region, when known. */
export const currencyFor = (cc: string): string | undefined => CURRENCY[cc];

/** The one country that uses a currency (undefined for shared currencies like USD or EUR). */
export function countryForCurrency(cur?: string): string | undefined {
	if (!cur) return undefined;
	const hits = Object.keys(CURRENCY).filter((cc) => CURRENCY[cc] === cur);
	return hits.length === 1 ? hits[0] : undefined;
}

export const editionKey = (t: Target) => `${t.kind}_${t.id}`;

const cents = (v: unknown) => {
	const n = Number(v);
	return Number.isFinite(n) ? n / 100 : NaN;
};

/** One request, no retries (used for the background currency check only). */
async function quiet(url: string): Promise<any> {
	const res = asObject<{ status: number; body: any }>(await be.priceFetch(url, 'GET', ''));
	if (!res || res.status !== 200) return undefined;
	return typeof res.body === 'string' ? asObject(res.body) : res.body;
}

const checking = new Set<string>();
async function askCurrency(cc: string, appid: number): Promise<string> {
	const r = await quiet(`https://store.steampowered.com/api/appdetails?appids=${appid}&cc=${cc}&filters=price_overview`).catch(() => undefined);
	const c = r?.[appid]?.data?.price_overview?.currency;
	if (typeof c === 'string' && /^[A-Z]{3}$/.test(c)) {
		be.cacheSet(`cur_${cc}`, JSON.stringify(c)).catch(() => {});
		return c;
	}
	return '';
}
/**
 * Currency of a country. Known countries answer right away (Steam is double-checked in the
 * background once a month). Unknown ones are asked once and wait for it; '' = still unknown,
 * so that row is shown without a conversion instead of a wrong one.
 */
async function currencyOf(cc: string, appid: number): Promise<string> {
	const learned = String((await be.cacheGet(`cur_${cc}`, 30 * 86400).catch(() => '')) || '').replace(/"/g, '');
	if (/^[A-Z]{3}$/.test(learned)) return learned;
	if (!CURRENCY[cc]) return askCurrency(cc, appid);
	if (!checking.has(cc)) {
		checking.add(cc);
		askCurrency(cc, appid).catch(() => {});
	}
	return CURRENCY[cc];
}

/** Currency of a country's store, asked from Steam with one of the games when it isn't in the list. */
export const countryCurrency = async (cc: string, appid?: number): Promise<string | undefined> => (appid ? (await currencyOf(cc, appid)) || undefined : undefined);

async function oneCountry(appid: number, targets: Target[], cc: string): Promise<RegionRow> {
	const ids = targets.map((t) => (t.kind === 'app' ? { appid: t.id } : t.kind === 'sub' ? { packageid: t.id } : { bundleid: t.id }));
	const input = { ids, context: { language: 'english', country_code: cc }, data_request: {} };
	const r = await pub(`https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=${encodeURIComponent(JSON.stringify(input))}`);
	// a busy / broken answer must not be remembered as "not sold here"
	if (!Array.isArray(r?.response?.store_items)) throw new Error('Steam sent no prices');
	const list: any[] = r.response.store_items;
	const items: RegionRow['items'] = {};
	for (const t of targets) {
		const type = t.kind === 'app' ? 0 : t.kind === 'sub' ? 1 : 2;
		const it = list.find((x) => Number(x?.item_type ?? 0) === type && Number(x?.id ?? x?.appid) === t.id);
		const bp = it && Number(it.success) === 1 && it.visible !== false ? it.best_purchase_option : undefined;
		const final = cents(bp?.final_price_in_cents);
		// a price of 0 (free-to-keep promo / bad data) can't be compared with anything
		if (!bp || !Number.isFinite(final) || final <= 0) {
			items[editionKey(t)] = null;
			continue;
		}
		const orig = cents(bp.original_price_in_cents);
		const initial = Number.isFinite(orig) && orig > final ? orig : final;
		const cut = Number(bp.discount_pct) || (initial > final ? Math.round((1 - final / initial) * 100) : 0);
		items[editionKey(t)] = { final, initial, cut, formatted: String(bp.formatted_final_price ?? '') };
	}
	// only ask about the currency when there is a price to convert
	const priced = Object.values(items).some(Boolean);
	return { country: cc, currency: priced ? await currencyOf(cc, appid) : CURRENCY[cc] ?? '', items };
}

type Store = Record<string, { at: number; row: RegionRow }>;

/**
 * Prices of the game and all its editions in each country. All countries of one game share ONE cache
 * file, but each country has its own age, so adding a country costs one request, not a reload.
 * At most 3 requests run at the same time; onRow is called as each country arrives.
 */
export async function loadRegionRows(
	appid: number,
	targets: Target[],
	countries: string[],
	cacheHours: number,
	force = false,
	onRow?: (rows: (RegionRow | undefined)[]) => void,
	/** true once a newer load replaced this one: stop asking Steam and don't save */
	cancelled: () => boolean = () => false,
): Promise<RegionRow[]> {
	const sig = targets.map(editionKey).sort().join('.');
	const tag = String(sig.split('').reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7));
	const file = `regions_${appid}_${tag}`;
	const store: Store = (force ? undefined : asObject<Store>(await be.cacheGet(file, 7 * 86400).catch(() => ''))) || {};
	const fresh = Date.now() - cacheHours * 3600 * 1000;
	const out: (RegionRow | undefined)[] = countries.map((cc) => (store[cc] && store[cc].at > fresh ? store[cc].row : undefined));
	const todo = countries.map((_, i) => i).filter((i) => !out[i]);
	if (todo.length && onRow) onRow([...out]);
	let next = 0;
	let changed = false;
	const worker = async () => {
		while (next < todo.length && !cancelled()) {
			const i = todo[next++];
			const cc = countries[i];
			try {
				const row = await oneCountry(appid, targets, cc);
				out[i] = row;
				// a row with an unknown currency is shown but not kept, so it is fixed on the next visit
				if (row.currency) {
					store[cc] = { at: Date.now(), row };
					changed = true;
				}
			} catch {
				out[i] = { country: cc, currency: CURRENCY[cc] ?? '', items: {}, failed: true };
			}
			if (!cancelled()) onRow?.([...out]);
		}
	};
	await Promise.all([worker(), worker(), worker()]);
	if (changed && !cancelled()) {
		// keep only the countries still in use
		const keep: Store = {};
		for (const cc of countries) if (store[cc]) keep[cc] = store[cc];
		be.cacheSet(file, JSON.stringify(keep)).catch(() => {});
	}
	return out as RegionRow[];
}

async function fetchRates(): Promise<Rates> {
	try {
		const r = await pub('https://open.er-api.com/v6/latest/USD');
		if (r?.result === 'success' && r.rates?.EUR) return { rates: r.rates, at: Number(r.time_last_update_unix) * 1000 || Date.now(), source: 'ExchangeRate-API' };
	} catch {}
	const r = await pub('https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.json');
	const rates: Record<string, number> = {};
	for (const [k, v] of Object.entries(r?.usd ?? {})) if (typeof v === 'number') rates[k.toUpperCase()] = v;
	if (!rates.EUR) throw new Error('no exchange rates');
	return { rates, at: Date.parse(r?.date) || Date.now(), source: 'currency-api' };
}

const ratesFrom = async (maxAge: number) => {
	const hit = asObject<Rates>(await be.cacheGet('fx_usd', maxAge).catch(() => ''));
	return hit?.rates ? hit : undefined;
};

/**
 * Daily exchange rates against USD, kept 12 hours (Refresh doesn't reload them: they change once a day).
 * When they can't be loaded, rates up to a week old are used (the footer shows their date), and the
 * failure is remembered for an hour so pages don't keep waiting for it. Refresh (retry=true) tries again.
 */
export async function loadRates(retry = false): Promise<Rates | undefined> {
	const fresh = await ratesFrom(12 * 3600);
	if (fresh) return fresh;
	if (!retry && (await be.cacheGet('fx_none', 3600).catch(() => ''))) return ratesFrom(7 * 86400);
	try {
		const fx = await fetchRates();
		be.cacheSet('fx_usd', JSON.stringify(fx)).catch(() => {});
		return fx;
	} catch {
		be.cacheSet('fx_none', '"1"').catch(() => {});
		return ratesFrom(7 * 86400);
	}
}

export function convert(v: number, from: string, to: string, fx?: Rates): number | undefined {
	if (from === to) return v;
	const a = fx?.rates[from];
	const b = fx?.rates[to];
	if (!a || !b) return undefined;
	return (v / a) * b;
}
