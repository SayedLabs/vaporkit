// Wishlist sale alerts: finds wishlist games that are on sale / at their lowest price.
// One check = 1 wishlist request + 1-2 batched price requests (+ names for the deals only).
import { asObject, itad, listFor, loadSettings, pub, regionalUsd } from './sources';
import { Settings } from './settings';
import { be } from './net';
import { isOffline, OFFLINE } from '../../../frontend/suite/online';
import { convert, countryCurrency, currencyFor, loadRates, Rates } from './regions';

const STEAM_SHOP = 61;

export interface Deal {
	appid: number;
	name: string;
	price: number;
	regular: number;
	cut: number;
	lowest?: number;
	currency: string;
	atLow: boolean;
	nearLow: boolean;
	/** the price I want for this game, in targetCurrency (no target = the usual sale alerts) */
	target?: number;
	targetCurrency?: string;
	/** the price is at or below my target */
	targetHit?: boolean;
	/** the target couldn't be checked (no exchange rates): the usual sale rules were used instead */
	targetUnchecked?: boolean;
}

/** A price I want for one game. Saved per appid in the plugin's data as "wishlist_targets". */
export interface WishTarget {
	price: number;
	currency: string;
	name?: string;
	at?: number;
}
export type WishTargets = Record<string, WishTarget>;

/** What the whole wishlist costs (games with a price, in one currency). */
export interface WishValue {
	/** everything at today's prices */
	now: number;
	/** everything at full price */
	full: number;
	/** everything at its lowest price ever (today's price where that isn't known) */
	low: number;
	currency: string;
	/** games counted */
	games: number;
	/** games on the wishlist without a price (not out yet, free, not sold here, or in another currency) */
	unpriced: number;
}

export interface WishState {
	/** missing until the first check with 1.4 or newer */
	value?: WishValue;
	at: number;
	total: number;
	country: string;
	source: 'itad' | 'augmented';
	deals: Deal[];
	/** appid -> price we already told the user about */
	notified: Record<string, number>;
	/** appid -> the currency of its `notified` price (missing in states saved before 1.3.0) */
	notifiedIn?: Record<string, string>;
	error?: string;
	/** the country has its own prices in US dollars, and they were used (since 1.5.4) */
	regionalUsd?: boolean;
	/** the store country isn't known yet (country "auto", store never opened): nothing was checked, try again soon */
	noCountry?: boolean;
	/** prices taken from the Steam store for the country, because the price source had none in its currency: for all or some games */
	localised?: 'all' | 'some';
}

const getData = async <T>(name: string): Promise<T | undefined> => asObject<T>(await be.dataGet(name).catch(() => ''));
const setData = (name: string, v: unknown) => be.dataSet(name, JSON.stringify(v)).catch(() => false);

export const loadWishState = async (): Promise<WishState | undefined> => {
	const st = await getData<WishState>('wishlist_state');
	// a damaged file counts as "not checked yet": without a real time the next check would never come
	return st && Number.isFinite(st.at) && Array.isArray(st.deals) ? { ...st, total: Number(st.total) || 0, notified: st.notified ?? {} } : undefined;
};

/** Only well-formed targets (anything else in the file is ignored, never thrown away by a read). */
export function cleanTargets(raw: any): WishTargets {
	const out: WishTargets = {};
	if (!raw || typeof raw !== 'object') return out;
	for (const [k, v] of Object.entries<any>(raw)) {
		const price = Number(v?.price);
		if (!/^\d+$/.test(k) || !Number.isFinite(price) || price < 0 || typeof v?.currency !== 'string') continue;
		out[k] = { price, currency: v.currency, name: typeof v.name === 'string' ? v.name : undefined, at: Number(v.at) || undefined };
	}
	return out;
}

/**
 * The targets file exactly as saved (unknown fields and entries kept). {} = nothing saved yet.
 * Throws when the file is there but can't be read, so a save never writes over targets it couldn't see.
 */
