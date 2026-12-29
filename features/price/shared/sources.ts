// Loads price data for one Steam app through the Lua be.
// Sources (all allowed public APIs, no scraping):
//   - IsThereAnyDeal API (with the user's free key): full Steam price history, lowest price, stats
//   - Augmented Steam API (IsThereAnyDeal's open API for its extension, no key): current + lowest price, players
//   - Steam Web API: current player count
import { PricePoint } from './stats';
import { normalizeSettings, Settings } from './settings';
import { be, httpsUrl } from './net';
import { OFFLINE } from '../../../frontend/suite/online';

export type Money = { price: number; regular: number; cut: number };

export interface PriceData {
	appid: number;
	country: string;
	source: 'itad' | 'augmented';
	currency: string;
	current?: Money;
	lowest?: Money & { t?: number };
	history: PricePoint[];
	players?: { now?: number; peak24h?: number; peakAll?: number; peakRecent?: number };
	waitlisted?: number;
	collected?: number;
	itadUrl?: string;
	fetchedAt: number;
	notes: string[];
	/** history/lowest were converted from IsThereAnyDeal's currency to the Steam store currency */
	convertedFrom?: string;
	/** Steam's own price for my country couldn't be read, and the other sources only had another country's price */
	storePriceMissing?: boolean;
}

const STEAM_SHOP = 61; // IsThereAnyDeal's id for the Steam store

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Millennium hands back JSON strings already parsed, so accept both. */
export function asObject<T = any>(v: unknown): T | undefined {
	if (v == null || v === '') return undefined;
	if (typeof v === 'string') {
		try {
			return JSON.parse(v) as T;
		} catch {
			return undefined;
		}
	}
	return v as T;
}

type Reply = { status: number; body: any; error?: string; retry_after?: number };

/** Retries on 429 (Steam / ITAD rate limits) with growing waits (`retries` = 0: never retry). */
async function call(fn: () => Promise<unknown>, what: string, retries = 3): Promise<any> {
	for (let attempt = 0; ; attempt++) {
		const res = asObject<Reply>(await fn());
		if (!res) throw new Error(`${what}: no response`);
		if (res.error) throw new Error(res.error === OFFLINE ? OFFLINE : `${what}: ${res.error}`);
		if (res.status === 429 && attempt < retries) {
			const wait = Math.max(Number(res.retry_after) || 0, 4 * 3 ** attempt);
			await sleep(Math.min(wait, 60) * 1000);
			continue;
		}
		if (res.status >= 400 || res.status === 0) throw new Error(`${what}: HTTP ${res.status}`);
		return typeof res.body === 'string' ? asObject(res.body) : res.body;
	}
}

export const itad = (path: string, query: string, body?: unknown, retries = 3) =>
	call(() => be.itadFetch(path, query, body === undefined ? 'GET' : 'POST', body === undefined ? '' : JSON.stringify(body)), `IsThereAnyDeal ${path}`, retries);

export const pub = (url: string, body?: unknown, retries = 3) =>
	call(() => be.priceFetch(url, body === undefined ? 'GET' : 'POST', body === undefined ? '' : JSON.stringify(body)), url.split('?')[0], retries);

const amount = (m: any): number => (typeof m === 'number' ? m : Number(m?.amount));
const money = (d: any): Money | undefined =>
	d && Number.isFinite(amount(d.price)) ? { price: amount(d.price), regular: amount(d.regular ?? d.price), cut: Number(d.cut) || 0 } : undefined;
const currencyOf = (d: any): string | undefined => d?.price?.currency;

/** `keep` says no to an answer that is good to show now but not to save (a part of it could not be loaded). */
export async function cached<T>(name: string, maxAge: number, load: () => Promise<T>, force = false, keep: (v: T) => boolean = () => true): Promise<T> {
	if (!force) {
		const hit = asObject<T>(await be.cacheGet(name, maxAge).catch(() => ''));
		if (hit) return hit;
	}
	const v = await load();
	if (keep(v)) be.cacheSet(name, JSON.stringify(v)).catch(() => {});
	return v;
}

