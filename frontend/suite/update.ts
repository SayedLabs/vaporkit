// New versions of Vaporkit: asks GitHub once a day, says so once it is out, and installs it when you press Update.
//
// Only the question is asked here (one small request that says nothing about you). The download, its check and the swap
// of the plugin file are the backend's (backend/update.lua). Steam uses the new file from its next start on.
import { mainWindowDoc, onPulse, onWebPage } from './pulse';
import { notice } from './notice';
import { onChange, suiteSettings } from './state';
import { VERSION } from './version';

const LATEST = 'https://api.github.com/repos/SayedLabs/vaporkit/releases/latest';
const PAGE = 'https://github.com/SayedLabs/vaporkit/releases/latest';
const KEY = 'sayedlabs.vaporkit.update';
const DAY = 24 * 3600 * 1000;
const HOUR = 3600 * 1000;
const FIRST = 2 * 60 * 1000; // well past Steam's own start
/** Nobody pressed it: the notice comes back in the next Steam sessions, this many times in all per version. */
const SESSIONS = 3;

interface Saved {
	/** when GitHub last answered */
	at: number;
	/** the newest release it named ('' = none) */
	latest: string;
	/** the version the notice was about, and how often it was shown */
	told: string;
	shown: number;
}

/** net, none, bad, file and write come from backend/update.lua */
export type UpdateError = 'net' | 'none' | 'bad' | 'file' | 'write';
export interface UpdateState {
	busy?: 'check' | 'install';
	/** the newer version that is out */
	latest?: string;
	/** installed, and used from Steam's next start on */
	ready?: string;
	error?: UpdateError;
	/** GitHub answered at least once: "you have the newest version" is known, not assumed */
	known: boolean;
}

/** The numbers of "v1.5.4" or "1.5.4"; undefined for anything else. */
export const numbers = (v: unknown) => /^v?(\d+)\.(\d+)\.(\d+)$/.exec(String(v ?? ''))?.slice(1).map(Number);
export function isNewer(a: string, than: string): boolean {
	const [x, y] = [numbers(a), numbers(than)];
	if (!x || !y) return false;
	const i = x.findIndex((n, k) => n !== y[k]);
	return i >= 0 && x[i] > y[i];
}

function load(): Saved {
	let r: any;
	try {
		r = JSON.parse(window.localStorage.getItem(KEY) || 'null');
	} catch {}
	return { at: Number(r?.at) || 0, latest: numbers(r?.latest) ? r.latest : '', told: String(r?.told ?? ''), shown: Number(r?.shown) || 0 };
}
let saved = load();
function save(p: Partial<Saved>) {
	saved = { ...saved, ...p };
	try {
		window.localStorage.setItem(KEY, JSON.stringify(saved));
	} catch {}
}

let st: Pick<UpdateState, 'busy' | 'ready' | 'error'> = {};
const subs = new Set<() => void>();
const set = (n: typeof st) => {
	st = n;
	subs.forEach((f) => f());
};
export const onUpdate = (f: () => void) => {
	subs.add(f);
	return () => {
		subs.delete(f);
	};
};
export const updateState = (): UpdateState => ({ ...st, known: saved.at > 0, latest: isNewer(saved.latest, VERSION) ? saved.latest : undefined });

/** The page of the newest release, in your web browser. */
export const openReleasePage = () => (window as any).SteamClient?.URL?.ExecuteSteamURL?.(`steam://openurl_external/${PAGE}`);

/** The version of the newest release; '' when there is none with a plugin file; undefined when GitHub gave no answer. */
async function ask(): Promise<string | undefined> {
	const c = new AbortController();
	const t = setTimeout(() => c.abort(), 15000);
	try {
		const r = await fetch(LATEST, { signal: c.signal, credentials: 'omit', cache: 'no-cache', headers: { Accept: 'application/json' } });
		if (r.status === 404) return '';
		if (!r.ok) return undefined;
		const j = await r.json();
		// a release whose file is still being uploaded is not there yet
		const file = Array.isArray(j?.assets) && j.assets.some((a: any) => a?.name === 'vaporkit.star' && a.state === 'uploaded');
		return file && numbers(j.tag_name) ? String(j.tag_name).replace(/^v/, '') : '';
	} catch {
		return undefined;
	} finally {
		clearTimeout(t);
	}
}

/** byHand: "Check now" was pressed, so a failure is said. */
export async function checkUpdate(byHand = false): Promise<void> {
	if (st.busy || st.ready) return;
	set({ busy: 'check' });
	const v = await ask();
	if (v !== undefined) save({ at: Date.now(), latest: v });
	set({ error: v === undefined && byHand ? 'net' : undefined });
}

const answer = (v: unknown): { version?: string; error?: UpdateError } | undefined => {
	// (Millennium can hand JSON text back already parsed)
	if (v && typeof v === 'object') return v;
	try {
		return JSON.parse(String(v)) || undefined;
	} catch {
		return undefined;
	}
};

export async function installUpdate(): Promise<void> {
	if (st.busy || st.ready) return;
	set({ busy: 'install' });
	let r = answer(await backend.vkUpdate().catch(() => undefined));
	// Millennium waits 30 seconds for an answer; the download goes on after that, and this question waits behind it
	for (let i = 0; i < 5 && !r; i++) r = answer(await backend.vkUpdated().catch(() => undefined));
	if (r?.version) set({ ready: r.version });
	else {
		// the release was taken back
		if (r?.error === 'none') save({ latest: '' });
		set({ error: r?.error ?? 'write' });
	}
}

const wanted = () => suiteSettings()?.updates !== false;

let stopWait: (() => void) | undefined;
let toldNow = false;
/** The notice at the bottom of Steam, once the window is really looked at. */
function tell(open: () => void) {
	if (stopWait || toldNow) return;
	const due = () => {
		const { latest, busy, ready } = updateState();
		if (!latest || busy || ready || !wanted()) return undefined;
		return saved.told === latest && saved.shown >= SESSIONS ? undefined : latest;
	};
	if (!due()) return;
	const done = () => {
		stopWait?.();
		stopWait = undefined;
	};
	stopWait = onPulse(() => {
		const v = due();
		if (!v) return done();
		const doc = mainWindowDoc();
		// a store or community page is drawn over it, and Vaporkit's own window says it already
		if (!doc?.body || doc.visibilityState !== 'visible' || onWebPage() || doc.getElementById('sls-back')) return;
		done();
		toldNow = true;
		save({ told: v, shown: saved.told === v ? saved.shown + 1 : 1 });
		notice(doc, `Vaporkit ${v} is out.`, {
			id: 'sls-upd',
			ms: 20000,
			action: {
				label: 'Update',
				run: () => {
					open();
					void installUpdate();
				},
			},
		});
	});
}

/** open: shows Vaporkit's window, where the update can be followed. */
export function startUpdates(open: () => void) {
	const look = async () => {
		if (!wanted()) return;
		if (Math.abs(Date.now() - saved.at) >= DAY) await checkUpdate();
		tell(open);
	};
	setTimeout(() => {
		void look();
		setInterval(look, HOUR);
		// switched on: look now, not in an hour
		let was = wanted();
		onChange(() => {
			if (wanted() && !was) void look();
			was = wanted();
		});
	}, FIRST);
}
