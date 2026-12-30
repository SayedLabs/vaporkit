// Records how long you play, per day and per hour of the day.
//
// How it stays light: nothing runs while no game is running. Steam tells us when a game starts
// and stops; while one runs, a one-minute timer adds the time. Every 30 minutes (and after a game
// closes) Steam's own "total playtime" numbers are compared with what we recorded, so play on
// other devices (Steam Deck, another PC) still counts.
import { beforeRestart } from '../../../frontend/suite/flush';
import { getSettings, Settings } from '../shared/settings';
import { addDays, dayKey, startOfDay } from '../shared/util';
import { ensureAccount, readJson, writeJson } from '../shared/store';
import { handFor, loadHand } from './manual';

const W = window as any;

/** One calendar day. All numbers are seconds. */
export interface Day {
	/** per game: all play that day */
	g: Record<string, number>;
	/** per hour of the day (0-23): time with at least one game running (seen live) */
	h: number[];
	/** time with at least one game running, plus play from other devices (two games at once count once) */
	t?: number;
	/** per game: play Steam counted that this plugin didn't see live (other device) */
	u?: Record<string, number>;
}

export interface History {
	v: 1;
	/** when tracking started (ms) */
	since: number;
	/** Steam's "last two weeks" numbers when tracking started (seconds per game) */
	seed: { at: number; two: Record<string, number> };
	/** Steam's total playtime per game at the last comparison (seconds) */
	last: Record<string, number>;
	/** when the last comparison ran (ms) */
	lastAt?: number;
	/** time recorded live that Steam's total hasn't caught up with yet: [seconds, last added ms] */
	pend: Record<string, [number, number]>;
	days: Record<string, Day>;
	/** sessions: [appid, start (unix seconds), length (seconds)] */
	sess: [number, number, number][];
	/** tracking was turned off: when it's turned on again, Steam's totals become the new start */
	off?: boolean;
	/** games running at the last save: [appid]: [start (unix seconds), seconds so far]. If Steam
	 *  closed without a stop event, these become sessions on the next start */
	open?: Record<string, [number, number]>;
	/** games that were running when Steam's totals became the new start: their session (partly
	 *  not seen) is taken as the new start once they stop, and not counted as another device */
	skip?: Record<string, [number, number]>; // [Steam's total when marked (s), when marked (ms)]
}

const MAX_SESS = 4000; // plenty for averages and the longest session, and keeps the file small
const TICK = 60 * 1000;
/** a gap longer than this between ticks means the PC was asleep: that time doesn't count */
const SLEEP_GAP = 5 * 60 * 1000;
const RECONCILE_EVERY = 30 * 60 * 1000;
const SAVE_EVERY = 2 * 60 * 1000;
/** most play from another device that is put on one day */
const DAY_CAP = 12 * 3600;

let hist: History | undefined;
let canSave = true;
let loadPromise: Promise<History> | undefined;
let dirty = false;
let lastSave = 0;
const runs = new Map<number, { start: number; tick: number; acc: number; miss?: number }>();
/** when Steam last said a game stopped: a start that was still loading must not outlive it */
const stopSeen = new Map<number, number>();
let tickTimer: any;
let reconcileTimer: any;
let lifetime: { unregister?: () => void } | undefined;
const listeners = new Set<() => void>();

const emit = () =>
	listeners.forEach((fn) => {
		try {
			fn();
		} catch {}
	});
export const onHistory = (fn: () => void) => {
	listeners.add(fn);
	return () => listeners.delete(fn);
};

function fresh(): History {
	return { v: 1, since: Date.now(), seed: { at: Date.now(), two: {} }, last: {}, pend: {}, days: {}, sess: [] };
}

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);

