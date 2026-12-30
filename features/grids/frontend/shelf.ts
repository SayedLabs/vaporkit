// "SteamGrid art": a Steam collection of every game whose artwork was changed (by this feature,
// by Steam's own "Set custom artwork", or by another plugin). Steam lists collections in the Library's shelf
// menu, so it shows up there. It follows the artwork: a game goes in when it gets custom art, and out when
// it is back to Steam's own. Off unless the user turns it on, and never made before a SteamGridDB key is saved.
// It is filled by its saved id (or, to share one collection between this account's PCs, its exact name), and
// it is only ever deleted by its saved id.
import { accountId, customKinds, customReadOk, getKeyHint, getSettings, onChange, onCustomChange, refreshKey, saveSettings, settingsLoaded } from './core';
import { mainWindowDoc, onPulse } from '../../../frontend/suite/pulse';
import { getCollection, steamCollectionsReady, userCollections, whenSteamReady } from '../../../frontend/suite/ready';

const W = window as any;
// short, so it fits on one line in the shelf menu, and unlike any name a person would pick themselves
export const SHELF_NAME = 'SteamGrid art';

const collectionIds = (c: any): number[] => {
	try {
		if (Array.isArray(c?.allApps)) return c.allApps.map((o: any) => o.appid);
		if (c?.apps?.keys) return Array.from(c.apps.keys()) as number[];
	} catch {}
	return [];
};
// Never read Steam's collection lists before steamCollectionsReady(): an early read breaks the Library until restart.
function findShelf() {
	return ownShelf() || userCollections().find((x: any) => x?.displayName === SHELF_NAME);
}
/** What this account has saved: its collection's id and the games this PC put in it. Every account has its own. */
function saved(): { id: string; mine: number[] } {
	const s = getSettings();
	const by = s.shelfBy[accountId()];
	if (by) return by;
	// from an older version, which kept one for all accounts: only this account's when Steam knows the collection here
	return s.shelfId && getCollection(s.shelfId) ? { id: s.shelfId, mine: s.shelfMine } : { id: '', mine: [] };
}
async function keep(id: string, mine: number[]) {
	const s = getSettings();
	const a = accountId();
	if (!a) return;
	// (another account's collection from an older version stays noted until that account is signed in)
	const old = s.shelfId && s.shelfId !== saved().id ? {} : { shelfId: id, shelfMine: mine };
	await saveSettings({ ...s, ...old, shelfBy: { ...s.shelfBy, [a]: { id, mine } } });
}
/** The collection this PC made or filled (its id is saved): the only one that is ever deleted. */
function ownShelf() {
	const { id } = saved();
	return id ? getCollection(id) : undefined;
}

/** the whole feature is off (switched off, or never started): nothing here makes or changes the collection until it is started */
let stopped = true;
let running: Promise<string> | undefined;
let removing: Promise<string> | undefined;
/** set only while the collection is really being deleted (a sync waits for it; it never waits for a sync) */
let deleting: Promise<void> | undefined;
let again = false;
/** The games this PC had in the collection at its last sync, saved only when the list changed. */
async function saveMine(ids: number[], shelfId = saved().id) {
	const s = saved();
	const next = [...ids].sort((a, b) => a - b);
	if (getSettings().shelfBy[accountId()] && s.id === shelfId && next.join() === [...s.mine].sort((a, b) => a - b).join()) return;
	await keep(shelfId, next);
}
/** One sync at a time (two could both create it); a change during a run starts one more run after it. */
export function syncShelf(): Promise<string> {
	// the settings page stays usable while the feature is off: the setting is kept, the work waits for the feature
	if (stopped) return Promise.resolve('The collection will be made when SteamGrid Artwork is turned on.');
	if (running) {
		again = true;
		return running;
	}
	const run = async () => {
		let msg = '';
		do {
			again = false;
			// a collection being deleted right now is gone first (else it could be filled again)
			while (deleting) await deleting;
			// never create or change the collection from default settings (the file couldn't be read)
			if (stopped || !settingsLoaded() || !getSettings().shelf) break;
			msg = await doSync();
		} while (again);
		return msg;
	};
	return (running = run().finally(() => (running = undefined)));
}

