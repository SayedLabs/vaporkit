// Achievement data, read from the Steam client itself (no web requests).
import { mine } from '../../../frontend/suite/account';
import { ClickAction, LinkId, OpenIn } from './settings';
import { diag } from './diag';
import { parseSchema, SchemaCached, schemaFresh, SchemaGroup, schemaTtl } from './groups';
import { Entry, entry, ptsOf, sumPoints } from './points';
import { getCollection } from '../../../frontend/suite/ready';

const W = window as any;

export interface Ach {
	id: string;
	name: string;
	desc: string;
	icon: string;
	done: boolean;
	hidden: boolean;
	/** % of players who have it (0-100) */
	global: number;
	/** unlock time, unix seconds (0 = locked) */
	at: number;
	/** progress for stat-based achievements, e.g. 37 of 100 */
	min: number;
	cur: number;
	max: number;
}

export interface GameAch {
	appid: number;
	list: Ach[];
	total: number;
	done: number;
	at: number;
	/** Steam's base game / DLC groups, when it gave them (only for the game page, not for scans) */
	schema?: SchemaGroup[];
}

const toObj = (v: unknown) => {
	if (typeof v !== 'string') return v as any;
	try {
		return JSON.parse(v);
	} catch {
		return undefined;
	}
};

const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);

function mapAch(a: any): Ach {
	return {
		id: String(a?.strID ?? ''),
		name: String(a?.strName ?? a?.strID ?? ''),
		desc: String(a?.strDescription ?? ''),
		icon: String(a?.strImage ?? ''),
		done: !!a?.bAchieved,
		hidden: !!a?.bHidden,
		global: Math.max(0, Math.min(100, num(a?.flAchieved))),
		at: num(a?.rtUnlocked),
		min: num(a?.flMinProgress),
		cur: num(a?.flCurrentProgress),
		max: num(a?.flMaxProgress),
	};
}

/** undefined = the game has no achievements; null = Steam didn't answer (try again later). */
export type AchResult = GameAch | undefined | null;

/** Steam gave the % of players for this list. Its first answer for a game in a session often has 0 for everything; the
 *  numbers come a moment later. (A few games never have them.) */
export const hasGlobal = (g: GameAch) => g.list.some((a) => a.global > 0);

// Only the last few games are kept in memory (full lists with names and icons).
const cache = new Map<number, GameAch>();
const CACHE_MAX = 3;
const inflight = new Map<number, Promise<AchResult>>();
const FRESH_MS = 60_000;
const TIMEOUT_MS = 5000;
let noMyAch = false;

const withTimeout = <T,>(p: Promise<T>, ms = TIMEOUT_MS) => Promise.race([p, new Promise<'timeout'>((r) => setTimeout(() => r('timeout'), ms))]);

function mySteamId(): string {
	try {
		return String(W.App?.m_CurrentUser?.strSteamID ?? '');
	} catch {
		return '';
	}
}

/** The full list from one of Steam's achievement calls: an array, [] = none, undefined = no answer. */
async function callList(name: 'GetFriendAchievementsForApp' | 'GetMyAchievementsForApp', appid: number): Promise<any[] | undefined> {
	const fn = W.SteamClient?.Apps?.[name];
	if (typeof fn !== 'function') return undefined;
	const args = name === 'GetFriendAchievementsForApp' ? [String(appid), mySteamId()] : [String(appid)];
	if (name === 'GetFriendAchievementsForApp' && !args[1]) return undefined;
	try {
		const res = await withTimeout(Promise.resolve(fn.apply(W.SteamClient.Apps, args)));
		if (res === 'timeout') return undefined;
		const r = toObj(res);
		const list = r?.data?.rgAchievements ?? r?.rgAchievements;
		if (!Array.isArray(list) || (r.result !== undefined && r.result !== 1)) return undefined;
		return list;
	} catch (e) {
		// newer Steam builds removed GetMyAchievementsForApp ("Unknown method")
		if (name === 'GetMyAchievementsForApp' && /unknown method/i.test(String(e))) noMyAch = true;
		else diag('data', `app ${appid}: ${name} failed: ${e}`);
		return undefined;
	}
}

