// Free to Keep Games: looks at the store every few hours for paid games that are free to keep, and adds them to the account
// when the user presses Claim (or by itself, only if the user chose that).
//
// Light on purpose: a check is one small search request. Only when that shows something new are the product's
// details, the list of owned games and the claim itself asked for. Everything is a plain request from the Steam
// client to store.steampowered.com, the same ones Steam's own store pages make: no backend work, no page is opened,
// and nothing is sent anywhere else.
import { ChromeDevToolsProtocol } from 'millennium';
import { isOffline, OFFLINE, onBackOnline } from '../../../frontend/suite/online';
import { Answer, Offer, Owned, parseAnswer, parseDetails, parseOwned, parseSearch, Row } from '../shared/offers';
import { claimable, emit, getLog, Item, mapLog, saveLog, settings, Status, steamId } from '../shared/store';
import { showNotice, stopNotice } from './toast';

const STORE = 'https://store.steampowered.com';
const FIRST = 90 * 1000; // well past Steam's own start
const RETRY = 30 * 60 * 1000;
const LIMITED = 2 * 3600 * 1000; // Steam said "too many": leave it alone for a while
const MAX_CLAIMS = 10; // in one check
const MAX_TRIES = 5; // for one product, then only by hand

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** A problem that is told to the user in these words. */
class Problem extends Error {}
class SlowDown extends Problem {}
const SIGN_IN = 'Steam is not signed in to its store yet. Open the Store once, then check again.';

async function ask(path: string, init: RequestInit = {}): Promise<{ status: number; body: string }> {
	if (isOffline()) throw new Problem(OFFLINE);
	const c = new AbortController();
	const t = setTimeout(() => c.abort(), 20000);
	try {
		// no-store: Steam lets the list of owned games be reused for an hour, which would hide a fresh claim
		const r = await fetch(STORE + path, { cache: 'no-store', credentials: 'omit', ...init, signal: c.signal });
		return { status: r.status, body: await r.text() };
	} catch {
		throw new Problem('The Steam store could not be reached.');
	} finally {
		clearTimeout(t);
	}
}

async function askJson(path: string, init?: RequestInit): Promise<any> {
	const r = await ask(path, init);
	if (r.status === 429) {
		notBefore = Date.now() + RETRY;
		throw new SlowDown('Steam asked to slow down.');
	}
	try {
		return JSON.parse(r.body);
	} catch {
		throw new Problem(`The Steam store gave no usable answer (${r.status}).`);
	}
}

/** Games (998) and, when wanted, DLC (21) that are on sale and cost nothing. Asked as the signed-in user, because offers differ per country. */
async function search(dlc: boolean): Promise<Row[]> {
	const rows = parseSearch(await askJson(`/search/results/?query&start=0&count=100&maxprice=free&specials=1&infinite=1&category1=${dlc ? '998%2C21' : '998'}`, { credentials: 'include' }));
	if (!rows) throw new Problem('The Steam store gave no usable answer.');
	return rows;
}

const details = async (appid: number) => parseDetails(await askJson(`/api/appdetails?appids=${appid}&l=english`, { credentials: 'include' }), appid);

async function owned(): Promise<Owned> {
	const o = parseOwned(await askJson('/dynamicstore/userdata/', { credentials: 'include' }));
	if (!o) throw new Problem(SIGN_IN);
	return o;
}

/**
 * The store's form code (its "sessionid" cookie), which every form on the store sends along. Also makes sure the
 * store is signed in as the account that is using Steam now. The login cookie itself is only compared, never kept.
 */
async function formCode(user: string): Promise<string> {
	const r: any = await ChromeDevToolsProtocol.send('Storage.getCookies' as any, {} as any);
	const get = (name: string) =>
		(Array.isArray(r?.cookies) ? r.cookies : []).find((c: any) => c?.name === name && String(c.domain).replace(/^\./, '') === 'store.steampowered.com')?.value as string | undefined;
	const login = get('steamLoginSecure');
	const code = get('sessionid');
	if (!login || !code) throw new Problem(SIGN_IN);
	if (!login.startsWith(user)) throw new Problem('The Steam store is signed in as another account. Open the Store once, then check again.');
	return code;
}

