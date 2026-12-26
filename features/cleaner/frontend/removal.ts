// Follows every uninstall that was started here until Steam has really removed the game, so the page can say so.
// It lives outside the page: closing the Vaporkit window does not lose track of a removal that is still running.
import { useEffect, useState } from 'react';
import { currentLang, tr } from '../../../frontend/suite/i18n';
import { notice } from '../../../frontend/suite/notice';
import { onWebPage } from '../../../frontend/suite/pulse';
import { fmtBytes, installedIn, removeNow, showsInstalled, watchFolders } from '../shared/data';

const W = window as any;

export type Phase = 'removing' | 'slow' | 'removed' | 'kept';
export interface Job {
	appid: number;
	name: string;
	bytes: number;
	/** the library folder it is in: a folder that is gone (drive unplugged) says nothing about the game */
	folder: number;
	phase: Phase;
	at: number;
}

/** Steam normally needs seconds. After this it is "still working", and after LIMIT we say the game is still there. */
const SLOW = 25_000;
const LIMIT = 10 * 60_000;
const EVERY = 1500;

/** games missing from Steam's list the last time: gone only when the next look says so too */
let missing = new Set<number>();
let jobs: Job[] = [];
const subs = new Set<() => void>();
const set = (n: Job[]) => {
	jobs = n;
	subs.forEach((f) => f());
};
const open = (j: Job) => j.phase === 'removing' || j.phase === 'slow';

let timer: any;
let unwatch: (() => void) | undefined;
let checking = false;

function rest() {
	clearInterval(timer);
	timer = undefined;
	unwatch?.();
	unwatch = undefined;
}

async function check() {
	if (checking) return;
	checking = true;
	try {
		const there = await installedIn();
		const now = Date.now();
		let changed = false;
		let moved = false;
		const was = missing;
		missing = new Set(jobs.filter((j) => open(j) && there.get(j.folder) && !there.get(j.folder)!.has(j.appid) && !showsInstalled(j.appid)).map((j) => j.appid));
		let next: Job[] = jobs.map((j) => {
			if (!open(j)) return j;
			const phase: Phase = missing.has(j.appid) && was.has(j.appid) ? 'removed' : now - j.at > LIMIT ? 'kept' : now - j.at > SLOW ? 'slow' : 'removing';
			if (phase === j.phase) return j;
			changed = true;
			moved ||= phase === 'removed';
			return { ...j, phase };
		});
		// Steam removes several games one after another: the clock of the others starts again with each one
		if (moved) next = next.map((j) => (open(j) ? { ...j, at: now, phase: 'removing' } : j));
		if (changed) set(next);
		if (!next.some(open)) {
			rest();
			if (changed) tell();
		}
	} catch {
		// Steam did not answer this time: the next round asks again, and the limit below still ends it
		const now = Date.now();
		if (jobs.some((j) => open(j) && now - j.at > LIMIT)) {
			set(jobs.map((j) => (open(j) && now - j.at > LIMIT ? { ...j, phase: 'kept' as Phase } : j)));
			if (!jobs.some(open)) {
				rest();
				tell();
			}
		}
	} finally {
		checking = false;
	}
}

let later: any;
/** The Vaporkit window was closed meanwhile: say how it ended in the Steam window. */
function tell() {
	clearTimeout(later);
	const doc = W.g_PopupManager?.GetExistingPopup?.('SP Desktop_uid0')?.m_popup?.document as Document | undefined;
	if (!doc?.body || doc.querySelector('.slc-result')) return;
	// a store page covers the window's own page: say it as soon as something else is open
	if (onWebPage()) {
		if (jobs.length && !jobs.some(open)) later = setTimeout(tell, 2000);
		return;
	}
	const { text, bad } = summary(jobs);
	if (text) notice(doc, currentLang() === 'en' ? text : tr(text), { id: 'slc-done', bad, ms: 7000 });
	clearFinished();
}

export function summary(list: Job[]): { text: string; bad: boolean; busy: boolean } {
	const gone = list.filter((j) => j.phase === 'removed');
	const kept = list.filter((j) => j.phase === 'kept');
	const left = list.filter(open);
	const freed = fmtBytes(gone.reduce((n, j) => n + j.bytes, 0));
	if (left.length) {
		const text =
			list.length === 1
				? left[0].phase === 'slow'
					? `Steam is still removing ${left[0].name}…`
					: `Removing ${left[0].name}…`
				: `Removing games: ${gone.length} of ${list.length} done`;
		return { text, bad: false, busy: true };
	}
	if (kept.length)
		return {
			text: gone.length ? `${gone.length} of ${list.length} games removed. Still installed: ${kept.map((j) => j.name).join(', ')}` : `Still installed: ${kept.map((j) => j.name).join(', ')}`,
			bad: true,
			busy: false,
		};
	if (!gone.length) return { text: '', bad: false, busy: false };
	return { text: gone.length === 1 ? `${gone[0].name} was removed. ${freed} freed.` : `${gone.length} games were removed. ${freed} freed.`, bad: false, busy: false };
}

/** Uninstalls these games (already confirmed) and follows them. False = Steam can't be asked. */
export function startRemoval(games: { appid: number; name: string; bytes: number; folder: number }[]): boolean {
	if (!games.length || !removeNow(games.map((g) => g.appid))) return false;
	const at = Date.now();
	const ids = new Set(games.map((g) => g.appid));
	// a finished round makes room for the new one; one that still runs is added to
	const old = jobs.some(open) ? jobs.filter((j) => !ids.has(j.appid)) : [];
	set([...old, ...games.map((g) => ({ ...g, phase: 'removing' as Phase, at }))]);
	if (!timer) {
		timer = setInterval(check, EVERY);
		unwatch = watchFolders(check);
	}
	return true;
}

export const clearFinished = () => set(jobs.filter(open));

export function useJobs(): Job[] {
	const [, again] = useState(0);
	useEffect(() => {
		const f = () => again((n) => n + 1);
		subs.add(f);
		f();
		return () => void subs.delete(f);
	}, []);
	return jobs;
}
