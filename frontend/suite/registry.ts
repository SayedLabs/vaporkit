// Every feature of the suite: name, where it shows up, and which old plugin it replaces.
// Kept tiny on purpose: this file is loaded at Steam start, the features themselves only when they are on.

/** A piece of code that is loaded and started as a whole. */
export type Engine = 'price' | 'gift' | 'ach' | 'play' | 'backlog' | 'notes' | 'cleaner' | 'loadmore' | 'grids' | 'presets' | 'disk' | 'players' | 'facts' | 'overlay' | 'bigpic' | 'freebies' | 'tweaks';
/** What the user turns on and off. The five store features share the Price History engine. */
export type FeatKey = 'prices' | 'regions' | 'ratings' | 'stats' | 'wishlist' | Engine;
export type SuiteEngine = Exclude<Engine, 'price'>;
export type Group = 'Store' | 'Game pages' | 'Library' | 'While you play' | 'Account';

export interface Feat {
	key: FeatKey;
	engine: Engine;
	name: string;
	group: Group;
	/** one line for the cards and the page header */
	blurb: string;
	/** old plugin key in slOld() (backend/suite.lua) */
	old: string;
	/** the old plugin's name, for the "still on" notice */
	oldName: string;
	icon: string;
}

// 24x24 stroke icons (currentColor)
const I = {
	price: 'M3 17l5-5 4 4 8-8M14 8h6v6',
	globe: 'M12 3a9 9 0 100 18 9 9 0 000-18zM3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9M12 3C9.5 5.6 8.2 8.6 8.2 12s1.3 6.4 3.8 9',
	star: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z',
	stats: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
	heart: 'M12 20s-7-4.4-9.2-8.6C1.2 8.3 3 4.5 6.6 4.5c2.1 0 3.6 1.2 5.4 3.2 1.8-2 3.3-3.2 5.4-3.2 3.6 0 5.4 3.8 3.8 6.9C19 15.6 12 20 12 20z',
	tag: 'M3 12V4a1 1 0 011-1h8l9 9-9 9zM7.5 7.5h.01M9.5 13l5-1.5',
	gift: 'M3 9h18v4H3zM5 13h14v8H5zM12 9v12M12 9S10.5 4 8 4.5 7 9 12 9zM12 9s1.5-5 4-4.5S17 9 12 9z',
	trophy: 'M7 4h10v5a5 5 0 01-10 0zM7 6H4v1a3 3 0 003 3M17 6h3v1a3 3 0 01-3 3M12 14v4M8 21h8M9 18h6',
	clock: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 7v5l3 2',
	list: 'M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2',
	note: 'M6 3h9l4 4v14H6zM14 3v5h5M9 12h7M9 16h5',
	broom: 'M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 10v6M14 10v6',
	more: 'M6 8l6 6 6-6M6 13l6 6 6-6',
	layers: 'M12 3l9 5-9 5-9-5 9-5zM3 13l9 5 9-5M3 17.5l9 5 9-5',
	image: 'M4 4h16v16H4zM4 16l5-5 4 4 3-3 4 4M16.5 8.5a1.5 1.5 0 11-3 0 1.5 1.5 0 013 0',
	players: 'M9 4.8a3.2 3.2 0 100 6.4 3.2 3.2 0 000-6.4zM3 19.5c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5M15.5 5.2a3 3 0 010 5.6M17.5 14.4c2.1.6 3.5 2.4 3.5 5.1',
	facts: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 11v5M12 7.8h.01',
	overlay: 'M3 5h18v12H3zM8 21h8M12 17v4M13 8.5h5M13 11h5M13 13.5h3',
	bigpic: 'M7 8h10a4 4 0 014 4.4l-.5 4A2.6 2.6 0 0116 18l-1.8-2.5H9.8L8 18a2.6 2.6 0 01-4.5-1.6l-.5-4A4 4 0 017 8zM8 10.5v3M6.5 12h3M15 11h.01M17 13h.01',
	sliders: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4',
	disk: 'M3 13h18v6a1 1 0 01-1 1H4a1 1 0 01-1-1zM3 13l2.5-7.5A2 2 0 017.4 4h9.2a2 2 0 011.9 1.5L21 13M7 16.5h.01M10.5 16.5h.01',
};