async function doSync(): Promise<string> {
	const cs = W.collectionStore;
	const as = W.appStore;
	if (stopped) return '';
	if (!cs || !as || !steamCollectionsReady()) return 'Steam collections are not ready yet.';
	let custom = await customKinds();
	// a failed folder read says nothing about which games have custom art: try once more, else change nothing
	if (!customReadOk()) custom = await customKinds(true);
	if (!customReadOk()) return "Couldn't read Steam's artwork folder, so the collection was left as it is.";
	const want = new Map<number, any>();
	for (const [k, kinds] of Object.entries(custom)) {
		// icons alone don't count (a non-Steam game may have one from another tool)
		if (!kinds?.some((k) => k !== 4)) continue;
		const o = as.GetAppOverviewByAppID?.(Number(k));
		if (o) want.set(Number(k), o);
	}
	if (stopped || !getSettings().shelf) return '';
	let c = findShelf();
	if (!c) {
		if (!want.size) return 'No games with custom artwork yet.';
		// someone who never set the feature up (no SteamGridDB key) gets no new collection in their Library
		const key = getKeyHint() ?? (await refreshKey().catch(() => ''));
		if (!key) return 'The collection will be made once a SteamGridDB key is saved.';
		if (stopped || !getSettings().shelf) return '';
		c = cs.NewUnsavedCollection(SHELF_NAME, undefined, Array.from(want.values()));
		await c.Save();
		if (c.id) await saveMine([...want.keys()], String(c.id));
		return `Made the collection with ${want.size} game${want.size === 1 ? '' : 's'}.`;
	}
	if (c.id && saved().id !== String(c.id)) await keep(String(c.id), saved().mine);
	const have = new Set(collectionIds(c));
	// the folder suddenly holding nothing while the collection has games is far more likely a wrong read
	// than every game being reset at once: leave it (turning the setting off and on rebuilds it)
	if (!want.size && have.size > 1) return 'No custom artwork found, so the collection was left as it is.';
	const add = [...want.keys()].filter((id) => !have.has(id)).map((id) => want.get(id));
	// The collection is shared by every PC of the account, but custom artwork is not: only games this PC had in
	// it at its last sync are taken out. A game put in by another PC (no custom art here) stays.
	const mine = new Set(saved().mine);
	const remove = [...have].filter((id) => !want.has(id) && mine.has(id)).map((id) => as.GetAppOverviewByAppID?.(id)).filter(Boolean);
	if (!add.length && !remove.length) {
		await saveMine([...want.keys()]);
		return 'The collection is up to date.';
	}
	const dd = c.AsDragDropCollection?.();
	if (!dd) return "This Steam version doesn't let plugins change collections.";
	if (add.length) dd.AddApps(add);
	if (remove.length) dd.RemoveApps(remove);
	await saveMine([...want.keys()]);
	return `Collection updated (${add.length + remove.length} change${add.length + remove.length === 1 ? '' : 's'}).`;
}

/** Turning it off removes the collection (only ours: by its saved id, never by name). Games and artwork are untouched. */
export function removeShelf(): Promise<string> {
	const run = async () => {
		// Steam still loading its collections (the first seconds after start): wait for it instead of giving up,
		// or the collection would stay in the Library with the setting showing Off
		if (!steamCollectionsReady() && !(await whenSteamReady())) return 'Steam collections are not ready yet.';
		const cs = W.collectionStore;
		if (!cs) return 'Steam collections are not ready yet.';
		await running?.catch(() => {});
		// turned on again while this waited: the collection is wanted, leave it
		if (!stopped && getSettings().shelf) return '';
		const work = (async () => {
			const c = ownShelf();
			if (c) {
				if (typeof c.Delete === 'function') await c.Delete();
				else if (typeof cs.DeleteCollection === 'function') await cs.DeleteCollection(c.id);
			}
			await keep('', []);
			return c ? 'Removed the collection. Your games and artwork are untouched.' : '';
		})();
		const mark: Promise<void> = work
			.then(
				() => {},
				() => {},
			)
			.then(() => {
				if (deleting === mark) deleting = undefined;
			});
		deleting = mark;
		return work;
	};
	const mine: Promise<string> = (removing ?? Promise.resolve(''))
		.catch(() => '')
		.then(run)
		.finally(() => removing === mine && (removing = undefined));
	return (removing = mine);
}