async function steamPlayersNow(appid: number): Promise<number | undefined> {
	try {
		const r = await pub(`https://api.steampowered.com/ISteamUserStats/GetNumberOfCurrentPlayers/v1/?appid=${appid}`);
		const n = Number(r?.response?.player_count);
		return Number.isFinite(n) ? n : undefined;
	} catch {
		return undefined;
	}
}

/**
 * Which country's list to ask a price source for. Türkiye and Argentina moved from their own money to US dollars in
 * November 2023, but the sources can still answer with the old lira or peso prices. A lowest price from years of high
 * inflation can't be scaled to today's dollars, so the US list is asked, then scaled like for other dollar countries.
 */
export const listFor = (country: string): string => (country === 'TR' || country === 'AR' ? 'US' : country);

/** Which product on the store page to show prices for. */
export type Target = { kind: 'app' | 'sub' | 'bundle'; id: number; price?: { final: number; initial: number; cut: number } };

async function fromItad(appid: number, country: string): Promise<PriceData> {
	const look = await cached(`id_${appid}`, 30 * 86400, () => itad('/games/lookup/v1', `appid=${appid}`));
	const id: string | undefined = look?.game?.id;
	if (!look?.found || !id) throw new Error('This game is not tracked by IsThereAnyDeal');
	return itadById(id, look.game.slug, appid, country);
}

/** An edition (Steam package "sub/123" or bundle "bundle/45") looked up by its Steam id. */
async function fromItadShop(shopKey: string, appid: number, country: string): Promise<PriceData> {
	const map = await cached(`id_${shopKey.replace('/', '_')}`, 30 * 86400, () => itad(`/lookup/id/shop/${STEAM_SHOP}/v1`, '', [shopKey]));
	const id: string | undefined = map?.[shopKey];
	if (!id) throw new Error('This edition is not tracked by IsThereAnyDeal');
	return itadById(id, undefined, appid, country);
}

async function itadById(id: string, slug: string | undefined, appid: number, country: string): Promise<PriceData> {
	const cc = encodeURIComponent(listFor(country));
	const [overview, history, info] = await Promise.all([
		itad('/games/overview/v2', `country=${cc}&shops=${STEAM_SHOP}`, [id]),
		itad('/games/history/v2', `id=${id}&country=${cc}&shops=${STEAM_SHOP}&since=${encodeURIComponent('2000-01-01T00:00:00Z')}`),
		itad('/games/info/v2', `id=${id}`).catch(() => undefined),
	]);

	const ov = overview?.prices?.[0];
	const points: PricePoint[] = [];
	let currency = currencyOf(ov?.current) || currencyOf(ov?.lowest) || '';
	for (const row of Array.isArray(history) ? history : []) {
		const m = money(row?.deal);
		const t = Date.parse(row?.timestamp);
		if (!m || !Number.isFinite(t)) continue;
		currency ||= currencyOf(row.deal) || '';
		points.push({ t, ...m });
	}
	const lowest = money(ov?.lowest);
	return {
		appid,
		country,
		source: 'itad',
		currency,
		current: money(ov?.current),
		lowest: lowest && { ...lowest, t: Date.parse(ov?.lowest?.timestamp) || undefined },
		history: points,
		players: info?.players ? { peak24h: info.players.day, peakAll: info.players.peak, peakRecent: info.players.week } : undefined,
		waitlisted: info?.stats?.waitlisted,
		collected: info?.stats?.collected,
		itadUrl: httpsUrl(ov?.urls?.game) || (slug ? `https://isthereanydeal.com/game/${slug}/info/` : undefined),
		fetchedAt: Date.now(),
		notes: [],
	};
}

