// Notices when Steam stopped (hung or was closed by force) right after Vaporkit did something, so the next start can
// leave that feature out and say so, whatever caused it: Vaporkit, a theme or another plugin.
//
// Two marks in localStorage: "the start is not over yet" and "this feature was used a moment ago". Both are taken away
// again a moment later. A window that hangs never gets to that, so a mark that is still there tells what happened.
const KEY = 'sayedlabs.vaporkit.guard';
/** how long Vaporkit's own start counts as "the start" */
const START = 45000;
/** a click that hangs Steam does so at once (work that starts later marks itself, see guardHold) */
const USED = 3000;
/** a start cut short once can be anything (a PC that was turned off); twice in a row is a pattern */
const STARTS = 2;

interface Marks {
	/** starts in a row that did not get past START */
	starts?: number;
	/** the feature used last (a key of FEATS) */
	used?: string;
}
let marks: Marks = {};

function write() {
	try {
		if (marks.starts || marks.used) window.localStorage.setItem(KEY, JSON.stringify(marks));
		else window.localStorage.removeItem(KEY);
	} catch {}
}

export interface Before {
	/** Steam stopped during Vaporkit's start, more than once in a row */
	atStart: boolean;
	/** Steam stopped right after this feature was used */
	used?: string;
}

/** Call once at start: what happened last time. */
export function guardStart(): Before {
	let r: any;
	try {
		r = JSON.parse(window.localStorage.getItem(KEY) || 'null');
	} catch {}
	const starts = Number(r?.starts) || 0;
	const atStart = starts >= STARTS;
	marks = { starts: atStart ? 0 : starts + 1 };
	write();
	setTimeout(() => {
		marks = { ...marks, starts: 0 };
		write();
	}, START);
	// Steam closes or loads its pages again: that is no hang
	window.addEventListener('pagehide', guardClear);
	try {
		(window as any).SteamClient?.User?.RegisterForShutdownStart?.(guardClear);
	} catch {}
	return { atStart, used: typeof r?.used === 'string' ? r.used : undefined };
}

let timer: any;
/** This feature is being used right now. */
export function guardUse(key: string) {
	marks = { ...marks, used: key };
	write();
	clearTimeout(timer);
	timer = setTimeout(() => {
		marks = { ...marks, used: undefined };
		write();
	}, USED);
}

/** Work of this feature that runs later than the click that caused it: marked until it is over. */
export async function guardHold<T>(key: string, work: () => Promise<T>): Promise<T> {
	guardUse(key);
	clearTimeout(timer);
	try {
		return await work();
	} finally {
		guardUse(key);
	}
}

export function guardClear() {
	clearTimeout(timer);
	marks = {};
	write();
}
