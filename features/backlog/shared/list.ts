// Pure helpers for the "My backlog" list: sorting, selecting with shift-click, and changing many games at
// once with one undo. No Steam, no React: tested offline with node (sl-feat/scratch-backlog).
import type { Backlog, Entry, Status } from './backlog';

export type SortMode = 'recent' | 'oldest' | 'name' | 'short' | 'long';
export const SORTS: { id: SortMode; label: string }[] = [
	{ id: 'recent', label: 'Newest change first' },
	{ id: 'oldest', label: 'Oldest change first' },
	{ id: 'name', label: 'Name (A to Z)' },
	{ id: 'short', label: 'Length: shortest first' },
	{ id: 'long', label: 'Length: longest first' },
];
export const SORT_IDS = SORTS.map((s) => s.id);
export const sortsByLength = (m: SortMode) => m === 'short' || m === 'long';

// one shared collator: localeCompare with options builds a new one on every call
const COLL = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });

export interface Row {
	id: number;
	e: Entry;
	name: string;
}

/**
 * Sort a copy of the rows. len(id): main story minutes; null = HowLongToBeat has no time, undefined = not
 * known yet. Games without a time always go last (in name order), whatever the direction.
 */
export function sortRows<R extends Row>(rows: R[], mode: SortMode, len: (id: number) => number | null | undefined = () => undefined): R[] {
	const byName = (a: R, b: R) => COLL.compare(a.name, b.name) || a.id - b.id;
	const out = rows.slice();
	if (mode === 'name') return out.sort(byName);
	if (mode === 'oldest') return out.sort((a, b) => a.e.t - b.e.t || byName(a, b));
	if (!sortsByLength(mode)) return out.sort((a, b) => b.e.t - a.e.t || byName(a, b));
	const dir = mode === 'short' ? 1 : -1;
	const ok = (v: number | null | undefined): v is number => typeof v === 'number' && v > 0;
	return out.sort((a, b) => {
		const x = len(a.id);
		const y = len(b.id);
		if (ok(x) && ok(y)) return (x - y) * dir || byName(a, b);
		if (ok(x)) return -1;
		if (ok(y)) return 1;
		return byName(a, b);
	});
}

/**
 * A click on a row's tick box. Plain click: flip that one game. Shift-click: every game between the last
 * clicked one and this one (in the order shown) gets the clicked game's new state.
 */
export function clickSelect(order: string[], selected: ReadonlySet<string>, anchor: string | undefined, key: string, shift: boolean): { selected: Set<string>; anchor: string } {
	const next = new Set(selected);
	const on = !selected.has(key);
	const a = anchor === undefined ? -1 : order.indexOf(anchor);
	const b = order.indexOf(key);
	if (shift && a >= 0 && b >= 0) {
		const [lo, hi] = a < b ? [a, b] : [b, a];
		for (let i = lo; i <= hi; i++) {
			if (on) next.add(order[i]);
			else next.delete(order[i]);
		}
	} else if (on) next.add(key);
	else next.delete(key);
	return { selected: next, anchor: key };
}

/** What a bulk change replaced and what it put in, per game (null = not in the backlog). */
export interface BulkUndo {
	before: Record<string, Entry | null>;
	after: Record<string, Entry | null>;
	/** games that really changed */
	changed: number;
}

/**
 * Set many games to one status (undefined = take them out of the backlog) in one step. A game that already has
 * that status keeps its date, like a single change does. Returns the new backlog (the same object when
 * nothing changed) and what is needed to undo it.
 */
export function applyBulk(b: Backlog, keys: Iterable<string>, s: Status | undefined, name: (key: string) => string | undefined, now: number): { next: Backlog; undo: BulkUndo } {
	const next: Backlog = { ...b };
	const undo: BulkUndo = { before: {}, after: {}, changed: 0 };
	for (const k of new Set(keys)) {
		const cur = b[k];
		if (!s) {
			if (!cur) continue;
			delete next[k];
		} else {
			if (cur?.s === s) continue;
			const n = name(k) || cur?.n;
			next[k] = { s, t: now, ...(n ? { n } : {}) };
		}
		undo.before[k] = cur ? { ...cur } : null;
		undo.after[k] = next[k] ? { ...next[k] } : null;
		undo.changed++;
	}
	return { next: undo.changed ? next : b, undo };
}

const same = (x: Entry | null | undefined, y: Entry | null | undefined) => (!x && !y) || (!!x && !!y && x.s === y.s && x.t === y.t && (x.n ?? '') === (y.n ?? ''));

/**
 * Put back what a bulk change replaced. A game changed again since then (from the Library, say) keeps its
 * newer status. Returns the new backlog and how many games were put back.
 */
export function undoBulk(b: Backlog, undo: BulkUndo): { next: Backlog; restored: number } {
	const next: Backlog = { ...b };
	let restored = 0;
	for (const k of Object.keys(undo.before)) {
		if (!same(b[k], undo.after[k])) continue;
		const old = undo.before[k];
		if (old) next[k] = { ...old };
		else delete next[k];
		restored++;
	}
	return { next: restored ? next : b, restored };
}

/** "45 min", "8.5 h", "120 h" */
export function fmtLength(min: number): string {
	if (!(min > 0)) return '';
	if (min < 60) return `${Math.round(min)} min`;
	const h = min / 60;
	return `${h < 20 ? Math.round(h * 2) / 2 : Math.round(h)} h`;
}
