// The Price History settings, kept once in the Steam window's memory, so the suite's on/off switches
// and the settings pages always work on the same copy (no page can save an old copy over a newer one).
import { useEffect, useState } from 'react';
import { normalizeSettings, Settings } from '../shared/settings';

let cur: Settings | undefined;
/** the file was really read (or there is none yet): only then may anything be saved */
let loaded = false;
/** whether a file existed when it was read */
let hadFile = false;
let loading: Promise<Settings> | undefined;
let timer: any;
/** bumped by every change, so a read that started before a change can't undo it */
let rev = 0;
const subs = new Set<(s: Settings) => void>();

export const priceLoaded = () => loaded;
export const priceFileExisted = () => hadFile;

/** Read the file again (force) or hand back the copy in memory. */
export function loadPrice(force = false): Promise<Settings> {
	if (cur && loaded && !force && !loading) return Promise.resolve(cur);
	if (loading && !force) return loading;
	const startRev = rev;
	const p = (async (): Promise<Settings> => {
		let s: Settings | undefined;
		for (let i = 0; i < 3 && !s; i++) {
			try {
				const raw = await backend.getPriceSettings();
				if (raw === '') {
					hadFile = false;
					s = normalizeSettings(undefined);
				} else if (typeof raw === 'string' && raw !== 'ERR') {
					s = normalizeSettings(JSON.parse(raw));
					hadFile = true;
				} else if (raw && typeof raw === 'object') {
					// Millennium hands JSON text back already parsed
					s = normalizeSettings(raw);
					hadFile = true;
				}
			} catch {}
			if (!s) await new Promise((r) => setTimeout(r, 1000));
		}
		if (s && rev === startRev && !timer) {
			cur = s;
			loaded = true;
			subs.forEach((f) => f(s!));
		} else if (s && !cur) {
			cur = s;
			loaded = true;
		}
		// could not be read: show defaults, but saving stays off (see setPrice)
		if (!cur) cur = normalizeSettings(undefined);
		if (loading === p) loading = undefined;
		return cur;
	})();
	loading = p;
	return p;
}

export const currentPrice = () => cur;

/** Told about every change (and the first read). Returns the function that stops it. */
export function onPrice(f: (s: Settings) => void): () => void {
	subs.add(f);
	return () => void subs.delete(f);
}

/** Change the settings now; they are written to disk 0.4 s later (one write for quick changes in a row). */
export function setPrice(n: Settings, onSaved?: () => void, onFailed?: () => void) {
	rev++;
	cur = n;
	subs.forEach((f) => f(n));
	clearTimeout(timer);
	timer = setTimeout(() => {
		timer = undefined;
		if (!loaded) return; // the saved file couldn't be read: never write defaults over it
		backend
			.setPriceSettings(JSON.stringify(normalizeSettings(cur)))
			.then((ok) => {
				if (ok !== true) return onFailed?.(); // not written: the change is only in memory
				hadFile = true;
				window.dispatchEvent(new Event('sph-settings'));
				onSaved?.();
			})
			.catch(() => onFailed?.());
	}, 400);
}

/** Write a pending change right away (before Steam restarts). */
export async function flushPrice() {
	if (!timer || !cur) return;
	clearTimeout(timer);
	timer = undefined;
	if (!loaded) return;
	const ok = await backend.setPriceSettings(JSON.stringify(normalizeSettings(cur))).catch(() => false);
	if (ok !== true) return;
	hadFile = true;
	window.dispatchEvent(new Event('sph-settings'));
}

export function usePrice(): Settings | undefined {
	const [s, setS] = useState<Settings | undefined>(cur);
	useEffect(() => {
		subs.add(setS);
		loadPrice().then(setS);
		return () => {
			subs.delete(setS);
		};
	}, []);
	return s;
}
