// Fill a whole collection with SteamGridDB artwork, one game at a time, in the background.
// It keeps going if you close the settings window, can be stopped any time, and every change can be undone.
import { Kind, Settings, STEAM_KINDS } from '../shared/settings';
import { applyAsset, lastFailure, appName, assets, customKinds, customReadOk, findGame, getSettings, hasCustom, loadSettings, settingsLoaded, sortAssets, SgdbError, errorText, flushHistory, Asset, takeJob, dropJob } from './core';
import { getCollection, steamCollectionsReady, userCollections } from '../../../frontend/suite/ready';

const W = window as any;
const RUN_MAX = 8000;

export interface Progress {
	running: boolean;
	stopping: boolean;
	total: number;
	done: number;
	changed: number;
	skipped: number;
	/** SteamGridDB doesn't know the game */
	notFound: number;
	/** known, but nothing to use */
	noArt: number;
	failed: number;
	current: string;
	error: string;
	finishedAt?: number;
	stopped?: boolean;
	collection: string;
	/** this run's id (its start time): every change it made carries it, for "Undo this run" */
	run?: number;
}

let p: Progress = { running: false, stopping: false, total: 0, done: 0, changed: 0, skipped: 0, notFound: 0, noArt: 0, failed: 0, current: '', error: '', collection: '' };
let stopAsked = false;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
export const onProgress = (f: () => void) => {
	subs.add(f);
	return () => {
		subs.delete(f);
	};
};
export const progress = () => p;
export const stopBulk = () => {
	stopAsked = true;
	if (p.running) {
		p = { ...p, stopping: true };
		emit();
	}
};
/** How many games a collection has (for the "are you sure" step). */
export const countOf = (id: string) => appsOf(id).length;

export interface CollectionChoice {
	id: string;
	name: string;
	count: number;
}

function appsOf(id: string): number[] {
	const cs = W.collectionStore;
	if (!cs || !steamCollectionsReady()) return [];
	let list: any[] = [];
	try {
		const c = id === 'local' ? cs.localGamesCollection : getCollection(id);
		list = c?.allApps ?? [];
	} catch {}
	return list.map((a) => Number(a?.appid)).filter((n) => Number.isFinite(n) && n > 0);
}

