// Game Facts settings. Kept in Steam's own browser storage (no file, no backend work), like Player Count.

export type FactId = 'reviews' | 'proton' | 'updated' | 'bought';
export type Place = 'sideTop' | 'sideBottom' | 'off';

export const FACTS: { id: FactId; label: string; help: string }[] = [
	{ id: 'reviews', label: 'Recent reviews', help: 'How many of the reviews written in the last 30 days are positive.' },
	{ id: 'proton', label: 'ProtonDB', help: 'How well the game runs on Linux and Steam Deck, rated by players on ProtonDB.' },
	{ id: 'updated', label: 'Last update', help: "The last update the developer announced on Steam. For installed games the tip also says when Steam last downloaded something." },
	{ id: 'bought', label: 'Added on', help: 'When the game was added to your account (bought, activated or received).' },
];

export interface Settings {
	/** which facts are shown */
	on: Record<FactId, boolean>;
	/** where in the Library page's right column */
	place: Place;
	/** also show a card on store pages (without "Added on": the store doesn't say) */
	store: boolean;
	/** clicking a fact opens its page */
	links: boolean;
}

export const DEFAULTS: Settings = { on: { reviews: true, proton: true, updated: true, bought: true }, place: 'sideBottom', store: true, links: true };
const KEY = 'sayedlabs.gameFacts.settings';

export function normalize(raw: any): Settings {
	const r = raw && typeof raw === 'object' ? raw : {};
	const on = r.on && typeof r.on === 'object' ? r.on : {};
	return {
		on: Object.fromEntries(FACTS.map((f) => [f.id, on[f.id] !== false])) as Settings['on'],
		place: ['sideTop', 'sideBottom', 'off'].includes(r.place) ? r.place : DEFAULTS.place,
		store: r.store !== false,
		links: r.links !== false,
	};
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
