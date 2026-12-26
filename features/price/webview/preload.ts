/**
 * Runs on Steam's web pages inside the client. Only the features turned on in settings do anything:
 *  - store game page (/app/<id>): price box, ratings & HLTB card
 *  - store /account/history/: Account stats + wishlist deals page (#sph-stats / #sph-wishlist)
 *  - any store page: remembers the store country and wishlist ids for the wishlist alerts (at most twice a day)
 */
import { loadSettings } from '../shared/sources';
import { DEFAULT_SETTINGS } from '../shared/settings';
import { diag } from '../shared/diag';
import { applyTheme } from '../shared/theme';
import { mountStorePanel } from './storePanel';
import { mountRatingsPanel } from './ratingsPanel';
import { mountStatsPage } from './statsPage';
import { syncWishlist } from './wishlistSync';

function appIdFromUrl(): number | undefined {
	const m = location.pathname.match(/^\/(?:agecheck\/)?app\/(\d+)/);
	return m ? Number(m[1]) : undefined;
}

function whenReady(fn: () => void) {
	if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn, { once: true });
	else fn();
}

export default async function main(opts: { ratings?: boolean; modules?: { prices: boolean; ratings: boolean; stats: boolean; wishlist: boolean } } = {}) {
	if (location.hostname !== 'store.steampowered.com') return;
	const appid = appIdFromUrl();
	diag('webkit', `start app=${appid} ready=${document.readyState}`);
	let settings = DEFAULT_SETTINGS;
	try {
		settings = await Promise.race([loadSettings(), new Promise<never>((_, r) => setTimeout(() => r(new Error('settings timeout')), 8000))]);
	} catch (e) {
		diag('webkit', `settings failed: ${e}`);
	}
	// Ratings & HLTB waits while the old separate Game Ratings plugin is still on
	// what is on comes from the suite's copy in memory when there is one (a slow or failed read here must not
	// turn on parts that are off)
	const on = opts.modules ?? settings.modules;
	const m = { prices: on.prices, ratings: on.ratings && opts.ratings !== false, stats: on.stats, wishlist: on.wishlist };
	diag('webkit', `modules ${JSON.stringify(m)} ready=${document.readyState}`);
	whenReady(() => {
		applyTheme(document, settings.theme);
		diag('webkit', `dom ready, has purchase=${!!document.getElementById('game_area_purchase')} meta=${!!document.querySelector('.game_meta_data')}`);
		if (appid && m.prices)
			Promise.resolve()
				.then(() => mountStorePanel(appid))
				.then(() => diag('webkit', `price box mounted=${!!document.getElementById('sph-price-box')}`))
				.then(() => location.hash === '#sph-price' && setTimeout(() => document.getElementById('sph-price-box')?.scrollIntoView({ block: 'center' }), 6000))
				.catch((e) => diag('webkit', `price box error: ${e?.stack ?? e}`));
		if (appid && m.ratings)
			mountRatingsPanel(appid)
				.then(() => diag('webkit', `ratings mounted=${!!document.getElementById('grh-card')}`))
				.then(() => location.hash === '#sph-ratings' && setTimeout(() => document.getElementById('grh-card')?.scrollIntoView({ block: 'center' }), 6000))
				.catch((e) => diag('webkit', `ratings error: ${e?.stack ?? e}`));
		if ((m.stats || m.wishlist) && /^\/account\/history/.test(location.pathname)) {
			mountStatsPage({ ...settings, modules: { ...settings.modules, stats: m.stats, wishlist: m.wishlist } }).catch((e) => console.error('[Account stats] failed', e));
		}
		// ("Check now" and what the wishlist costs work with the alerts off too)
		if (m.wishlist || m.stats) syncWishlist().catch(() => {});
		// the page was already open and only the #hash changed: still jump to the box
		window.addEventListener('hashchange', () => {
			const id = location.hash === '#sph-price' ? 'sph-price-box' : location.hash === '#sph-ratings' ? 'grh-card' : '';
			if (id) document.getElementById(id)?.scrollIntoView({ block: 'center' });
		});
	});
}
