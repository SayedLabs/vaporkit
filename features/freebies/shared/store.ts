// Free to Keep Games: settings and the list of what was found. Kept in Steam's own browser storage (no file, no
// backend work), like Player Count. Both are kept per Steam account: what one account chose
// or claimed says nothing about another one on the same PC.

export interface Settings {
	/** tell = show a notice, the user presses Claim; claim = add to the account by itself (Steam's agreement forbids
	 *  automation, so this is never the default and its risk is written next to it) */
	mode: 'claim' | 'tell';
	/** hours between two looks at the store */
	hours: number;
	/** also DLC, only for games the account owns */
	dlc: boolean;
	/** the notice in the corner of the Steam window */
	toast: boolean;
}

export const HOURS = [3, 6, 12, 24];
export const DEFAULTS: Settings = { mode: 'tell', hours: 6, dlc: false, toast: true };

/** claimed: added by Vaporkit · owned: on the account some other way · found: waits for the user's Claim ·
 *  pending: Steam accepted the claim, but does not list it as owned yet · failed: Steam refused */
export type Status = 'claimed' | 'owned' | 'found' | 'pending' | 'failed';

export interface Item {
	appid: number;
	subid: number;
	name: string;
	dlc: boolean;
	was: string;
	status: Status;
	/** when it was first seen, or claimed (ms) */
	at: number;
	/** still on offer at the last check */
	live: boolean;
	/** a DLC not looked at because DLC is switched off: not news when it is switched on again */
	off?: boolean;
	/** why it failed, for the list */
	why?: string;
	tries?: number;
	/** the user still has to be told */
	tell?: boolean;
	/** in how many Steam sessions the notice about it was shown without a click */
	shown?: number;
}

/** Can be claimed now: on offer, and not on the account (a claim Steam accepted gets 10 minutes to show up). */
export const claimable = (i: Item) => i.live && (i.status === 'found' || i.status === 'failed' || (i.status === 'pending' && Date.now() - i.at > 600000));

export interface Log {
	/** the last check that worked (ms) */
	at: number;
	items: Item[];
}

const S_KEY = 'sayedlabs.freebies.settings.';
const L_KEY = 'sayedlabs.freebies.log.';
const MAX = 100;

const read = (key: string): any => {
	try {
		return JSON.parse(window.localStorage.getItem(key) || 'null');
	} catch {
		return undefined;
	}
};
const write = (key: string, v: unknown) => {
	try {
		window.localStorage.setItem(key, JSON.stringify(v));
	} catch {}
};

const subs = new Set<() => void>();
export const emit = () => subs.forEach((f) => f());
/** Told about every change of the settings, the list or the check's progress. */
export function onStore(f: () => void) {
	subs.add(f);
	return () => {
		subs.delete(f);
	};
}

export function normalize(r: any): Settings {
	return {
		mode: r?.mode === 'claim' ? 'claim' : 'tell',
		hours: HOURS.includes(r?.hours) ? r.hours : DEFAULTS.hours,
		dlc: r?.dlc === true,
		toast: r?.toast !== false,
	};
}

/** The Steam account in use ('' while nobody is signed in). */
export const steamId = (): string => String((window as any).App?.m_CurrentUser?.strSteamID ?? '');

let cur: { user: string; v: Settings } | undefined;
export function settings(): Settings {
	const user = steamId();
	if (!user) return { ...DEFAULTS };
	if (cur?.user !== user) cur = { user, v: normalize(read(S_KEY + user)) };
	return cur.v;
}
export function saveSettings(s: Settings) {
	const user = steamId();
	if (!user) return;
	cur = { user, v: normalize(s) };
	write(S_KEY + user, cur.v);
	emit();
}

const STATUSES: Status[] = ['claimed', 'owned', 'found', 'pending', 'failed'];
export function normalizeLog(r: any): Log {
	const items = (Array.isArray(r?.items) ? r.items : []).filter(
		(i: any) => i && Number.isInteger(i.appid) && Number.isInteger(i.subid) && typeof i.name === 'string' && STATUSES.includes(i.status) && Number.isFinite(i.at),
	);
	return { at: Number(r?.at) || 0, items };
}

let log: { user: string; v: Log } | undefined;
export function getLog(user: string): Log {
	if (log?.user !== user) log = { user, v: normalizeLog(read(L_KEY + user)) };
	return log.v;
}
/** Change some entries of the list. */
export function mapLog(user: string, f: (i: Item) => Item) {
	const l = getLog(user);
	saveLog(user, { ...l, items: l.items.map(f) });
}
export function saveLog(user: string, v: Log) {
	// newest first; what is still on offer is never dropped
	const items = [...v.items].sort((a, b) => b.at - a.at);
	const keep = items.filter((i, n) => n < MAX || i.live);
	log = { user, v: { at: v.at, items: keep } };
	write(L_KEY + user, log.v);
	emit();
}