function normalize(raw: any): History | undefined {
	if (!raw || typeof raw !== 'object' || raw.v !== 1 || !raw.days || typeof raw.days !== 'object') return undefined;
	const h = fresh();
	h.since = num(raw.since) || Date.now();
	h.seed = raw.seed && typeof raw.seed === 'object' ? { at: num(raw.seed.at) || h.since, two: raw.seed.two && typeof raw.seed.two === 'object' ? raw.seed.two : {} } : h.seed;
	h.last = raw.last && typeof raw.last === 'object' ? raw.last : {};
	h.lastAt = num(raw.lastAt) || undefined;
	if (raw.off === true) h.off = true;
	if (raw.skip && typeof raw.skip === 'object') {
		const skip: Record<string, [number, number]> = {};
		for (const [id, v] of Object.entries<any>(raw.skip)) if (Array.isArray(v) && typeof v[0] === 'number' && num(v[1])) skip[id] = [v[0], v[1]];
		if (Object.keys(skip).length) h.skip = skip;
	}
	if (raw.open && typeof raw.open === 'object') {
		const open: Record<string, [number, number]> = {};
		for (const [id, v] of Object.entries<any>(raw.open)) if (Array.isArray(v) && num(v[0]) && num(v[1])) open[id] = [num(v[0]), num(v[1])];
		if (Object.keys(open).length) h.open = open;
	}
	h.pend = raw.pend && typeof raw.pend === 'object' ? raw.pend : {};
	h.sess = Array.isArray(raw.sess) ? raw.sess.filter((s: any) => Array.isArray(s) && s.length === 3 && s.every((x: any) => typeof x === 'number' && Number.isFinite(x))) : [];
	for (const [k, d] of Object.entries<any>(raw.days)) {
		if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || !d || typeof d !== 'object') continue;
		const g: Record<string, number> = {};
		for (const [id, v] of Object.entries(d.g ?? {})) if (num(v)) g[id] = num(v);
		const day: Day = { g, h: Array.isArray(d.h) && d.h.length === 24 ? d.h.map(num) : new Array(24).fill(0) };
		if (num(d.t)) day.t = num(d.t);
		if (d.u && typeof d.u === 'object') {
			day.u = {};
			for (const [id, v] of Object.entries(d.u)) if (num(v)) day.u[id] = num(v);
		}
		h.days[k] = day;
	}
	return h;
}

export function loadHistory(): Promise<History> {
	if (hist) return Promise.resolve(hist);
	if (!loadPromise)
		loadPromise = (async () => {
			await ensureAccount();
			// time added by hand is part of every total, so it loads with the history
			const [r] = await Promise.all([readJson<any>('history', (d) => !!normalize(d)), loadHand().catch(() => {})]);
			canSave = r.canSave;
			const got = normalize(r.data);
			if (canSave) {
				hist = got ?? fresh();
				// games that were running at the last save: continued if still running (see startNow)
				leftOpen = hist.open ?? {};
				delete hist.open;
			} else {
				// the file is there but can't be opened: record this session on its own and add it to
				// the file once it opens. The backup only gives the starting points (never merged twice).
				hist = fresh();
				// (Steam's totals aren't compared until then, see reconcile)
				if (got) {
					hist.since = got.since;
					hist.seed = got.seed;
				}
				retryLoad(0);
			}
			return hist;
		})();
	return loadPromise;
}

/** A session still open in the saved file (Steam closed while a game ran): record it. */
function closeOpen(h: History): boolean {
	if (!h.open) return false;
	for (const [id, [start, len]] of Object.entries(h.open)) if (len >= 60) h.sess.push([Number(id), start, Math.round(len)]);
	if (h.sess.length > MAX_SESS) h.sess.splice(0, h.sess.length - MAX_SESS);
	delete h.open;
	return true;
}

/** sessions open in the file when it was loaded, not yet continued or closed */
let leftOpen: Record<string, [number, number]> = {};

let retryTimer: any;
/** The saved history couldn't be opened: keep trying (every 30 s for an hour, then every 5 min). */
function retryLoad(n: number) {
	if (canSave) return;
	clearTimeout(retryTimer);
	retryTimer = setTimeout(async () => {
		if (canSave) return; // fixed meanwhile (history erased)
		const r = await readJson<any>('history', (d) => !!normalize(d));
		if (canSave) return;
		if (!r.canSave) return retryLoad(n + 1);
		const saved = normalize(r.data);
		if (saved && hist) {
			closeOpen(saved);
			hist = merge(saved, hist);
		}
		canSave = true;
		dirty = true;
		await save();
		emit();
		// now compare with Steam's totals (tracking turned off meanwhile in the file: start from now)
		if (lifetime) await reconcile().catch(() => {});
	}, n < 120 ? 30000 : 300000);
}

