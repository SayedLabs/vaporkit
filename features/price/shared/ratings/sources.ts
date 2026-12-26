// Loads ratings + HowLongToBeat for one Steam app through the Lua be.
// Sources (public APIs, no key, no scraping):
//   - Augmented Steam API: HowLongToBeat times, Metacritic user score, OpenCritic
//   - Steam store appdetails: Metacritic critic score
//   - Steam's store API (IStoreBrowseService/GetItems): Steam review summary
import { normalizeSettings, Settings } from './settings';
import { be, httpsUrl } from '../net';

export interface Score {
	/** 0-100 */
	score: number;
	label?: string;
	url?: string;
	count?: number;
}

export interface RatingsData {
	appid: number;
	metacritic?: Score;
	metauser?: Score;
	opencritic?: Score;
	steam?: Score;
	/** minutes */
	hltb?: { story?: number; extras?: number; complete?: number; url?: string };
	fetchedAt: number;
	errors: string[];
}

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

async function get(url: string): Promise<any> {
	const res = asObject<{ status: number; body: any; error?: string }>(await be.ratingsFetch(url));
	if (!res) throw new Error('no response');
	if (res.error) throw new Error(res.error);
	if (res.status >= 400 || res.status === 0) throw new Error(`HTTP ${res.status}`);
	return typeof res.body === 'string' ? asObject(res.body) : res.body;
}

const num = (v: any) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : undefined);

async function fromAugmented(appid: number, d: RatingsData) {
	const app = await get(`https://api.augmentedsteam.com/app/${appid}/v2`);
	const r = app?.reviews ?? {};
	const sc = (o: any): Score | undefined => {
		let s = num(o?.score);
		if (s === undefined) return undefined;
		if (s <= 10 && !Number.isInteger(s)) s = s * 10; // some sources send 0-10
		return { score: Math.round(s), label: o?.verdict ? String(o.verdict) : undefined, url: httpsUrl(o?.url) };
	};
	d.metauser = sc(r.metauser);
	d.opencritic = sc(r.opencritic);
	d.hltb = hltbFrom(app);
}

/** HowLongToBeat times (minutes) from an Augmented Steam /app/<id>/v2 answer; undefined when it has none.
 *  Also used by Backlog Tracker's "sort by length". */
export function hltbFrom(app: any): RatingsData['hltb'] {
	const h = app?.hltb;
	if (!h || !(num(h.story) || num(h.extras) || num(h.complete))) return undefined;
	return { story: num(h.story), extras: num(h.extras), complete: num(h.complete), url: httpsUrl(h.url) };
}

async function fromAppDetails(appid: number, d: RatingsData) {
	const j = await get(`https://store.steampowered.com/api/appdetails?appids=${appid}&filters=metacritic`);
	const mc = j?.[appid]?.data?.metacritic;
	const s = num(mc?.score);
	if (s) d.metacritic = { score: s, url: httpsUrl(mc.url) };
}

async function fromSteamReviews(appid: number, d: RatingsData) {
	// (the older store.steampowered.com/appreviews address now sends every request to the store's front page)
	const ask = { ids: [{ appid }], context: { language: 'english', country_code: 'US' }, data_request: { include_reviews: true } };
	const j = await get(`https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=${encodeURIComponent(JSON.stringify(ask))}`);
	const items = j?.response?.store_items;
	if (!j?.response) throw new Error('unexpected answer');
	const q = items?.[0]?.reviews?.summary_filtered ?? items?.[0]?.reviews?.summary_unfiltered;
	const total = Number(q?.review_count);
	if (total > 0) {
		d.steam = {
			score: Math.round(Number(q.percent_positive) || 0),
			label: q.review_score_label ? String(q.review_score_label) : undefined,
			count: total,
			url: `https://store.steampowered.com/app/${appid}/#app_reviews_hash`,
		};
	}
}

const memory = new Map<number, RatingsData>();
/** Forget ratings kept in memory (used by "Clear cached ratings"). */
export function clearRatingsMemory() {
	memory.clear();
}

/** onPart is called as each source answers, so the card can fill in without waiting for the slowest one. */
export async function loadRatings(appid: number, cacheHours: number, force = false, onPart?: (d: RatingsData) => void): Promise<RatingsData> {
	// as old as the cache allows; a result with a source missing is tried again after 15 minutes
	const fresh = (h: RatingsData) => {
		const age = Date.now() - (Number(h.fetchedAt) || 0);
		return age < cacheHours * 3600000 && !(h.errors?.length && age > 15 * 60000);
	};
	const mem = force ? undefined : memory.get(appid);
	if (mem && fresh(mem)) return mem;
	const name = `app_${appid}`;
	if (!force) {
		const hit = asObject<RatingsData>(await be.ratingsCacheGet(name, cacheHours * 3600).catch(() => ''));
		if (hit && hit.appid === appid && fresh(hit)) {
			memory.set(appid, hit);
			return hit;
		}
	}
	const d: RatingsData = { appid, fetchedAt: Date.now(), errors: [] };
	const jobs: [string, (a: number, d: RatingsData) => Promise<void>][] = [
		['Augmented Steam', fromAugmented],
		['Steam store', fromAppDetails],
		['Steam reviews', fromSteamReviews],
	];
	await Promise.all(
		jobs.map(([n, f]) =>
			f(appid, d)
				.catch((e) => void d.errors.push(`${n}: ${e?.message ?? e}`))
				.then(() => {
					try {
						onPart?.(d);
					} catch {}
				}),
		),
	);
	if (d.errors.length < jobs.length) memory.set(appid, d);
	// nobody answered (no connection): an older saved answer is better than nothing
	if (d.errors.length === jobs.length) {
		const old = mem ?? asObject<RatingsData>(await be.ratingsCacheGet(name, 30 * 86400).catch(() => ''));
		if (old?.appid === appid) return { ...old, errors: d.errors };
	}
	// Only cache when at least one source answered.
	if (d.errors.length < jobs.length) be.ratingsCacheSet(name, JSON.stringify(d)).catch(() => {});
	return d;
}

export async function loadSettings(): Promise<Settings> {
	const raw = await be.getRatingsSettings();
	// unreadable: callers skip drawing (or keep their last good copy) rather than use defaults
	if (raw === 'ERR') throw new Error('ratings settings unreadable');
	return normalizeSettings(raw === '' ? undefined : asObject(raw));
}