async function claim(o: Offer, user: string, me: number): Promise<Answer | undefined> {
	const code = await formCode(user);
	if (me !== run || steamId() !== user) return undefined;
	const r = await ask(`/freelicense/addfreelicense/${o.subid}`, { method: 'POST', credentials: 'include', body: new URLSearchParams({ ajax: 'true', sessionid: code }) });
	return parseAnswer(r.status, r.body);
}

const WHY: Record<Exclude<Answer, 'ok' | 'owned'>, string> = {
	base: 'You need the base game first.',
	limit: 'Steam asked to slow down. Try again in a few hours.',
	signin: SIGN_IN,
	failed: 'Steam did not add it.',
};

/** Steam said "too many": nothing is asked by itself before this time */
let notBefore = 0;

export interface Progress {
	running: boolean;
	/** why the last check did not work */
	error?: string;
	/** when the next check runs (ms) */
	next?: number;
}
let prog: Progress = { running: false };
export const progress = () => prog;
const set = (p: Partial<Progress>) => {
	prog = { ...prog, ...p };
	emit();
};

let timer: any;
let on = false;
/** changes when the feature is switched off, so a check under way stops before it does anything more */
let run = 0;
let failed = 0;
/** Steam has just started: the first check waits (see start) */
let early = false;


/** Put one product in the list (its older entry is replaced). */
function put(user: string, i: Item) {
	const l = getLog(user);
	saveLog(user, { ...l, items: [i, ...l.items.filter((x) => x.appid !== i.appid)] });
}
const entry = (o: Offer, status: Item['status'], more: Partial<Item> = {}): Item => ({ appid: o.appid, subid: o.subid, name: o.name, dlc: o.dlc, was: o.was, status, at: Date.now(), live: true, ...more });

/** Claim one offer and write down what happened. Only counted as claimed once Steam lists it as owned. */
async function claimAndLog(o: Offer, user: string, me: number, had: number, byHand: boolean): Promise<Answer | undefined> {
	const a = await claim(o, user, me);
	if (!a) return undefined; // switched off, or another account, just before it was sent
	const tries = a === 'failed' || a === 'ok' ? had + 1 : had;
	if (a === 'owned') put(user, entry(o, 'owned'));
	else if (a === 'ok') {
		put(user, entry(o, 'pending', { tries }));
		for (let n = 0; n < 3; n++) {
			await sleep(1500 + n * 1500);
			const have = await owned().catch(() => undefined);
			if (!have || !(have.apps.has(o.appid) || have.subs.has(o.subid))) continue;
			put(user, entry(o, 'claimed', { tell: !byHand }));
			break;
		}
		// (a DLC that waited for this game can be looked at again)
		skipped.clear();
	} else {
		// claimed by itself without luck: the user can still do it, so say so once (it is tried again quietly)
		const tell = !byHand && (a === 'base' || (a === 'failed' && tries === 1));
		put(user, entry(o, 'failed', { why: WHY[a], tries: a === 'base' ? MAX_TRIES : tries, tell: tell || undefined }));
	}
	return a;
}

/** Offers that were looked at and left out (not a giveaway, or a DLC without its game): not asked again for a day. */
const skipped = new Map<number, number>();
let skippedFor = '';
/** Offers the product's details called over while the search may still list them for a bit. */
const ended = new Set<number>();
const DAY = 24 * 3600 * 1000;