/**
 * All achievements of one game for the signed-in user. Steam's own calls, in order:
 * the "achievements of a player" call with our own id (full list with global %), the older
 * "my achievements" call, then the store Steam's game page uses (may hold only part of the list).
 */
export function getGameAch(appid: number, force = false, keep = true): Promise<AchResult> {
	const c = cache.get(appid);
	if (c && !force && Date.now() - c.at < FRESH_MS && hasGlobal(c)) return Promise.resolve(c);
	const running = inflight.get(appid);
	if (running) return running;
	let p: Promise<AchResult>;
	inflight.set(
		appid,
		(p = (async (): Promise<AchResult> => {
			try {
				let raw = await callList('GetFriendAchievementsForApp', appid);
				if (!raw?.length && !noMyAch) raw = (await callList('GetMyAchievementsForApp', appid)) ?? raw;
				if (!raw?.length) raw = (await fromDetailsStore(appid)) ?? raw;
				if (!raw) return null;
				const list = raw.map(mapAch).filter((a) => a.id);
				// Steam knows there are achievements but has no list yet: try again later
				if (!list.length) return Number((raw as any).nTotal) > 0 ? null : undefined;
				const done = list.filter((a) => a.done).length;
				const g: GameAch = {
					appid,
					list,
					total: Math.max(list.length, Number((raw as any).nTotal) || 0),
					done: Math.max(done, Number((raw as any).nAchieved) || 0),
					at: Date.now(),
				};
				// groups Steam already gave (the card asks for missing ones itself, without waiting: see loadGroups)
				if (keep) g.schema = cachedSchema(appid);
				if (keep) {
					cache.delete(appid);
					cache.set(appid, g);
					while (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value as number);
				}
				return g;
			} catch (e) {
				diag('data', `app ${appid}: error ${e}`);
				return null;
			} finally {
				if (inflight.get(appid) === p) inflight.delete(appid);
			}
		})()),
	);
	return p;
}

// ---------- base game / DLC groups ----------

/**
 * Steam's own function for a game's achievement schema with its groups (base game, each DLC, sets), the one its
 * Library achievements page uses. Steam hands it to its React tree (fnFetchLocalGameAchievements), so it is read
 * from the props of the main window's elements (read only). It asks the Steam client, not the web.
 */
let schemaFn: ((appid: number) => Promise<any>) | undefined;
let schemaFnTry = 0;
function findSchemaFn(): typeof schemaFn {
	if (schemaFn || Date.now() - schemaFnTry < 60_000) return schemaFn;
	schemaFnTry = Date.now();
	try {
		const doc: Document | undefined = W.g_PopupManager?.GetExistingPopup?.('SP Desktop_uid0')?.m_popup?.document;
		if (!doc?.body) return undefined;
		const els = doc.body.querySelectorAll('div');
		let tried = 0;
		// any element of the window will do: the function sits on an ancestor near the top of its tree
		for (let i = 0; i < els.length && i < 400; i += 20) {
			const el: any = els[i];
			const key = Object.keys(el).find((k) => k.startsWith('__reactFiber$'));
			let f = key ? el[key] : undefined;
			for (let n = 0; f && n < 600; n++, f = f.return) {
				const p = f.memoizedProps;
				const fn = p?.fnFetchLocalGameAchievements ?? p?.value?.fnFetchLocalGameAchievements;
				if (typeof fn === 'function') return (schemaFn = fn);
			}
			if (key && ++tried >= 5) break; // React elements without it: the function isn't there in this Steam build
		}
		if (els.length) diag('data', 'groups: Steam\'s achievement groups function not found (cards show one group)');
	} catch (e) {
		diag('data', `groups: ${e}`);
	}
	return undefined;
}

const schemas = new Map<number, SchemaCached>();
const schemaInflight = new Map<number, Promise<SchemaGroup[] | undefined>>();
const SCHEMA_MAX = 20;

function cacheSchema(appid: number, v: SchemaGroup[] | undefined, kind: 'ok' | 'empty' | 'fail') {
	schemas.delete(appid);
	schemas.set(appid, { at: Date.now(), v, ttl: schemaTtl(kind) });
	while (schemas.size > SCHEMA_MAX) schemas.delete(schemas.keys().next().value as number);
}

