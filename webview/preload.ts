/**
 * Runs on Steam's store pages inside the client. It first asks the suite's client side (from memory, one
 * message) which store-page parts are on, then loads only those:
 *  - Price History family: price box, region compare, ratings & HLTB, account stats page, wishlist sync
 *  - Game Facts: recent reviews, ProtonDB, last update
 *  - Playtime Insights: store country, purchase history read (#pti-import)
 * Nothing on the page ever calls the Lua backend directly (see features/price/shared/net.ts).
 */
import { askClient } from '../features/price/shared/net';

import type { Settings as FactSettings } from '../features/facts/shared/settings';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Mods = { prices: boolean; ratings: boolean; stats: boolean; wishlist: boolean };

async function flags(): Promise<{ lang?: string; price?: boolean; play?: boolean; presets?: boolean; ratings?: boolean; shots?: boolean; pm?: Mods; facts?: FactSettings } | undefined> {
	// right after Steam starts the suite may still be starting: keep asking for about 20 seconds
	for (let i = 0; i < 14; i++) {
		const r = await askClient('slPage');
		if (typeof r === 'string' && r) {
			try {
				return JSON.parse(r);
			} catch {
				return undefined;
			}
		}
		await sleep(Math.min(300 + i * 200, 2500));
	}
	return undefined;
}

export default async function main() {
	const community = location.hostname === 'steamcommunity.com';
	if (location.hostname !== 'store.steampowered.com' && !community) return;
	// community pages: only your own profile and its editor, and a game's Community Hub
	const hub = community && /^\/app\/\d+(\/|$)/.test(location.pathname);
	if (community && !hub && !/^\/(id|profiles)\/[^/]+(\/edit(\/.*)?)?\/?$/.test(location.pathname)) return;
	const f = await flags();
	if (!f || (hub && !f.shots) || (community && !hub && !f.presets)) return;
	if (f.lang && f.lang !== 'en')
		import('../frontend/suite/i18n')
			.then(async (m) => {
				await m.setLanguage(m.normalizeLang(f.lang));
				m.watchDoc(document, true);
			})
			.catch((e) => console.error('[Vaporkit] language failed', e));
	if (hub) {
		if (f.shots) import('../features/tweaks/webview/shots').then((m) => m.default()).catch((e) => console.error('[Vaporkit] picture save button failed', e));
		return;
	}
	if (community) {
		if (f.presets) import('../features/presets/webview/preload').then((m) => m.default()).catch((e) => console.error('[Vaporkit] presets failed', e));
		return;
	}
	if (f.price) import('../features/price/webview/preload').then((m) => m.default({ ratings: f.ratings !== false, modules: f.pm })).catch((e) => console.error('[Vaporkit] store part failed', e));
	if (f.facts) import('../features/facts/webview/preload').then((m) => m.default(f.facts!)).catch((e) => console.error('[Vaporkit] facts failed', e));
	if (f.play) import('../features/play/webview/preload').then((m) => m.default()).catch(() => {});
}
