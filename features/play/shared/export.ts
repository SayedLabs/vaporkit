// Export of the playtime data as CSV (for Excel) and JSON. Pure functions, no I/O.
import type { History } from '../frontend/tracker';
import type { HandEntry } from './hand';
import { sortHand } from './hand';

export interface ExportGame {
	appid: number;
	name: string;
	/** all-time total shown in the Insights window (Steam + not yet counted + by hand) */
	total: number;
	/** Steam's own total (undefined for non-Steam games: Steam keeps none) */
	steam?: number;
	/** last played (unix seconds), 0 = unknown */
	last?: number;
}

export interface ExportInput {
	h: History;
	hand: readonly HandEntry[];
	/** library games with playtime; games only in the history or added by hand are filled in */
	games: ExportGame[];
	name: (appid: number) => string;
	now: number;
}

export type Cell = string | number | undefined | null;
export interface Table {
	header: string[];
	rows: Cell[][];
	/** columns holding free text (names, notes): guarded against spreadsheet formulas */
	text: number[];
}

const pad = (n: number) => String(n).padStart(2, '0');
const localDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const localTime = (d: Date) => `${localDay(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
const hours = (sec: number) => Math.round((sec / 3600) * 100) / 100;
const whole = (n: number) => Math.round(n);

/** One CSV field: quoted when needed ("" inside quotes), text that starts like a formula gets a leading '. */
export function csvField(v: Cell, isText = false): string {
	if (v === undefined || v === null) return '';
	if (typeof v === 'number') return Number.isFinite(v) ? String(v) : '';
	let s = String(v);
	if (isText && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
	return /[",\r\n]|^\s|\s$/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** A whole table as CSV: CRLF lines, UTF-8 BOM first (so Excel reads Arabic and other names right). */
export function toCSV(t: Table, bom = true): string {
	const text = new Set(t.text);
	const lines = [t.header.map((h) => csvField(h)).join(','), ...t.rows.map((r) => t.header.map((_h, i) => csvField(r[i], text.has(i))).join(','))];
	return (bom ? '\uFEFF' : '') + lines.join('\r\n') + '\r\n';
}

interface Agg {
	tracked: number;
	away: number;
	hand: number;
	sessions: number;
	sessSec: number;
}

/** Everything per game: recorded days, sessions, time added by hand. */
function aggregate(x: ExportInput): Map<number, Agg> {
	const m = new Map<number, Agg>();
	const get = (appid: number) => {
		let a = m.get(appid);
		if (!a) m.set(appid, (a = { tracked: 0, away: 0, hand: 0, sessions: 0, sessSec: 0 }));
		return a;
	};
	for (const d of Object.values(x.h.days)) {
		for (const [id, sec] of Object.entries(d.g)) get(Number(id)).tracked += sec;
		if (d.u) for (const [id, sec] of Object.entries(d.u)) get(Number(id)).away += sec;
	}
	for (const s of x.h.sess) {
		const a = get(s[0]);
		a.sessions++;
		a.sessSec += s[2];
	}
	for (const e of x.hand) get(e.appid).hand += e.sec;
	return m;
}

/** Per-game totals, most played first. */
export function gamesTable(x: ExportInput): Table {
	const agg = aggregate(x);
	const games = new Map<number, ExportGame>(x.games.map((g) => [g.appid, g]));
	for (const [appid, a] of agg) if (!games.has(appid)) games.set(appid, { appid, name: x.name(appid), total: Math.max(0, a.tracked + a.hand) });
	const rows = [...games.values()]
		.map((g) => ({ g, a: agg.get(g.appid) ?? { tracked: 0, away: 0, hand: 0, sessions: 0, sessSec: 0 } }))
		.filter(({ g, a }) => g.total > 0 || a.tracked > 0 || a.hand !== 0)
		.sort((p, q) => q.g.total - p.g.total || p.g.name.localeCompare(q.g.name));
	return {
		header: ['appid', 'name', 'total_hours', 'steam_hours', 'by_hand_hours', 'recorded_hours', 'other_device_hours', 'sessions', 'avg_session_minutes', 'last_played', 'total_seconds', 'by_hand_seconds'],
		text: [1],
		rows: rows.map(({ g, a }) => [
			g.appid,
			g.name,
			hours(g.total),
			g.steam === undefined ? '' : hours(g.steam),
			hours(a.hand),
			hours(a.tracked),
			hours(a.away),
			a.sessions,
			a.sessions ? whole(a.sessSec / a.sessions / 60) : '',
			g.last ? localDay(new Date(g.last * 1000)) : '',
			whole(g.total),
			whole(a.hand),
		]),
	};
}

/**
 * Day by day, one row per game and kind: "played" (seen live on this PC), "other device"
 * (Steam counted it elsewhere), "by hand" (with its note). Undated time added by hand has no date.
 */
export function daysTable(x: ExportInput): Table {
	const rows: [string, number, string, number, string, string][] = [];
	for (const [k, d] of Object.entries(x.h.days)) {
		for (const [id, sec] of Object.entries(d.g)) {
			const away = d.u?.[id] ?? 0;
			const here = sec - away;
			if (here >= 1) rows.push([k, Number(id), x.name(Number(id)), here, 'played', '']);
			if (away >= 1) rows.push([k, Number(id), x.name(Number(id)), away, 'other device', '']);
		}
	}
	for (const e of x.hand) rows.push([e.date ?? '', e.appid, x.name(e.appid), e.sec, 'by hand', e.note ?? '']);
	rows.sort((a, b) => (a[0] === b[0] ? a[2].localeCompare(b[2]) : !a[0] ? 1 : !b[0] ? -1 : a[0] < b[0] ? -1 : 1));
	return {
		header: ['date', 'appid', 'name', 'hours', 'seconds', 'source', 'note'],
		text: [2, 6],
		rows: rows.map((r) => [r[0], r[1], r[2], hours(r[3]), whole(r[3]), r[4], r[5]]),
	};
}

/** Sessions seen live (start in local time). */
export function sessionsTable(x: ExportInput): Table {
	const rows = [...x.h.sess].sort((a, b) => a[1] - b[1]);
	return {
		header: ['start', 'appid', 'name', 'minutes', 'seconds'],
		text: [2],
		rows: rows.map((s) => [localTime(new Date(s[1] * 1000)), s[0], x.name(s[0]), whole(s[2] / 60), whole(s[2])]),
	};
}

/** Everything in one compact JSON file (no BOM: JSON readers don't expect one). */
export function toJSON(x: ExportInput): string {
	const g = gamesTable(x);
	const col = (n: string) => g.header.indexOf(n);
	const agg = aggregate(x);
	const src = new Map(x.games.map((e) => [e.appid, e]));
	const games = g.rows.map((r) => {
		const o: Record<string, unknown> = {
			appid: r[col('appid')],
			name: r[col('name')],
			totalSec: r[col('total_seconds')],
			byHandSec: r[col('by_hand_seconds')],
		};
		const steam = src.get(Number(r[0]))?.steam;
		if (steam !== undefined) o.steamSec = whole(steam);
		const a = agg.get(Number(r[0]));
		if (a) {
			o.recordedSec = whole(a.tracked);
			if (a.away) o.otherDeviceSec = whole(a.away);
			if (a.sessions) o.sessions = a.sessions;
		}
		if (r[col('last_played')]) o.lastPlayed = r[col('last_played')];
		return o;
	});
	const days = Object.keys(x.h.days)
		.sort()
		.map((k) => {
			const d = x.h.days[k];
			const o: Record<string, unknown> = { date: k, totalSec: whole(d.t ?? Object.values(d.g).reduce((p, c) => p + c, 0)), games: Object.fromEntries(Object.entries(d.g).map(([id, s]) => [id, whole(s)])) };
			if (d.u && Object.keys(d.u).length) o.otherDevice = Object.fromEntries(Object.entries(d.u).map(([id, s]) => [id, whole(s)]));
			if (d.h.some((v) => v > 0)) o.hours = d.h.map(whole);
			return o;
		});
	const out = {
		app: 'Playtime Insights',
		format: 1,
		exported: new Date(x.now).toISOString(),
		trackingSince: new Date(x.h.since).toISOString(),
		games,
		byHand: sortHand(x.hand).map((e) => ({ appid: e.appid, name: x.name(e.appid), sec: e.sec, ...(e.date ? { date: e.date } : {}), ...(e.note ? { note: e.note } : {}), ...(e.at ? { added: new Date(e.at).toISOString() } : {}) })),
		days,
		/** [appid, start (unix seconds), length (seconds)] */
		sessions: x.h.sess.map((s) => [s[0], s[1], whole(s[2])]),
	};
	return JSON.stringify(out);
}

/** File names for one export: playtime-games-2026-12-19.csv ... */
export const exportName = (what: string, ext: 'csv' | 'json', now: number) => `playtime-${what}-${localDay(new Date(now))}.${ext}`;
