// Game lengths (HowLongToBeat main story) for sorting the backlog by length.
// Asked for only while a length sort is shown, one game at a time with a gap, at most 150 per session
// unless asked for more, and kept in hltb.json so the next time the list opens it needs no requests. The network and file parts are passed in, so this file
// has no Steam or Millennium code and is tested offline with node.

export interface LenEntry {
	/** main story minutes; 0 = HowLongToBeat has no time for this game */
	m: number;
	/** when it was looked up (ms) */
	t: number;
}

export interface LengthIO {
	/** the saved cache ("" or undefined when there is none); throw when the file exists but can't be read */
	read(): Promise<unknown>;
	write(json: string): Promise<unknown>;
	/** main story minutes, null when the game has no time; throws when the lookup failed (not cached then).
	 *  An error with `retryAfter` (seconds) pauses all lookups that long. */
	fetch(appid: number): Promise<number | null>;
	now(): number;
}

export interface LengthOptions {
	/** wait between two lookups (one at a time, so the service never sees a burst) */
	gapMs: number;
	/** lookups per session before the list asks "Load more lengths" */
	sessionCap: number;
	/** keep a found time this long */
	foundDays: number;
	/** look again for a game without a time after this long */
	noneDays: number;
	/** this many failures in a row pause lookups (the service is down or refusing) */
	maxFails: number;
	pauseMs: number;
	/** longest Retry-After honoured */
	maxRetryAfterMs: number;
	saveDelayMs: number;
	/** most games kept in the file */
	maxEntries: number;
}

const DAY = 86400000;
export const DEFAULT_LENGTH_OPTIONS: LengthOptions = {
	gapMs: 400,
	sessionCap: 150,
	foundDays: 30,
	noneDays: 7,
	maxFails: 5,
	pauseMs: 300000,
	maxRetryAfterMs: 600000,
	saveDelayMs: 2000,
	maxEntries: 5000,
};

export function normalizeLengths(raw: unknown, maxEntries = DEFAULT_LENGTH_OPTIONS.maxEntries): Record<string, LenEntry> {
	let r: any = raw;
	if (typeof r === 'string') {
		try {
			r = r ? JSON.parse(r) : {};
		} catch {
			r = {};
		}
	}
	const games = r && typeof r === 'object' ? (r.games && typeof r.games === 'object' ? r.games : r) : {};
	const list: [string, LenEntry][] = [];
	for (const k of Object.keys(games)) {
		const e = games[k];
		const m = Number(e?.m);
		const t = Number(e?.t);
		if (!/^\d{1,10}$/.test(k) || !Number.isFinite(m) || m < 0 || m > 1e6 || !Number.isFinite(t) || t <= 0) continue;
		list.push([k, { m: Math.round(m), t }]);
	}
	// too many: keep the newest
	if (list.length > maxEntries) list.sort((a, b) => b[1].t - a[1].t).length = maxEntries;
	return Object.fromEntries(list);
}

export function createLengths(io: LengthIO, opts: Partial<LengthOptions> = {}) {
	const o = { ...DEFAULT_LENGTH_OPTIONS, ...opts };
	let cache: Record<string, LenEntry> = {};
	let loading: Promise<void> | undefined;
	/** the saved file exists but could not be read: never overwrite it this session */
	let readFailed = false;
	const queue: number[] = [];
	const queued = new Set<number>();
	let running = false;
	let budget = o.sessionCap;
	let fails = 0;
	let pausedUntil = 0;
	let resumeTimer: any;
	let saveTimer: any;
	/** stop() was called and no want() since: a lookup that answers "wait" then does not queue itself again */
	let stopped = false;
	let wantSeq = 0;
	const listeners = new Set<() => void>();
	const emit = () =>
		listeners.forEach((l) => {
			try {
				l();
			} catch {}
		});
	const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

	const fresh = (e: LenEntry | undefined) => !!e && io.now() - e.t < (e.m > 0 ? o.foundDays : o.noneDays) * DAY;

	function load() {
		return (loading ??= io
			.read()
			.then((raw) => {
				// damaged JSON is read as empty, so the next save replaces it (it is only a cache)
				// lookups that finished while the file was read are newer: keep them
				cache = { ...normalizeLengths(raw, o.maxEntries), ...cache };
			})
			.catch(() => {
				readFailed = true;
			})
			.then(emit));
	}

	function saveSoon() {
		if (readFailed) return;
		clearTimeout(saveTimer);
		saveTimer = setTimeout(() => {
			cache = normalizeLengths(cache, o.maxEntries);
			io.write(JSON.stringify({ v: 1, games: cache })).catch(() => {});
		}, o.saveDelayMs);
	}

	/** Pause, then carry on by itself (and tell the list, so it redraws without any click). */
	function pause(ms: number) {
		pausedUntil = io.now() + ms;
		clearTimeout(resumeTimer);
		resumeTimer = setTimeout(() => {
			pausedUntil = 0;
			emit();
			run();
		}, ms);
		emit();
	}

	/** One lookup at a time, with a gap between them. */
	async function run() {
		if (running) return;
		running = true;
		try {
			while (queue.length && budget > 0 && io.now() >= pausedUntil) {
				const id = queue.shift()!;
				budget--;
				try {
					const m = await io.fetch(id);
					fails = 0;
					cache[String(id)] = { m: m && m > 0 ? Math.round(m) : 0, t: io.now() };
					saveSoon();
				} catch (e: any) {
					const ra = Number(e?.retryAfter);
					if (ra > 0) {
						fails = 0;
						// asked to wait: try this game again after the pause (unless the list was closed meanwhile)
						if (!stopped) queue.unshift(id);
						budget++;
						pause(Math.min(ra * 1000, o.maxRetryAfterMs));
					} else if (++fails >= o.maxFails) {
						fails = 0;
						pause(o.pauseMs);
					}
				}
				if (queue[0] !== id) queued.delete(id);
				emit();
				if (queue.length && budget > 0 && io.now() >= pausedUntil) await sleep(o.gapMs);
			}
		} finally {
			running = false;
		}
		emit();
	}

	return {
		/** minutes; null = no time on HowLongToBeat; undefined = not known (yet) */
		get(appid: number): number | null | undefined {
			const e = cache[String(appid)];
			return e ? (e.m > 0 ? e.m : null) : undefined;
		},
		/** Look up these games (in this order) if they are not known or are out of date. Replaces what was waiting. */
		want(appids: number[]) {
			// remember the order now: a stop() (or a newer want()) while the cache is still loading wins
			stopped = false;
			const mine = ++wantSeq;
			return load().then(() => {
				if (stopped || mine !== wantSeq) return;
				queue.splice(0).forEach((id) => queued.delete(id));
				for (const id of appids) {
					if (!(id > 0) || queued.has(id) || fresh(cache[String(id)])) continue;
					queued.add(id);
					queue.push(id);
				}
				emit();
				run();
			});
		},
		/** Stop looking up (page closed or window hidden). What is waiting is dropped; the next want() starts again. */
		stop() {
			stopped = true;
			queue.splice(0).forEach((id) => queued.delete(id));
			emit();
		},
		/** Allow another batch of lookups this session. */
		more() {
			budget += o.sessionCap;
			emit();
			run();
		},
		/** games still waiting (or being looked up) */
		pending: () => queued.size,
		/** the session's lookups are used up while games still wait */
		capped: () => budget <= 0 && queue.length > 0 && !running,
		paused: () => io.now() < pausedUntil,
		ready: () => load(),
		subscribe(l: () => void) {
			listeners.add(l);
			return () => listeners.delete(l);
		},
	};
}

export type Lengths = ReturnType<typeof createLengths>;