/** One look at the store. Returns the wait until the next one. */
async function check(user: string, me: number): Promise<number> {
	const s = settings();
	const stopped = () => me !== run || steamId() !== user;
	const rows = await search(s.dlc);
	if (stopped()) return RETRY;
	if (skippedFor !== user) skipped.clear();
	skippedFor = user;
	const live = new Set(rows.map((r) => r.appid));
	for (const id of ended) if (!live.has(id)) ended.delete(id);
	for (const id of skipped.keys()) if (!live.has(id)) skipped.delete(id);
	// what is no longer on offer can't be claimed any more (nor is a DLC while DLC is switched off)
	mapLog(user, (i) => {
		// (without a DLC search it isn't known: then it is not offered)
		if (i.dlc && !s.dlc) return i.live ? { ...i, live: false, off: true } : i;
		const now = live.has(i.appid) && !ended.has(i.appid);
		// given away a second time: news again
		const again = now && !i.live && !i.off && (i.status === 'found' || i.status === 'failed');
		return { ...i, live: now, off: undefined, ...(again ? { status: 'found' as Status, tell: true, shown: 0, tries: 0, at: Date.now() } : {}) };
	});

	const auto = s.mode === 'claim';
	const items = getLog(user).items;
	const known = new Map(items.map((i) => [i.appid, i]));
	const todo = rows.filter((r) => {
		const i = known.get(r.appid);
		if (!i) return Date.now() - (skipped.get(r.appid) ?? 0) > DAY;
		return auto && claimable(i) && (i.tries ?? 0) < MAX_TRIES;
	});
	// claimed on the store page meanwhile, or a claim that Steam has finished by now
	const isOpen = (i: Item) => i.status !== 'claimed' && i.status !== 'owned';
	const open = items.filter(isOpen);
	const recent = open.some((i) => i.live || Date.now() - i.at < 3 * DAY);
	if (todo.length || recent) {
		// Telling works without knowing what is owned (the store may not be signed in yet); claiming does not.
		let have: Owned | undefined;
		let noSignIn: unknown;
		try {
			await formCode(user);
			have = await owned();
		} catch (e) {
			if (e instanceof SlowDown) throw e;
			// claiming needs the sign-in: only tell this time, and say why in the settings
			noSignIn = e;
		}
		if (stopped()) return RETRY;
		if (have) {
			const h = have;
			mapLog(user, (i) =>
				isOpen(i) && (h.apps.has(i.appid) || h.subs.has(i.subid))
					? { ...i, status: i.status === 'pending' ? 'claimed' : 'owned', tell: i.status === 'pending', at: Date.now() }
					: i,
			);
		}
		let claims = 0;
		for (const r of todo) {
			if (have?.apps.has(r.appid)) {
				if (!known.has(r.appid)) skipped.set(r.appid, Date.now());
				continue;
			}
			await sleep(400);
			const o = await details(r.appid);
			if (stopped()) return RETRY;
			if (!o) continue;
			// a DLC only for a game that is known to be on the account
			if (o === 'no' || (o.dlc && !(s.dlc && o.base && have?.apps.has(o.base.appid)))) {
				// (a DLC while the owned games are unknown is looked at again next time)
				// (so is one whose own game is given away too: that game may be claimed any minute)
				if (o === 'no' || (have && !(o.base && live.has(o.base.appid)))) skipped.set(r.appid, Date.now());
				continue;
			}
			if (!auto || noSignIn) {
				if (!known.has(r.appid)) put(user, entry(o, 'found', { tell: true }));
				continue;
			}
			if (claims++ >= MAX_CLAIMS) return RETRY;
			const a = await claimAndLog(o, user, me, known.get(r.appid)?.tries ?? 0, false);
			if (!a || stopped()) return RETRY;
			if (a === 'signin') throw new Problem(SIGN_IN);
			if (a === 'limit') {
				notBefore = Date.now() + LIMITED;
				return LIMITED;
			}
			await sleep(1500);
		}
		if (auto && todo.length && noSignIn) throw noSignIn;
	}
	if (stopped()) return RETRY;
	saveLog(user, { ...getLog(user), at: Date.now() });
	return s.hours * 3600 * 1000;
}