/** Add what was recorded this session (b) to the saved history (a). */
function merge(a: History, b: History): History {
	for (const [k, d] of Object.entries(b.days)) {
		const t: Day = a.days[k] ?? (a.days[k] = { g: {}, h: new Array(24).fill(0) });
		const sumG = (x: Day) => Object.values(x.g).reduce((p, c) => p + c, 0);
		// a day's total (t) is kept when either side has one, else it's simply the sum of the games
		if (t.t !== undefined || d.t !== undefined) t.t = r1((t.t ?? sumG(t)) + (d.t ?? sumG(d)));
		for (const [id, v] of Object.entries(d.g)) t.g[id] = r1((t.g[id] ?? 0) + v);
		for (let i = 0; i < 24; i++) t.h[i] = r1(t.h[i] + (d.h[i] || 0));
		if (d.u) {
			t.u = t.u ?? {};
			for (const [id, v] of Object.entries(d.u)) t.u[id] = r1((t.u[id] ?? 0) + v);
		}
	}
	a.sess = [...a.sess, ...b.sess].slice(-MAX_SESS);
	if (b.off) a.off = true;
	for (const [id, p] of Object.entries(b.pend)) {
		const q = a.pend[id];
		a.pend[id] = [(q?.[0] ?? 0) + p[0], Math.max(q?.[1] ?? 0, p[1])];
	}
	return a;
}

export const getHistory = () => hist;

async function save(force = false) {
	if (!hist || !canSave || (!dirty && !force)) return;
	dirty = false;
	lastSave = Date.now();
	// games running now, so a session cut off by Steam closing isn't lost
	const open = { ...leftOpen, ...Object.fromEntries([...runs].map(([id, r]) => [String(id), [Math.round(r.start / 1000), Math.round(r.acc)] as [number, number]])) };
	if (Object.keys(open).length) hist.open = open;
	else delete hist.open;
	if (!(await writeJson('history', hist))) dirty = true;
}

beforeRestart(() => {
	advance(Date.now());
	return save();
});

function day(k: string): Day {
	let d = hist!.days[k];
	if (!d) d = hist!.days[k] = { g: {}, h: new Array(24).fill(0) };
	return d;
}

const r1 = (n: number) => Math.round(n * 10) / 10;

/** Walk a time span hour by hour (so the "when you play" chart is right). */
function eachHour(from: number, to: number, fn: (d: Day, hour: number, sec: number) => void) {
	let t = from;
	while (t < to) {
		const d = new Date(t);
		const nextHour = new Date(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours() + 1).getTime();
		const end = Math.min(to, nextHour);
		fn(day(dayKey(t)), d.getHours(), (end - t) / 1000);
		t = end;
	}
}

/** Add live play time of one game. */
function credit(appid: number, from: number, to: number) {
	if (!hist || to <= from) return 0;
	const id = String(appid);
	let total = 0;
	eachHour(from, to, (d, _h, sec) => {
		d.g[id] = r1((d.g[id] ?? 0) + sec);
		total += sec;
	});
	const p = hist.pend[id];
	hist.pend[id] = [(p?.[0] ?? 0) + total, Date.now()];
	dirty = true;
	return total;
}

/** Wall-clock time with at least one game running (two at once count once). */
function creditTime(from: number, to: number) {
	if (!hist || to <= from) return;
	eachHour(from, to, (d, h, sec) => {
		d.h[h] = r1(d.h[h] + sec);
		d.t = r1((d.t ?? 0) + sec);
	});
	dirty = true;
}

function overview(appid: number): any {
	try {
		return W.appStore?.GetAppOverviewByAppID?.(appid);
	} catch {
		return undefined;
	}
}

const SHORTCUT = 1073741824;
/** Is this app something we count? Games and demos always; non-Steam games and software by setting. */
export function counts(appid: number, s: Settings): boolean {
	const o = overview(appid);
	const type = Number(o?.app_type);
	if (appid > 0x7fffffff || type === SHORTCUT) return s.nonSteam;
	if (!o) return true; // not in the library list yet (just installed): count it
	if (type === 1 || type === 8) return true;
	if (type === 2) return s.software;
	return false; // tools, redistributables, music...
}

function advance(now: number) {
	let span = 0;
	let from = now;
	for (const [appid, r] of runs) {
		const gap = now - r.tick;
		if (gap > 0 && gap <= SLEEP_GAP) {
			r.acc += credit(appid, r.tick, now);
			if (gap > span) {
				span = gap;
				from = r.tick;
			}
		} else if (gap > SLEEP_GAP && hist) {
			// PC asleep: not counted as play, but Steam may count it, so it mustn't later look like
			// play on another device
			const id = String(appid);
			const p = hist.pend[id];
			hist.pend[id] = [(p?.[0] ?? 0) + gap / 1000, Date.now()];
			dirty = true;
		}
		r.tick = now;
	}
	if (span) creditTime(from, now);
}