async function fromAugmented(appid: number, country: string, kind: Target['kind'] = 'app', id = appid): Promise<PriceData> {
	const [prices, app] = await Promise.all([
		pub('https://api.augmentedsteam.com/prices/v2', {
			country: listFor(country),
			apps: kind === 'app' ? [id] : [],
			subs: kind === 'sub' ? [id] : [],
			bundles: kind === 'bundle' ? [id] : [],
			voucher: true,
			shops: [STEAM_SHOP],
		}),
		pub(`https://api.augmentedsteam.com/app/${appid}/v2`).catch(() => undefined),
	]);
	const p = prices?.prices?.[`${kind}/${id}`];
	const lowest = money(p?.lowest);
	const pl = app?.players;
	return {
		appid,
		country,
		source: 'augmented',
		currency: currencyOf(p?.current) || currencyOf(p?.lowest) || '',
		current: money(p?.current),
		lowest: lowest && { ...lowest, t: p?.lowest?.timestamp ? Date.parse(p.lowest.timestamp) || Number(p.lowest.timestamp) * 1000 : undefined },
		history: [],
		players: pl ? { peak24h: pl.peak_today, peakAll: pl.peak_all, now: pl.recent } : undefined,
		itadUrl: httpsUrl(p?.urls?.history) || httpsUrl(p?.urls?.info),
		fetchedAt: Date.now(),
		notes: ['Add a free IsThereAnyDeal API key in Vaporkit settings → Price History to see the full price history chart and sale stats.'],
	};
}

export async function loadSettings(): Promise<Settings> {
	const raw = await be.getPriceSettings();
	// "ERR" = the file is there but can't be read: callers then do nothing rather than run with defaults
	if (raw === 'ERR') throw new Error('price settings unreadable');
	const obj = raw === '' ? undefined : asObject(raw);
	if (raw !== '' && (!obj || typeof obj !== 'object')) throw new Error('price settings damaged');
	return normalizeSettings(obj);
}

/** Current price exactly as the Steam store shows it in that country (local currency, e.g. SAR). */
async function steamStorePrice(appid: number, country: string, cacheHours: number, force: boolean) {
	return cached(
		`steamprice_${appid}_${country}`,
		cacheHours * 3600,
		async () => {
			const r = await pub(`https://store.steampowered.com/api/appdetails?appids=${appid}&cc=${country}&filters=price_overview`);
			// (anything but Steam's own "yes" says nothing about the price: ask again next time)
			if (r?.[appid]?.success !== true) throw new Error('no answer');
			const po = r[appid].data?.price_overview;
			return po ? { currency: String(po.currency), final: Number(po.final) / 100, initial: Number(po.initial) / 100, cut: Number(po.discount_percent) || 0 } : { none: true as const };
		},
		force,
	)
		.then((v) => ('none' in v ? null : v)) // (null itself would count as nothing cached)
		.catch(() => undefined); // undefined = the request failed (null = Steam answered: no price here)
}

/**
 * Many countries (Egypt, Türkiye, Argentina, ...) pay in US dollars at their own, lower prices. A source without a list
 * for them answers with the prices of the United States: the same currency, but not the same price.
 */
export const regionalUsd = (country: string, currency: string, here: number, theirs: number | undefined): boolean =>
	currency === 'USD' && country !== 'US' && here > 0 && !!theirs && Math.abs(here / theirs - 1) > 0.02;

/**
 * Show everything in the Steam store's own currency. IsThereAnyDeal doesn't track every
 * Steam currency (e.g. SAR), so when its currency differs, its prices are scaled by
 * (Steam regular price / IsThereAnyDeal regular price).
 */