export const FEATS: Feat[] = [
	{ key: 'prices', engine: 'price', name: 'Price History', group: 'Store', old: 'price', oldName: 'Steam Price History', icon: I.price,
		blurb: 'Current and lowest price, sale stats, chart and player counts on store game pages.' },
	{ key: 'regions', engine: 'price', name: 'Region Price Compare', group: 'Store', old: 'price', oldName: 'Steam Price History', icon: I.globe,
		blurb: 'What the same game costs in other countries, converted to your currency, inside the price box.' },
	{ key: 'ratings', engine: 'price', name: 'Ratings & HLTB', group: 'Store', old: 'ratings', oldName: 'Game Ratings & HLTB', icon: I.star,
		blurb: 'Metacritic, OpenCritic, Steam reviews and HowLongToBeat times on store pages and in the Library.' },
	{ key: 'stats', engine: 'price', name: 'Account Stats', group: 'Store', old: 'price', oldName: 'Steam Price History', icon: I.stats,
		blurb: 'Total spent on Steam, playtime split, most played and never-played games.' },
	{ key: 'wishlist', engine: 'price', name: 'Wishlist Alerts', group: 'Store', old: 'price', oldName: 'Steam Price History', icon: I.heart,
		blurb: 'A notice when a game on your wishlist goes on sale or hits its lowest price.' },
	{ key: 'freebies', engine: 'freebies', name: 'Free to Keep Games', group: 'Store', old: 'freebies', oldName: 'Free to Keep Games', icon: I.tag,
		blurb: 'Tells you when a paid game is free for a short time and stays yours, with a Claim button.' },
	{ key: 'ach', engine: 'ach', name: 'Achievement Helper', group: 'Game pages', old: 'ach', oldName: 'Achievement Helper', icon: I.trophy,
		blurb: 'Rarest achievements, what is left and the easiest next unlocks, with guide links.' },
	{ key: 'play', engine: 'play', name: 'Playtime Insights', group: 'Library', old: 'play', oldName: 'Playtime Insights', icon: I.clock,
		blurb: 'Your playtime by week, month and year, when you play, and cost per hour.' },
	{ key: 'backlog', engine: 'backlog', name: 'Backlog Tracker', group: 'Library', old: 'backlog', oldName: 'Backlog Tracker', icon: I.list,
		blurb: 'Give every game a status (Want to play, Playing, Finished, Dropped) and see it in the Library.' },
	{ key: 'notes', engine: 'notes', name: 'Game Quick Notes', group: 'Game pages', old: 'notes', oldName: 'Quick Notes', icon: I.note,
		blurb: 'Private notes for every game, right on its Library page.' },
	{ key: 'cleaner', engine: 'cleaner', name: 'Library Cleaner', group: 'Library', old: 'cleaner', oldName: 'Library Cleaner', icon: I.broom,
		blurb: 'Find big installed games you have not played in a long time, and a low disk space alert.' },
	{ key: 'loadmore', engine: 'loadmore', name: 'Library Load More', group: 'Game pages', old: 'loadmore', oldName: 'Library Load More', icon: I.more,
		blurb: 'Stops a game\'s Activity feed from growing by itself; a Load more button shows the next days.' },
	{ key: 'grids', engine: 'grids', name: 'SteamGrid Artwork', group: 'Library', old: 'grids', oldName: 'Easy SteamGrid', icon: I.image,
		blurb: 'Change any game\'s cover, background, logo and wide cover with art from SteamGridDB. Search by name, preview, undo.' },
	{ key: 'players', engine: 'players', name: 'Player Count', group: 'Game pages', old: 'players', oldName: 'Player Count', icon: I.players,
		blurb: 'How many people play a game right now, next to Achievements on its Library page.' },
	{ key: 'disk', engine: 'disk', name: 'Size on Disk', group: 'Game pages', old: 'disk', oldName: 'Size on Disk', icon: I.disk,
		blurb: 'How much space a game takes, next to Achievements on its Library page. Works for non-Steam games too.' },
	{ key: 'facts', engine: 'facts', name: 'Game Facts', group: 'Game pages', old: 'facts', oldName: '', icon: I.facts,
		blurb: 'Recent reviews, ProtonDB rating, last update and when you got the game, on Library and store pages.' },
	{ key: 'overlay', engine: 'overlay', name: 'In-game Overlay', group: 'While you play', old: 'overlay', oldName: '', icon: I.overlay,
		blurb: 'Your notes and the achievements you still need, inside Steam\'s overlay while you play.' },
	{ key: 'bigpic', engine: 'bigpic', name: 'Big Picture', group: 'While you play', old: 'bigpic', oldName: '', icon: I.bigpic,
		blurb: 'A row on game pages in Big Picture: backlog status, playtime, length, reviews, ProtonDB and last update.' },
	{ key: 'tweaks', engine: 'tweaks', name: 'Library Tweaks', group: 'Library', old: 'tweaks', oldName: 'Steam Librarian', icon: I.sliders,
		blurb: "Small changes to Steam's Library, menus and downloads." },
	{ key: 'gift', engine: 'gift', name: 'Gift History', group: 'Account', old: 'gift', oldName: 'Steam Gift History', icon: I.gift,
		blurb: 'Games gifted to you (and by whom) and games you gifted (and to whom), with dates.' },
	{ key: 'presets', engine: 'presets', name: 'Profile Presets', group: 'Account', old: 'presets', oldName: 'Profile Presets', icon: I.layers,
		blurb: 'Save the look of your Steam profile (background, frame, avatar, showcases…) and switch looks in one click.' },
];

export const SUITE_ENGINES: SuiteEngine[] = ['gift', 'ach', 'play', 'backlog', 'notes', 'cleaner', 'loadmore', 'grids', 'presets', 'disk', 'players', 'facts', 'overlay', 'bigpic', 'freebies', 'tweaks'];
export const GROUPS: Group[] = ['Store', 'Game pages', 'Library', 'While you play', 'Account'];

export const feat = (k: FeatKey) => FEATS.find((f) => f.key === k)!;

export const iconSvg = (path: string, size = 18) =>
	`<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`;