export async function readTargetsRaw(): Promise<Record<string, any>> {
	const r = await be.dataRead('wishlist_targets');
	return parseTargetsRaw(r);
}

/** "" / null = nothing saved; "ERR", a non-object or bad JSON = can't read (throws). */
export function parseTargetsRaw(r: unknown): Record<string, any> {
	if (r === '' || r == null) return {};
	if (r === 'ERR') throw new Error('target prices file unreadable');
	const o = asObject(r);
	if (!o || typeof o !== 'object' || Array.isArray(o)) throw new Error('target prices file damaged');
	return o as Record<string, any>;
}

export const loadTargets = async () => cleanTargets(await readTargetsRaw());

/** One game's target set (t) or removed (undefined) in the raw saved object; everything else is kept as it was. */
export function mergeTarget(raw: Record<string, any>, appid: number, t: WishTarget | undefined, now = Date.now()): Record<string, any> {
	const next = { ...raw };
	const k = String(appid);
	if (!t) delete next[k];
	else {
		const old = next[k] && typeof next[k] === 'object' && !Array.isArray(next[k]) ? next[k] : {};
		next[k] = { ...old, price: t.price, currency: t.currency, ...(t.name ? { name: t.name } : {}), at: now };
	}
	return next;
}

/**
 * Set (price) or clear (undefined) one game's target. Throws "couldn't save" when the saved file can't be
 * read (it is then left alone) or the write didn't happen. Returns the new list.
 */
export async function setTarget(appid: number, t: WishTarget | undefined): Promise<WishTargets> {
	let raw: Record<string, any>;
	try {
		raw = await readTargetsRaw();
	} catch {
		throw new Error("Couldn't save: the saved target prices can't be read right now.");
	}
	const next = mergeTarget(raw, appid, t);
	const ok = await be.dataWrite('wishlist_targets', JSON.stringify(next)).catch(() => false);
	if (ok !== true) throw new Error("Couldn't save the target price.");
	return cleanTargets(next);
}

/**
 * Is `price` (in `currency`) at or below the target? The wishlist prices can come in another currency than
 * the one the target was set in (IsThereAnyDeal has no SAR, for example): then it is converted with the
 * daily rates. undefined = can't tell (no rates).
 */
export function targetHit(price: number, currency: string, t: WishTarget, fx?: Rates): boolean | undefined {
	const v = !currency || !t.currency || currency === t.currency ? price : convert(price, currency, t.currency, fx);
	if (v === undefined || !Number.isFinite(v)) return undefined;
	return v <= t.price + 0.005;
}

const chunks = <T>(a: T[], n: number) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));
const amount = (m: any): number => (typeof m === 'number' ? m : Number(m?.amount));

/** The ids on the wishlist; undefined = it could not be read. */
async function wishlistIds(): Promise<number[] | undefined> {
	const sid = String((await be.getSteamId().catch(() => '')) || '').replace(/^id:/, '');
	if (/^7656119\d{10}$/.test(sid)) {
		try {
			const r = await pub(`https://api.steampowered.com/IWishlistService/GetWishlist/v1/?steamid=${sid}`);
			const ids = (r?.response?.items ?? []).map((i: any) => Number(i?.appid)).filter((n: number) => n > 0);
			if (ids.length) return ids;
		} catch {}
	}
	// Fallback: the list the store page saved (works with a private profile too).
	// (it saves an empty list too: that is a wishlist with nothing on it)
	const saved = await getData<{ ids: number[] }>('wishlist_ids');
	return Array.isArray(saved?.ids) ? saved!.ids.filter((n) => Number(n) > 0) : undefined;
}

type Price = { price: number; regular: number; cut: number; lowest?: number; currency: string };

/** Steam id -> IsThereAnyDeal id. A game IsThereAnyDeal didn't know is kept as { miss: when } and asked
 *  again after a week (null = a miss from an older version, age unknown: asked again on the next check). */
