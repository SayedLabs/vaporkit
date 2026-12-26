// Big Picture settings. Kept in Steam's own browser storage (no file, no backend work), like Game Facts.

export type ItemId = 'status' | 'month' | 'hltb' | 'reviews' | 'proton' | 'updated';

/** needs: the feature the number comes from; it is left out while that one is off. */
export const ITEMS: { id: ItemId; label: string; help: string; needs: 'backlog' | 'play' | 'ratings' | 'facts'; from: string }[] = [
	{ id: 'status', label: 'Backlog', help: 'The status you gave the game.', needs: 'backlog', from: 'Backlog Tracker' },
	{ id: 'month', label: 'This month', help: 'Your playtime this month.', needs: 'play', from: 'Playtime Insights' },
	{ id: 'hltb', label: 'Main story', help: 'How long the game takes, from HowLongToBeat.', needs: 'ratings', from: 'Ratings & HLTB' },
	{ id: 'reviews', label: 'Recent reviews', help: 'How many reviews of the last 30 days are positive.', needs: 'facts', from: 'Game Facts' },
	{ id: 'proton', label: 'ProtonDB', help: 'How well the game runs on Linux and Steam Deck.', needs: 'facts', from: 'Game Facts' },
	{ id: 'updated', label: 'Last update', help: 'The last update the developer announced on Steam.', needs: 'facts', from: 'Game Facts' },
];

export interface Settings {
	on: Record<ItemId, boolean>;
}
const KEY = 'sayedlabs.bigPicture.settings';

export function normalize(raw: any): Settings {
	const on = raw?.on && typeof raw.on === 'object' ? raw.on : {};
	return { on: Object.fromEntries(ITEMS.map((i) => [i.id, on[i.id] !== false])) as Settings['on'] };
}

let cur: Settings | undefined;
const subs = new Set<() => void>();

export function current(): Settings {
	if (!cur) {
		try {
			cur = normalize(JSON.parse(window.localStorage.getItem(KEY) || 'null'));
		} catch {
			cur = normalize(undefined);
		}
	}
	return cur;
}

export function save(s: Settings) {
	cur = normalize(s);
	try {
		window.localStorage.setItem(KEY, JSON.stringify(cur));
	} catch {}
	subs.forEach((f) => f());
}

export function onSettings(f: () => void) {
	subs.add(f);
	return () => {
		subs.delete(f);
	};
}
