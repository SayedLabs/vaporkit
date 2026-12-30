// What each game cost, for "cost per hour".
// Order: the price you typed > the price from your purchase history > the Steam store price.
// Store prices come from Steam's public price API, 100 games per request, kept for a week.
import { getSettings, Settings } from '../shared/settings';
import { steamName } from '../../../frontend/suite/gamestat';
import { clientDirect } from '../../price/shared/net';
import { asObj, decimalsOf, normName, parseAmount } from '../shared/util';
import { ensureAccount, readJson, writeJson } from '../shared/store';

const W = window as any;

export interface PriceFile {
	at: number;
	/** some prices could not be loaded that time: all are asked for again from this moment on */
	retry?: number;
	cc: string;
	cur: string;
	/** appid -> [regular, current] in cents; 0 = free to play */
	items: Record<string, [number, number] | 0>;
	/** games with no price of their own (only in bundles, delisted, not released) */
	miss: number[];
}

export interface Paid {
	v: number;
	cur: string;
	src: 'history' | 'manual';
	/** split from a purchase with several items, or an edition name */
	approx?: boolean;
	date?: string;
}
export interface PaidFile {
	/** which purchase-history read these prices came from (-1 = you chose to forget them) */
	at: number;
	items: Record<string, Paid>;
}

export interface Cost {
	v: number;
	cur: string;
	src: 'manual' | 'history' | 'store' | 'free';
	approx?: boolean;
}

let prices: PriceFile | undefined;
let paid: PaidFile = { at: 0, items: {} };
let canSavePaid = true;
let loaded: Promise<void> | undefined;
let refreshing = false;
let again = false;
const listeners = new Set<() => void>();
export const onPrices = (fn: () => void) => {
	listeners.add(fn);
	return () => listeners.delete(fn);
};
const emit = () =>
	listeners.forEach((fn) => {
		try {
			fn();
		} catch {}
	});

/** Only well-formed prices: the file can also come from a backup, and its values are drawn in the window. */
export function cleanPaid(d: PaidFile | undefined): PaidFile {
	const items: Record<string, Paid> = {};
	for (const [k, p] of Object.entries<any>(d?.items ?? {})) {
		const v = Number(p?.v);
		if (!/^\d+$/.test(k) || p?.v == null || !Number.isFinite(v) || v < 0) continue;
		items[k] = { ...p, v, cur: String(p.cur ?? ''), src: p.src === 'manual' ? 'manual' : 'history' };
	}
	return { ...d, at: Number(d?.at) || 0, items };
}

export function loadPriceData(): Promise<void> {
	if (!loaded)
		loaded = (async () => {
			await ensureAccount();
			const [a, b] = await Promise.all([readJson<PriceFile>('prices', (d) => !!d?.items), readJson<PaidFile>('paid', (d) => !!d?.items)]);
			prices = a.data;
			if (prices && !Array.isArray(prices.miss)) prices.miss = [];
			paid = cleanPaid(b.data);
			canSavePaid = b.canSave;
		})();
	return loaded;
}

async function savePaid() {
	if (!canSavePaid) {
		// the file couldn't be read at start: try again, and keep both its prices and the new ones
		const r = await readJson<PaidFile>('paid', (d) => !!d?.items);
		if (!r.canSave) return;
		canSavePaid = true;
		if (r.data) paid = { at: paid.at || Number(r.data.at) || 0, items: { ...cleanPaid(r.data).items, ...paid.items } };
	}
	await writeJson('paid', paid);
}

export const priceInfo = () => ({ prices, paid });

/** The store country: your setting, else what the store told us, else Steam's own guess. */
export async function storeCountry(s: Settings): Promise<string> {
	if (s.country !== 'auto') return s.country;
	await ensureAccount();
	const saved = (await readJson<{ cc: string }>('country')).data;
	if (/^[A-Z]{2}$/.test(saved?.cc ?? '')) return saved!.cc;
	try {
		const cc = String(W.App?.m_CurrentUser?.strCountryCode ?? '').toUpperCase();
		if (/^[A-Z]{2}$/.test(cc)) return cc;
	} catch {}
	return '';
}

