// How this plugin talks to its Lua backend and to the network.
//
// Why: on a store page, a Lua backend call that is still running when you click to another page makes
// Millennium hold that next page for about 30 seconds. A backend call can be slow even when the work is
// tiny, because the plugin's Lua side does one thing at a time (a cache read waits behind an HTTP request).
// So store pages never call the backend themselves:
//   1. hosts that allow it are fetched straight from the page (fast, nothing goes through Lua);
//   2. every backend call is handed to the plugin's client side (sphCall in frontend/index.tsx), which is
//      not tied to the page, so leaving the page mid-call costs nothing.
// In the client itself (library card, wishlist alerts, settings) `be` is simply the backend.

const PLUGIN = 'com.sayedlabs.suite';

/** These answer a store page's own GET fetch() (checked in the client, Nov 2026; POSTs fail CORS preflight). */
const DIRECT = [
	/^https:\/\/api\.steampowered\.com\/IStoreBrowseService\//,
	/^https:\/\/store\.steampowered\.com\/(api|appreviewhistogram)\//,
	/^https:\/\/store\.steampowered\.com\/events\/ajaxgetadjacentpartnerevents\//,
	/^https:\/\/api\.augmentedsteam\.com\//,
	/^https:\/\/open\.er-api\.com\/v6\/latest\//,
	/^https:\/\/cdn\.jsdelivr\.net\/npm\/@fawazahmed0\/currency-api@latest\//,
];

/**
 * These also answer the suite's client side (origin steamloopback.host) directly. All features share one Lua
 * backend that does one thing at a time, so every request kept out of it keeps notes, backlog and the rest quick.
 */
const CLIENT_DIRECT = [
	/^https:\/\/api\.steampowered\.com\/IStoreBrowseService\//,
	/^https:\/\/store\.steampowered\.com\/(api|events\/ajaxgetadjacentpartnerevents)\//,
	/^https:\/\/api\.augmentedsteam\.com\//,
	/^https:\/\/open\.er-api\.com\/v6\/latest\//,
	/^https:\/\/cdn\.jsdelivr\.net\/npm\/@fawazahmed0\/currency-api@latest\//,
];

/** GET straight from the client when the host allows it; undefined = use the backend. */
export async function clientDirect(url: string) {
	if (!CLIENT_DIRECT.some((re) => re.test(url))) return undefined;
	const r = await direct(url, 'GET', '');
	return r.status !== 0 ? r : undefined;
}

export const onStorePage = () => typeof location !== 'undefined' && location.hostname !== 'steamloopback.host';

async function direct(url: string, method: string, body: string) {
	const ctl = new AbortController();
	const timer = setTimeout(() => ctl.abort(), 20000);
	try {
		const r = await fetch(url, {
			method,
			signal: ctl.signal,
			credentials: 'omit',
			headers: method === 'POST' ? { 'Content-Type': 'application/json', Accept: 'application/json' } : { Accept: 'application/json' },
			body: method === 'POST' ? body : undefined,
		});
		const text = await r.text();
		return { status: r.status, body: text, error: '', retry_after: Number(r.headers.get('Retry-After')) || 0 };
	} catch (e: any) {
		return { status: 0, body: '', error: String(e?.name === 'AbortError' ? 'timed out' : e?.message ?? e) };
	} finally {
		clearTimeout(timer);
	}
}

/** Backend functions a store page may use, through the client. */
export const PAGE_CALLS = [
	'priceFetch', 'itadFetch', 'ratingsFetch', 'hasItadKey', 'cacheGet', 'cacheSet', 'getPriceSettings',
	'dataGet', 'dataSet', 'dataRead', 'dataWrite', 'getSteamId', 'getRatingsSettings', 'ratingsCacheGet', 'ratingsCacheSet',
	// Playtime Insights (store country, purchase history read)
	'ptiRead', 'ptiWrite',
	// Profile Presets (your own profile pages on steamcommunity.com)
	'ppList', 'ppSave', 'ppPart', 'ppDelete', 'ppOldList', 'ppOldAvatar', 'ppExport', 'ppSettingsGet', 'ppSettingsSet',
	// Library Tweaks (save button on Community pictures)
	'twSavePicture',
] as const;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const unwrap = (r: unknown) => (r && typeof r === 'object' && 'value' in r ? (r as any).value : r);

// One message to Millennium at a time from a page: several waiting at once is what made it hold the next
// page (measured: 7 of 8 quick clicks stalled 30 s with parallel calls, 0 of 8 with this queue).
let tail: Promise<unknown> = Promise.resolve();
/**
 * The caller gives up on a message after 8 s, but the next message still waits for the slow one to really
 * finish (up to 30 s), so two are never in flight at once.
 */