let timer: any;
/** Sync a moment after a change, once Steam's collections are loaded (never before: see ready.ts). */
function soon(delay = 1500) {
	if (stopped || !settingsLoaded() || !getSettings().shelf) return;
	clearTimeout(timer);
	timer = setTimeout(() => {
		whenSteamReady()
			.then((ok) => (ok && !stopped ? syncShelf() : undefined))
			.catch((e) => console.warn('[SteamGrid Artwork] collection', e));
	}, delay);
}

// ---------------------------------------------------------------- compact shelf menu
// Steam's shelf menu (the list under a shelf's title on the Library home) uses its own item class, which no
// other Library dropdown uses. Only padding and font size change, so Steam still measures and places the
// menu itself. The class is Steam's own: if an update renames it, this simply stops matching.
const CSS_ID = 'sga-shelf-css';
const COMPACT_CSS = `
.DesktopUI .mT9IdiktM58-.mT9IdiktM58- .-Q70IKhkxYU-, .mT9IdiktM58- .-Q70IKhkxYU- {
	padding: 4px 12px; font-size: 12.5px; line-height: 16px; min-height: 0;
}
.mT9IdiktM58- .-Q70IKhkxYU- > div { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
`;
let compactOn = true;
function compactTick() {
	const doc = mainWindowDoc();
	if (!doc?.head) return;
	const el = doc.getElementById(CSS_ID);
	// feature off = Steam's own menu, whatever the setting says
	const on = compactOn && !stopped;
	if (on && !el) {
		const st = doc.createElement('style');
		st.id = CSS_ID;
		st.textContent = COMPACT_CSS;
		doc.head.appendChild(st);
	} else if (!on && el) el.remove();
}
export function applyCompact(on: boolean) {
	compactOn = on;
	compactTick();
}

/** The setting is off but a collection of ours is still known (it was turned off before Steam was ready): remove it. */
function leftover() {
	const s = getSettings();
	if (stopped || !settingsLoaded() || s.shelf || !(s.shelfBy[accountId()] ?? { id: s.shelfId }).id) return;
	whenSteamReady()
		.then((ok) => (ok ? removeShelf() : undefined))
		.catch((e) => console.warn('[SteamGrid Artwork] collection', e));
}

let started = false;
let waitOff: (() => void) | undefined;
export function startShelf() {
	const restart = stopped;
	stopped = false;
	if (started && !restart) return;
	compactOn = getSettings().compactShelf;
	compactTick();
	if (!started) {
		started = true;
		onPulse(compactTick);
		onCustomChange(() => soon());
		// a key saved later: the collection waiting for it can be made now
		let hadKey = !!getKeyHint();
		onChange(() => {
			const has = !!getKeyHint();
			if (has && !hadKey) soon();
			hadKey = has;
		});
	}
	// settings unreadable at start: do the start-up sync once they can be read
	if (!settingsLoaded() && !waitOff) {
		waitOff = onChange(() => {
			if (!settingsLoaded()) return;
			waitOff?.();
			waitOff = undefined;
			leftover();
			soon(1500);
		});
	}
	leftover();
	// once at start-up, after Steam has its collections (also picks up art changed with Steam's own menu)
	soon(4000);
}

/** The whole feature is switched off: the collection goes (it is made again when the feature is turned back on,
 *  the setting itself is kept) and the shelf menu is Steam's own again. */
export function stopShelf() {
	stopped = true;
	clearTimeout(timer);
	again = false;
	applyCompact(false);
	whenSteamReady()
		.then((ok) => (ok && stopped ? removeShelf() : undefined))
		.catch((e) => console.warn('[SteamGrid Artwork] collection', e));
}
