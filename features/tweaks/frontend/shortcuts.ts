// Non-Steam games shown as not installed: all of them, or only those whose program is gone.
// Nothing is written to Steam's files: only what the Library shows until Steam restarts.
import { current, Shortcuts } from '../shared/settings';

const W = window as any;
const EVERY = 30000; // Steam can put "installed" back (after a launch, for example): looked at this often
const AGAIN = 30 * 60000; // programs are looked for again this often (removed or put back meanwhile)

/** games shown as not installed */
const hide = new Set<number>();
/** games we really changed, so switching off puts exactly those back */
const marked = new Set<number>();
let mode: Shortcuts = 'off';
let ids = '';
let checkedAt = 0;
let lookedAt = 0;
let run = 0;
let busy = false;
/** how often a program Steam hadn't told yet may still be asked for a minute later */
let retries = 3;

const app = (id: number) => W.appStore?.GetAppOverviewByAppID?.(id)?.per_client_data?.[0];

function apply() {
	for (const id of hide) {
		const d = app(id);
		if (!d || d.installed === false) continue;
		d.installed = false;
		marked.add(id);
	}
}

export function restoreShortcuts() {
	run++;
	for (const id of marked) {
		const d = app(id);
		if (d) d.installed = true;
	}
	marked.clear();
	hide.clear();
	mode = 'off';
	ids = '';
	retries = 3;
	checkedAt = 0;
	lookedAt = 0;
}

const soon = (p: unknown) => Promise.race([p, new Promise((r) => setTimeout(r, 3000))]);

async function findGone(all: number[]): Promise<void> {
	const mine = run;
	const files: { id: number; path: string }[] = [];
	let missed = false;
	for (const id of all) {
		const known = () => String(W.appDetailsStore?.GetAppDetails?.(id)?.strShortcutExe ?? '').trim();
		let exe = known();
		if (!exe) {
			try {
				await soon(W.appDetailsStore?.RequestAppDetails?.(id));
			} catch {}
			if (mine !== run) return;
			exe = known();
		}
		// "C:\Games\a.exe" -flag, or the bare path
		const path = exe.startsWith('"') ? exe.slice(1).split('"')[0] : exe;
		if (!path) missed = true;
		// a store address or a bare name like "cmd" can't be checked: left as it is. Neither can a path with letters
		// beyond English: Millennium's file check says those are missing even when they are there
		else if (/^([a-z]:[\\/]|\/)/i.test(path) && /^[\x20-\x7e]+$/.test(path)) files.push({ id, path });
	}
	let gone: unknown = [];
	if (files.length) {
		const raw: unknown = await backend.twMissing(JSON.stringify(files.map((f) => f.path))).catch(() => '');
		if (mine !== run) return;
		try {
			// Millennium may hand the list over already read
			gone = Array.isArray(raw) ? raw : JSON.parse(String(raw));
		} catch {
			gone = undefined;
		}
	}
	// no answer: mark nothing, and ask again next time
	if (!Array.isArray(gone)) {
		if (retries-- > 0) checkedAt = Date.now() - AGAIN + 60000;
		return;
	}
	const bad = new Set(gone.map((i) => files[Number(i)]?.id));
	for (const f of files) {
		if (bad.has(f.id)) hide.add(f.id);
		// the program is back
		else if (hide.delete(f.id) && marked.delete(f.id)) {
			const d = app(f.id);
			if (d) d.installed = true;
		}
	}
	// details Steam hadn't loaded yet: again in a minute, a few times
	if (missed && retries-- > 0) checkedAt = Date.now() - AGAIN + 60000;
	apply();
}

export async function tickShortcuts() {
	const want = current().shortcuts;
	if (want !== mode) {
		restoreShortcuts();
		mode = want;
	}
	if (mode === 'off' || Date.now() - lookedAt < EVERY) return;
	const all: any[] = W.appStore?.allApps ?? [];
	if (!all.length) return;
	lookedAt = Date.now();
	const now: number[] = all.filter((a) => a?.BIsShortcut?.()).map((a) => a.appid);
	if (now.join() !== ids) {
		ids = now.join();
		retries = 3;
		checkedAt = 0;
		if (mode === 'all') now.forEach((id) => hide.add(id));
	}
	apply();
	if (mode !== 'missing' || !now.length || busy || Date.now() - checkedAt < AGAIN) return;
	checkedAt = Date.now();
	busy = true;
	try {
		await findGone(now);
	} finally {
		busy = false;
	}
}