/** Look at the store now (the timer, or "Check now"). */
export async function checkNow() {
	if (prog.running || !on) return;
	const me = run;
	const user = steamId();
	clearTimeout(timer);
	early = false;
	set({ running: true, error: undefined });
	let wait = RETRY;
	let error: string | undefined;
	try {
		if (!/^\d{17}$/.test(user)) throw new Problem('Steam is not signed in yet.');
		wait = await check(user, me);
		failed = 0;
	} catch (e) {
		error = e instanceof Problem ? e.message : 'The check did not work.';
		if (!(e instanceof Problem)) console.warn('[Vaporkit] Free to Keep Games', e);
		// a few tries soon, then back to the normal rhythm
		wait = ++failed <= 3 ? RETRY : settings().hours * 3600 * 1000;
	}
	set({ running: false, error });
	if (me !== run) return;
	if (settings().toast) showNotice(user, claimByHand);
	else mapLog(user, (i) => (i.tell ? { ...i, tell: undefined } : i)); // seen in the list instead
	schedule(wait);
}

/** The Claim button (in the list and in the notice). Returns what became of it. */
export async function claimByHand(i: Item): Promise<Status | undefined> {
	const user = steamId();
	const me = run;
	// a check may be under way (often right after Steam starts): wait for it
	for (let n = 0; n < 40 && prog.running; n++) await sleep(500);
	if (prog.running || !on || me !== run || !user) return undefined;
	set({ running: true, error: undefined });
	let error: string | undefined;
	try {
		// asked again first: the offer may have ended since
		const o = await details(i.appid);
		if (o === undefined) throw new Problem('The Steam store gave no usable answer.');
		if (o === 'no') {
			ended.add(i.appid);
			mapLog(user, (x) => (x.appid === i.appid ? { ...x, live: false, tell: undefined } : x));
			throw new Problem(`${i.name} is no longer free to keep.`);
		}
		await claimAndLog(o, user, me, 0, true);
	} catch (e) {
		error = e instanceof Problem ? e.message : 'That did not work. Try again in a moment.';
	}
	set({ running: false, error });
	return getLog(user).items.find((x) => x.appid === i.appid)?.status;
}

function schedule(ms: number) {
	clearTimeout(timer);
	if (!on) return;
	prog = { ...prog, next: Date.now() + ms };
	timer = setTimeout(tick, ms);
	emit();
}

/** The timer. Another check or claim may still be under way: look again in a minute. */
const tick = () => (prog.running ? schedule(60000) : void checkNow());

/** A changed setting counts from now on, not only after the next check. */
export function reschedule() {
	if (!on || early || prog.running) return;
	const due = getLog(steamId()).at + settings().hours * 3600 * 1000;
	schedule(Math.max(3000, due - Date.now(), notBefore - Date.now()));
}

export function start() {
	if (on) return;
	on = true;
	early = true;
	failed = 0;
	timer = setTimeout(() => {
		const user = steamId();
		early = false;
		// checked not long ago (Steam was restarted): wait for the rest of the time
		const due = user ? getLog(user).at + settings().hours * 3600 * 1000 : 0;
		if (due > Date.now()) {
			// a notice that was still waiting when Steam closed (a check shows it by itself, once it knows what is still on)
			if (settings().toast) showNotice(user, claimByHand);
			schedule(Math.min(due - Date.now(), settings().hours * 3600 * 1000));
		} else tick();
	}, FIRST);
	set({ next: Date.now() + FIRST, error: undefined });
	// the last check failed: once the connection is back it doesn't wait for its turn
	stopNet = onBackOnline(() => prog.error && failed && !prog.running && !early && schedule(2000));
}

let stopNet: (() => void) | undefined;
export function stop() {
	stopNet?.();
	on = false;
	run++;
	clearTimeout(timer);
	stopNotice();
	set({ next: undefined });
}
export const isRunning = () => on;