// Only a fallback: the store names the currency itself with every price it returns.
const CURRENCY_OF: Record<string, string> = {
	SA: 'SAR', AE: 'AED', KW: 'KWD', QA: 'QAR', US: 'USD', GB: 'GBP', DE: 'EUR', FR: 'EUR', JP: 'JPY', KR: 'KRW', CN: 'CNY', IN: 'INR', ID: 'IDR',
	PH: 'PHP', CA: 'CAD', AU: 'AUD', PL: 'PLN', MX: 'MXN', ZA: 'ZAR', BR: 'BRL', KZ: 'KZT', RU: 'RUB', UA: 'UAH',
	IT: 'EUR', ES: 'EUR', NL: 'EUR', SE: 'EUR', CH: 'CHF', NO: 'NOK', NZ: 'NZD', CL: 'CLP', CO: 'COP', PE: 'PEN', HK: 'HKD', TW: 'TWD', SG: 'SGD',
	MY: 'MYR', TH: 'THB', VN: 'VND', IL: 'ILS',
	// sold in US dollars by Steam
	BH: 'USD', OM: 'USD', EG: 'USD', TR: 'USD', AR: 'USD', PK: 'USD',
};

/** A game lent by your Steam family isn't part of what your library is worth. */
export const borrowed = (a: any) => {
	try {
		return !!a?.BIsBorrowed?.();
	} catch {
		return false;
	}
};

