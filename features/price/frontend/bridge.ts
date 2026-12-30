/**
 * Store pages hand every backend call to the client (see shared/net.ts): a backend call still running when
 * the page is left makes Millennium hold the next page for ~30 s, a client call doesn't.
 * The client must answer at once (calling the backend while Millennium waits for this answer locks both
 * up), so the page starts a job here and then picks up the answer with sphTake. Answers are JSON
 * { v } or { err }, so the page gets the same value the backend would have given it.
 * Kept apart from the Price History settings page so the suite can export it without loading that page.
 */
import { engineActive } from '../../../frontend/suite/state';
import { current as tweaks } from '../../tweaks/shared/settings';
import { backendCall, PAGE_CALLS } from '../shared/net';

/** The picture saver only listens to whoever knows this key (backend/tweaks.lua). Kept in Steam's own storage, which web pages can't read. */
const PICTURE_KEY = 'sayedlabs.libraryTweaks.key';
let key = '';
let keySent = false;
export async function sendPictureKey() {
	try {
		key = localStorage.getItem(PICTURE_KEY) ?? '';
		if (key.length < 32) {
			key = Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(16).padStart(2, '0')).join('');
			localStorage.setItem(PICTURE_KEY, key);
		}
		await backend.twPictureKey(key);
		keySent = true;
	} catch {}
}

const saves: number[] = [];
let saving = false;
/** Any script on a Steam page could ask for this one, and it writes to the disk: only while its switch is on, one at a time, 20 in five minutes. */
async function savePicture(url: unknown) {
	while (saves.length && Date.now() - saves[0] > 300000) saves.shift();
	if (!engineActive('tweaks') || !tweaks().saveShots || saving || saves.length >= 20) return { error: 'not now' };
	saves.push(Date.now());
	saving = true;
	try {
		if (!keySent) await sendPictureKey();
		return await backend.twSavePicture(String(url ?? ''), key);
	} finally {
		saving = false;
	}
}

/**
 * What a page may ask for by name. Any script on a Steam page can call sphStart, so it gets only the files and
 * the IsThereAnyDeal questions our own page code uses: never play history, prices paid, or data the client draws.
 */
const FILES: Record<string, readonly string[]> = {
	dataGet: ['store_country', 'library', 'wishlist_state', 'spending', 'wishlist_ids'],
	dataSet: ['store_country', 'spending', 'wishlist_ids'],
	dataRead: ['wishlist_targets', 'my_ratings'],
	dataWrite: ['wishlist_targets', 'my_ratings'],
	ptiRead: ['settings', 'country'],
	ptiWrite: ['country', 'purchases'],
};
const ITAD = /^\/(games\/(lookup\/v1|overview\/v2|history\/v2|info\/v2|prices\/v3)|lookup\/id\/shop\/\d+\/v1)$/;
function pageMay(name: string, args: unknown[]): boolean {
	if (!(PAGE_CALLS as readonly string[]).includes(name)) return false;
	if (FILES[name]) return FILES[name].includes(args[0] as string);
	if (name === 'itadFetch') return ITAD.test(String(args[0])) && (args[2] === 'GET' || args[2] === 'POST');
	return true;
}

const jobs = new Map<number, string | null>();
let nextJob = Date.now() % 1e9; // a page still polling after a client reload can't get someone else's answer
export function sphStart(name: string, argsJson: string): string {
	let args: unknown[] = [];
	try {
		args = JSON.parse(argsJson);
	} catch {}
	if (!Array.isArray(args) || args.length > 6) args = [];
	if (!pageMay(name, args)) return '';
	const id = nextJob++;
	jobs.set(id, null);
	setTimeout(async () => {
		let out: string;
		try {
			out = JSON.stringify({ v: (await (name === 'twSavePicture' ? savePicture(args[0]) : backendCall(name, args))) ?? null });
		} catch (e: any) {
			out = JSON.stringify({ err: String(e?.message ?? e) });
		}
		if (jobs.has(id)) jobs.set(id, out);
	}, 0);
	setTimeout(() => jobs.delete(id), 90000); // never taken (page left) or never answered: forget it
	return String(id);
}
/** '' = not ready yet, '?' = no such job, else the JSON answer (handed out once). */
export function sphTake(id: string): string {
	const n = Number(id);
	if (!jobs.has(n)) return '?';
	const v = jobs.get(n);
	if (v == null) return '';
	jobs.delete(n);
	return v;
}