type ItadMap = Record<string, string | null | { miss: number }>;
const MISS_MS = 7 * 86400000;

async function pricesItad(ids: number[], country: string): Promise<Map<number, Price>> {
	const saved = await getData<ItadMap>('itad_map');
	const map: ItadMap = saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
	const now = Date.now();
	const missing = ids
		.map((id) => `app/${id}`)
		.filter((k) => {
			const v = map[k];
			if (typeof v === 'string' && v) return false;
			const at = Number((v as { miss?: unknown } | null | undefined)?.miss);
			return !(at > 0 && at <= now && now - at < MISS_MS);
		});
	let changed = false;
	for (const part of chunks(missing, 200)) {
		const r = await itad(`/lookup/id/shop/${STEAM_SHOP}/v1`, '', part);
		// an answer that isn't a list of ids says nothing about these games: ask again next time
		if (!r || typeof r !== 'object' || Array.isArray(r)) continue;
		for (const k of part) map[k] = typeof r[k] === 'string' && r[k] ? r[k] : { miss: now };
		changed = true;
	}
	if (changed) await setData('itad_map', map);
	const byItad = new Map<string, number>();
	for (const id of ids) {
		const g = map[`app/${id}`];
		if (typeof g === 'string' && g) byItad.set(g, id);
	}
	const out = new Map<number, Price>();
	for (const part of chunks([...byItad.keys()], 200)) {
		const r = await itad('/games/overview/v2', `country=${encodeURIComponent(listFor(country))}&shops=${STEAM_SHOP}`, part);
		for (const p of r?.prices ?? []) {
			const appid = byItad.get(p?.id);
			const cur = p?.current;
			if (!appid || !cur || !Number.isFinite(amount(cur.price))) continue;
			out.set(appid, {
				price: amount(cur.price),
				regular: amount(cur.regular ?? cur.price),
				cut: Number(cur.cut) || 0,
				lowest: Number.isFinite(amount(p?.lowest?.price)) ? amount(p.lowest.price) : undefined,
				currency: cur.price?.currency ?? '',
			});
		}
	}
	return out;
}

async function pricesAugmented(ids: number[], country: string): Promise<Map<number, Price>> {
	const out = new Map<number, Price>();
	for (const part of chunks(ids, 100)) {
		const r = await pub('https://api.augmentedsteam.com/prices/v2', { country: listFor(country), apps: part, subs: [], bundles: [], voucher: true, shops: [STEAM_SHOP] });
		for (const id of part) {
			const p = r?.prices?.[`app/${id}`];
			const cur = p?.current;
			if (!cur || !Number.isFinite(amount(cur.price))) continue;
			out.set(id, {
				price: amount(cur.price),
				regular: amount(cur.regular ?? cur.price),
				cut: Number(cur.cut) || 0,
				lowest: Number.isFinite(amount(p?.lowest?.price)) ? amount(p.lowest.price) : undefined,
				currency: cur.price?.currency ?? '',
			});
		}
	}
	return out;
}

/** Steam's own price for each game in the store country (its currency, its discount). */
async function steamPrices(ids: number[], country: string): Promise<Map<number, { price: number; regular: number; cut: number }>> {
	const out = new Map<number, { price: number; regular: number; cut: number }>();
	for (const part of chunks(ids, 100)) {
		const input = { ids: part.map((appid) => ({ appid })), context: { language: 'english', country_code: country }, data_request: {} };
		const r = await pub(`https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=${encodeURIComponent(JSON.stringify(input))}`);
		for (const it of r?.response?.store_items ?? []) {
			const b = it?.best_purchase_option;
			const f = Number(b?.final_price_in_cents);
			if (!it?.appid || !b || !Number.isFinite(f)) continue;
			const o = Number(b.original_price_in_cents) || f;
			out.set(Number(it.appid), { price: f / 100, regular: o / 100, cut: Number(b.discount_pct) || 0 });
		}
	}
	return out;
}