/** All games, installed games and your own collections. */
export function collections(): CollectionChoice[] {
	const out: CollectionChoice[] = [];
	const add = (id: string, name: string) => {
		const n = appsOf(id).length;
		if (n) out.push({ id, name, count: n });
	};
	add('type-games', 'All games');
	add('local', 'Installed games');
	try {
		for (const c of userCollections()) if (c?.m_strId && c.m_strName) add(String(c.m_strId), String(c.m_strName));
	} catch {}
	return out;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The picture a run takes for a game and kind: animated first when asked, else SteamGridDB's best still one. */
async function bestAsset(gameId: number, kind: Kind, s: Settings): Promise<Asset | undefined> {
	let list = s.preferAnimated && s.animated && kind !== 4 ? (await assets(gameId, kind, 0, { motion: 'animated', safe: true })).list : [];
	if (!list.length) list = (await assets(gameId, kind, 0, { motion: 'static', safe: true })).list;
	return sortAssets(list, 'score')[0];
}

let autoBusy = false;
/**
 * Auto artwork for one game: SteamGridDB's best picture for every kind chosen under Whole collections → What to change,
 * custom ones included (you asked for this game). One run, so one "Undo all" takes it all back.
 * With keepCustom, or only, pictures that are already custom are left alone ("kept" says how many) and only those
 * kinds are done: the right-click menu uses them, because it changes things without showing them first.
 */
export async function autoArtwork(
	appid: number,
	opts: { keepCustom?: boolean; only?: Kind[] } = {},
): Promise<{ run: number; changed: number; failed: number; error?: string; kept?: Kind[] }> {
	const run = Date.now();
	const s0 = getSettings();
	let kinds = s0.bulkKinds.filter((k) => STEAM_KINDS.includes(k) && (!opts.only || opts.only.includes(k)));
	if (!kinds.length) return { run: 0, changed: 0, failed: 0, error: 'Pick what to change first: SteamGrid Artwork → Whole collections → What to change.' };
	let kept: Kind[] = [];
	if (opts.keepCustom) {
		// read again: a picture set with Steam's own menu since the last read is not known yet
		await customKinds(true);
		// not knowing which pictures are the user's own is no reason to replace them
		if (!customReadOk()) return { run: 0, changed: 0, failed: 0, error: "Couldn't read Steam's artwork folder, so nothing was changed." };
		kept = kinds.filter((k) => hasCustom(appid, k));
		kinds = kinds.filter((k) => !kept.includes(k));
		if (!kinds.length) return { run: 0, changed: 0, failed: 0, kept };
	}
	if (autoBusy || p.running || !takeJob('auto')) return { run: 0, changed: 0, failed: 0, error: 'Busy with another run. Try again when it is done.' };
	autoBusy = true;
	let changed = 0;
	let failed = 0;
	try {
		const s = getSettings();
		const game = await findGame(appid);
		if (!game) return { run, changed, failed, error: 'SteamGridDB has no match for this game. Open SteamGrid Artwork… and use Search.' };
		for (const k of kinds) {
			try {
				const best = await bestAsset(game.id, k, s);
				if (!best) continue;
				if (await applyAsset(appid, k, best, { quiet: true, run })) changed++;
				else {
					failed++;
					if (lastFailure() === 'history') break;
				}
			} catch (e) {
				if ((e as SgdbError).code === 'notfound') continue;
				failed++;
				if (['nokey', 'badkey', 'net'].includes(String((e as SgdbError).code))) return { run, changed, failed, error: errorText(e), kept };
			}
		}
		return { run, changed, failed, kept };
	} catch (e) {
		return { run, changed, failed, error: errorText(e), kept };
	} finally {
		await flushHistory();
		autoBusy = false;
		dropJob('auto');
	}
}

export async function runBulk(collectionId: string, kinds: Kind[]) {
	// icons are set one game at a time only (they write into Steam's own files)
	kinds = kinds.filter((k) => STEAM_KINDS.includes(k));
	if (p.running || autoBusy || !kinds.length || !takeJob('bulk')) return;
	const apps = appsOf(collectionId);
	const name = collections().find((c) => c.id === collectionId)?.name ?? 'collection';
	const run = Date.now();
	stopAsked = false;
	p = { running: true, stopping: false, total: apps.length, done: 0, changed: 0, skipped: 0, notFound: 0, noArt: 0, failed: 0, current: '', error: '', collection: name, run };
	emit();
	// nothing is changed before the run knows what it was told to leave alone
	const refuse = (error: string) => {
		p = { ...p, running: false, error, finishedAt: Date.now() };
		dropJob('bulk');
		emit();
	};
	// default settings (the file couldn't be read) have no skipped games and may not be what you chose
	if (!settingsLoaded()) await loadSettings().catch(() => undefined);
	if (!settingsLoaded()) return refuse("The settings file couldn't be read, so the run was not started.");
	const s = getSettings();
	await customKinds(true);
	// without the folder list "Leave my own artwork alone" can't tell which games have their own
	if (s.skipCustom && !customReadOk()) return refuse("Couldn't read Steam's artwork folder, so the run was not started.");
	let netFails = 0;
	// one run is kept whole in the history: past this many changes it stops (the history file must stay small enough to save)
	let applied = 0;
	const step = (o: Partial<Progress>) => {
		p = { ...p, ...o };
		emit();
	};
	// network trouble: wait, and give up after several in a row instead of marking everything "not found"
	const trouble = async (e: unknown) => {
		const code = (e as SgdbError).code;
		if (code === 'nokey' || code === 'badkey') throw e;
		if (code === 'limit') await sleep(6000);
		if (code === 'net' && ++netFails >= 5) throw e;
	};
	try {
		const skipSet = new Set(s.excluded);
		for (const appid of apps) {
			if (stopAsked) break;
			step({ current: appName(appid) });
			// left alone by your choice (Skip in collection runs)
			const todo = skipSet.has(appid) ? [] : kinds.filter((k) => !(s.skipCustom && hasCustom(appid, k)));
			if (!todo.length) {
				step({ done: p.done + 1, skipped: p.skipped + 1 });
				continue;
			}
			let game = null;
			try {
				game = await findGame(appid);
				netFails = 0;
			} catch (e) {
				await trouble(e);
				if (stopAsked) break;
				step({ done: p.done + 1, failed: p.failed + 1 });
				continue;
			}
			if (!game) {
				step({ done: p.done + 1, notFound: p.notFound + 1 });
				continue;
			}
			let changed = false;
			let bad = false;
			for (const k of todo) {
				if (stopAsked) break;
				try {
					const best = await bestAsset(game.id, k, s);
					netFails = 0;
					if (!best) continue;
					if (await applyAsset(appid, k, best, { quiet: true, run })) {
						changed = true;
						if (++applied >= RUN_MAX) {
							stopAsked = true;
							p = { ...p, error: `Stopped after ${RUN_MAX} changes, the most one run can hold.` };
						}
					} else {
						bad = true;
						// the history can't be saved: stop, so every change made stays undoable
						if (lastFailure() === 'history') {
							stopAsked = true;
							p = { ...p, error: "Stopped: the change history couldn't be saved. The changes made so far can still be undone." };
						}
					}
				} catch (e) {
					if ((e as SgdbError).code === 'notfound') continue;
					await trouble(e);
					bad = true;
				}
			}
			if (stopAsked && !changed && !bad) break; // stopped in the middle of this game: not counted
			step({ done: p.done + 1, changed: p.changed + (changed ? 1 : 0), failed: p.failed + (bad && !changed ? 1 : 0), noArt: p.noArt + (!changed && !bad ? 1 : 0) });
			// be gentle with SteamGridDB
			await sleep(200);
		}
	} catch (e) {
		p = { ...p, error: errorText(e) };
	}
	await flushHistory();
	dropJob('bulk');
	p = { ...p, running: false, stopping: false, current: '', finishedAt: Date.now(), stopped: stopAsked };
	emit();
}