function toStoreCurrency(data: PriceData, sp: { currency: string; final: number; initial: number; cut: number }) {
	const itadRegular = data.current?.regular || data.lowest?.regular;
	data.current = { price: sp.final, regular: sp.initial, cut: sp.cut };
	if (!sp.currency) return;
	const from = data.currency;
	if (sp.currency === from && !regionalUsd(data.country, from, sp.initial, itadRegular)) return;
	if (itadRegular && sp.initial > 0) {
		const f = sp.initial / itadRegular;
		// rounding on both sides can leave the very same price a cent apart: then it is the store's own
		const near = 0.011 + f * 0.005;
		const conv = (v: number) => {
			const n = v * f;
			const own = [sp.final, sp.initial].find((p) => Math.abs(p - n) <= near);
			return own ?? Math.round(n * 100) / 100;
		};
		if (data.lowest) data.lowest = { ...data.lowest, price: conv(data.lowest.price), regular: conv(data.lowest.regular) };
		data.history = data.history.map((p) => ({ ...p, price: conv(p.price), regular: conv(p.regular) }));
		data.convertedFrom = from === sp.currency ? 'US' : from;
	} else {
		data.lowest = undefined;
		data.history = [];
	}
	data.currency = sp.currency;
}

/**
 * @param page set only when the country is "auto", so the prices printed on the page are from my store;
 *   currency = the page's own currency, if it says
 * @param expectedCurrency the currency my country's store uses; a price in any other currency is never
 *   shown as "my" price
 */
export async function loadPriceData(appid: number, country: string, force = false, cacheHours = 6, target?: Target, page?: { currency?: string }, expectedCurrency?: string): Promise<PriceData> {
	const hasKey = await be.hasItadKey().catch(() => false);
	const src = hasKey ? 'itad' : 'aug';
	const t: Target = target ?? { kind: 'app', id: appid };
	const isApp = t.kind === 'app';
	// (the list is part of the name: answers saved by older versions came from another one)
	const list = listFor(country) === country ? country : `${country}_us`;
	const name = isApp ? `app_${appid}_${list}_${src}` : `${t.kind}_${t.id}_${list}_${src}`;
	const load = () =>
		isApp
			? hasKey ? fromItad(appid, country) : fromAugmented(appid, country)
			: hasKey ? fromItadShop(`${t.kind}/${t.id}`, appid, country) : fromAugmented(appid, country, t.kind, t.id);
	const [base, sp, now] = await Promise.all([
		cached(name, cacheHours * 3600, load, force),
		steamStorePrice(appid, country, cacheHours, force),
		// live player count is cheap and changes often: never cached
		steamPlayersNow(appid),
	]);
	// (the link is checked again here: a copy cached by an older version wasn't)
	const data: PriceData = { ...base, history: [...base.history], itadUrl: httpsUrl(base.itadUrl) };
	// The edition's price as shown on the page is exact; the store currency comes from Steam's API
	// (or from the page itself when Steam's API is busy). For the base game Steam's API comes first
	// and the page price is the fallback.
	// Steam's own answer only counts when it is in my store's currency (a wrong country guess is dropped).
	// Only the page's own currency is trusted for that check; the static map can be out of date.
	const spOk = sp && (!page?.currency || sp.currency === page.currency) ? sp : undefined;
	const cur = page ? page.currency || spOk?.currency : undefined;
	const fromPage = t.price && cur ? { currency: cur, ...t.price } : undefined;
	const local = isApp ? (spOk ?? fromPage) : fromPage;
	if (local) toStoreCurrency(data, local);
	else if (!expectedCurrency || (data.currency && data.currency !== expectedCurrency)) {
		// IsThereAnyDeal / Augmented Steam don't have every Steam currency (e.g. SAR) and answer with
		// another country's price instead. Never show that as my price: show nothing.
		data.current = undefined;
		data.lowest = undefined;
		data.history = [];
		// only a failed request is worth a Refresh; "not sold here" stays empty without a note
		data.storePriceMissing = isApp && sp === undefined;
	}
	if (now !== undefined) data.players = { ...(data.players ?? {}), now };
	return data;
}

export function formatMoney(v: number | undefined, currency: string) {
	if (v === undefined || !Number.isFinite(v)) return '—';
	if (v === 0) return 'Free';
	try {
		return new Intl.NumberFormat('en-US', { style: 'currency', currency: currency || 'USD', maximumFractionDigits: 2 }).format(v);
	} catch {
		return `${v.toFixed(2)} ${currency}`;
	}
}
