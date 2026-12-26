// Achievement points from rarity (pure: no Steam calls, tested with node in scratch-ach).
//
// points = round(10 + 30 * log10(100 / p)), p = % of players who have it, kept between 0.1 and 100.
// Everyone has it (100%) = 10 points; every 10 times rarer adds 30: 10% = 40, 1% = 70, 0.1% or rarer = 100 (the cap).
// A game without global % (new, or no stats yet) has no points.

export const POINTS_MIN = 10;
export const POINTS_MAX = 100;

export const POINTS_HELP =
	'Points come from rarity: 10 for an achievement everyone has, +30 each time it gets 10 times rarer (10% of players = 40, 1% = 70, 0.1% or rarer = 100, the most).';

export function achPoints(global: number): number {
	const p = Math.max(0.1, Math.min(100, Number.isFinite(global) ? global : 0));
	return Math.round(POINTS_MIN + 30 * Math.log10(100 / p));
}

export interface PointsTotal {
	earned: number;
	total: number;
}

/** Earned and total points of a list; undefined when Steam has no global % for it. */
export function sumPoints(list: { global: number; done: boolean }[], hasGlobal = list.some((a) => a.global > 0)): PointsTotal | undefined {
	if (!hasGlobal) return undefined;
	let earned = 0;
	let total = 0;
	for (const a of list) {
		const p = achPoints(a.global);
		total += p;
		if (a.done) earned += p;
	}
	return { earned, total };
}

export const fmtNum = (n: number) => Math.round(n).toLocaleString('en-US');

// ---------- saved per-game numbers (progress.json) ----------

// appid -> [done, total, checkedAt, pointsEarned?, pointsTotal?, doneWhenCounted?, totalWhenCounted?]
// (older files have only the first three; points count only while done/total still match)
export type Entry = [number, number, number, number?, number?, number?, number?];

/** Points of a saved entry, if they were counted for these numbers. */
export function ptsOf(e: Entry | undefined, done: number, total: number): { pe: number; pt: number } | undefined {
	if (!e || e.length < 7 || e[5] !== done || e[6] !== total) return undefined;
	const pe = Number(e[3]);
	const pt = Number(e[4]);
	// (0 points, saved before 1.5.4: Steam had no global % at that moment, so it is counted again)
	return Number.isFinite(pe) && Number.isFinite(pt) && pt > 0 ? { pe, pt } : undefined;
}

/** New numbers for a game, keeping its counted points (they are checked against the numbers when read). */
export function entry(old: Entry | undefined, done: number, total: number): Entry {
	return old && old.length >= 7 ? [done, total, Date.now(), old[3], old[4], old[5], old[6]] : [done, total, Date.now()];
}
