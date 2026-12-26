// The one game-length store for the settings page. Lengths come from Augmented Steam (the same source and
// parser as the Ratings card of the price part), fetched straight from the client so the shared Lua backend
// is never busy with them; only the small cache file goes through Lua (one read, one write per batch).
import { clientDirect } from '../../price/shared/net';
import { hltbFrom } from '../../price/shared/ratings/sources';
import { createLengths } from '../shared/lengths';

async function fetchLength(appid: number): Promise<number | null> {
	const r = await clientDirect(`https://api.augmentedsteam.com/app/${appid}/v2`);
	if (!r) throw new Error('network');
	if (r.status === 404) return null; // not a game Augmented Steam knows
	// busy or rate limited: wait as long as it asks (the store pages' Ratings boxes use the same service)
	if (r.status === 429 || r.status === 503) throw Object.assign(new Error(`HTTP ${r.status}`), { retryAfter: Number((r as any).retry_after) || 60 });
	if (r.status >= 400) throw new Error(`HTTP ${r.status}`);
	let app: any;
	try {
		app = JSON.parse(r.body);
	} catch {
		throw new Error('bad answer');
	}
	return hltbFrom(app)?.story ?? null;
}

export const lengths = createLengths({
	read: async () => {
		const r = await backend.blRead('hltb');
		if (r === '!unreadable') throw new Error('unreadable'); // exists but locked: don't overwrite it
		return r;
	},
	write: (json) => backend.blWrite('hltb', json),
	fetch: fetchLength,
	now: () => Date.now(),
});