/** Groups already known for a game (no call to Steam). */
export function cachedSchema(appid: number): SchemaGroup[] | undefined {
	const c = schemas.get(appid);
	return c && schemaFresh(c, Date.now()) ? c.v : undefined;
}

/**
 * The game's groups, or undefined (no groups, or Steam can't tell). Never throws, never waits more than 4 s.
 * Every answer is remembered: groups for 30 min, "no groups", a timeout or an error for 10 min,
 * so a slow or failing Steam call isn't repeated on every visit.
 */
export function loadGroups(appid: number): Promise<SchemaGroup[] | undefined> {
	const c = schemas.get(appid);
	if (c && schemaFresh(c, Date.now())) return Promise.resolve(c.v);
	const running = schemaInflight.get(appid);
	if (running) return running;
	const fn = findSchemaFn();
	if (!fn) return Promise.resolve(undefined);
	const p = (async () => {
		try {
			const res = await withTimeout(Promise.resolve(fn(appid)), 4000);
			if (res === 'timeout') {
				diag('data', `app ${appid}: groups: no answer in 4 s`);
				cacheSchema(appid, c?.v, 'fail');
				return c?.v;
			}
			const v = parseSchema(res);
			cacheSchema(appid, v, v ? 'ok' : 'empty');
			return v;
		} catch (e) {
			diag('data', `app ${appid}: groups failed: ${e}`);
			cacheSchema(appid, c?.v, 'fail');
			return c?.v;
		} finally {
			schemaInflight.delete(appid);
		}
	})();
	schemaInflight.set(appid, p);
	return p;
}

/**
 * Steam's own store for the game page. Returns the achievements it knows, [] when the game has none,
 * or undefined when it can't tell.
 */
async function fromDetailsStore(appid: number): Promise<any[] | undefined> {
	const st = W.appDetailsStore;
	if (!st) return undefined;
	try {
		await withTimeout(Promise.resolve(st.RequestAchievements?.(appid)), 2500);
	} catch {}
	let a: any;
	try {
		a = st.GetAchievements?.(appid);
	} catch {}
	if (!a || typeof a !== 'object') return undefined;
	const all = [...(a.vecHighlight ?? []), ...(a.vecAchievedHidden ?? []), ...(a.vecUnachieved ?? [])];
	const seen = new Set<string>();
	const list = all.filter((x: any) => x?.strID && !seen.has(x.strID) && seen.add(x.strID));
	if (!list.length && !Number(a.nTotal)) return a.bLoading ? undefined : [];
	// this store may only hold part of the list: keep Steam's real totals next to it
	return Object.assign(list, { nTotal: Number(a.nTotal) || 0, nAchieved: Number(a.nAchieved) || 0 });
}

/** Call back when Steam says an achievement changed (unlocked in game). Gives the appid when it can. */
export function watchAchievementChanges(onChange: (appid: number) => void) {
	try {
		return W.SteamClient?.Apps?.RegisterForAchievementChanges?.((buf: ArrayBuffer) => {
			// CMsgAchievementChange { uint32 appid = 1 }: tag 0x08 then a varint
			let appid = 0;
			try {
				const b = new Uint8Array(buf);
				if (b[0] === 0x08) for (let i = 1, shift = 0; i < b.length && i < 6; i++, shift += 7) {
					appid |= (b[i] & 0x7f) << shift;
					if (!(b[i] & 0x80)) break;
				}
			} catch {}
			if (appid) cache.delete(appid);
			else cache.clear();
			onChange(appid);
		});
	} catch {
		return undefined;
	}
}

/** Steam's in-memory total for a game: 0 = Steam knows it has none, undefined = unknown. */
export function knownTotal(appid: number): number | undefined {
	try {
		const v = progressMap()?.get(appid);
		return v ? num(v.total) : undefined;
	} catch {
		return undefined;
	}
}

export function gameName(appid: number): string {
	try {
		const o = W.appStore?.GetAppOverviewByAppID?.(appid);
		if (o?.display_name) return String(o.display_name);
	} catch {}
	return `App ${appid}`;
}