/** Steam's list of running games, or undefined when it can't be read. */
function steamRunning(): Set<number> | undefined {
	try {
		const list = W.SteamUIStore?.RunningApps;
		if (!Array.isArray(list)) return undefined;
		const set = new Set<number>(list.map((o: any) => Number(o?.appid)).filter(Boolean));
		// entries we can't read (Steam changed their shape): unknown, not "nothing running"
		if (list.length && !set.size) return undefined;
		return set;
	} catch {
		return undefined;
	}
}

function tick() {
	const now = Date.now();
	advance(now);
	// safety net: a stop event we missed (UI reload) must not keep counting
	const live = steamRunning();
	if (live)
		for (const [appid, r] of runs) {
			if (live.has(appid)) r.miss = 0;
			else if ((r.miss = (r.miss ?? 0) + 1) >= 2) stopped(appid).catch(() => {});
		}
	if (dirty) emit();
	if (now - lastSave >= SAVE_EVERY) save();
	if (!runs.size) {
		clearInterval(tickTimer);
		tickTimer = undefined;
	}
}

async function started(appid: number) {
	const asked = Date.now();
	const s = await getSettings();
	if (!s.tracking || runs.has(appid) || !counts(appid, s)) return;
	await loadHistory();
	if ((stopSeen.get(appid) ?? 0) >= asked || runs.has(appid)) return;
	const now = Date.now();
	advance(now); // bring the other running games up to now, so the shared time is counted once
	// still running from before a reload of Steam's UI: carry on with the same session
	const was = leftOpen[String(appid)];
	delete leftOpen[String(appid)];
	// only a session saved a moment ago: an older one was cut off (PC shut down while the game ran)
	// and is recorded as it was, not joined to today's play
	// (last seen = when it was last counted; start + counted seconds alone falls behind by any time the PC slept)
	const seen = was ? Math.max((was[0] + was[1]) * 1000, hist?.pend[String(appid)]?.[1] ?? 0) : 0;
	const recent = !!was && now - seen < 10 * 60 * 1000;
	if (was && !recent && hist) {
		if (was[1] >= 60) {
			hist.sess.push([appid, was[0], Math.round(was[1])]);
			if (hist.sess.length > MAX_SESS) hist.sess.splice(0, hist.sess.length - MAX_SESS);
		}
		dirty = true;
	}
	runs.set(appid, was && recent ? { start: was[0] * 1000, tick: now, acc: was[1] } : { start: now, tick: now, acc: 0 });
	if (!tickTimer) tickTimer = setInterval(tick, TICK);
	emit();
}

async function stopped(appid: number) {
	stopSeen.set(appid, Date.now());
	const r = runs.get(appid);
	if (!r || !hist) return;
	advance(Date.now());
	runs.delete(appid);
	if (r.acc >= 60) {
		hist.sess.push([appid, Math.round(r.start / 1000), Math.round(r.acc)]);
		if (hist.sess.length > MAX_SESS) hist.sess.splice(0, hist.sess.length - MAX_SESS);
		dirty = true;
	}
	await save();
	emit();
	// Steam updates its own total a little after a game closes
	setTimeout(() => reconcile().catch(() => {}), 3 * 60 * 1000);
}

/** Running games right now, with how long this session has lasted (seconds). */
export function runningNow(): { appid: number; sec: number }[] {
	return [...runs].map(([appid, r]) => ({ appid, sec: r.acc + Math.max(0, Math.min(Date.now() - r.tick, SLEEP_GAP)) / 1000 }));
}

/** Seconds recorded live that Steam's own total doesn't include yet (for the library card). */
export function notYetInSteam(appid: number): number {
	const live = runningNow().find((r) => r.appid === appid);
	return (hist?.pend[String(appid)]?.[0] ?? 0) + (live ? Math.max(0, Math.min(Date.now() - runs.get(appid)!.tick, SLEEP_GAP)) / 1000 : 0);
}

/**
 * All-time playtime in seconds: Steam's total plus what Steam hasn't counted yet, plus time added
 * by hand. Steam keeps no total for non-Steam games, so for those it's what this plugin recorded.
 */
export function totalPlayed(appid: number, tracking: boolean): number {
	return Math.max(0, steamPlayed(appid, tracking) + handFor(appid));
}

/** Like totalPlayed, without the time added by hand. */
export function steamPlayed(appid: number, tracking: boolean): number {
	const o = overview(appid);
	if (appid > 0x7fffffff || Number(o?.app_type) === SHORTCUT) {
		let sec = 0;
		const id = String(appid);
		if (hist) for (const d of Object.values(hist.days)) sec += d.g[id] ?? 0;
		const live = runningNow().find((r) => r.appid === appid);
		return sec + (live ? Math.max(0, Math.min(Date.now() - runs.get(appid)!.tick, SLEEP_GAP)) / 1000 : 0);
	}
	return (Number(o?.minutes_playtime_forever) || 0) * 60 + (tracking ? notYetInSteam(appid) : 0);
}