/** IsThereAnyDeal has no price list for some countries (Saudi Arabia, for one) and answers in US dollars.
 *  Then Steam's own prices for that country are used, so the deals show what the store really charges; the
 *  lowest-ever price is scaled by the same ratio as the regular price, so "Lowest ever" still works. */
async function localise(prices: Map<number, Price>, country: string): Promise<'all' | 'some' | undefined> {
	const local = currencyFor(country) ?? (await countryCurrency(country, prices.keys().next().value));
	// (a country with its own prices in US dollars can't be told from the currency: its prices are always compared)
	if (!local || (local !== 'USD' || country === 'US') && ![...prices.values()].some((p) => p.currency && p.currency !== local)) return undefined;
	let steam: Map<number, { price: number; regular: number; cut: number }>;
	try {
		steam = await steamPrices([...prices.keys()], country);
	} catch {
		return undefined; // keep the other currency rather than nothing
	}
	let n = 0;
	for (const [appid, p] of prices) {
		const s = steam.get(appid);
		if (!s || (p.currency === local && !regionalUsd(country, local, s.regular, p.regular))) continue;
		n++;
		const ratio = p.regular > 0 ? s.regular / p.regular : 0;
		// at its lowest in the other currency = at its lowest here too (scaling and rounding would lose that)
		const wasLow = p.lowest !== undefined && p.price <= p.lowest + 0.01;
		const lowest = p.lowest === undefined || !ratio ? undefined : wasLow ? s.price : Math.round(p.lowest * ratio * 100) / 100;
		prices.set(appid, { price: s.price, regular: s.regular, cut: s.cut, currency: local, lowest });
	}
	return n === 0 ? undefined : n === prices.size ? 'all' : 'some';
}

async function names(ids: number[], country: string): Promise<Record<number, string>> {
	const known = (await getData<Record<string, string>>('app_names')) ?? {};
	const missing = ids.filter((id) => !known[id]);
	for (const part of chunks(missing, 100)) {
		try {
			const input = { ids: part.map((appid) => ({ appid })), context: { language: 'english', country_code: country }, data_request: {} };
			const r = await pub(`https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=${encodeURIComponent(JSON.stringify(input))}`);
			for (const it of r?.response?.store_items ?? []) if (it?.appid && it?.name) known[it.appid] = String(it.name);
		} catch {}
	}
	if (missing.length) await setData('app_names', known);
	return known;
}

/** Adds the wishlist up. Prices in another currency than most are left out rather than mixed in. */
export function wishValue(prices: Iterable<Price>, total: number): WishValue | undefined {
	const list = [...prices].filter((p) => p.regular > 0);
	const count = new Map<string, number>();
	for (const p of list) count.set(p.currency, (count.get(p.currency) ?? 0) + 1);
	const currency = [...count].sort((a, b) => b[1] - a[1])[0]?.[0];
	if (!currency) return undefined;
	const v: WishValue = { now: 0, full: 0, low: 0, currency, games: 0, unpriced: 0 };
	for (const p of list) {
		if (p.currency !== currency) continue;
		v.games++;
		v.now += p.price;
		v.full += p.regular;
		v.low += Math.min(p.price, p.lowest ?? p.price);
	}
	for (const k of ['now', 'full', 'low'] as const) v[k] = Math.round(v[k] * 100) / 100;
	v.unpriced = Math.max(0, total - v.games);
	return v;
}

export function isAlert(d: Deal, s: Settings) {
	// a game with a target price alerts only when it reaches that price
	// (when it couldn't be checked, the usual sale rules below decide)
	if (d.target !== undefined && !d.targetUnchecked) return !!d.targetHit;
	if (d.cut < Math.max(1, s.wishlistMinCut)) return false;
	if (s.wishlistAlert === 'low') return d.atLow;
	if (s.wishlistAlert === 'nearLow') return d.nearLow;
	return true;
}