export function gameIcon(appid: number): string {
	try {
		const o = W.appStore?.GetAppOverviewByAppID?.(appid);
		const u = o ? W.appStore?.GetIconURLForApp?.(o) : '';
		if (u) return String(u);
	} catch {}
	return '';
}

// ---------- every game (for the "All games" window) ----------

export interface GameRow {
	appid: number;
	name: string;
	done: number;
	total: number;
	/** minutes played */
	played: number;
	last: number;
	/** points earned / total, when counted for the current numbers */
	pe?: number;
	pt?: number;
	/** asked, but Steam has no global % for this game (so no points); only known for this session */
	np?: boolean;
}

/** Owned games (not tools, not soundtracks), from Steam's library collections. */
function ownedGames(): any[] {
	try {
		const c = getCollection('type-games');
		const apps = c?.allApps ?? c?.visibleApps;
		if (Array.isArray(apps) && apps.length) return apps;
	} catch {}
	try {
		const all = W.appStore?.allApps;
		if (Array.isArray(all)) return all.filter((a: any) => a?.app_type === 1);
	} catch {}
	return [];
}

/** Steam's own map of achievement progress per game (unlocked/total), kept by the Library. */
function progressMap(): any {
	try {
		const m = W.appAchievementProgressCache?.m_achievementProgress?.mapCache;
		return m && typeof m.get === 'function' ? m : undefined;
	} catch {
		return undefined;
	}
}

export interface ScanState {
	rows: GameRow[];
	/** games still being checked */
	left: number;
}

type Saved = Record<string, Entry>;

let saved: Saved | undefined;
let loading: Promise<Saved> | undefined;

/** progress.json, read once (callers at the same moment share one read).
 * A failed or unreadable read is not cached and blocks writes, so it can never overwrite the real file. */
let loadPending = false;
let loadFailed = false;
function loadSaved(): Promise<Saved> {
	releaseWanted = false;
	if (loading) return loading;
	loadPending = true;
	const p = (async () => {
		let s: any;
		let ok = true;
		try {
			const raw = await mine(() => backend.achDataGet('progress'));
			// (Millennium can hand JSON text back already parsed)
			if (typeof raw === 'string' ? raw.startsWith('\u0001') : !raw || typeof raw !== 'object') ok = false; // could not read the file: never write over it
			else {
				s = raw ? toObj(raw) : {}; // "" = no file yet
				if (!s || typeof s !== 'object' || Array.isArray(s)) s = {}; // damaged file: nothing to keep, start again
			}
		} catch {
			ok = false;
		}
		if (!ok) s = {};
		saved = s;
		loadFailed = !ok;
		loadPending = false;
		if (!ok) loading = undefined; // read again next time
		return s as Saved;
	})();
	loading = p;
	return p;
}

let saveTimer: any;
let saveDue = 0;
/** Write progress.json within `wait` ms; a sooner request moves a later pending write forward. */
function persist(wait = 1500) {
	const due = Date.now() + wait;
	if (saveTimer && saveDue <= due) return;
	clearTimeout(saveTimer);
	saveDue = due;
	saveTimer = setTimeout(() => {
		saveTimer = undefined;
		if (saved && !loadFailed) mine(() => backend.achDataSet('progress', JSON.stringify(saved))).catch(() => {});
		if (releaseWanted) dropSaved();
	}, wait);
}

let releaseWanted = false;
function dropSaved() {
	if (scanning || loadPending) {
		releaseWanted = true; // the All games window or a read in progress still uses it
		return;
	}
	saved = undefined;
	loading = undefined;
	releaseWanted = false;
}
/** Free the saved list from memory (after any pending write). It is read again when needed. */
export function releaseSaved() {
	if (saveTimer || scanning) releaseWanted = true;
	else dropSaved();
}