function libraryApps(): any[] {
	try {
		const all = W.appStore?.allApps;
		if (Array.isArray(all)) return all;
	} catch {}
	return [];
}

/** Put play Steam counted elsewhere on the days it happened: up to the game's "last played" day, max 12h a day. */
function creditAway(id: string, sec: number, lastPlayed: number, now: number) {
	const floor = startOfDay(new Date(Math.max(hist!.lastAt ?? hist!.since, hist!.since)));
	let d = startOfDay(new Date(lastPlayed > floor.getTime() && lastPlayed <= now ? lastPlayed : now));
	let left = sec;
	while (left > 0) {
		const k = dayKey(d);
		const dd = day(k);
		const room = Math.max(0, DAY_CAP - (dd.u ? Object.values(dd.u).reduce((a, b) => a + b, 0) : 0));
		const put = d <= floor ? left : Math.min(left, room);
		if (put > 0) {
			// a day from an older version has no total: it is the sum of its games
			const base = dd.t ?? Object.values(dd.g).reduce((x, y) => x + y, 0);
			dd.g[id] = r1((dd.g[id] ?? 0) + put);
			dd.u = dd.u ?? {};
			dd.u[id] = r1((dd.u[id] ?? 0) + put);
			dd.t = r1(base + put);
			left -= put;
		}
		if (d <= floor) break;
		d = addDays(d, -1);
	}
}

/**
 * Compare Steam's total playtime with what we recorded; credit the difference.
 * rebase = true just takes Steam's numbers as the new starting point (after tracking was off).
 */
/** Compare with Steam's totals. Returns what happened (shown by "Check Steam totals now"). */
export async function reconcile(rebase = false): Promise<'done' | 'off' | 'notyet' | 'nolib'> {
	const s = await getSettings();
	await loadHistory();
	if (!hist || !s.tracking) return 'off';
	// file not opened yet: compare later against the real saved totals (else it double-counts)
	if (!canSave) return 'notyet';
	const apps = libraryApps();
	if (!apps.length) return 'nolib';
	// tracking was off: the time it was off isn't "another device"; Steam's totals become the new start.
	// The mark is only cleared here, once that has really happened.
	if (hist.off) {
		rebase = true;
		delete hist.off;
	}
	const first = !Object.keys(hist.last).length;
	const now = Date.now();
	let changed = false;
	for (const a of apps) {
		const appid = Number(a?.appid);
		if (!appid || appid > 0x7fffffff) continue; // Steam has no total for non-Steam games
		const total = (Number(a.minutes_playtime_forever) || 0) * 60;
		const id = String(appid);
		const prev = hist.last[id];
		const sk = hist.skip?.[id];
		if (sk) {
			// its session started before tracking was on: once it has stopped and Steam has added the
			// session (or a day later), Steam's total is the new start and nothing goes to "another device"
			if (!runs.has(appid) && (total !== sk[0] || now - (hist.pend[id]?.[1] ?? sk[1]) > 86400000)) {
				hist.last[id] = total;
				delete hist.pend[id];
				delete hist.skip![id];
				if (!Object.keys(hist.skip!).length) delete hist.skip;
				changed = true;
			}
			continue;
		}
		if (!total) {
			if ((first || rebase) && runs.has(appid)) {
				(hist.skip ??= {})[id] = [0, now];
				hist.pend[id] = [runs.get(appid)!.acc, now]; // only what was seen live this session
				changed = true;
				continue;
			}
			// remember games never played, so their first hours are counted later
			if (prev === undefined && (a.app_type === 1 || a.app_type === 8 || a.app_type === 2)) {
				hist.last[id] = 0;
				changed = true;
			}
			continue;
		}
		if (prev !== total) changed = true;
		hist.last[id] = total;
		if (first || rebase) {
			if (first) {
				const two = (Number(a.minutes_playtime_last_two_weeks) || 0) * 60;
				if (two && counts(appid, s)) hist.seed.two[id] = two;
			}
			// a game running right now: Steam's total doesn't include this session yet, keep it pending
			if (!runs.has(appid)) delete hist.pend[id];
			else {
				(hist.skip ??= {})[id] = [total, now];
				hist.pend[id] = [runs.get(appid)!.acc, now]; // only what was seen live this session
			}
			continue;
		}
		if (prev === undefined) {
			// new in the library: anything already played came before, except what we saw live
			if (!runs.has(appid)) delete hist.pend[id];
			continue;
		}
		const inc = total - prev;
		if (inc <= 0 || !counts(appid, s)) continue;
		const p = hist.pend[id];
		const absorbed = Math.min(inc, p?.[0] ?? 0);
		let rest = inc - absorbed;
		if (p) {
			const left = p[0] - absorbed;
			// Steam counts whole minutes: drop small leftovers once the game isn't running
			if (left > 1 && (runs.has(appid) || left >= 120)) hist.pend[id] = [left, p[1]];
			else delete hist.pend[id];
		}
		// never more than Steam's own total for the game
		const known = Object.values(hist.days).reduce((n, d) => n + (d.g[id] ?? 0), 0);
		rest = Math.min(rest, Math.max(0, total - known));
		if (rest >= 120) creditAway(id, rest, (Number(a.rt_last_time_played) || 0) * 1000, now);
	}
	// live time that Steam never counted (3 days after it was last added) is simply kept as recorded
	for (const [id, p] of Object.entries(hist.pend))
		if (now - p[1] > 3 * 86400000 && !runs.has(Number(id))) {
			delete hist.pend[id];
			changed = true;
		}
	hist.lastAt = now;
	// nothing new: no need to rewrite the file (lastAt is saved with the next real change)
	if (changed || first || rebase) {
		dirty = true;
		await save();
		emit();
	}
	return 'done';
}

