// "Other stores" on the store page box: what the game costs right now in other shops, plus bundles it is in.
//
// Sources (public, no new key):
//   - Augmented Steam /prices/v2 (no key, IsThereAnyDeal data): the cheapest current deal outside Steam
//     (it only ever answers with one best deal per request) and the bundles the game was in.
//   - IsThereAnyDeal /games/prices/v3, only when the user already saved their own ITAD key: every shop's price.
// Store pages reach both through net.ts (pub / itad), like the rest of the box.
import { cached, itad, pub } from './sources';

const STEAM_SHOP = 61;
/**
 * IsThereAnyDeal shop ids except Steam (from api.isthereanydeal.com/service/shops/v1, Dec 2026). Asking
 * Augmented Steam with only these gives the best deal outside Steam. A shop missing here is just not asked.
 */
const OTHER_SHOPS = [2, 4, 6, 13, 15, 16, 17, 20, 24, 25, 26, 27, 28, 29, 35, 36, 37, 42, 47, 48, 49, 50, 52, 62, 64, 65, 68, 70, 72, 73, 74, 75, 76, 77, 78];

export interface Offer {
	shopId: number;
	shop: string;
	price: number;
	regular: number;
	cut: number;
	currency: string;
	url: string;
	/** a voucher code is needed for this price */
	voucher?: string;
	/** this shop's own lowest price (ITAD only) */
	storeLow?: number;
}

export interface BundleOffer {
	id: number;
	title: string;
	store: string;
	/** price of the cheapest tier that has this game (undefined = pay what you want / unknown) */
	price?: number;
	currency: string;
	url: string;
	/** ms; undefined = no end date */
	expiry?: number;
}

export interface Offers {
	at: number;
	country: string;
	/** true = every shop (ITAD key); false = only the best deal outside Steam */
	full: boolean;
	/** the every-shop list was asked for (there is a key) but did not load */
	missed?: boolean;
	offers: Offer[];
	bundles: BundleOffer[];
}

const amount = (m: any): number => (typeof m === 'number' ? m : Number(m?.amount));

function toOffer(d: any): Offer | undefined {
	const shopId = Number(d?.shop?.id);
	const price = amount(d?.price);
	if (!Number.isFinite(shopId) || !Number.isFinite(price) || price < 0) return undefined;
	const regular = amount(d?.regular);
	const url = typeof d?.url === 'string' && /^https:\/\//.test(d.url) ? d.url : '';
	if (!url) return undefined;
	const storeLow = amount(d?.storeLow?.price ?? d?.storeLow);
	return {
		shopId,
		shop: String(d?.shop?.name ?? `Shop ${shopId}`),
		price,
		regular: Number.isFinite(regular) && regular >= price ? regular : price,
		cut: Math.max(0, Math.min(100, Number(d?.cut) || 0)),
		currency: String(d?.price?.currency ?? ''),
		url,
		voucher: typeof d?.voucher === 'string' && d.voucher ? d.voucher : undefined,
		storeLow: Number.isFinite(storeLow) ? storeLow : undefined,
	};
}

/** IsThereAnyDeal's game id inside an Augmented Steam answer ("…/game/id:<uuid>/info/"). */
export function gameIdFrom(entry: any): string | undefined {
	const u = String(entry?.urls?.info ?? entry?.urls?.history ?? '');
	return /\/game\/id:([0-9a-f-]{36})\//i.exec(u)?.[1];
}

