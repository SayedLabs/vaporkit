// Player Count on a Library game page: how many people play the game right now, as one more stat in Steam's own
// row (after Achievements, before Size on Disk). Plain DOM, see frontend/suite/gamestat.ts.
//
// The number comes from Valve's public Steam Web API through the suite backend. It is asked only for the game
// whose page is open, once per refresh interval; each game's last number is kept, so going back to a game shows
// it at once.
import { currentAppId, makeStat, SHORTCUT_MIN, Shown } from '../../../frontend/suite/gamestat';
import { mainWindowDoc, onPulse, pulseNow } from '../../../frontend/suite/pulse';
import { isOffline, onBackOnline } from '../../../frontend/suite/online';
import { current, onSettings } from '../shared/settings';

const W = window as any;
const ID = 'slp-stat';
const RETRY = 60000; // after a network error, ask again after 1 min, then 2, 4... up to 30 min
const RETRY_MAX = 1800000;
const NO_COUNT_AGAIN = 3600000; // a game Steam has no count for: ask again after an hour

interface Count {
	n: number; // -1: Steam has no count for this game
	at: number;
}

const counts = new Map<number, Count>();
let failedAt = 0; // last network error, for every game: while Steam's API is down no game page asks
let failures = 0; // network errors in a row (Steam's API down, no connection): ask less and less often
const asking = new Set<number>();

async function ask(appid: number) {
	if (isOffline()) {
		failedAt = Date.now();
		failures ||= 1;
		return;
	}
	asking.add(appid);
	try {
		let r: any = await backend.plCount(appid);
		if (typeof r === 'string') r = r ? JSON.parse(r) : undefined;
		const n = Number(r?.n);
		if (r && Number.isFinite(n)) {
			counts.set(appid, { n, at: Date.now() });
			failures = 0;
		} else {
			failedAt = Date.now();
			failures++;
		}
	} catch (e) {
		failedAt = Date.now();
		failures++;
		console.warn('[Vaporkit] Player Count: could not ask', appid, e);
	} finally {
		asking.delete(appid);
		pulseNow();
	}
	// keep only a few hundred games' numbers
	if (counts.size > 300) counts.delete(counts.keys().next().value!);
}

const ICON =
	'<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
	'<circle cx="9" cy="8" r="3.2"/><path d="M3 19.5c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5"/><path d="M15.5 5.2a3 3 0 010 5.6M17.5 14.4c2.1.6 3.5 2.4 3.5 5.1"/></svg>';

// before Size on Disk (order 2): the row reads Play time, Achievements, Players, Size on Disk
const draw = makeStat({ id: ID, label: 'Players', icon: ICON, order: 1, skip: '#playercount-badge:not([data-vk])', name: 'Player Count' });

const clock = (t: number) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

function shown(appid: number): Shown | undefined {
	const opt = current();
	const now = Date.now();
	const c = counts.get(appid);
	const due = !c || now - c.at >= (c.n < 0 ? NO_COUNT_AGAIN : opt.minutes * 60000);
	// one question at a time for every game: quick game switching while the network hangs never queues up waits
	if (due && asking.size === 0 && (!failures || now - failedAt >= Math.min(RETRY_MAX, RETRY * 2 ** (failures - 1)))) ask(appid);
	if (!c && !failures) return { value: '…', tip: 'Loading…', aria: 'Players: loading', click: undefined };
	if (!c || c.n < 0) return undefined;
	const value = c.n.toLocaleString('en-US');
	const exec = W.SteamClient?.URL?.ExecuteSteamURL;
	const click = opt.chart && typeof exec === 'function';
	const lines = [
		`${value} playing right now`,
		`Updated ${clock(c.at)}, refreshes every ${opt.minutes} min`,
	];
	if (click) lines.push('Click for the player chart on SteamDB');
	return {
		value,
		tip: lines.join('\n'),
		aria: `Players right now: ${value}`,
		click: click ? () => exec.call(W.SteamClient.URL, `steam://openurl_external/https://steamdb.info/app/${appid}/charts/`) : undefined,
	};
}

/** The Steam Enhanced theme shows its own player count, unless it sees the Player Count plugin's element: ours says
 *  that there is one already, so the number is not there twice. */
let themeCounts = false;
function oneCount(doc: Document) {
	const icon = doc.getElementById(ID)?.firstElementChild;
	if (!icon || doc.getElementById('playercount-badge')) return;
	themeCounts ||= !!doc.getElementById('se-player-count');
	if (!themeCounts) return;
	const mark = doc.createElement('span');
	mark.id = 'playercount-badge';
	mark.dataset.vk = '1';
	mark.style.setProperty('display', 'none', 'important');
	icon.appendChild(mark);
}

function tick() {
	const doc = mainWindowDoc();
	const appid = doc ? currentAppId() : undefined;
	// non-Steam games have no player count
	draw(doc, appid, appid && appid < SHORTCUT_MIN ? shown(appid) : undefined);
	if (doc && appid) oneCount(doc);
}

let stops: (() => void)[] = [];

export function startStat() {
	if (stops.length) return;
	stops = [
		onSettings(() => pulseNow()),
		onBackOnline(() => {
			failures = 0;
			pulseNow();
		}),
		onPulse(() => {
			try {
				tick();
			} catch (e) {
				console.warn('[Vaporkit] Player Count', e);
			}
		}),
	];
}

/** Switched off: stop drawing and asking, and take the stat off the open game page (back to stock Steam). */
export function stopStat() {
	for (const f of stops) f();
	stops = [];
	mainWindowDoc()?.getElementById(ID)?.remove();
}