/** The games to price: the ones you played, and with "Library value" on every game you own. */
export function ownedSteamGames(s: Settings, all = s.libValue): number[] {
	const out: number[] = [];
	try {
		for (const a of W.appStore?.allApps ?? []) {
			const id = Number(a?.appid);
			if (id && id <= 0x7fffffff && (a.app_type === 1 || (s.software && a.app_type === 2)) && (Number(a.minutes_playtime_forever) > 0 || (all && !borrowed(a)))) out.push(id);
		}
	} catch {}
	return out;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function call(fn: () => Promise<any>) {
	let r: any;
	for (let attempt = 0; attempt < 3; attempt++) {
		r = await fn().catch((e: any) => ({ status: 0, error: String(e) }));
		if (r?.status === 429) {
			await sleep(30000 * (attempt + 1));
			continue;
		}
		break;
	}
	return r?.status === 200 ? asObj<any>(r.body) : undefined;
}

/** Fetch store prices (only when old, the country changed, or new games appeared). */
export async function refreshPrices(force = false, progress?: (done: number, total: number) => void): Promise<string> {
	const s = await getSettings();
	if (s.basis === 'off') return 'Cost per hour is off.';
	if (refreshing) {
		again = true; // e.g. the country changed: run once more when this one ends
		return 'Already updating.';
	}
	await loadPriceData();
	const cc = await storeCountry(s);
	const ids = ownedSteamGames(s);
	if (!ids.length) return 'Could not read the library yet.';
	const sameCountry = !!prices && prices.cc === cc;
	const mine = new Set(ids);
	const fresh = sameCountry && Date.now() - prices!.at < s.priceDays * 86400000 && !(prices!.retry && Date.now() > prices!.retry);
	let todo = ids;
	if (fresh && !force) {
		const known = new Set([...Object.keys(prices!.items).map(Number), ...prices!.miss]);
		todo = ids.filter((id) => !known.has(id));
		if (!todo.length) return 'Prices are up to date.';
	}
	refreshing = true;
	// keep what we know; only overwrite what loads now (a different country starts clean)
	const next: PriceFile = sameCountry ? { ...prices!, items: Object.fromEntries(Object.entries(prices!.items).filter(([id]) => mine.has(Number(id)))), miss: prices!.miss.filter((id) => mine.has(id)) } : { at: 0, cc, cur: '', items: {}, miss: [] };
	let ok = 0;
	let failed = 0;
	let failedInRow = 0;
	const offline = () => typeof navigator !== 'undefined' && navigator.onLine === false;
	try {
		const noPrice: number[] = [];
		for (let i = 0; i < todo.length; i += 100) {
			const part = todo.slice(i, i + 100);
			progress?.(i, todo.length);
			// no connection: the second try through the backend would only wait for its timeout
			const j = await call(async () => (await clientDirect(`https://store.steampowered.com/api/appdetails?filters=price_overview&appids=${part.join(',')}${/^[A-Za-z]{2}$/.test(cc) ? `&cc=${cc}` : ''}`)) ?? (offline() ? undefined : backend.ptiPrices(part.join(','), cc)));
			if (!j) {
				failed += part.length;
				// the store can't be reached: stop instead of waiting for every remaining request to time out
				if (++failedInRow >= 2) {
					failed += todo.length - (i + part.length);
					break;
				}
				continue;
			}
			failedInRow = 0;
			const done = new Set(part);
			next.miss = next.miss.filter((m) => !done.has(m));
			for (const id of part) {
				const e = j[id];
				ok++;
				if (!e?.success) {
					delete next.items[id];
					next.miss.push(id);
					continue;
				}
				const po = e.data?.price_overview;
				if (!po) {
					noPrice.push(id); // free to play, or not sold on its own: checked below
					continue;
				}
				if (po.currency) next.cur = String(po.currency);
				next.items[id] = [Number(po.initial) || Number(po.final) || 0, Number(po.final) || 0];
			}
			if (i + 100 < todo.length) await sleep(1500);
		}
		// "no price" means free only when the store says it's free
		for (let i = 0; i < noPrice.length; i += 100) {
			const part = noPrice.slice(i, i + 100);
			if (offline()) break; // these stay as they were
			await sleep(1000);
			const j = await call(() => backend.ptiFreeCheck(part.join(','), cc));
			if (!j) continue; // couldn't ask: leave these as they were
			const free = new Set<number>((j?.response?.store_items ?? []).filter((x: any) => x?.is_free).map((x: any) => Number(x.appid)));
			for (const id of part) {
				if (free.has(id)) next.items[id] = 0;
				else {
					delete next.items[id];
					next.miss.push(id);
				}
			}
		}
		progress?.(todo.length, todo.length);
		if (ok) {
			if (!fresh || force) {
				next.at = Date.now();
				// the ones that failed keep their old price: not for days, only until the next try
				if (failed) next.retry = next.at + 6 * 3600000;
				else delete next.retry;
			}
			if (!next.cur) next.cur = CURRENCY_OF[cc] ?? '';
			prices = next;
			await writeJson('prices', next);
			emit();
			// bundles from the purchase history are split by store price: split again with the new prices
			if (paid.at) {
				paid.at = 0;
				purchStamp = -1;
				applyPurchases().catch(() => {});
			}
		}
	} finally {
		refreshing = false;
		if (again) {
			again = false;
			setTimeout(() => refreshPrices(false).catch(() => {}), 2000);
		}
	}
	if (!ok) return 'Couldn’t reach the Steam store. Try again later.';
	return failed ? `Updated ${ok} games; ${failed} couldn’t be loaded (try again later).` : `Prices updated (${ok} games).`;
}

/** Every game you own (not lent by your family), for "Library value". */
export function valueGames(s: Settings): number[] {
	try {
		return (W.appStore?.allApps ?? [])
			.filter((a: any) => Number(a?.appid) > 0 && Number(a.appid) <= 0x7fffffff && (a.app_type === 1 || (s.software && a.app_type === 2)) && !borrowed(a))
			.map((a: any) => Number(a.appid));
	} catch {
		return [];
	}
}

export function costOf(appid: number, s: Settings): Cost | undefined {
	if (s.basis === 'off') return undefined;
	const p = paid.items[appid];
	if (p && p.src === 'manual') return { v: p.v, cur: p.cur, src: 'manual' };
	if (p) return { v: p.v, cur: p.cur, src: 'history', approx: p.approx };
	const it = prices?.items[appid];
	if (it === 0) return { v: 0, cur: prices!.cur, src: 'free' };
	if (it && prices?.cur) return { v: (s.basis === 'current' ? it[1] : it[0]) / 100, cur: prices.cur, src: 'store' };
	return undefined;
}

/** Cost per hour, or undefined when free / not enough play yet / no price. */
export function costPerHour(appid: number, playedSec: number, s: Settings): { v: number; cur: string; cost: Cost } | undefined {
	const c = costOf(appid, s);
	if (!c || c.src === 'free') return undefined;
	const h = playedSec / 3600;
	if (h < Math.max(s.minHours, 0.1)) return undefined;
	return { v: c.v / h, cur: c.cur, cost: c };
}

/** Save the price you typed (undefined = remove your price, the other sources come back). */
export async function setPaid(appid: number, v: number | undefined, cur: string) {
	await loadPriceData();
	if (v === undefined || !Number.isFinite(v)) {
		if (paid.items[appid]?.src === 'manual') delete paid.items[appid];
	} else paid.items[appid] = { v: Math.max(0, roundTo(v, cur)), cur, src: 'manual' };
	await savePaid();
	emit();
}

/** Rounded to the currency's own decimals (2, or 3 for Kuwaiti dinar and the like). */
const roundTo = (v: number, cur: string) => {
	const f = 10 ** decimalsOf(cur);
	return Math.round(v * f) / f;
};

/** "1,299.00", "1.299,00", "249", "29,49" -> number. cur = the currency it is in ("2.900" is 2.9 in a three-decimal currency). */
export const parsePrice = (text: string, cur = ''): number | undefined => parseAmount(text, decimalsOf(cur));

/** Currency for a price you type: the game's own, the store's, your country's, else US dollars. */
export async function currencyFor(appid: number, s: Settings) {
	const c = costOf(appid, s);
	if (c?.cur) return c.cur;
	if (prices?.cur) return prices.cur;
	return CURRENCY_OF[await storeCountry(s)] ?? 'USD';
}

// ---- purchase history (read in the store window, matched to your library here) ----

const SYMBOLS: Record<string, string> = {
	SR: 'SAR', $: 'USD', USD: 'USD', '€': 'EUR', '£': 'GBP', '₺': 'TRY', TL: 'TRY', '₴': 'UAH', '₽': 'RUB', 'pуб.': 'RUB', '¥': 'JPY', R$: 'BRL', ARS$: 'ARS',
	CDN$: 'CAD', A$: 'AUD', NZ$: 'NZD', HK$: 'HKD', S$: 'SGD', Mex$: 'MXN', '₹': 'INR', '₩': 'KRW', zł: 'PLN', CHF: 'CHF', AED: 'AED', KD: 'KWD', QR: 'QAR',
	'₸': 'KZT', '₱': 'PHP', Rp: 'IDR', RM: 'MYR', '฿': 'THB', '₫': 'VND', R: 'ZAR', 'S/.': 'PEN', COL$: 'COP', CLP$: 'CLP', '₪': 'ILS', NT$: 'TWD', kr: 'NOK',
	$USD: 'USD', BD: 'BHD',
};
/** Symbols more than one currency uses (Steam shows both yen and yuan as ¥). */
const SHARED_SYMBOLS: Record<string, string[]> = { '¥': ['JPY', 'CNY'] };
/** home = the account's own currency (from the store prices, else from the store country), used when the symbol alone can't tell. */
const isoOf = (sym: string, home = prices?.cur || '') => {
	const shared = SHARED_SYMBOLS[sym];
	if (shared && shared.includes(home)) return home;
	return SYMBOLS[sym] ?? (/^[A-Z]{3}$/.test(sym) ? sym : home || 'USD');
};

/** The extra words of an edition of the same game (not a DLC or soundtrack sold on its own). */
const EDITION = /^(deluxe|gold|ultimate|complete|premium|definitive|goty|gameoftheyear|standard|digital|collectors?|special|enhanced|remastered|directorscut|anniversary|legendary|edition|bundle)+$/;

interface PurchaseFile {
	at: number;
	list: { d: string; n: string[]; v: number; c: string; r?: boolean }[];
}

/** Match purchases to library games. Cheap; does nothing when there's nothing new. */
let purchStamp = -1;
let purchLast: { games: number; purchases: number; at: number } | undefined;
export async function applyPurchases(): Promise<{ games: number; purchases: number; at: number } | undefined> {
	await loadPriceData();
	// cheap check first: the purchase file is only read when it changed
	const stamp = Number(await backend.ptiStamp('purchases').catch(() => -2));
	if (stamp === purchStamp && paid.at && purchLast) return purchLast;
	if (!stamp) return undefined; // no purchase history read yet
	const r = await applyPurchasesNow();
	purchStamp = stamp;
	purchLast = r;
	return r;
}

async function applyPurchasesNow(): Promise<{ games: number; purchases: number; at: number } | undefined> {
	const pf = (await readJson<PurchaseFile>('purchases', (d) => Array.isArray(d?.list))).data;
	if (!pf?.list || !pf.at) return undefined;
	const historyGames = () => Object.values(paid.items).filter((p) => p.src === 'history').length;
	if (paid.at === pf.at) return { games: historyGames(), purchases: pf.list.length, at: pf.at };
	// (a damaged entry is skipped, it must not lose the others)
	const list = pf.list.filter((p) => !!p && Array.isArray(p.n) && p.n.every((n) => typeof n === 'string') && typeof p.c === 'string' && Number.isFinite(p.v));
	const byName = new Map<string, number>();
	try {
		for (const a of W.appStore?.allApps ?? []) {
			const id = Number(a?.appid);
			if (!id || id > 0x7fffffff) continue;
			const n = normName(steamName(a) ?? a.sort_as ?? '');
			if (n.length >= 2 && !byName.has(n)) byName.set(n, id);
		}
	} catch {}
	if (!byName.size) return undefined;
	// the account's own currency, for symbols two currencies share (¥)
	const home = prices?.cur || CURRENCY_OF[await storeCountry(await getSettings()).catch(() => '')] || '';
	const match = (name: string): [number, boolean] | undefined => {
		const n = normName(name);
		const exact = byName.get(n);
		if (exact) return [exact, false];
		// "Game Deluxe Edition": the longest library name it starts with, if the rest is an edition name
		for (let len = n.length - 1; len >= 4; len--) {
			const id = byName.get(n.slice(0, len));
			if (id) return EDITION.test(n.slice(len)) ? [id, true] : undefined;
		}
		return undefined;
	};
	const sums = new Map<number, Paid>();
	// oldest first, so the date kept is the first purchase
	for (const p of [...list].reverse()) {
		const items = p.n.map((n) => ({ n, m: match(n) }));
		if (!items.some((i) => i.m)) continue;
		// split a purchase with several items by store price; unknown items get the average
		const known = items.map((i) => {
			const it = i.m ? prices?.items[i.m[0]] : undefined;
			return it ? it[0] : 0;
		});
		const avail = known.filter((w) => w > 0);
		const avg = avail.length ? avail.reduce((a, b) => a + b, 0) / avail.length : 1;
		const weights = known.map((w) => w || avg);
		const totalW = weights.reduce((a, b) => a + b, 0);
		const cur = isoOf(p.c, home);
		items.forEach((i, k) => {
			if (!i.m) return;
			const share = items.length === 1 ? p.v : (p.v * weights[k]) / totalW;
			const id = i.m[0];
			const prev = sums.get(id);
			if (prev && prev.cur !== cur) return; // different currency: keep the first one
			const v = (prev?.v ?? 0) + (p.r ? -share : share);
			sums.set(id, { v: Math.max(0, roundTo(v, cur)), cur, src: 'history', approx: !!prev?.approx || i.m[1] || items.length > 1, date: prev?.date ?? p.d });
		});
	}
	for (const [id, p] of Object.entries(paid.items)) if (p.src === 'history') delete paid.items[id];
	for (const [id, p] of sums) if (paid.items[id]?.src !== 'manual') paid.items[id] = p;
	paid.at = pf.at;
	await savePaid();
	emit();
	return { games: sums.size, purchases: pf.list.length, at: pf.at };
}

/** Remove the purchase-history prices and the saved purchase list (prices you typed stay). */
export async function forgetPurchases() {
	await loadPriceData();
	for (const [id, p] of Object.entries(paid.items)) if (p.src === 'history') delete paid.items[id];
	paid.at = 0;
	await writeJson('purchases', { at: 0, list: [] });
	await savePaid();
	// the backup copies still hold the old list and prices: remove them too
	await backend.ptiDropBackup('purchases').catch(() => false);
	await backend.ptiDropBackup('paid').catch(() => false);
	emit();
	purchStamp = -1;
	purchLast = undefined;
}

let importPoll: any;
/**
 * Open the purchase history in the Store window; the page there reads it and saves it.
 * Resolves when it's saved and applied (or undefined after 10 minutes). Keeps waiting even if
 * the settings page is closed. Only the file's change time is checked while waiting (cheap).
 */
export async function openImport(): Promise<{ games: number; purchases: number; at: number } | undefined> {
	const stamp = () => backend.ptiStamp('purchases').then(Number).catch(() => 0);
	const before = await stamp();
	try {
		W.SteamClient?.URL?.ExecuteSteamURL?.(`steam://openurl/https://store.steampowered.com/account/history/#pti-import-${Date.now()}`);
	} catch {}
	clearInterval(importPoll);
	return new Promise((resolve) => {
		let n = 0;
		importPoll = setInterval(async () => {
			if (++n > 150) {
				clearInterval(importPoll);
				return resolve(undefined);
			}
			if ((await stamp()) === before) return;
			const r = await applyPurchases().catch(() => undefined);
			if (!r) return;
			clearInterval(importPoll);
			resolve(r);
		}, 4000);
	});
}