function queued<T>(fn: () => Promise<T>): Promise<T> {
	let gaveUp = false;
	let wasSent = false;
	let real: Promise<unknown> = Promise.resolve();
	const p = tail.then(() => {
		// the caller already gave up while this waited its turn: don't send it at all
		if (gaveUp) return Promise.reject(new Error('client bridge busy'));
		wasSent = true;
		const sent = fn();
		real = sent;
		// 8 s from when it was really sent
		return Promise.race([sent, sleep(8000).then(() => Promise.reject(new Error('client bridge timed out')))]) as Promise<T>;
	});
	// the next message waits for this one to really finish (at most 30 s), so two are never in flight
	tail = p.then(
		() => undefined,
		() => Promise.race([real, sleep(30000)]).catch(() => undefined),
	);
	// a long line gives up after 20 s (and its message is then never sent)
	return Promise.race([
		p,
		sleep(20000).then(() => {
			// once sent, the 8 s limit above decides
			if (wasSent) return p;
			gaveUp = true;
			return Promise.reject(new Error('client bridge busy'));
		}),
	]) as Promise<T>;
}

class NoBridge extends Error {}

/**
 * Ask the suite's client side something that it answers from memory (no backend), in the same queue as
 * every other message from this page. undefined = the client side isn't there (yet).
 */
export async function askClient(fn: string, ...args: unknown[]): Promise<unknown> {
	const ffi = (window as any).MILLENNIUM_API?.ffi;
	if (typeof ffi !== 'function') return undefined;
	try {
		return unwrap(await queued(() => ffi(PLUGIN, 'frontend:' + fn)(...args)));
	} catch {
		return undefined;
	}
}

/** Throws NoBridge only when Millennium's message API isn't there at all; anything else comes back as { err }. */
async function viaClient(name: string, args: unknown[]): Promise<{ v?: unknown; err?: string }> {
	const ffi = (window as any).MILLENNIUM_API?.ffi;
	if (typeof ffi !== 'function') throw new NoBridge('no client bridge');
	let id: unknown;
	try {
		// letters beyond ASCII (Arabic, for example) get garbled on the way to the client: send them as \uXXXX escapes
		const json = JSON.stringify(args).replace(/[\u007f-\uffff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
		id = unwrap(await queued(() => ffi(PLUGIN, 'frontend:sphStart')(name, json)));
	} catch (e) {
		return { err: String((e as Error)?.message ?? e) };
	}
	if (typeof id !== 'string' || !id) return { err: 'client side not ready' };
	const take = ffi(PLUGIN, 'frontend:sphTake');
	const until = Date.now() + 60000;
	// first look almost at once: a cache read is answered in a few ms
	for (let wait = 8; Date.now() < until; wait = Math.min(wait * 2, 250)) {
		await sleep(wait);
		let v: unknown;
		try {
			v = unwrap(await queued(() => take(id)));
		} catch {
			continue;
		}
		if (v === '' || v == null) continue;
		if (typeof v !== 'string' || v === '?') return { err: 'client lost the answer' };
		try {
			return JSON.parse(v);
		} catch {
			return { err: 'bad answer from client' };
		}
	}
	return { err: 'timed out' };
}

let dbg: boolean | undefined;
const log = (...a: unknown[]) => {
	try {
		dbg ??= localStorage.getItem('sph-net-debug') === '1';
	} catch {
		dbg = false;
	}
	if (dbg) console.debug('[sph-net]', ...a);
};

async function call(name: string, args: unknown[]): Promise<unknown> {
	if (!onStorePage()) {
		if (name === 'priceFetch' || name === 'ratingsFetch') {
			const [url, method = 'GET'] = args as string[];
			if (method !== 'POST') {
				const r = await clientDirect(String(url));
				if (r) return r;
			}
		}
		return (backend as any)[name](...args);
	}
	const t0 = Date.now();
	try {
		return await call2(name, args);
	} finally {
		log(name, String(args[0] ?? '').slice(0, 60), Date.now() - t0, 'ms');
	}
}

async function call2(name: string, args: unknown[]): Promise<unknown> {
	if (name === 'priceFetch' || name === 'ratingsFetch') {
		const [url, method = 'GET', body = ''] = args as string[];
		if (method !== 'POST' && DIRECT.some((re) => re.test(String(url)))) {
			const r = await direct(String(url), method === 'POST' ? 'POST' : 'GET', String(body));
			// status 0 = the browser refused it (CORS on an error/429 reply, preflight) or the network failed:
			// let the Lua side try, it isn't bound by CORS and reads Retry-After
			if (r.status !== 0) return r;
			log('direct failed, via client', String(url).slice(0, 60), r.error);
		}
	}
	let res: { v?: unknown; err?: string };
	try {
		res = await viaClient(name, args);
	} catch (e) {
		// never call the backend from a store page (it can hold the next page ~30 s): just fail this call
		log('NO BRIDGE', name, String(e));
		throw e;
	}
	if (res.err !== undefined) throw new Error(res.err);
	return res.v;
}

/** Use instead of `backend` in code that can run on store pages. */
export const be: Record<(typeof PAGE_CALLS)[number], (...args: any[]) => Promise<any>> = Object.fromEntries(
	PAGE_CALLS.map((n) => [n, (...args: any[]) => call(n, args)]),
) as any;

/** A link from a third-party answer: only https is ever used as a link target (never javascript: and the like). */
export const httpsUrl = (u: unknown): string | undefined => (typeof u === 'string' && /^https:\/\//i.test(u) ? u : undefined);
