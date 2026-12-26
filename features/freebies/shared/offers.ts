// Free to Keep Games: reads Steam's own answers. No network and no Steam objects here, so all of it can be tested alone.
//
// "Free to keep" = a paid game that Steam gives away for a short time: 100% off, and once added it stays yours.
// Two different answers of Steam have to agree before anything is claimed:
//   1. the store search, only for things on sale at price 0: the row must say 100% off;
//   2. the product's own details: it has a normal price, is 100% off right now, and has a free license at "-100%".
// A free-to-play game has no normal price, and a free weekend is no 100% sale, so neither can pass.

/** One row of the store search that says "100% off". */
export interface Row {
	appid: number;
	name: string;
}

export interface Offer {
	appid: number;
	/** the free license that is added to the account */
	subid: number;
	name: string;
	dlc: boolean;
	/** a DLC's own game */
	base?: { appid: number; name: string };
	/** the normal price as Steam writes it ("$24.20") */
	was: string;
}

const id = (v: unknown): number => {
	const n = Number(v);
	return Number.isInteger(n) && n > 0 && n < 2147483648 ? n : 0;
};

/** The 100% off rows of a store search answer. undefined = not a search answer (an error page, Steam down). */
export function parseSearch(json: any): Row[] | undefined {
	if (!json || json.success !== 1 || typeof json.results_html !== 'string') return undefined;
	const doc = new DOMParser().parseFromString(json.results_html, 'text/html');
	const out = new Map<number, Row>();
	for (const a of Array.from(doc.querySelectorAll('a.search_result_row'))) {
		// packages and bundles have other addresses and hold several products
		if (!/^https:\/\/store\.steampowered\.com\/app\/\d+/.test(a.getAttribute('href') ?? '')) continue;
		const block = a.querySelector('.search_discount_block');
		if (block?.getAttribute('data-discount') !== '100' || block.getAttribute('data-price-final') !== '0') continue;
		const appid = id(a.getAttribute('data-ds-appid'));
		if (appid) out.set(appid, { appid, name: a.querySelector('.title')?.textContent?.trim() || `App ${appid}` });
	}
	return [...out.values()];
}

/**
 * The product's details: its offer, or 'no' when it is not a paid product that is free to keep right now.
 * undefined = Steam gave no usable answer (ask again another time).
 */
export function parseDetails(json: any, appid: number): Offer | 'no' | undefined {
	const e = json?.[appid];
	if (!e || typeof e !== 'object') return undefined;
	// not sold in this country
	if (e.success !== true) return 'no';
	const d = e.data;
	if (!d || typeof d !== 'object') return undefined;
	const dlc = d.type === 'dlc';
	if (d.type !== 'game' && !dlc) return 'no';
	const p = d.price_overview;
	if (!p || !(Number(p.initial) > 0) || Number(p.discount_percent) !== 100) return 'no';
	const subs: any[] = (Array.isArray(d.package_groups) ? d.package_groups : []).flatMap((g: any) => (Array.isArray(g?.subs) ? g.subs : []));
	const free = subs.find((s) => s?.is_free_license === true && Number(s.price_in_cents_with_discount) === 0 && /(^|\D)100\s*%|%\s*100(\D|$)/.test(String(s.percent_savings_text)));
	const subid = id(free?.packageid);
	if (!subid) return 'no';
	const baseId = dlc ? id(d.fullgame?.appid) : 0;
	return {
		appid,
		subid,
		name: String(d.name ?? '').trim() || `App ${appid}`,
		dlc,
		base: baseId ? { appid: baseId, name: String(d.fullgame?.name ?? '').trim() || `App ${baseId}` } : undefined,
		was: String(p.initial_formatted ?? '').trim(),
	};
}

export interface Owned {
	apps: Set<number>;
	subs: Set<number>;
}

/** What the account owns. undefined = not signed in to the store (Steam then answers with empty lists). */
export function parseOwned(json: any): Owned | undefined {
	if (!Array.isArray(json?.rgOwnedApps) || !Array.isArray(json?.rgOwnedPackages) || !json.rgOwnedPackages.length) return undefined;
	return { apps: new Set(json.rgOwnedApps.map(Number)), subs: new Set(json.rgOwnedPackages.map(Number)) };
}

/** What Steam said to "add this to my account". */
export type Answer = 'ok' | 'owned' | 'base' | 'limit' | 'signin' | 'failed';

export function parseAnswer(status: number, body: string): Answer {
	let j: any;
	try {
		j = JSON.parse(body);
	} catch {}
	const detail = Number(j?.purchaseresultdetail) || 0;
	if (detail === 9) return 'owned';
	if (detail === 24) return 'base';
	if (detail === 53 || status === 429 || /rate limit/i.test(String(j?.error ?? ''))) return 'limit';
	if (status === 401 || status === 403) return 'signin';
	// a web page instead of data is an error page, whatever its status says
	if (status >= 200 && status < 300 && !detail && !j?.error && !/^\s*</.test(body)) return 'ok';
	return 'failed';
}
