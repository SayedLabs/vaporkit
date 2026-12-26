// "What to play next": which games to offer, sorted by the time left (HowLongToBeat main story minus what you
// already played), and the random pick. Pure: no Steam, no React.
import type { Backlog } from './backlog';

export type Pool = 'both' | 'want' | 'playing' | 'unplayed';
export const POOLS: { id: Pool; label: string }[] = [
	{ id: 'both', label: 'Want to play and Playing' },
	{ id: 'want', label: 'Want to play' },
	{ id: 'playing', label: 'Playing' },
	{ id: 'unplayed', label: 'Never played (whole library)' },
];
export const POOL_IDS = POOLS.map((p) => p.id);

/** longest time left, in hours; 0 = any length */
export const LIMITS: { h: number; label: string }[] = [
	{ h: 0, label: 'Any length' },
	{ h: 3, label: 'Up to 3 hours' },
	{ h: 5, label: 'Up to 5 hours' },
	{ h: 10, label: 'Up to 10 hours' },
	{ h: 20, label: 'Up to 20 hours' },
	{ h: 40, label: 'Up to 40 hours' },
];

export interface LibGame {
	id: number;
	name: string;
	/** minutes played */
	played: number;
}

export interface NextRow extends LibGame {
	/** main story minutes; null = HowLongToBeat has no time, undefined = not known yet */
	len: number | null | undefined;
	/** minutes left; undefined when the length is not known */
	left: number | undefined;
}

/** The games of a pool. `owned` = the library (id -> game); a backlog game no longer in it is left out. */
export function poolGames(pool: Pool, b: Backlog, owned: Map<number, LibGame>): LibGame[] {
	if (pool === 'unplayed') return [...owned.values()].filter((g) => g.played <= 0 && !['finished', 'dropped'].includes(b[String(g.id)]?.s ?? ''));
	const out: LibGame[] = [];
	for (const [k, e] of Object.entries(b)) {
		if (pool === 'both' ? e.s !== 'want' && e.s !== 'playing' : e.s !== pool) continue;
		const g = owned.get(Number(k));
		if (g) out.push(g);
	}
	return out;
}

/** Shortest time left first; games without a known length last (by name). With a limit, only games known to fit. */
export function nextRows(games: LibGame[], len: (id: number) => number | null | undefined, maxHours: number): NextRow[] {
	const rows = games.map((g): NextRow => {
		const l = len(g.id);
		return { ...g, len: l, left: typeof l === 'number' && l > 0 ? Math.max(0, l - g.played) : undefined };
	});
	const fit = maxHours > 0 ? rows.filter((r) => r.left !== undefined && r.left <= maxHours * 60) : rows;
	return fit.sort((a, b) => (a.left ?? Infinity) - (b.left ?? Infinity) || a.name.localeCompare(b.name) || a.id - b.id);
}

/** A random game, not the one shown now (unless it is the only one). */
export function pickRandom(rows: readonly NextRow[], notId: number | undefined, rnd: () => number = Math.random): NextRow | undefined {
	const c = rows.length > 1 ? rows.filter((r) => r.id !== notId) : rows;
	return c[Math.min(c.length - 1, Math.floor(rnd() * c.length))];
}
