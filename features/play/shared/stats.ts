// Turns the recorded days into numbers for a week / month / year / all time.
import type { History } from '../frontend/tracker';
import { Range } from './settings';
import type { HandEntry } from './hand';
import { addDays, dayKey, MONTHS, parseDay, shortDate, startOfDay, WEEKDAYS } from './util';

export interface Bucket {
	label: string;
	/** full label for the tooltip */
	title: string;
	from: Date;
	to: Date;
	sec: number;
	/** true for buckets in the future or before tracking started */
	off: boolean;
}

export interface Period {
	range: Range;
	offset: number;
	from: Date;
	/** exclusive */
	to: Date;
	label: string;
	buckets: Bucket[];
}

/**
 * The period `offset` steps back from now (0 = this week/month/year).
 * earliest: the first day with any data (time added by hand can be older than tracking): all time starts there.
 */
export function period(range: Range, offset: number, weekStart: number, since: number, earliest?: number): Period {
	const now = new Date();
	const today = startOfDay(now);
	const tracked = startOfDay(new Date(since));
	let from: Date;
	let to: Date;
	let label: string;
	const buckets: Bucket[] = [];
	const mk = (lbl: string, title: string, f: Date, t: Date) => buckets.push({ label: lbl, title, from: f, to: t, sec: 0, off: f > today || t <= tracked });
	if (range === 'week') {
		const back = (today.getDay() - weekStart + 7) % 7;
		from = addDays(today, -back - 7 * offset);
		to = addDays(from, 7);
		for (let i = 0; i < 7; i++) {
			const d = addDays(from, i);
			mk(WEEKDAYS[d.getDay()], `${WEEKDAYS[d.getDay()]} ${shortDate(d)}`, d, addDays(d, 1));
		}
		label = offset === 0 ? 'This week' : offset === 1 ? 'Last week' : `Week of ${shortDate(from)}`;
	} else if (range === 'month') {
		from = new Date(today.getFullYear(), today.getMonth() - offset, 1);
		to = new Date(from.getFullYear(), from.getMonth() + 1, 1);
		for (let d = from; d < to; d = addDays(d, 1)) mk(String(d.getDate()), `${WEEKDAYS[d.getDay()]} ${shortDate(d)}`, d, addDays(d, 1));
		label = offset === 0 ? 'This month' : `${MONTHS[from.getMonth()]} ${from.getFullYear()}`;
	} else if (range === 'year') {
		from = new Date(today.getFullYear() - offset, 0, 1);
		to = new Date(from.getFullYear() + 1, 0, 1);
		for (let m = 0; m < 12; m++) {
			const f = new Date(from.getFullYear(), m, 1);
			mk(MONTHS[m], `${MONTHS[m]} ${f.getFullYear()}`, f, new Date(from.getFullYear(), m + 1, 1));
		}
		label = offset === 0 ? 'This year' : String(from.getFullYear());
	} else {
		// all time: one bar per month since tracking started (at least 3 months, so it never looks empty)
		const first = new Date(Math.min(tracked.getTime(), earliest ?? Infinity, new Date(today.getFullYear(), today.getMonth() - 2, 1).getTime()));
		from = new Date(first.getFullYear(), first.getMonth(), 1);
		to = addDays(today, 1);
		for (let f = from; f < to; f = new Date(f.getFullYear(), f.getMonth() + 1, 1)) {
			const t = new Date(f.getFullYear(), f.getMonth() + 1, 1);
			mk(f.getMonth() === 0 || f.getTime() === from.getTime() ? `${MONTHS[f.getMonth()]} ’${String(f.getFullYear()).slice(2)}` : MONTHS[f.getMonth()], `${MONTHS[f.getMonth()]} ${f.getFullYear()}`, f, t);
		}
		label = 'All time';
	}
	return { range, offset, from, to, label, buckets };
}

export interface GameRow {
	appid: number;
	sec: number;
	/** of which not seen live (other device / plugin off) */
	away: number;
	sessions: number;
	longest: number;
	/** of which added by hand (can be negative) */
	hand: number;
}

export interface Summary {
	total: number;
	away: number;
	/** of the total: added by hand (dated entries in the period; all time also undated ones) */
	hand: number;
	/** all time only: added by hand without a date (in the totals, not in the chart) */
	handNoDate: number;
	games: GameRow[];
	/** [weekday 0=Sun][hour] seconds */
	heat: number[][];
	sessions: number;
	longest?: [number, number, number];
	/** days in the period that count for the daily average (tracked and not in the future) */
	days: number;
	activeDays: number;
	bestDay?: { key: string; sec: number };
}

