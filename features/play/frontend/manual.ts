// Playtime added by hand: loads and saves manual.json (in this account's folder).
// Steam's numbers and the recorded history are never touched; these entries are added on top.
import { emptyHand, HandEntry, HandFile, handTotal, newId, normalizeHand, serializeHand } from '../shared/hand';
import { ensureAccount, readJson, writeJson } from '../shared/store';

let file: HandFile = emptyHand();
let canSave = true;
let loaded: Promise<void> | undefined;
const listeners = new Set<() => void>();

export const onHand = (fn: () => void) => {
	listeners.add(fn);
	return () => listeners.delete(fn);
};
const emit = () =>
	listeners.forEach((fn) => {
		try {
			fn();
		} catch {}
	});

export function loadHand(): Promise<void> {
	if (!loaded)
		loaded = (async () => {
			await ensureAccount();
			const r = await readJson<any>('manual', (d) => !!d && typeof d === 'object' && Array.isArray(d.items));
			file = normalizeHand(r.data);
			canSave = r.canSave;
		})();
	return loaded;
}

/** All entries (empty until loaded). */
export const handItems = (): readonly HandEntry[] => file.items;
/** Time added by hand for one game, all time (can be negative). */
export const handFor = (appid: number) => handTotal(file.items, appid);
/** The file was saved by a newer version: it's shown but never written over. */
export const handReadOnly = () => !!file.newer;

async function save(): Promise<boolean> {
	if (file.newer) return false;
	if (!canSave) {
		// the file couldn't be read at start: try again, and keep both its entries and the new ones
		const r = await readJson<any>('manual', (d) => !!d && typeof d === 'object' && Array.isArray(d.items));
		if (!r.canSave) return false;
		canSave = true;
		const old = normalizeHand(r.data);
		if (old.newer) {
			file.newer = true;
			return false;
		}
		const ids = new Set(file.items.map((e) => e.id));
		file = { ...old, items: [...old.items.filter((e) => !ids.has(e.id)), ...file.items] };
	}
	return writeJson('manual', serializeHand(file));
}

export type HandInput = Pick<HandEntry, 'appid' | 'sec' | 'date' | 'note'>;

const clean = (e: HandInput): HandInput | undefined => {
	const n = normalizeHand({ items: [{ ...e, id: 'x', at: 1 }] }).items[0];
	return n ? { appid: n.appid, sec: n.sec, date: n.date, note: n.note } : undefined;
};

/**
 * Add an entry. id = the new entry (undefined: not valid, or the file is read only).
 * ok = false: it's kept in memory but not saved yet; save it again with updateHand(id, ...).
 */
export async function addHand(e: HandInput): Promise<{ ok: boolean; id?: string }> {
	await loadHand();
	const c = clean(e);
	if (!c || file.newer) return { ok: false };
	const entry: HandEntry = { id: newId(), at: Date.now(), ...c };
	if (!entry.date) delete entry.date;
	if (!entry.note) delete entry.note;
	file.items.push(entry);
	const ok = await save();
	emit();
	return { ok, id: entry.id };
}

/** Change an entry (keeps its id and when it was added). */
export async function updateHand(id: string, e: HandInput): Promise<boolean> {
	await loadHand();
	const i = file.items.findIndex((x) => x.id === id);
	const c = clean(e);
	if (i < 0 || !c || file.newer) return false;
	// keeps its id, when it was added, and fields from newer versions
	const entry: HandEntry = { ...file.items[i], ...c };
	if (!entry.date) delete entry.date;
	if (!entry.note) delete entry.note;
	file.items[i] = entry;
	const ok = await save();
	emit();
	return ok;
}

export async function removeHand(id: string): Promise<boolean> {
	await loadHand();
	if (file.newer) return false;
	const n = file.items.length;
	file.items = file.items.filter((x) => x.id !== id);
	if (file.items.length === n) return false;
	const ok = await save();
	emit();
	return ok;
}
