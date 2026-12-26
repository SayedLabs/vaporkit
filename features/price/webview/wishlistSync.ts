// Saves the store country and the wishlist's app ids for the wishlist alerts.
// Same-origin request with the store's own login; runs at most once every 12 hours.
import { asObject } from '../shared/sources';
import { be } from '../shared/net';

export async function syncWishlist() {
	const last = asObject<{ at: number; ids: number[] }>(await be.dataGet('wishlist_ids').catch(() => ''));
	try {
		const cfg = document.getElementById('application_config')?.getAttribute('data-config');
		const cc = cfg ? JSON.parse(cfg)?.COUNTRY : undefined;
		if (typeof cc === 'string' && /^[A-Z]{2}$/.test(cc)) {
			const saved = asObject<{ cc: string }>(await be.dataGet('store_country').catch(() => ''));
			if (saved?.cc !== cc) await be.dataSet('store_country', JSON.stringify({ cc }));
		}
	} catch {}
	if (last?.at && Date.now() - last.at < 12 * 3600 * 1000) return;
	const r = await fetch('/dynamicstore/userdata/', { credentials: 'include' });
	if (!r.ok) return;
	const j = await r.json();
	const ids: number[] = Array.isArray(j?.rgWishlist) ? j.rgWishlist.map(Number).filter((n: number) => n > 0) : [];
	if (ids.length || j?.rgOwnedApps?.length) await be.dataSet('wishlist_ids', JSON.stringify({ at: Date.now(), ids }));
}