/** Add up the period. Cheap: at most a few hundred day entries. */
export function summarize(h: History, p: Period, live: { appid: number; sec: number }[] = [], handItems: readonly HandEntry[] = []): Summary {
	const games = new Map<number, GameRow>();
	const row = (appid: number) => {
		let r = games.get(appid);
		if (!r) games.set(appid, (r = { appid, sec: 0, away: 0, sessions: 0, longest: 0, hand: 0 }));
		return r;
	};
	const heat = Array.from({ length: 7 }, () => new Array(24).fill(0));
	let total = 0;
	let away = 0;
	let activeDays = 0;
	let bestDay: Summary['bestDay'];
	let hand = 0;
	let handNoDate = 0;
	const fromK = dayKey(p.from);
	const toK = dayKey(p.to);
	// time added by hand, per day (dated) - added to the day it was played
	const handDays = new Map<string, number>();
	for (const e of handItems) {
		if (e.date ? e.date < fromK || e.date >= toK : p.range !== 'all') continue;
		const r = row(e.appid);
		r.sec += e.sec;
		r.hand += e.sec;
		hand += e.sec;
		if (e.date) handDays.set(e.date, (handDays.get(e.date) ?? 0) + e.sec);
		else {
			handNoDate += e.sec;
			total += e.sec;
		}
	}
	const keys = new Set<string>(Object.keys(h.days).filter((k) => k >= fromK && k < toK));
	handDays.forEach((_v, k) => keys.add(k));
	for (const k of keys) {
		const d = h.days[k];
		const date = parseDay(k);
		let daySec = 0;
		if (d) {
			let gameSum = 0;
			for (const [id, sec] of Object.entries(d.g)) {
				const r = row(Number(id));
				r.sec += sec;
				gameSum += sec;
			}
			// time with any game running (two games at once count once); older entries: sum of games
			daySec = d.t ?? gameSum;
			if (d.u) for (const [id, sec] of Object.entries(d.u)) (row(Number(id)).away += sec), (away += sec);
			for (let i = 0; i < 24; i++) heat[date.getDay()][i] += d.h[i] || 0;
		}
		const hd = handDays.get(k);
		if (hd) daySec = Math.max(0, daySec + hd);
		total += daySec;
		if (daySec >= 60) activeDays++;
		if (!bestDay || daySec > bestDay.sec) bestDay = { key: k, sec: daySec };
		const b = p.buckets.find((b) => date >= b.from && date < b.to);
		if (b) {
			b.sec += daySec;
			if (hd && daySec > 0) b.off = false; // played before tracking started, added by hand
		}
	}
	const fromS = p.from.getTime() / 1000;
	const toS = p.to.getTime() / 1000;
	let sessions = 0;
	let longest: Summary['longest'];
	for (const s of h.sess) {
		if (s[1] < fromS || s[1] >= toS) continue;
		sessions++;
		const r = row(s[0]);
		r.sessions++;
		if (s[2] > r.longest) r.longest = s[2];
		if (!longest || s[2] > longest[2]) longest = s;
	}
	// a game running right now counts as a session in progress
	const nowS = Date.now() / 1000;
	if (nowS >= fromS && nowS < toS)
		for (const l of live) {
			sessions++;
			const r = row(l.appid);
			r.sessions++;
			if (l.sec > r.longest) r.longest = l.sec;
			if (!longest || l.sec > longest[2]) longest = [l.appid, Math.round(nowS - l.sec), Math.round(l.sec)];
		}
	const today = startOfDay(new Date());
	let tracked = startOfDay(new Date(h.since));
	// days with time added by hand count for the daily average too
	for (const k of handDays.keys()) if (parseDay(k) < tracked) tracked = parseDay(k);
	const start = p.from > tracked ? p.from : tracked;
	const end = p.to < addDays(today, 1) ? p.to : addDays(today, 1);
	const days = Math.max(1, Math.round((end.getTime() - start.getTime()) / 86400000));
	for (const g of games.values()) if (g.sec < 0) g.sec = 0; // more taken away than played
	return {
		total: Math.max(0, total),
		away,
		hand,
		handNoDate,
		games: [...games.values()].filter((g) => g.sec >= 30).sort((a, b) => b.sec - a.sec),
		heat,
		sessions,
		longest,
		days,
		activeDays,
		bestDay: bestDay && bestDay.sec >= 60 ? bestDay : undefined,
	};
}

/** Seconds played of one game in a period (for the library card), with dated time added by hand. */
export function gameIn(h: History, appid: number, from: Date, to: Date, handItems: readonly HandEntry[] = []): number {
	const id = String(appid);
	const f = dayKey(from);
	const t = dayKey(to);
	let sec = 0;
	for (const [k, d] of Object.entries(h.days)) if (k >= f && k < t) sec += d.g[id] ?? 0;
	for (const e of handItems) if (e.appid === appid && e.date && e.date >= f && e.date < t) sec += e.sec;
	return Math.max(0, sec);
}

/** Average session length of one game (seconds), from the sessions recorded. */
export function avgSession(h: History, appid: number): number | undefined {
	let n = 0;
	let sum = 0;
	for (const s of h.sess)
		if (s[0] === appid) {
			n++;
			sum += s[2];
		}
	return n ? sum / n : undefined;
}
