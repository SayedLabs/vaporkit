// "Year in review": the highlights of one year, from the same numbers the charts use.
import type { History } from '../frontend/tracker';
import type { HandEntry } from './hand';
import type { Period, Summary } from './stats';
import { addDays, dayKey, dur, longDate, parseDay, shortDate, WEEKDAYS } from './util';

export interface RecapTile {
	k: string;
	v: string;
	s: string;
	/** a game: clicking the tile opens its page */
	appid?: number;
}

const FULL: Record<string, string> = { Sun: 'Sunday', Mon: 'Monday', Tue: 'Tuesday', Wed: 'Wednesday', Thu: 'Thursday', Fri: 'Friday', Sat: 'Saturday' };
const PARTS: [string, number, number][] = [
	['Night', 0, 6],
	['Morning', 6, 12],
	['Afternoon', 12, 18],
	['Evening', 18, 24],
];

/** Days with at least a minute of play in the period (recorded or added by hand). */
function playedDays(h: History, p: Period, hand: readonly HandEntry[]): string[] {
	const from = dayKey(p.from);
	const to = dayKey(p.to);
	const sec = new Map<string, number>();
	for (const [k, d] of Object.entries(h.days)) if (k >= from && k < to) sec.set(k, d.t ?? Object.values(d.g).reduce((a, b) => a + b, 0));
	for (const e of hand) if (e.date && e.date >= from && e.date < to) sec.set(e.date, (sec.get(e.date) ?? 0) + e.sec);
	return [...sec].filter(([, v]) => v >= 60).map(([k]) => k).sort();
}

/** The most days in a row with play. */
export function longestStreak(days: readonly string[]): { n: number; from: string; to: string } | undefined {
	let best: { n: number; from: string; to: string } | undefined;
	let start = '';
	let last = '';
	let n = 0;
	for (const k of days) {
		if (last && dayKey(addDays(parseDay(last), 1)) === k) n++;
		else {
			start = k;
			n = 1;
		}
		last = k;
		if (!best || n > best.n) best = { n, from: start, to: k };
	}
	return best;
}

const share = (a: number, b: number) => `${b > 0 ? Math.min(100, Math.round((a / b) * 100)) : 0}%`;

/**
 * Eight highlights (two even rows). added: when each library game was added (unix seconds), for "New games".
 */
export function recap(h: History, p: Period, sum: Summary, hand: readonly HandEntry[], name: (appid: number) => string, added: readonly { appid: number; at: number }[]): RecapTile[] {
	const none = '—';
	const top = sum.games[0];
	const gamesTotal = sum.games.reduce((a, g) => a + g.sec, 0);
	const month = p.buckets.reduce<Period['buckets'][0] | undefined>((a, b) => (b.sec >= 60 && (!a || b.sec > a.sec) ? b : a), undefined);
	const streak = longestStreak(playedDays(h, p, hand));
	const week = sum.heat.map((r) => r.reduce((a, b) => a + b, 0));
	const heatTotal = week.reduce((a, b) => a + b, 0);
	const wd = week.indexOf(Math.max(...week));
	const parts = PARTS.map(([, a, b]) => sum.heat.reduce((t, r) => t + r.slice(a, b).reduce((x, y) => x + y, 0), 0));
	const part = parts.indexOf(Math.max(...parts));
	const from = p.from.getTime() / 1000;
	const to = p.to.getTime() / 1000;
	const fresh = added.filter((a) => a.at >= from && a.at < to);
	const played = new Set(sum.games.map((g) => g.appid));
	const freshPlayed = fresh.filter((a) => played.has(a.appid)).length;
	// recorded sessions only (a game running now has no length yet)
	const rec = h.sess.filter((s) => s[1] >= from && s[1] < to);
	const avg = rec.length ? rec.reduce((t, s) => t + s[2], 0) / rec.length : 0;
	return [
		{ k: 'Most played', v: top ? name(top.appid) : none, s: top ? `${dur(top.sec)}, ${share(top.sec, gamesTotal)} of your play` : 'Nothing played yet', appid: top?.appid },
		{ k: 'Busiest month', v: month ? month.title.replace(/ \d+$/, '') : none, s: month ? dur(month.sec) : 'Nothing played yet' },
		{ k: 'Busiest day', v: sum.bestDay ? shortDate(parseDay(sum.bestDay.key)) : none, s: sum.bestDay ? dur(sum.bestDay.sec) : 'Nothing played yet' },
		{ k: 'Longest streak', v: streak ? `${streak.n} day${streak.n === 1 ? '' : 's'}` : none, s: streak ? (streak.n === 1 ? shortDate(parseDay(streak.from)) : `${shortDate(parseDay(streak.from))} – ${shortDate(parseDay(streak.to))}`) : 'Days in a row with play' },
		{ k: 'Favourite weekday', v: heatTotal ? FULL[WEEKDAYS[wd]] : none, s: heatTotal ? `${share(week[wd], heatTotal)} of your play` : 'From recorded play' },
		{ k: 'Favourite time', v: heatTotal ? PARTS[part][0] : none, s: heatTotal ? `${share(parts[part], heatTotal)} of your play` : 'From recorded play' },
		{ k: 'Average session', v: avg ? dur(avg) : none, s: avg ? `${rec.length.toLocaleString('en-US')} session${rec.length === 1 ? '' : 's'}` : 'From recorded play' },
		{ k: 'New games', v: fresh.length.toLocaleString('en-US'), s: fresh.length ? `${freshPlayed.toLocaleString('en-US')} of them played` : 'Added to your library' },
	];
}

/** The review as plain text, to paste anywhere. */
export function recapText(p: Period, sum: Summary, tiles: readonly RecapTile[], since: number): string {
	const head = [`My ${p.from.getFullYear()} on Steam`, `Time played: ${dur(sum.total)} in ${sum.games.length} game${sum.games.length === 1 ? '' : 's'}`];
	const body = tiles.filter((t) => t.v !== '—' && t.v !== '0').map((t) => `${t.k}: ${t.v} (${t.s})`);
	const note = since > p.from.getTime() ? [`Recorded since ${longDate(new Date(since))}`] : [];
	return [...head, ...body, ...note].join('\n');
}
