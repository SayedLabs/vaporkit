// Game Facts: where each fact comes from. Works in the client and on store pages (see price/shared/net.ts).
//   - Recent reviews: Steam's own review chart data (store.steampowered.com/appreviewhistogram)
//   - ProtonDB: its public summary file for the game (www.protondb.com)
//   - Last update: the newest update the developer announced on Steam (store.steampowered.com/events)
// Everything is kept in the same small cache as the ratings, so a game asked about today is not asked again.
import { be } from '../../price/shared/net';

export interface Facts {
	appid: number;
	at: number;
	/** reviews of the last 30 days; missing = not loaded, null = none */
	reviews?: { up: number; down: number } | null;
	/** ProtonDB tier ("platinum", "gold"...); null = no reports */
	proton?: { tier: string; total: number } | null;
	/** unix seconds of the last announced update; null = none */
	updated?: number | null;
	/** parts that did not answer (tried again after 15 minutes) */
	errors: string[];
}

export type Part = 'reviews' | 'proton' | 'updated';
export const PARTS: Part[] = ['reviews', 'proton', 'updated'];
const DAY = 86400;
const HOURS = 12;

const parse = (v: unknown): any => {
	if (typeof v !== 'string') return v ?? undefined;
	try {
		return v ? JSON.parse(v) : undefined;
	} catch {
		return undefined;
	}
};

/** A site that did not answer is left alone for a while, for every game: each try holds up the plugin's backend. */
const down = new Map<string, number>();
const DOWN = 5 * 60000;
/** The connection is back: ask every site again. */
export const askAgain = () => {
	down.clear();
	for (const [id, f] of memory) if (f.errors?.length) memory.delete(id);
};

/** GET a JSON address. `missing` (404) is an answer too: the site has nothing about this game. */
async function get(url: string): Promise<{ missing: boolean; json: any }> {
	const host = url.split('/')[2];
	if (Date.now() < (down.get(host) ?? 0)) throw new Error('site not answering');
	const r = parse(await be.ratingsFetch(url));
	if (!r?.status || r.status >= 500 || r.status === 429) down.set(host, Date.now() + DOWN);
	if (!r) throw new Error('no answer');
	if (r.status === 404) return { missing: true, json: undefined };
	if (r.error || !(r.status >= 200 && r.status < 300)) throw new Error(r.error || `HTTP ${r.status}`);
	const json = parse(r.body);
	if (!json || typeof json !== 'object') throw new Error('bad answer');
	return { missing: false, json };
}

/** Steam's daily review counts to one number for the last 30 days (exported for tests). */
export function recentReviews(j: any, now = Date.now() / 1000): Facts['reviews'] {
	let up = 0;
	let down = 0;
	for (const d of Array.isArray(j?.results?.recent) ? j.results.recent : []) {
		const t = Number(d?.date);
		if (!(t > now - 31 * DAY)) continue; // a quiet game's list can be years old
		up += Number(d.recommendations_up) || 0;
		down += Number(d.recommendations_down) || 0;
	}
	return up + down > 0 ? { up, down } : null;
}

const TIERS = ['native', 'platinum', 'gold', 'silver', 'bronze', 'borked', 'pending'];

const LOAD: Record<Part, (appid: number, f: Facts) => Promise<void>> = {
	reviews: async (appid, f) => {
		const r = await get(`https://store.steampowered.com/appreviewhistogram/${appid}?l=english`);
		f.reviews = r.missing ? null : recentReviews(r.json);
	},
	proton: async (appid, f) => {
		const r = await get(`https://www.protondb.com/api/v1/reports/summaries/${appid}.json`);
		const tier = String(r.json?.tier ?? '').toLowerCase();
		f.proton = !r.missing && TIERS.includes(tier) ? { tier, total: Number(r.json.total) || 0 } : null;
	},
	updated: async (appid, f) => {
		const r = await get(`https://store.steampowered.com/events/ajaxgetadjacentpartnerevents/?appid=${appid}&count_before=0&count_after=1&event_type_filter=12,13,14&l=english`);
		// 12 small update or patch notes, 13 update, 14 major update
		const t = Number(r.json?.events?.find((e: any) => [12, 13, 14].includes(Number(e?.event_type)))?.rtime32_start_time);
		f.updated = t > 0 ? t : null;
	},
};

/** Installed games, in the client: when Steam last downloaded something for it (an update, or the game itself). 0 = unknown. */
export function lastDownload(f: Facts | undefined): number {
	try {
		return Number((window as any).appDetailsStore?.GetAppDetails?.(f?.appid)?.rtLastUpdated) || 0;
	} catch {
		return 0;
	}
}

const memory = new Map<number, Facts>();
const running = new Map<string, Promise<Facts>>();
/** Ask for this game again the next time it is shown (what was loaded had gaps). */
export const forget = (appid: number) => memory.delete(appid);

const fresh = (f: Facts, parts: Part[]) => {
	const age = Date.now() - (Number(f.at) || 0);
	return age >= 0 && age < HOURS * 3600000 && !(f.errors?.length && age > 15 * 60000) && parts.every((p) => f[p] !== undefined || f.errors?.includes(p));
};

/** Facts of one game. Only `parts` are asked for; onPart is told as each one arrives. */
export function loadFacts(appid: number, parts: Part[], onPart?: (f: Facts) => void): Promise<Facts> {
	const mem = memory.get(appid);
	if (mem && fresh(mem, parts)) return Promise.resolve(mem);
	const key = `${appid}:${parts.join()}`;
	const same = running.get(key);
	if (same) return same;
	const p = (async () => {
		const name = `facts2_${appid}`;
		const hit = parse(await be.ratingsCacheGet(name, HOURS * 3600).catch(() => '')) as Facts | undefined;
		if (hit && hit.appid === appid && fresh(hit, parts)) {
			memory.set(appid, hit);
			return hit;
		}
		// parts that are still good are kept (a fact turned on later only loads itself)
		const old = hit && hit.appid === appid && Date.now() - Number(hit.at) < HOURS * 3600000 ? hit : undefined;
		const f: Facts = { appid, at: old?.at ?? Date.now(), errors: [] };
		if (old) for (const k of PARTS) if (old[k] !== undefined) (f as any)[k] = old[k];
		const todo = parts.filter((k) => f[k] === undefined);
		if (old?.errors?.length) f.at = Date.now();
		// one after another: each is a short question, and the plugin's other features get their turn in between
		for (const k of todo) {
			try {
				await LOAD[k](appid, f);
			} catch {
				f.errors.push(k);
			}
			try {
				onPart?.(f);
			} catch {}
		}
		memory.set(appid, f);
		if (memory.size > 200) memory.delete(memory.keys().next().value!);
		if (f.errors.length < todo.length || !todo.length) be.ratingsCacheSet(name, JSON.stringify(f)).catch(() => {});
		return f;
	})().finally(() => running.delete(key));
	running.set(key, p);
	return p;
}