/** Run one check. Returns the new state and the deals that are new since the last alert. */
export async function checkWishlist(): Promise<{ state: WishState; fresh: Deal[] }> {
	const s = await loadSettings();
	const prev = await loadWishState();
	const savedCc = await getData<{ cc: string }>('store_country');
	// the Steam account's own country is the next best guess when the store was never opened
	let acctCc = '';
	try {
		acctCc = String((globalThis as any).App?.m_CurrentUser?.strCountryCode ?? '').toUpperCase();
	} catch {}
	const country = s.country !== 'auto' ? s.country : /^[A-Z]{2}$/.test(savedCc?.cc ?? '') ? savedCc!.cc : /^[A-Z]{2}$/.test(acctCc) ? acctCc : '';
	const hasKey = !!(await be.hasItadKey().catch(() => false));
	if (!country) {
		// "auto" and the store was never opened: prices for a guessed country (and its currency) would be wrong,
		// so nothing is checked and nothing already known is thrown away. Tried again soon (background.ts).
		const wait: WishState = {
			at: Date.now(),
			total: prev?.total ?? 0,
			country: prev?.country ?? '',
			source: prev?.source ?? (hasKey ? 'itad' : 'augmented'),
			deals: prev?.deals ?? [],
			notified: { ...(prev?.notified ?? {}) },
			...(prev?.notifiedIn ? { notifiedIn: { ...prev.notifiedIn } } : {}),
			...(prev?.localised ? { localised: prev.localised } : {}),
			...(prev?.value ? { value: prev.value } : {}),
			error: 'Your store country is not known yet. Open the Steam store once (any page), or pick your country in Vaporkit settings → Price History. The check then runs by itself.',
			noCountry: true,
		};
		// already saved as waiting: nothing to write again
		if (!prev?.noCountry) await setData('wishlist_state', wait);
		return { state: wait, fresh: [] };
	}
	// another country than last time (another currency, other prices): the "already told" prices no longer compare
	const moved = !!prev?.country && prev.country !== country;
	// a failed read of the targets: every game falls back to the usual sale rules this time
	let targets: WishTargets = {};
	let targetsRead = false;
	// games with a target that are back at full price and clearly above the target: their sale is over
	const over = new Set<string>();
	const base: WishState = { at: Date.now(), total: 0, country, source: hasKey ? 'itad' : 'augmented', deals: [], notified: moved ? {} : { ...(prev?.notified ?? {}) } };
	try {
		try {
			targets = await loadTargets();
			targetsRead = true;
		} catch {}
		// a target set or changed since the last check starts fresh: it alerts even at a price already told
		// (done before anything that can fail, so a failed check doesn't lose it)
		for (const [id, t] of Object.entries(targets)) if (t.at && t.at > (prev?.at ?? 0)) delete base.notified[id];
		if (isOffline()) throw new Error(OFFLINE);
		const ids = await wishlistIds();
		base.total = ids?.length ?? 0;
		if (!ids) {
			base.error = 'Could not read your wishlist. Open the Steam store once (any page) so the plugin can see it.';
		} else if (ids.length) {
			const prices = hasKey ? await pricesItad(ids, country) : await pricesAugmented(ids, country);
			const localised = await localise(prices, country);
			if (localised) base.localised = localised;
			if (country !== 'US' && currencyFor(country) === 'USD') base.regionalUsd = true;
			base.value = wishValue(prices.values(), ids.length);
			const near = 1 + (s.nearLowPercent || 10) / 100;
			// rates are only needed when a target was set in another currency than the prices came in
			const needFx = [...prices].some(([appid, p]) => targets[appid] && p.currency && targets[appid].currency !== p.currency);
			const fx = needFx ? await loadRates().catch(() => undefined) : undefined;
			const deals: Deal[] = [];
			for (const [appid, p] of prices) {
				const t = targets[appid];
				const hit = t ? targetHit(p.price, p.currency, t, fx) : undefined;
				// (3% of room, so a full price sitting right at the target doesn't count as "over" on a small rate move)
				if (t && p.cut <= 0 && hit === false && targetHit(p.price, p.currency, { ...t, price: t.price * 1.03 }, fx) === false) over.add(String(appid));
				if (p.cut <= 0 && !hit) continue;
				const atLow = p.lowest !== undefined && p.price <= p.lowest + 0.01;
				const deal: Deal = { appid, name: '', ...p, atLow, nearLow: atLow || (p.lowest !== undefined && p.price <= p.lowest * near) };
				if (t) Object.assign(deal, { target: t.price, targetCurrency: t.currency, targetHit: !!hit }, hit === undefined ? { targetUnchecked: true } : {});
				deals.push(deal);
			}
			const n = await names(deals.map((d) => d.appid), country);
			for (const d of deals) d.name = n[d.appid] || `App ${d.appid}`;
			deals.sort((a, b) => Number(!!b.targetHit) - Number(!!a.targetHit) || Number(b.atLow) - Number(a.atLow) || b.cut - a.cut);
			base.deals = deals;
		}
	} catch (e: any) {
		base.error = String(e?.message ?? e);
		// (deals of another country are not shown under the new one)
		base.deals = moved ? [] : (prev?.deals ?? []);
		if (!moved && prev?.localised) base.localised = prev.localised;
		if (!moved && prev?.value) base.value = prev.value;
	}
	const alerts = base.deals.filter((d) => isAlert(d, s));
	// "already told" prices saved in another currency don't compare. Each one now keeps its currency; a state saved
	// before 1.3.0 doesn't, and its prices were IsThereAnyDeal's, which are US dollars for every store it has no
	// prices for (Saudi Arabia, …). The saved deals can't tell: a 1.3.0 check may already have shown them in the
	// store's currency while keeping the old dollar prices, which then held back every alert above them.
	const legacy = !!prev && !prev.notifiedIn;
	const notifiedIn: Record<string, string> = moved ? {} : { ...(prev?.notifiedIn ?? {}) };
	for (const d of base.deals) {
		if (base.notified[d.appid] === undefined) continue;
		const old = legacy ? 'USD' : notifiedIn[d.appid];
		// before 1.5.4 a country with its own prices in US dollars was told the prices of the United States
		if ((old && d.currency && old !== d.currency) || (base.regionalUsd && !prev?.regionalUsd)) delete base.notified[d.appid];
	}
	const fresh = base.error ? [] : alerts.filter((d) => base.notified[d.appid] === undefined || d.price < base.notified[d.appid] - 0.01);
	if (!base.error) {
		const notified: Record<string, number> = {};
		for (const d of alerts) {
			notified[d.appid] = Math.min(d.price, base.notified[d.appid] ?? Infinity);
			if (d.currency) notifiedIn[d.appid] = d.currency;
		}
		// games with a target keep their "already told" price while the same sale runs, so a target that
		// flips on and off with small daily exchange-rate moves doesn't alert again at the same price.
		// Once the game is back at full price, above the target, the entry goes: the next sale alerts again.
		// (the targets couldn't be read: keep every old entry rather than forget them)
		for (const [id, v] of Object.entries(base.notified)) if (notified[id] === undefined && (!targetsRead || (targets[id] && !over.has(id)))) {
			notified[id] = v;
			// an entry from before 1.3.0 kept here was in US dollars: tag it, so the check above can drop it later
			if (legacy && !notifiedIn[id]) notifiedIn[id] = 'USD';
		}
		base.notified = notified;
		// (an old entry kept above that came without a currency stays without one)
		base.notifiedIn = Object.fromEntries(Object.keys(notified).filter((id) => notifiedIn[id]).map((id) => [id, notifiedIn[id]]));
	} else if (!legacy) base.notifiedIn = notifiedIn;
	await setData('wishlist_state', base);
	return { state: base, fresh };
}