/** Start tracking. Cheap: a Steam event subscription, and a check every 30 minutes. */
async function startNow() {
	const s = await getSettings();
	if (!s.tracking || lifetime) return;
	await loadHistory();
	try {
		lifetime = W.SteamClient?.GameSessions?.RegisterForAppLifetimeNotifications?.((e: any) => {
			const appid = Number(e?.unAppID);
			if (!appid) return;
			if (e.bRunning) started(appid).catch(() => {});
			else stopped(appid).catch(() => {});
		});
	} catch {}
	// games that were already running when Steam (or the plugin) started
	const first: Promise<void>[] = [];
	try {
		const running: any[] = W.SteamUIStore?.RunningApps ?? [];
		for (const o of running) if (o?.appid) first.push(started(Number(o.appid)).catch(() => {}));
	} catch {}
	await Promise.all(first);
	// sessions cut off when Steam closed (game no longer running): record them as they were
	if (hist && Object.keys(leftOpen).length) {
		hist.open = leftOpen;
		leftOpen = {};
		closeOpen(hist);
		dirty = true;
		await save();
	}
	// turned back on: the time it was off isn't "another device"; Steam's totals become the new start
	await reconcile().catch(() => {});
	clearInterval(reconcileTimer);
	reconcileTimer = setInterval(() => reconcile().catch(() => {}), RECONCILE_EVERY);
}

async function stopNow() {
	// stop listening first, so turning tracking back on right away starts cleanly
	try {
		lifetime?.unregister?.();
	} catch {}
	lifetime = undefined;
	clearInterval(reconcileTimer);
	for (const appid of [...runs.keys()]) await stopped(appid).catch(() => {});
	await loadHistory();
	if (hist) {
		hist.off = true;
		dirty = true;
		await save();
	}
	clearInterval(reconcileTimer);
	clearInterval(tickTimer);
	tickTimer = undefined;
}

// start and stop run one after the other, so flipping the setting quickly can't leave it half on
let chain: Promise<void> = Promise.resolve();
const queue = (fn: () => Promise<void>) => (chain = chain.then(fn, fn).catch(() => {}));
export const startTracker = () => queue(startNow);
export const stopTracker = () => queue(stopNow);

/** Wipe everything recorded and start again from now. */
export async function resetHistory() {
	await loadHistory();
	hist = fresh();
	canSave = true;
	leftOpen = {};
	clearTimeout(retryTimer);
	runs.forEach((r) => {
		r.start = r.tick = Date.now();
		r.acc = 0;
	});
	dirty = true;
	await save(true);
	await backend.ptiDropBackup('history').catch(() => false); // the erased history must not come back
	await reconcile().catch(() => {});
	emit();
}

/** For the settings page. */
export function trackerStatus() {
	return { since: hist?.since, days: hist ? Object.keys(hist.days).length : 0, sessions: hist?.sess.length ?? 0, running: runs.size, canSave };
}