/** Bundles still running at `now` (an expired bundle is no use), cheapest first. */
export function parseBundles(list: any, gameId: string | undefined, now: number): BundleOffer[] {
	const out: BundleOffer[] = [];
	for (const b of Array.isArray(list) ? list : []) {
		const expiry = b?.expiry ? Date.parse(b.expiry) : undefined;
		if (expiry !== undefined && (!Number.isFinite(expiry) || expiry <= now)) continue;
		const url = [b?.url, b?.details].find((u) => typeof u === 'string' && /^https:\/\//.test(u));
		if (!url) continue;
		const tiers: any[] = Array.isArray(b?.tiers) ? b.tiers : [];
		// tiers are cumulative: the first tier that lists the game is what it costs to get it
		const tier = (gameId && tiers.find((t) => Array.isArray(t?.games) && t.games.some((g: any) => g?.id === gameId))) || undefined;
		const priced = tiers.map((t) => amount(t?.price)).filter((v) => Number.isFinite(v));
		const p = tier ? amount(tier.price) : priced.length ? Math.min(...priced) : NaN;
		out.push({
			id: Number(b?.id) || 0,
			title: String(b?.title ?? 'Bundle').trim(),
			store: String(b?.page?.name ?? ''),
			price: Number.isFinite(p) ? p : undefined,
			currency: String(tier?.price?.currency ?? tiers.find((t) => t?.price?.currency)?.price?.currency ?? ''),
			url,
			expiry,
		});
	}
	return out.sort((a, b) => (a.price ?? Infinity) - (b.price ?? Infinity));
}

/** Augmented Steam /prices/v2 answer -> best deal outside Steam + running bundles. */
export function parseAugmented(json: any, key: string, now: number): { best?: Offer; bundles: BundleOffer[]; gameId?: string } {
	const entry = json?.prices?.[key];
	const best = toOffer(entry?.current);
	const gameId = gameIdFrom(entry);
	return { best: best && best.shopId !== STEAM_SHOP ? best : undefined, bundles: parseBundles(json?.bundles, gameId, now), gameId };
}

/** IsThereAnyDeal /games/prices/v3 answer -> every shop's deal (Steam left out: the box already shows it). */
export function parseItadPrices(json: any): Offer[] {
	const deals = Array.isArray(json) ? json[0]?.deals : undefined;
	const out: Offer[] = [];
	for (const d of Array.isArray(deals) ? deals : []) {
		const o = toOffer(d);
		if (o && o.shopId !== STEAM_SHOP) out.push(o);
	}
	return out;
}

/** One row per shop (its cheapest), lowest price first; same price: bigger cut, then name. */
export function sortOffers(list: Offer[]): Offer[] {
	const byShop = new Map<number, Offer>();
	for (const o of list) {
		const had = byShop.get(o.shopId);
		if (!had || o.price < had.price) byShop.set(o.shopId, o);
	}
	return [...byShop.values()].sort((a, b) => a.price - b.price || b.cut - a.cut || a.shop.localeCompare(b.shop));
}

/**
 * Prices in the store page's currency. `conv` converts one amount (undefined = can't); offers that can't
 * be converted keep their own currency. `converted` = at least one price was converted (approx.).
 */
export function inCurrency<T extends { currency: string; price?: number }>(
	list: T[],
	to: string,
	conv: (v: number, from: string, to: string) => number | undefined,
): { list: (T & { approx?: boolean })[]; converted: boolean } {
	let converted = false;
	const out = list.map((o): T & { approx?: boolean } => {
		if (!to || !o.currency || o.currency === to || o.price === undefined) return o;
		const v = conv(o.price, o.currency, to);
		if (v === undefined || !Number.isFinite(v)) return o;
		converted = true;
		const f = v / (o.price || 1);
		const r = (n: number) => Math.round(n * 100) / 100;
		const any = o as any;
		return { ...o, price: r(v), currency: to, approx: true, ...(typeof any.regular === 'number' ? { regular: r(o.price ? any.regular * f : any.regular) } : {}) };
	});
	return { list: out, converted };
}

/** Other shops' prices for a game in one country. One Augmented Steam request (+ one ITAD request with a key). */
export async function loadOffers(appid: number, country: string, cacheHours: number, force: boolean, hasKey: boolean): Promise<Offers> {
	return cached(
		`offers_${appid}_${country}_${hasKey ? 'itad' : 'aug'}`,
		cacheHours * 3600,
		async () => {
			const as = await pub('https://api.augmentedsteam.com/prices/v2', { country, apps: [appid], subs: [], bundles: [], voucher: true, shops: OTHER_SHOPS }, 0);
			const now = Date.now();
			const a = parseAugmented(as, `app/${appid}`, now);
			let all: Offer[] | undefined;
			let missed = false;
			if (hasKey && a.gameId) {
				const r = await itad('/games/prices/v3', `country=${encodeURIComponent(country)}&vouchers=true`, [a.gameId], 0).catch(() => undefined);
				if (r !== undefined) all = parseItadPrices(r);
				else missed = true;
			}
			return {
				at: now,
				country,
				full: all !== undefined,
				...(missed ? { missed } : {}),
				offers: sortOffers([...(all ?? []), ...(a.best ? [a.best] : [])]),
				bundles: a.bundles,
			};
		},
		force,
		(o) => !o.missed,
	);
}