// Each scan has a number; starting or cancelling bumps it, so an old scan stops by itself.
let gen = 0;
export function cancelScan() {
	gen++;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const CHUNK = 150;

/**
 * Builds the list for the "All games" window. Steam already keeps achievement progress for the
 * Library; games it doesn't have yet are asked for in batches (one Steam request per 150 games,
 * the same request the Library itself makes), so this stays light even for big libraries.
 */
export async function scanAll(onUpdate: (s: ScanState) => void, refresh = false): Promise<void> {
	const my = ++gen;
	scanning++;
	try {
		await scanInner(my, onUpdate, refresh);
	} finally {
		scanning--;
		if (!scanning && releaseWanted && !saveTimer) dropSaved();
	}
}

let scanning = 0;

async function scanInner(my: number, onUpdate: (s: ScanState) => void, refresh: boolean): Promise<void> {
	const games = ownedGames()
		.map((g) => ({ appid: Number(g?.appid), name: String(g?.display_name ?? ''), played: num(g?.minutes_playtime_forever), last: num(g?.rt_last_time_played) }))
		.filter((g) => g.appid);
	for (const g of games) if (!g.name) g.name = gameName(g.appid);
	const disk = await loadSaved();
	const rows = new Map<number, GameRow>();
	const pc = W.appAchievementProgressCache;
	const map = progressMap();

	/** true when we know the answer for this game (with or without achievements) */
	const read = (g: (typeof games)[number]) => {
		const v = map?.get(g.appid);
		if (v && Number.isFinite(Number(v.total))) {
			const total = num(v.total);
			const store = saved ?? disk;
			const done = num(v.unlocked);
			store[g.appid] = entry(store[g.appid], done, total);
			if (total > 0) rows.set(g.appid, { ...g, done, total, ...ptsOf(store[g.appid], done, total) });
			else rows.delete(g.appid);
			return true;
		}
		const d = disk[g.appid];
		if (d && d[1] > 0) rows.set(g.appid, { ...g, done: d[0], total: d[1], ...ptsOf(d, d[0], d[1]) });
		return false;
	};

	const WEEK = 7 * 864e5;
	// skip games we already know have no achievements (checked within a week), unless refreshing
	let todo = games.filter((g) => {
		if (read(g)) return refresh;
		const d = disk[g.appid];
		return refresh || !(d && d[1] === 0 && Date.now() - d[2] < WEEK);
	});
	const emit = () => onUpdate({ rows: Array.from(rows.values()), left: todo.length });
	emit();

	if (pc && map && typeof pc.QueueCacheUpdate === 'function') {
		// most played first, so useful rows arrive first
		todo.sort((a, b) => b.played - a.played);
		let pending: typeof games = [];
		while (todo.length && my === gen) {
			const chunk = todo.slice(0, CHUNK);
			for (const g of chunk) {
				try {
					pc.QueueCacheUpdate(g.appid);
				} catch {}
			}
			// Steam sends the queued batch on its own timer; wait for its answer (max 20 s).
			// "Drained" = Steam's queue is empty, so a game still missing from the map really has none.
			const queue = () => pc.m_mapQueuedCacheMisses;
			const hasQueue = () => typeof queue()?.size === 'number';
			const drained = () => (hasQueue() ? queue().size === 0 : chunk.every((g) => map.has?.(g.appid) ?? map.get(g.appid) !== undefined));
			// wait until the queue is empty AND Steam's map stopped growing for two checks in a row
			const queuedAt = Date.now();
			const until = queuedAt + 20000;
			// entries Steam (re)wrote since we asked: counts refreshed games too, not only new ones
			const fresh = () => chunk.filter((g) => num(map.get(g.appid)?.cache_time) * 1000 >= queuedAt - 5000).length;
			let prev = -1;
			let stable = 0;
			do {
				await sleep(700);
				if (my !== gen) return;
				const size = num(map.size) + fresh();
				stable = drained() && size === prev ? stable + 1 : 0;
				prev = size;
			} while (Date.now() < until && stable < 2);
			// Only Steam's own answers are saved; a game it didn't answer for yet is looked at again later in this scan.
			pending = [...pending, ...chunk].filter((g) => !read(g));
			todo = todo.slice(CHUNK);
			emit();
			persist();
		}
		// late answers: one last short look (max 4 s) for games Steam hadn't answered yet
		for (let i = 0; i < 4 && pending.length && my === gen; i++) {
			await sleep(1000);
			pending = pending.filter((g) => !read(g));
		}
	} else {
		// No progress map in this Steam build: ask game by game (played games only), slowly
		todo = todo.filter((g) => g.played > 0).sort((a, b) => b.played - a.played);
		let n = 0;
		while (todo.length && my === gen) {
			const g = todo.shift()!;
			const a = await getGameAch(g.appid, refresh, false);
			if (my !== gen) return;
			if (a !== null) {
				const store = saved ?? disk;
				store[g.appid] = withPoints(a) ?? entry(store[g.appid], a?.done ?? 0, a?.total ?? 0);
				if (a) rows.set(g.appid, { ...g, done: a.done, total: a.total, ...ptsOf(store[g.appid], a.done, a.total) });
			}
			if (++n % 8 === 0 || !todo.length) {
				emit();
				persist();
			}
			await sleep(120);
		}
	}
	if (my !== gen) return;
	emit();
	persist();
}

/** Points of a full list, as a saved entry; undefined when Steam gave only part of the list, or no global % (yet). */
function withPoints(g: GameAch | undefined): Entry | undefined {
	if (!g || g.list.length < g.total) return undefined;
	const p = sumPoints(g.list);
	if (!p) return undefined;
	return [g.done, g.total, Date.now(), p.earned, p.total, g.done, g.total];
}

// what this session already saved per game (numbers + points), so a page visit reads the file at most once
const remembered = new Map<number, string>();

/** Remember fresh numbers (and points) for a game we just showed on its page. */
export async function rememberProgress(g: GameAch) {
	const pts = withPoints(g);
	const sig = `${g.done}/${g.total}/${pts?.[3] ?? ''}/${pts?.[4] ?? ''}`;
	if (remembered.get(g.appid) === sig) return;
	// no points to keep and Steam's own progress map already has these numbers (scans save them): skip the disk read
	const v = progressMap()?.get?.(g.appid);
	if (!pts && v && num(v.total) === g.total && num(v.unlocked) === g.done) return;
	const d = await loadSaved();
	if (loadFailed) return releaseSaved();
	if (d !== saved) return rememberProgress(g); // freed or re-read meanwhile: use the current copy
	remembered.set(g.appid, sig);
	const old = d[g.appid];
	const same = old && old[0] === g.done && old[1] === g.total && (!pts || (old[3] === pts[3] && old[4] === pts[4] && old[5] === g.done && old[6] === g.total));
	if (same) return releaseSaved();
	d[g.appid] = pts ?? entry(old, g.done, g.total);
	persist(30_000);
	releaseSaved();
}

// games already asked this session that gave no full list (nothing, or only part) or no global %: not asked again until Steam restarts
const pointsTried = new Set<number>();

/** true when "Count points" would still ask Steam for this game */
export const needsPoints = (r: GameRow) => r.pt === undefined && !r.np && !pointsTried.has(r.appid);

function mainHidden(): boolean {
	try {
		const doc: Document | undefined = W.g_PopupManager?.GetExistingPopup?.('SP Desktop_uid0')?.m_popup?.document;
		return !!doc && doc.visibilityState === 'hidden';
	} catch {
		return false;
	}
}

/** true when the main Steam window does not exist any more (closed to the tray) */
function mainGone(): boolean {
	try {
		return !W.g_PopupManager?.GetExistingPopup?.('SP Desktop_uid0')?.m_popup?.document;
	} catch {
		return false;
	}
}

export interface PointsState {
	/** games still to count */
	left: number;
	/** rows that got points meanwhile (same objects as in the scan list, updated in place) */
	counted: number;
}

/**
 * A full list with its global %. Steam only loads those for a game whose details something asks for (its page does), and
 * answers 0% for all of them until then: so ask for the details here, wait for the numbers, and let go again.
 */
async function achWithGlobal(appid: number): Promise<AchResult> {
	const first = await getGameAch(appid, false, false);
	const apps = W.SteamClient?.Apps;
	if (!first || first.list.length < first.total || hasGlobal(first) || typeof apps?.RegisterForAppDetails !== 'function') return first;
	let handle: any;
	try {
		handle = apps.RegisterForAppDetails(appid, () => {});
		let last: AchResult = first;
		// usually there after 0.3 s
		for (const until = Date.now() + 2000; Date.now() < until; ) {
			await sleep(150);
			last = (await getGameAch(appid, true, false)) ?? last;
			if (last && hasGlobal(last)) break;
		}
		return last;
	} catch (e) {
		diag('data', `app ${appid}: details not loaded: ${e}`);
		return first;
	} finally {
		try {
			handle?.unregister?.();
		} catch {}
	}
}

/**
 * Counts points for the given games that don't have them yet (needs each game's full list: one Steam call per game,
 * one at a time, most played first). Updates the rows in place and saves the points. Stops when cancelScan() is called.
 */
export async function countPoints(rows: GameRow[], onUpdate: (s: PointsState) => void): Promise<void> {
	const my = gen;
	scanning++;
	try {
		const disk = await loadSaved();
		if (loadFailed) return;
		const todo = rows.filter((r) => needsPoints(r)).sort((a, b) => b.played - a.played || b.done - a.done);
		let counted = 0;
		let n = 0;
		let unsaved = false;
		while (todo.length && my === gen) {
			// the Steam window was closed (to the tray): nobody can see or stop this, so stop; what was counted is saved below
			if (mainGone()) {
				gen++;
				break;
			}
			// the Steam window is hidden or minimised: wait (nobody is watching, and Steam may be busy with a game)
			if (mainHidden()) {
				await sleep(2000);
				continue;
			}
			const r = todo.shift()!;
			const a = await achWithGlobal(r.appid);
			if (my !== gen) break;
			const e = withPoints(a ?? undefined);
			if (a && a.list.length >= a.total && !hasGlobal(a)) {
				// not saved: "no global %" can also be Steam being slow, so it is asked again after a restart
				r.np = true;
				pointsTried.add(r.appid);
			} else if (e && a) {
				(saved ?? disk)[r.appid] = e;
				r.done = a.done;
				r.total = a.total;
				r.pe = e[3];
				r.pt = e[4];
				counted++;
				unsaved = true;
			} else pointsTried.add(r.appid);
			if (++n % 8 === 0 || !todo.length) {
				onUpdate({ left: todo.length, counted });
				persist();
				unsaved = false;
			}
			await sleep(150);
		}
		if (my === gen) onUpdate({ left: 0, counted });
		if (unsaved) persist(); // cancelled between saves: write what was counted before the list is freed
	} finally {
		scanning--;
		if (!scanning && releaseWanted && !saveTimer) dropSaved();
	}
}

// ---------- links ----------

const enc = encodeURIComponent;

export function guideUrl(id: LinkId, appid: number): string {
	if (id === 'steamGuides') return `https://steamcommunity.com/app/${appid}/guides/?browsefilter=toprated&requiredtags%5B%5D=Achievements`;
	if (id === 'steamHunters') return `https://steamhunters.com/apps/${appid}/achievements`;
	return `https://www.youtube.com/results?search_query=${enc(`${gameName(appid)} achievement guide`)}`;
}

export function achUrl(action: ClickAction, appid: number, a: Ach): string {
	const q = `${gameName(appid)} ${a.name} achievement`;
	if (action === 'steamGuides') return `https://steamcommunity.com/app/${appid}/guides/?browsefilter=toprated&searchText=${enc(a.name)}`;
	if (action === 'youtube') return `https://www.youtube.com/results?search_query=${enc(q)}`;
	if (action === 'google') return `https://www.google.com/search?q=${enc(q)}`;
	return '';
}

export function openUrl(url: string, where: OpenIn) {
	if (!url) return;
	try {
		W.SteamClient?.URL?.ExecuteSteamURL?.(`steam://${where === 'browser' ? 'openurl_external' : 'openurl'}/${url}`);
	} catch {}
}

export function openGamePage(appid: number) {
	try {
		W.SteamClient?.URL?.ExecuteSteamURL?.(`steam://nav/games/details/${appid}`);
	} catch {}
}
