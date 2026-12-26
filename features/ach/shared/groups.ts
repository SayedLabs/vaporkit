// Base game / DLC groups of a game's achievements (pure: no Steam calls, tested with node in scratch-ach).
// The groups come from Steam's own achievement schema (the one its Library achievements page uses):
// each group has an id (0 = base game), a name, the DLC's appid (0 for the base game and for plain "sets"),
// an order, and the API names of its achievements.
import type { Ach } from './data';
import { achPoints } from './points';

export interface SchemaGroup {
	id: number;
	name: string;
	dlc: number;
	order: number;
	ids: string[];
}

export interface AchGroup {
	id: number;
	name: string;
	/** DLC appid, 0 for the base game or a set that is not a DLC */
	dlc: number;
	list: Ach[];
	done: number;
	total: number;
	/** undefined when the game has no global % */
	earned?: number;
	points?: number;
}

/** Steam's schema ({ groups: [{ id, name, dlcappid, order, achievements: [{ api_name }] }] }) to plain groups; undefined if unusable. */
export function parseSchema(raw: any): SchemaGroup[] | undefined {
	const gs = raw?.groups;
	if (!Array.isArray(gs)) return undefined;
	const out: SchemaGroup[] = [];
	for (const g of gs) {
		if (!g || !Array.isArray(g.achievements)) continue;
		const id = Number(g.id ?? g.groupid ?? 0) || 0;
		const ids = g.achievements.map((a: any) => String(a?.api_name ?? a?.internal_name ?? '')).filter(Boolean);
		if (!ids.length) continue;
		out.push({
			id,
			name: typeof g.name === 'string' ? g.name : typeof g.localized_name === 'string' ? g.localized_name : '',
			dlc: Number(g.dlcappid) || 0,
			order: id === 0 ? -1 : Number(g.order) || 0,
			ids,
		});
	}
	return out.length ? out : undefined;
}

/** "Game Name - Cool DLC" on the page of "Game Name" reads better as "Cool DLC". */
export function shortName(name: string, game: string): string {
	const n = name.trim();
	const g = game.trim();
	if (g && n.length > g.length + 2 && n.toLowerCase().startsWith(g.toLowerCase())) {
		const rest = n.slice(g.length).replace(/^[\s:\-–—|]+/, '');
		if (rest) return rest;
	}
	return n;
}

/**
 * The game's achievements split into groups, base game first then Steam's order.
 * Achievements the schema doesn't know go to the base game. Empty groups are left out.
 * Returns one group (the whole game) when there is no schema or only one group has achievements.
 */
export function buildGroups(list: Ach[], schema: SchemaGroup[] | undefined, nameOf: (dlcAppid: number) => string = () => '', game = ''): AchGroup[] {
	const hasGlobal = list.some((a) => a.global > 0);
	const of = new Map<string, number>();
	const meta = new Map<number, SchemaGroup>();
	for (const g of schema ?? []) {
		meta.set(g.id, g);
		for (const id of g.ids) if (!of.has(id)) of.set(id, g.id);
	}
	if (!meta.has(0)) meta.set(0, { id: 0, name: '', dlc: 0, order: -1, ids: [] });
	const lists = new Map<number, Ach[]>();
	for (const a of list) {
		const gid = of.get(a.id) ?? 0;
		let l = lists.get(gid);
		if (!l) lists.set(gid, (l = []));
		l.push(a);
	}
	const groups: AchGroup[] = [];
	for (const [gid, l] of lists) {
		const m = meta.get(gid)!;
		let name = m.name;
		if (gid === 0) name = 'Base game';
		else if (!name && m.dlc) name = nameOf(m.dlc);
		if (!name) name = m.dlc ? `DLC ${m.dlc}` : `Set ${gid}`;
		const g: AchGroup = { id: gid, name: gid === 0 ? name : shortName(name, game), dlc: m.dlc, list: l, done: l.filter((a) => a.done).length, total: l.length };
		if (hasGlobal) {
			g.earned = 0;
			g.points = 0;
			for (const a of l) {
				const p = achPoints(a.global);
				g.points += p;
				if (a.done) g.earned += p;
			}
		}
		groups.push(g);
	}
	groups.sort((a, b) => meta.get(a.id)!.order - meta.get(b.id)!.order || a.id - b.id);
	return groups;
}

export type GroupSort = 'points' | 'easy' | 'steam';

export const GROUP_SORTS: [GroupSort, string][] = [
	['points', 'Most points'],
	['easy', 'Easiest'],
	['steam', 'Steam order'],
];

/** Most points = rarest first; easiest = most common first; Steam order = as Steam lists them. Returns a new array. */
export function sortAch(list: Ach[], mode: GroupSort): Ach[] {
	const l = [...list];
	if (mode === 'points') l.sort((a, b) => a.global - b.global || a.name.localeCompare(b.name));
	else if (mode === 'easy') l.sort((a, b) => b.global - a.global || a.name.localeCompare(b.name));
	return l;
}

// ---------- how long an answer about a game's groups is kept ----------

export interface SchemaCached {
	at: number;
	v: SchemaGroup[] | undefined;
	ttl: number;
}

/** Groups: 30 min. No groups, a timeout or an error: 10 min (not asked again on every visit). */
export function schemaTtl(kind: 'ok' | 'empty' | 'fail'): number {
	return (kind === 'ok' ? 30 : 10) * 60_000;
}

export const schemaFresh = (c: SchemaCached, now: number) => now - c.at < c.ttl;
